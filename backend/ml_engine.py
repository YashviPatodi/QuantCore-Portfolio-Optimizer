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
from sklearn.preprocessing import StandardScaler
import xgboost as xgb
from hmmlearn.hmm import GaussianHMM
from arch import arch_model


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

def xgb_direction_signal(prices: pd.Series, ticker: str) -> dict:
    """
    Trains an XGBoost binary classifier to predict next-day return direction.

    Target:  y_t = 1  if  r_{t+1} > 0  else  0
    Split:   TimeSeriesSplit(n_splits=5) – no shuffling
    Output:  P(up) for the most recent observation
    """
    try:
        features = build_features(prices)
        daily_ret = prices.pct_change().dropna()

        # Align target: next-day direction
        target = (daily_ret.shift(-1) > 0).astype(int)
        target = target.reindex(features.index).dropna()
        features = features.reindex(target.index)

        if len(features) < 50:
            return {"p_up": 0.5, "direction": "NEUTRAL", "confidence": "low", "feature_importance": {}}

        X = features.values[:-1]   # drop last row (no target for it)
        y = target.values[:-1]
        X_latest = features.values[-1].reshape(1, -1)

        # ── TimeSeriesSplit training ───────────────────────────────────────
        tscv = TimeSeriesSplit(n_splits=5)
        model = xgb.XGBClassifier(
            n_estimators=200,
            max_depth=4,
            learning_rate=0.05,
            subsample=0.8,
            colsample_bytree=0.8,
            use_label_encoder=False,
            eval_metric="logloss",
            verbosity=0,
            n_jobs=-1,
        )

        # Train on final split (most temporally recent)
        train_idx, _ = list(tscv.split(X))[-1]
        X_train, y_train = X[train_idx], y[train_idx]

        scaler = StandardScaler()
        X_train_sc = scaler.fit_transform(X_train)
        X_latest_sc = scaler.transform(X_latest)

        model.fit(X_train_sc, y_train)
        p_up = float(model.predict_proba(X_latest_sc)[0][1])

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
        }

    except Exception as e:
        print(f"[XGBoost] Error for {ticker}: {e}")
        return {"p_up": 0.5, "direction": "NEUTRAL", "confidence": "low", "feature_importance": {}}


# ─────────────────────────────────────────────────────────────────────────────
# MODULE 2 – HIDDEN MARKOV MODEL REGIME DETECTION
# ─────────────────────────────────────────────────────────────────────────────

def detect_regime(returns: pd.Series) -> dict:
    """
    Fits a 3-state Gaussian HMM on the return series.

    States are labelled post-hoc by mean return:
        Highest mean  → Bull
        Lowest mean   → Bear
        Middle        → HighVol (typically characterised by |returns| spikes)

    Returns the current (most recent) regime and the full state sequence.
    """
    try:
        obs = returns.values.reshape(-1, 1)

        if len(obs) < 30:
            # Fallback: volatility-based regime for very short series
            vol = float(obs.std())
            med_vol = float(np.median(np.abs(obs)))
            if obs.mean() > med_vol:
                regime_fb = "Bull"
            elif obs.mean() < -med_vol:
                regime_fb = "Bear"
            else:
                regime_fb = "HighVol"
            return {"current_regime": regime_fb, "regime_sequence": [], "state_stats": {}}

        model = GaussianHMM(
            n_components=3,
            covariance_type="full",
            n_iter=200,
            random_state=42,
        )
        model.fit(obs)
        states = model.predict(obs)

        # ── Label states by mean return ────────────────────────────────────
        state_means = {s: float(obs[states == s].mean()) for s in range(3)}
        sorted_states = sorted(state_means, key=state_means.get)

        label_map = {
            sorted_states[0]: "Bear",     # lowest mean return
            sorted_states[2]: "Bull",     # highest mean return
            sorted_states[1]: "HighVol",  # middle (transition / noisy regime)
        }
        labelled = [label_map[s] for s in states]

        # ── Per-state statistics ───────────────────────────────────────────
        state_stats = {}
        for raw_s, label in label_map.items():
            mask = states == raw_s
            s_returns = obs[mask].flatten()
            
            mean_val = float(s_returns.mean()) if len(s_returns) > 0 else 0.0
            std_val = float(s_returns.std()) if len(s_returns) > 1 else 0.0
            
            state_stats[label] = {
                "mean_return": 0.0 if np.isnan(mean_val) else round(mean_val * 252 * 100, 2),
                "volatility": 0.0 if np.isnan(std_val) else round(std_val * np.sqrt(252) * 100, 2),
                "proportion": round(float(mask.mean()) * 100, 1),
            }

        return {
            "current_regime": labelled[-1],
            "regime_sequence": labelled[-60:],
            "state_stats": state_stats,
        }

    except Exception as e:
        # Fallback: simple rolling-volatility regime
        print(f"[HMM] Falling back to vol-clustering: {e}")
        try:
            roll_vol = pd.Series(returns.values).rolling(20).std().dropna()
            current_vol = float(roll_vol.iloc[-1])
            low_q  = float(roll_vol.quantile(0.33))
            high_q = float(roll_vol.quantile(0.67))
            if current_vol < low_q:
                fb_regime = "Bull"
            elif current_vol > high_q:
                fb_regime = "HighVol"
            else:
                fb_regime = "Bear"
            return {"current_regime": fb_regime, "regime_sequence": [], "state_stats": {}}
        except:
            return {"current_regime": "UNKNOWN", "regime_sequence": [], "state_stats": {}}

    except Exception as e:
        print(f"[HMM] Regime detection error: {e}")
        return {"current_regime": "UNKNOWN", "regime_sequence": [], "state_stats": {}}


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

def adjust_weights(
    tickers: list,
    base_weights: np.ndarray,
    xgb_signals: dict,
    garch_forecasts: dict,
    regime: str,
) -> list:
    """
    Adjusts MPT optimizer weights using ML signals:

    Rules:
      - P(up) > 0.6  →  multiplier = 1.20  (increase allocation 20%)
      - P(up) < 0.4  →  multiplier = 0.80  (reduce allocation 20%)
      - High vol regime  →  further reduce all weights by 10%
      - High GARCH forecast for individual asset  →  reduce that asset another 10%

    Weights are renormalized to sum = 1.0 after adjustment.
    """
    multipliers = np.ones(len(tickers))

    for i, ticker in enumerate(tickers):
        sig = xgb_signals.get(ticker, {})
        p_up = sig.get("p_up", 0.5)

        if p_up > 0.6:
            multipliers[i] *= 1.20
        elif p_up < 0.4:
            multipliers[i] *= 0.80

        # GARCH adjustment
        garch = garch_forecasts.get(ticker, {})
        if garch.get("vol_regime") == "High":
            multipliers[i] *= 0.90

    # Regime adjustment
    if regime == "Bear":
        multipliers *= 0.90   # reduce overall exposure in bear regime
    elif regime == "HighVol":
        multipliers *= 0.95

    adjusted = base_weights * multipliers
    total = adjusted.sum()
    if total > 0:
        adjusted = adjusted / total
    else:
        adjusted = base_weights

    return adjusted.round(4).tolist()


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

    # ML-adjusted weights
    ml_weights = adjust_weights(tickers, base_weights, xgb_signals, garch_forecasts, current_regime)

    print(f"[ML] Regime: {current_regime} | Done.")

    return {
        "xgb_signals": xgb_signals,
        "garch_forecasts": garch_forecasts,
        "regime": regime_data,
        "ml_adjusted_weights": ml_weights,
    }
