"""
ml_engine.py
────────────
QuantCore ML Intelligence Layer

Provides three predictive modules:
  1. XGBoostClassifier – next-day directional return probability
  2. GaussianHMM       – 3-state market regime detection (Bull/Bear/HighVol)
  3. GARCH(1,1)        – 10-day forward volatility forecast
"""

import warnings
warnings.filterwarnings("ignore")

import numpy as np
import pandas as pd
from sklearn.model_selection import TimeSeriesSplit
import xgboost as xgb
from hmmlearn.hmm import GaussianHMM
from arch import arch_model

MAX_WEIGHT = 0.40
# Share of the portfolio to keep invested in each market regime. The rest is cash.
EXPOSURE = {"Bull": 1.0, "HighVol": 0.95, "Bear": 0.90}


def holding_limit(num_assets: int) -> float:
    """Most that one asset may hold. Below three assets a 40% limit cannot add up to 100%."""
    return MAX_WEIGHT if num_assets * MAX_WEIGHT >= 1 else 1.0


# ─────────────────────────────────────────────────────────────────────────────
# FEATURE ENGINEERING
# ─────────────────────────────────────────────────────────────────────────────

def build_features(prices: pd.Series, volume: pd.Series = None) -> pd.DataFrame:
    """
    Constructs the ML feature matrix from a price series.

    Features:
        rsi_14         – Relative Strength Index (14-period SMA smoothing)
        ret_5          – 5-day simple return
        ret_10         – 10-day simple return
        ret_20         – 20-day simple return
        vol_20         – 20-day rolling annualised volatility
        momentum_30    – 30-day price momentum
        sma_ratio      – SMA20 / SMA50 trend ratio
        vol_change     – 1-day change in rolling volatility (vol acceleration)
    """
    df = pd.DataFrame(index=prices.index)

    # ── RSI(14) via SMA smoothing ──────────────────────────────────────────
    delta = prices.diff()
    gain = delta.clip(lower=0).rolling(14).mean()
    loss = (-delta.clip(upper=0)).rolling(14).mean()
    rs = gain / loss.replace(0, 1e-9)
    df["rsi_14"] = 100 - (100 / (1 + rs))

    # ── Short-term returns ─────────────────────────────────────────────────
    df["ret_5"]  = prices.pct_change(5)
    df["ret_10"] = prices.pct_change(10)
    df["ret_20"] = prices.pct_change(20)

    # ── Rolling volatility (annualised) ───────────────────────────────────
    daily_ret = prices.pct_change()
    df["vol_20"] = daily_ret.rolling(20).std() * np.sqrt(252)

    # ── Momentum ───────────────────────────────────────────────────────────
    df["momentum_30"] = prices.pct_change(30)

    # ── Trend ratio ───────────────────────────────────────────────────────
    sma20 = prices.rolling(20).mean()
    sma50 = prices.rolling(50).mean()
    df["sma_ratio"] = sma20 / sma50.replace(0, np.nan)

    # ── Volatility change (proxy for vol-of-vol) ──────────────────────────
    df["vol_change"] = df["vol_20"].diff()

    return df.dropna()


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 1 – XGBOOST DIRECTIONAL CLASSIFIER
# ─────────────────────────────────────────────────────────────────────────────

NO_SIGNAL = {
    "p_up": 0.5, "direction": "NEUTRAL", "confidence": "low", "feature_importance": {},
    "validation_accuracy": None, "baseline_accuracy": None, "beats_baseline": False,
}


def _new_classifier():
    return xgb.XGBClassifier(
        n_estimators=200,
        max_depth=4,
        learning_rate=0.05,
        subsample=0.8,
        colsample_bytree=0.8,
        eval_metric="logloss",
        verbosity=0,
        n_jobs=-1,
    )


def xgb_direction_signal(prices: pd.Series, ticker: str) -> dict:
    """
    Trains an XGBoost binary classifier to predict next-day return direction.

    Target:  y_t = 1  if  r_{t+1} > 0  else  0
    Check:   TimeSeriesSplit(n_splits=5), always scored on days after the training days,
             against a baseline that says "up" every day
    Output:  P(up) for the most recent observation, from a model trained on every known day
    """
    try:
        features = build_features(prices)
        daily_ret = prices.pct_change().dropna()

        # Align target: next-day direction
        target = (daily_ret.shift(-1) > 0).astype(int)
        target = target.reindex(features.index).dropna()
        features = features.reindex(target.index)

        if len(features) < 50:
            return dict(NO_SIGNAL)

        X = features.values[:-1]   # drop last row (no target for it)
        y = target.values[:-1]
        X_latest = features.values[-1].reshape(1, -1)

        # ── Out-of-sample check ────────────────────────────────────────────
        hits, ups = [], []
        for train_idx, test_idx in TimeSeriesSplit(n_splits=5).split(X):
            guess = _new_classifier().fit(X[train_idx], y[train_idx]).predict(X[test_idx])
            hits.extend(guess == y[test_idx])
            ups.extend(y[test_idx] == 1)
        accuracy, baseline = float(np.mean(hits)), float(np.mean(ups))

        # ── Forecast: train on every day whose outcome is known ────────────
        model = _new_classifier()
        model.fit(X, y)
        p_up = float(model.predict_proba(X_latest)[0][1])

        # ── Direction signal ───────────────────────────────────────────────
        if p_up > 0.6:
            direction = "UP"
        elif p_up < 0.4:
            direction = "DOWN"
        else:
            direction = "NEUTRAL"

        confidence = "high" if abs(p_up - 0.5) > 0.15 else ("medium" if abs(p_up - 0.5) > 0.08 else "low")

        # ── Feature importance ────────────────────────────────────────────
        importance = dict(zip(features.columns.tolist(), model.feature_importances_.round(4).tolist()))

        return {
            "p_up": round(p_up, 4),
            "direction": direction,
            "confidence": confidence,
            "feature_importance": importance,
            "validation_accuracy": round(accuracy, 4),
            "baseline_accuracy": round(baseline, 4),
            "beats_baseline": bool(accuracy > baseline),
        }

    except Exception as e:
        print(f"[XGBoost] Error for {ticker}: {e}")
        return dict(NO_SIGNAL)


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 2 – HIDDEN MARKOV MODEL REGIME DETECTION
# ─────────────────────────────────────────────────────────────────────────────

UNKNOWN_REGIME = {"current_regime": "UNKNOWN", "regime_sequence": [], "state_stats": {}}


def detect_regime(returns: pd.Series) -> dict:
    """
    Fits a 3-state Gaussian HMM on the return series.

    States are labelled post-hoc:
        Highest volatility           → HighVol
        Higher mean of the other two → Bull
        Lower mean of the other two  → Bear

    Returns the current (most recent) regime, the last 60 days of regimes and
    per-state statistics. Says UNKNOWN when there is too little data to fit.
    """
    try:
        obs = returns.values.reshape(-1, 1) * 100  # percentage returns, for numerical stability

        if len(obs) < 30:
            return dict(UNKNOWN_REGIME)

        model = GaussianHMM(
            n_components=3,
            covariance_type="full",
            n_iter=200,
            random_state=42,
        )
        model.fit(obs)
        states = model.predict(obs)

        # ── Mean and volatility of each state ──────────────────────────────
        # A state the most likely path hardly visits falls back on its fitted values.
        means, vols = {}, {}
        for s in range(3):
            days = obs[states == s]
            means[s] = float(days.mean()) if len(days) else float(model.means_[s, 0])
            vols[s] = float(days.std()) if len(days) > 1 else float(np.sqrt(model.covars_[s].item()))

        roughest = max(vols, key=vols.get)
        bear, bull = sorted((s for s in range(3) if s != roughest), key=means.get)
        label_map = {roughest: "HighVol", bear: "Bear", bull: "Bull"}
        labelled = [label_map[s] for s in states]

        state_stats = {
            label: {
                "mean_return": round(means[s] * 252, 2),
                "volatility": round(vols[s] * np.sqrt(252), 2),
                "proportion": round(float((states == s).mean()) * 100, 1),
            }
            for s, label in label_map.items()
        }

        return {
            "current_regime": labelled[-1],
            "regime_sequence": labelled[-60:],
            "state_stats": state_stats,
        }

    except Exception as e:
        print(f"[HMM] Regime detection error: {e}")
        return dict(UNKNOWN_REGIME)


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 3 – GARCH(1,1) VOLATILITY FORECAST
# ─────────────────────────────────────────────────────────────────────────────

def garch_vol_forecast(returns: pd.Series, ticker: str, horizon: int = 10) -> dict:
    """
    Fits a GARCH(1,1) model to daily returns and forecasts the next
    `horizon`-day annualised volatility.

    GARCH(1,1):  σ²_t = ω + α·ε²_{t-1} + β·σ²_{t-1}

    Returns:
        forecast_vol     – annualised volatility over horizon days
        current_vol      – realised 20-day rolling volatility (annualised)
        vol_regime       – Low / Medium / High classification
        garch_params     – omega, alpha, beta
    """
    try:
        r = returns * 100  # GARCH fits on percentage returns for numerical stability

        am = arch_model(r, vol="Garch", p=1, q=1, dist="normal", rescale=False)
        res = am.fit(disp="off", show_warning=False)

        fc = res.forecast(horizon=horizon)
        mean_var = float(fc.variance.values[-1, :].mean())   # average daily variance over horizon
        forecast_ann_vol = round(np.sqrt(mean_var / 1e4 * 252) * 100, 2)   # back to decimal, annualise

        # Current realised vol
        current_vol = round(float(returns.rolling(20).std().iloc[-1]) * np.sqrt(252) * 100, 2)

        # Regime classification
        if forecast_ann_vol < 20:
            vol_regime = "Low"
        elif forecast_ann_vol < 40:
            vol_regime = "Medium"
        else:
            vol_regime = "High"

        params = res.params
        garch_params = {
            "omega": round(float(params.get("omega", 0)), 6),
            "alpha": round(float(params.get("alpha[1]", 0)), 4),
            "beta":  round(float(params.get("beta[1]",  0)), 4),
        }

        return {
            "forecast_vol_10d": forecast_ann_vol,
            "current_vol": current_vol,
            "vol_regime": vol_regime,
            "garch_params": garch_params,
        }

    except Exception as e:
        print(f"[GARCH] Error for {ticker}: {e}")
        current_vol = round(float(returns.rolling(20).std().iloc[-1]) * np.sqrt(252) * 100, 2)
        return {
            "forecast_vol_10d": current_vol,
            "current_vol": current_vol,
            "vol_regime": "Medium",
            "garch_params": {"omega": 0, "alpha": 0, "beta": 0},
        }


# ─────────────────────────────────────────────────────────────────────────────
# ML WEIGHT ADJUSTMENT
# ─────────────────────────────────────────────────────────────────────────────

def _apply_limit(weights: np.ndarray, limit: float) -> np.ndarray:
    """Trim anything over the limit and share the excess among the other holdings, by size."""
    for _ in range(len(weights)):
        over = weights >= limit
        if weights.max() <= limit + 1e-12:
            break
        room = 1 - limit * over.sum()
        others = weights[~over]
        # If nothing else is held, the excess is spread evenly
        shares = others / others.sum() if others.sum() > 0 else np.ones(len(others)) / len(others)
        weights = np.where(over, limit, 0.0)
        weights[~over] = shares * room
    return weights


def adjust_weights(
    tickers: list,
    base_weights: np.ndarray,
    xgb_signals: dict,
    garch_forecasts: dict,
    regime: str,
) -> list:
    """
    Adjusts MPT optimizer weights using ML signals.

    Between assets (the total stays the same, and no asset passes the holding limit):
      - P(up) > 0.6  →  multiplier = 1.20
      - P(up) < 0.4  →  multiplier = 0.80
        Both only when the model beat the "always up" baseline out of sample
      - High GARCH forecast for an asset  →  multiplier = 0.90

    Across the whole portfolio:
      - The market regime sets how much stays invested: Bull 100%, HighVol 95%, Bear 90%

    The weights sum to the invested share. Whatever is missing from 1.0 is cash.
    """
    multipliers = np.ones(len(tickers))

    for i, ticker in enumerate(tickers):
        sig = xgb_signals.get(ticker, {})
        p_up = sig.get("p_up", 0.5) if sig.get("beats_baseline") else 0.5

        if p_up > 0.6:
            multipliers[i] *= 1.20
        elif p_up < 0.4:
            multipliers[i] *= 0.80

        # GARCH adjustment
        garch = garch_forecasts.get(ticker, {})
        if garch.get("vol_regime") == "High":
            multipliers[i] *= 0.90

    adjusted = np.asarray(base_weights, dtype=float) * multipliers
    adjusted = _apply_limit(adjusted / adjusted.sum(), holding_limit(len(tickers)))

    return (adjusted * EXPOSURE.get(regime, 1.0)).round(4).tolist()


# ─────────────────────────────────────────────────────────────────────────────
# MAIN ENTRY POINT
# ─────────────────────────────────────────────────────────────────────────────

def run_ml_analysis(tickers: list, price_data: pd.DataFrame, returns_data: pd.DataFrame, base_weights: np.ndarray) -> dict:
    """
    Orchestrates all three ML modules and weight adjustment.

    Args:
        tickers      – list of ticker strings
        price_data   – DataFrame of adjusted close prices
        returns_data – DataFrame of daily simple returns
        base_weights – MPT max-Sharpe weights (numpy array)

    Returns a dict ready for JSON serialization.
    """
    print("[ML] Starting ML analysis...")

    # Per-ticker signals
    xgb_signals = {}
    garch_forecasts = {}

    for ticker in tickers:
        print(f"[ML] Processing {ticker}...")
        prices = price_data[ticker]
        rets = returns_data[ticker]

        xgb_signals[ticker] = xgb_direction_signal(prices, ticker)
        garch_forecasts[ticker] = garch_vol_forecast(rets, ticker)

    # Portfolio-level regime using equally-weighted return series
    portfolio_returns = returns_data.mean(axis=1)
    regime_data = detect_regime(portfolio_returns)
    current_regime = regime_data["current_regime"]

    # ML-adjusted weights. They sum to the invested share for this regime.
    ml_weights = adjust_weights(tickers, base_weights, xgb_signals, garch_forecasts, current_regime)

    print(f"[ML] Regime: {current_regime} | Done.")

    return {
        "xgb_signals": xgb_signals,
        "garch_forecasts": garch_forecasts,
        "regime": regime_data,
        "ml_adjusted_weights": ml_weights,
        "cash_weight": round(max(0.0, 1 - EXPOSURE.get(current_regime, 1.0)), 4),
    }
