"""Offline tests for the optimizer, the models and the API. Run from backend/: python -m pytest"""
import http.client
import sys
import threading
import time
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import main  # noqa: E402
import ml_engine  # noqa: E402
from optimizer import PortfolioOptimizer  # noqa: E402

DAYS = pd.bdate_range("2020-01-01", periods=700)


def prices(n, seed=1):
    rng = np.random.default_rng(seed)
    daily = rng.normal(np.linspace(0.0002, 0.0012, n), np.linspace(0.008, 0.02, n), (len(DAYS), n))
    return pd.DataFrame(np.cumprod(1 + daily, axis=0) * 100, DAYS, [f"T{i}" for i in range(n)])


def engine(n, seed=1):
    o = PortfolioOptimizer([f"T{i}" for i in range(n)], None, None)
    o.data = prices(n, seed)
    o.returns = o.data.pct_change().dropna()
    o.mean_returns, o.cov_matrix = o.returns.mean() * 252, o.returns.cov() * 252
    return o


@pytest.mark.parametrize("n", [1, 2, 3, 8])
def test_portfolios_are_always_fully_invested(n):
    o = engine(n)
    limit = 0.4 if n >= 3 else 1.0
    for result in (o.maximize_sharpe(), o.minimize_volatility()):
        assert result.success
        assert result.x.sum() == pytest.approx(1)
        assert result.x.max() <= limit + 1e-9


def test_lifting_the_limit_is_reported():
    assert any("40%" in note for note in engine(2).notes())
    assert engine(3).notes() == []


@pytest.mark.parametrize("n,seed", [(1, 1), (2, 1), (3, 2), (8, 3), (12, 4)])
def test_every_frontier_point_can_be_held(n, seed):
    o = engine(n, seed)
    returns, vols = o.calculate_efficient_frontier()
    assert len(returns) == len(vols) >= (1 if n == 1 else 45)
    best = np.sort(o.mean_returns.to_numpy())[::-1]
    highest = best[0] if n < 3 else best[:3] @ [0.4, 0.4, 0.2]
    assert max(returns) <= highest + 1e-6
    calm = o.minimize_volatility()
    assert min(vols) == pytest.approx(calm.fun, abs=1e-6)
    assert returns[0] == pytest.approx(calm.x @ o.mean_returns, abs=1e-6)
    assert (np.diff(vols) > -1e-6).all()  # more return never comes with less risk


def test_direction_model_trains_on_the_newest_days(monkeypatch):
    rows = []
    real = ml_engine.xgb.XGBClassifier.fit
    monkeypatch.setattr(ml_engine.xgb.XGBClassifier, "fit", lambda self, x, y, **k: (rows.append(len(x)), real(self, x, y, **k))[1])
    p = prices(1)["T0"]
    out = ml_engine.xgb_direction_signal(p, "T0")
    assert max(rows) == len(ml_engine.build_features(p)) - 1  # everything whose next day is known
    assert 0 < out["validation_accuracy"] < 1 and 0 < out["baseline_accuracy"] < 1
    assert out["beats_baseline"] == (out["validation_accuracy"] > out["baseline_accuracy"])


def test_direction_model_is_ignored_unless_it_beats_the_baseline():
    base, calm = np.array([0.25] * 4), {}
    signal = lambda ok: {"a": {"p_up": 0.9, "beats_baseline": ok}}
    skilled = ml_engine.adjust_weights(list("abcd"), base, signal(True), calm, "Bull")
    unskilled = ml_engine.adjust_weights(list("abcd"), base, signal(False), calm, "Bull")
    assert skilled[0] > 0.25
    assert unskilled == [0.25] * 4


def test_regime_changes_how_much_is_invested():
    base = np.array([0.4, 0.3, 0.2, 0.1])
    total = {r: sum(ml_engine.adjust_weights(list("abcd"), base, {}, {}, r)) for r in ("Bull", "HighVol", "Bear", "UNKNOWN")}
    assert total == pytest.approx({"Bull": 1, "HighVol": 0.95, "Bear": 0.9, "UNKNOWN": 1}, abs=1e-3)


def test_model_tilts_respect_the_limit():
    base = np.array([0.4, 0.4, 0.2])
    xgb = {"a": {"p_up": 0.9, "beats_baseline": True}, "c": {"p_up": 0.1, "beats_baseline": True}}
    w = ml_engine.adjust_weights(list("abc"), base, xgb, {}, "Bull")
    assert max(w) <= 0.4 + 1e-9 and sum(w) == pytest.approx(1, abs=1e-3)


@pytest.mark.parametrize("seed", range(4))
def test_high_volatility_is_the_most_volatile_state(seed):
    rng = np.random.default_rng(seed)
    parts = [rng.normal(m, s, 200) for m, s in ((0.001, 0.005), (0.0002, 0.03), (-0.0015, 0.011), (0.001, 0.005))]
    out = ml_engine.detect_regime(pd.Series(np.concatenate(parts)))
    stats = out["state_stats"]
    assert stats["HighVol"]["volatility"] == max(s["volatility"] for s in stats.values())
    assert stats["Bull"]["mean_return"] >= stats["Bear"]["mean_return"]


def test_regime_is_unknown_when_there_is_too_little_to_go_on():
    assert ml_engine.detect_regime(pd.Series([0.01, -0.01] * 5))["current_regime"] == "UNKNOWN"


def test_server_never_leaves_the_site_folder(tmp_path):
    import uvicorn
    from fastapi import FastAPI
    site = tmp_path / "dist"
    (site / "assets").mkdir(parents=True)
    (site / "index.html").write_text("home")
    (site / "icon.svg").write_text("icon")
    (tmp_path / "secret.txt").write_text("secret")
    app = FastAPI()
    main.serve_site(app, str(site))
    server = uvicorn.Server(uvicorn.Config(app, port=8793, log_level="error"))
    threading.Thread(target=server.run, daemon=True).start()
    while not server.started:
        time.sleep(0.05)
    try:
        def get(path):
            c = http.client.HTTPConnection("127.0.0.1", 8793, timeout=5)
            c.request("GET", path)
            return c.getresponse().read().decode()
        assert get("/icon.svg") == "icon"
        for path in ("/", "/any/page", "/../secret.txt", "/%2e%2e/secret.txt", "/..%2fsecret.txt"):
            assert get(path) == "home", path
    finally:
        server.should_exit = True
