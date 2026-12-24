"""Run the repository's own engine over the price snapshot and export what the site needs.

  public/data/prices.json    growth of 1 for each asset
  public/data/signals.json   what XGBoost and GARCH said at each month end, and what happened next
  tests/fixtures/parity.json answers from optimizer.py and ml_engine.py for the browser port to match

At every month end the models see only the three years before it.
"""
import contextlib, io, json, os, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

os.environ.setdefault("OMP_NUM_THREADS", "1")
SITE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(SITE.parent / "backend"))
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import ml_engine  # noqa: E402
from optimizer import PortfolioOptimizer  # noqa: E402

PRICES = pd.read_csv(SITE / "data" / "prices.csv", index_col=0, parse_dates=True)
ASSETS, WINDOW, LAST = list(PRICES.columns), 756, len(PRICES) - 1
FIXTURE = SITE / "tests" / "fixtures" / "parity.json"
_xgb = ml_engine.xgb.XGBClassifier
ml_engine.xgb.XGBClassifier = lambda **k: _xgb(**{**k, "n_jobs": 1})  # one core per process, same trees


def month_ends():
    ends = pd.Series(range(len(PRICES)), PRICES.index).groupby(PRICES.index.to_period("M")).max()
    return [int(i) for i in ends if i >= WINDOW and i < LAST and PRICES.index[i] >= pd.Timestamp("2017-12-29")]


def models(asset):
    out, daily = [], PRICES[asset].pct_change()
    for i in month_ends():
        window = PRICES[asset].iloc[i - WINDOW:i + 1]
        x = ml_engine.xgb_direction_signal(window, asset)
        g = ml_engine.garch_vol_forecast(window.pct_change().dropna(), asset)
        ahead = daily.iloc[i + 1:i + 11]
        out.append([x["p_up"], round(float(daily.iloc[i + 1]), 6), g["forecast_vol_10d"], g["current_vol"],
                    round(float(ahead.std() * 252 ** 0.5 * 100), 2) if len(ahead) == 10 else None])
    return asset, out


def engine(assets, i, window=WINDOW, rf=0.02):
    o = PortfolioOptimizer(list(assets), None, None, risk_free_rate=rf)
    o.data = PRICES[list(assets)].iloc[i - window:i + 1]
    o.returns = o.data.pct_change().dropna()
    o.mean_returns, o.cov_matrix = o.returns.mean() * 252, o.returns.cov() * 252
    return o


def grow(weights, start, end):
    value = (PRICES.iloc[start + 1:end + 1] / PRICES.iloc[start]).to_numpy() @ weights
    return np.diff(np.r_[1, value]) / np.r_[1, value[:-1]]


def parity():
    rng, cases, ends = np.random.default_rng(4), [], month_ends()
    for n in range(60):
        assets = ASSETS if n < 6 else sorted(rng.choice(ASSETS, rng.integers(3, 12), replace=False).tolist(), key=ASSETS.index)
        i, window, rf = int(rng.choice(ends)), int(rng.choice([252, 504, 756])), float(rng.choice([0, 0.02, 0.05]))
        o = engine(assets, i, window, rf)
        best, calm = o.maximize_sharpe(), o.minimize_volatility()
        assert best.success and calm.success
        stats = [[float(v) for v in o.get_portfolio_stats(r.x)] for r in (best, calm)]
        cases.append({"assets": assets, "i": i, "window": window, "rf": rf, "max": best.x.tolist(), "min": calm.x.tolist(),
                      "maxStats": stats[0], "minStats": stats[1], "signals": o.generate_signals(best.x)})
    walk = {}
    for name in ("max", "min", "equal"):
        promised, days = [], []
        for a, i in enumerate(ends):
            o = engine(ASSETS, i)
            w = np.ones(12) / 12 if name == "equal" else (o.maximize_sharpe() if name == "max" else o.minimize_volatility()).x
            promised.append(o.get_portfolio_stats(w)[2])
            days.append(grow(w, i, ends[a + 1] if a + 1 < len(ends) else LAST))
        d = np.concatenate(days)
        walk[name] = {"promised": float(np.mean(promised)), "delivered": float((d.mean() * 252 - 0.02) / (d.std(ddof=1) * 252 ** 0.5)),
                      "growth": float(np.prod(1 + d)), "days": len(d)}
    base = np.array([0.4, 0.3, 0.2, 0.1])
    adjust = [{"p": p, "vol": v, "regime": r, "want": ml_engine.adjust_weights(
        list("abcd"), base, {k: {"p_up": q} for k, q in zip("abcd", p)}, {k: {"vol_regime": q} for k, q in zip("abcd", v)}, r)}
        for p, v in (([.7, .3, .5, .5], ["High", "Low", "Medium", "High"]), ([.61, .39, .6, .4], ["Low"] * 4))
        for r in ("Bull", "Bear", "HighVol", "UNKNOWN")]
    return {"cases": cases, "walk": walk, "adjust": adjust}


def facts():
    """Checks on the engine itself, quoted on the site."""
    ends, returns, wrong = month_ends(), PRICES.pct_change(), 0
    for i in ends[::6]:
        with contextlib.redirect_stdout(io.StringIO()):
            stats = ml_engine.detect_regime(returns.iloc[i - WINDOW + 1:i + 1].mean(axis=1))["state_stats"]
        wrong += stats["HighVol"]["volatility"] < max(s["volatility"] for s in stats.values())
    o = engine(ASSETS, ends[-1])
    targets = np.linspace(o.mean_returns.min(), o.mean_returns.max(), 50)
    failed = sum(not o.minimize_volatility(t).success for t in targets)
    two = engine(ASSETS[:2], ends[-1]).maximize_sharpe()
    return {"regimeChecks": len(ends[::6]), "regimeMislabelled": int(wrong), "frontierPoints": 50,
            "frontierFailed": int(failed), "twoAssetTotal": round(float(two.x.sum()), 3)}


def main():
    if "--parity" in sys.argv:  # what the release build reruns: the optimizer and the monthly test
        FIXTURE.write_text(json.dumps(parity(), separators=(",", ":")), encoding="utf-8")
        return
    with ProcessPoolExecutor(4) as pool:
        jobs = [pool.submit(models, a) for a in ASSETS]
        test, fact = pool.submit(parity), pool.submit(facts)
        signals = dict(j.result() for j in jobs)
        test, fact = test.result(), fact.result()
    write = lambda path, data: (path.parent.mkdir(parents=True, exist_ok=True),
                                path.write_text(json.dumps(data, separators=(",", ":")), encoding="utf-8"))
    write(SITE / "public/data/prices.json", {"dates": [d.strftime("%Y-%m-%d") for d in PRICES.index], "assets": ASSETS,
                                             "growth": [PRICES[a].tolist() for a in ASSETS]})
    write(SITE / "public/data/signals.json", {"months": month_ends(), "assets": [signals[a] for a in ASSETS], "facts": fact})
    write(FIXTURE, test)
    print(test["walk"], fact)


if __name__ == "__main__":
    main()
