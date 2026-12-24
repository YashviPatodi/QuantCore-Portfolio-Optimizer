import numpy as np
import pandas as pd
import yfinance as yf
from scipy.optimize import minimize
from ml_engine import holding_limit, run_ml_analysis

def _flatten_yf_columns(df):
    """Flatten MultiIndex columns returned by yfinance >= 1.2.0.
    
    yfinance 1.2.0+ returns columns like ('Close', 'AAPL') even for
    single-ticker downloads. This helper drops the ticker level so that
    column names become simple strings like 'Close', 'Open', etc.
    """
    if isinstance(df.columns, pd.MultiIndex):
        df.columns = df.columns.droplevel('Ticker')
    return df


class PortfolioOptimizer:
    def __init__(self, tickers, start_date, end_date, risk_free_rate=0.02):
        self.tickers = tickers
        self.start_date = start_date
        self.end_date = end_date
        self.risk_free_rate = risk_free_rate
        self.data = None
        self.returns = None
        self.mean_returns = None
        self.cov_matrix = None
        self.exchange_rates = None

    def fetch_data(self):
        try:
            print(f"Fetching data for {self.tickers} from {self.start_date} to {self.end_date}")
            
            # Fetch each ticker individually to avoid yfinance's intersection trimming
            adj_closes = []
            raw_closes = []
            raw_opens = []
            
            for ticker in self.tickers:
                print(f"Downloading {ticker}...")
                ticker_adj = _flatten_yf_columns(yf.download(ticker, start=self.start_date, end=self.end_date, auto_adjust=True, progress=False))
                ticker_raw = _flatten_yf_columns(yf.download(ticker, start=self.start_date, end=self.end_date, auto_adjust=False, progress=False))
                
                if ticker_adj.empty or ticker_raw.empty:
                    print(f"Warning: No data for {ticker}")
                    continue
                
                # Extract and rename columns robustly
                if 'Close' in ticker_adj.columns:
                    adj_s = ticker_adj['Close'].copy()
                    adj_s.name = ticker
                    adj_closes.append(adj_s)
                
                if 'Close' in ticker_raw.columns:
                    raw_c_s = ticker_raw['Close'].copy()
                    raw_c_s.name = ticker
                    raw_closes.append(raw_c_s)
                if 'Open' in ticker_raw.columns:
                    raw_o_s = ticker_raw['Open'].copy()
                    raw_o_s.name = ticker
                    raw_opens.append(raw_o_s)
            
            if not adj_closes:
                raise Exception("No data fetched for any tickers.")
                
            # Combine into DataFrames (this will naturally create the UNION of all dates)
            if adj_closes:
                data = pd.concat(adj_closes, axis=1)
                existing_tickers = [t for t in self.tickers if t in data.columns]
                self.tickers = existing_tickers
            else:
                data = pd.DataFrame()
                existing_tickers = []
                self.tickers = []
                
            if raw_closes:
                raw_close = pd.concat(raw_closes, axis=1)
            else:
                raw_close = pd.DataFrame()
                
            if raw_opens:
                raw_open = pd.concat(raw_opens, axis=1)
            else:
                raw_open = pd.DataFrame()
            
            # TRACKING DATA: Unified and filled (before we drop dates for analysis)
            full_index = pd.Index([])
            if not data.empty:
                full_index = data.index
                self.raw_data = raw_close.reindex(full_index).ffill().bfill()
                self.raw_open_data = raw_open.reindex(full_index).ffill().bfill()
                self.tracking_adj_data = data.reindex(full_index).ffill().bfill()
                self.tracking_dates = full_index.strftime('%Y-%m-%d').tolist()
            else:
                self.raw_data = pd.DataFrame(columns=self.tickers)
                self.raw_open_data = pd.DataFrame(columns=self.tickers)
                self.tracking_adj_data = pd.DataFrame(columns=self.tickers)
                self.tracking_dates = []

            # MATH DATA: Find common intersection ONLY among existing tickers
            if not data.empty:
                common_index = data[existing_tickers].dropna().index
                self.data = data.loc[common_index]
            else:
                self.data = pd.DataFrame()
            
            if self.data.empty:
                print(f"Analysis data empty (no common dates).")
            
            print(f"Data fetched! Tracking Days: {len(full_index)}, Analysis Days: {len(self.data)}")
            
            if not self.data.empty:
                self.returns = self.data.pct_change().dropna()
                if not self.returns.empty:
                    self.mean_returns = self.returns.mean() * 252
                    self.cov_matrix = self.returns.cov() * 252
                else:
                    self.returns = None
            
            # Fetch USDINR exchange rates for currency conversion
            try:
                print("Fetching USD/INR exchange rates...")
                fx_data = _flatten_yf_columns(yf.download("USDINR=X", start=self.start_date, end=self.end_date, progress=False))['Close']
                if not fx_data.empty:
                    self.exchange_rates = fx_data.reindex(full_index).ffill().bfill()
                else:
                    self.exchange_rates = pd.Series(83.0, index=full_index) # Fallback to a reasonable rate
            except Exception as fx_e:
                print(f"Error fetching exchange rates: {fx_e}")
                self.exchange_rates = pd.Series(83.0, index=full_index)

            # Fetch Live Prices
            try:
                print(f"Fetching live prices for: {self.tickers}")
                live_data = yf.download(self.tickers, period="1d", interval="1m")
                if not live_data.empty:
                    # Flatten MultiIndex columns if present (multi-ticker download)
                    # For multi-ticker live data, we keep MultiIndex intentionally
                    # and access via level-0 column names.
                    if isinstance(live_data.columns, pd.MultiIndex):
                        col_level0 = live_data.columns.get_level_values(0).unique().tolist()
                        latest_adj = live_data['Close'].iloc[-1]  # yfinance 1.2.0 dropped 'Adj Close'
                        latest_raw = live_data['Close'].iloc[-1]
                    else:
                        col_level0 = live_data.columns.tolist()
                        latest_adj = live_data['Close'].iloc[-1]
                        latest_raw = live_data['Close'].iloc[-1]
                    
                    # Convert to series if it's a dataframe (single ticker case)
                    if isinstance(latest_adj, pd.DataFrame): latest_adj = latest_adj.iloc[0]
                    if isinstance(latest_raw, pd.DataFrame): latest_raw = latest_raw.iloc[0]
                    
                    last_hist_date = self.data.index[-1].date()
                    today = pd.Timestamp.now().date()
                    
                    if last_hist_date < today:
                        # Safely extract values — handle both Series and scalar
                        def _safe_values(s, tickers):
                            if isinstance(s, pd.Series):
                                return [float(s.get(t, s.iloc[0] if len(s) == 1 else 0)) for t in tickers]
                            else:
                                return [float(s)] * len(tickers)

                        new_row_adj = pd.DataFrame([_safe_values(latest_adj, self.tickers)], columns=self.tickers, index=[pd.Timestamp.now()])
                        new_row_raw = pd.DataFrame([_safe_values(latest_raw, self.tickers)], columns=self.tickers, index=[pd.Timestamp.now()])
                        
                        # For opening price of today
                        if isinstance(live_data.columns, pd.MultiIndex):
                            latest_open = live_data['Open'].iloc[-1] if 'Open' in col_level0 else latest_raw
                        else:
                            latest_open = live_data['Open'].iloc[-1] if 'Open' in col_level0 else latest_raw
                        if isinstance(latest_open, pd.DataFrame): latest_open = latest_open.iloc[0]
                        new_row_open = pd.DataFrame([_safe_values(latest_open, self.tickers)], columns=self.tickers, index=[pd.Timestamp.now()])
                        
                        self.data = pd.concat([self.data, new_row_adj])
                        
                        # Add to raw/tracking data
                        self.raw_data = pd.concat([self.raw_data, new_row_raw])
                        self.raw_open_data = pd.concat([self.raw_open_data, new_row_open])
                        self.tracking_adj_data = pd.concat([self.tracking_adj_data, new_row_adj])
                        
                        # Update tracking dates
                        self.tracking_dates.append(pd.Timestamp.now().strftime('%Y-%m-%d'))
                        
                        # Ensure no NaNs after append
                        self.raw_data = self.raw_data.ffill()
                        self.raw_open_data = self.raw_open_data.ffill()
                        self.tracking_adj_data = self.tracking_adj_data.ffill()
                        
                        print(f"Appended live price row for {today}")
            except Exception as live_e:
                print(f"Error fetching live prices: {live_e}")

            return not self.data.empty
        except Exception as e:
            print(f"Error fetching data: {e}")
            import traceback
            traceback.print_exc()
            return False

    def get_portfolio_stats(self, weights):
        weights = np.array(weights)
        ret = np.dot(weights, self.mean_returns)
        vol = np.sqrt(np.dot(weights.T, np.dot(self.cov_matrix, weights)))
        sharpe = (ret - self.risk_free_rate) / vol
        return ret, vol, sharpe

    @staticmethod
    def _solved(result):
        if not result.success:
            raise ValueError(f"The optimizer found no valid portfolio: {result.message}")
        return result

    def notes(self):
        """Plain-language warnings about how the rules were applied."""
        n = len(self.tickers)
        if holding_limit(n) < 1:
            return []
        return [f"The 40% limit on each holding needs at least three assets. With {n}, it has been lifted."]

    def minimize_volatility(self, target_return=None):
        num_assets = len(self.tickers)
        constraints = [{'type': 'eq', 'fun': lambda x: np.sum(x) - 1}]
        
        if target_return is not None:
            constraints.append({'type': 'eq', 'fun': lambda x: np.dot(x, self.mean_returns) - target_return})
            
        # Diversification constraint: max 40% per asset, when there are enough assets to allow it
        bounds = tuple((0, holding_limit(num_assets)) for asset in range(num_assets))
        initial_guess = num_assets * [1. / num_assets,]
        
        def vol_func(weights):
            return np.sqrt(np.dot(weights.T, np.dot(self.cov_matrix, weights)))

        result = minimize(vol_func, initial_guess, method='SLSQP', bounds=bounds, constraints=constraints)
        return result

    def maximize_sharpe(self):
        num_assets = len(self.tickers)
        constraints = ({'type': 'eq', 'fun': lambda x: np.sum(x) - 1})
        # Diversification constraint: max 40% per asset, when there are enough assets to allow it
        bounds = tuple((0, holding_limit(num_assets)) for asset in range(num_assets))
        initial_guess = num_assets * [1. / num_assets,]

        def neg_sharpe(weights):
            ret, vol, sharpe = self.get_portfolio_stats(weights)
            return -sharpe

        result = minimize(neg_sharpe, initial_guess, method='SLSQP', bounds=bounds, constraints=constraints)
        return result

    def calculate_efficient_frontier(self, points=50):
        """Lowest risk for each return, from the calmest portfolio up to the highest return the limit allows."""
        calmest = self._solved(self.minimize_volatility())
        lowest = float(np.dot(calmest.x, self.mean_returns))

        # Highest reachable return: fill the best assets up to the limit, in order
        limit, left, highest = holding_limit(len(self.tickers)), 1.0, 0.0
        for asset_return in sorted(self.mean_returns, reverse=True):
            share = min(limit, left)
            highest += share * asset_return
            left -= share

        if highest - lowest < 1e-9:
            return [lowest], [float(calmest.fun)]

        frontier = [(lowest, float(calmest.fun))]
        for ret in np.linspace(lowest, highest, points)[1:]:
            res = self.minimize_volatility(ret)
            if res.success:  # never draw a portfolio that cannot be held
                frontier.append((float(ret), float(res.fun)))
        returns, volatility = zip(*frontier)
        return list(returns), list(volatility)

    def monte_carlo_simulation(self, num_portfolios=2000):
        results = np.zeros((3, num_portfolios))
        weights_record = []
        
        for i in range(num_portfolios):
            weights = np.random.random(len(self.tickers))
            weights /= np.sum(weights)
            weights_record.append(weights)
            ret, vol, sharpe = self.get_portfolio_stats(weights)
            results[0,i] = ret
            results[1,i] = vol
            results[2,i] = sharpe
            
        return results, weights_record

    def generate_signals(self, max_sharpe_weights):
        """
        Compute per-ticker BUY / WAIT / SELL signal using:
          - RSI(14): momentum oscillator
          - SMA20 vs SMA50: trend direction
          - 30-day momentum: recent price trajectory
          - Max-Sharpe portfolio weight: quantitative preference
        """
        signals = {}
        for i, ticker in enumerate(self.tickers):
            prices = self.data[ticker]
            close = prices.values

            # ── RSI(14) ────────────────────────────────────────────
            delta = pd.Series(close).diff()
            gain = delta.clip(lower=0).rolling(14).mean()
            loss = (-delta.clip(upper=0)).rolling(14).mean()
            rs = gain / loss.replace(0, 1e-9)
            rsi = 100 - (100 / (1 + rs))
            latest_rsi = float(rsi.iloc[-1]) if not rsi.empty else 50.0

            # ── Moving Averages ────────────────────────────────────
            sma20 = float(pd.Series(close).rolling(20).mean().iloc[-1]) if len(close) >= 20 else close[-1]
            sma50 = float(pd.Series(close).rolling(50).mean().iloc[-1]) if len(close) >= 50 else close[-1]
            sma_bullish = sma20 > sma50  # golden cross signal

            # ── 30-day momentum ────────────────────────────────────
            momentum_30 = float((close[-1] / close[-min(30, len(close))]) - 1) if len(close) > 1 else 0.0

            # ── Portfolio weight signal ────────────────────────────
            weight = float(max_sharpe_weights[i])

            # ── Scoring ────────────────────────────────────────────
            score = 0
            reasons = []

            if latest_rsi < 35:
                score += 2
                reasons.append(f"RSI at {latest_rsi:.0f} — oversold")
            elif latest_rsi > 65:
                score -= 2
                reasons.append(f"RSI at {latest_rsi:.0f} — overbought")
            else:
                reasons.append(f"RSI at {latest_rsi:.0f} — neutral zone")

            if sma_bullish:
                score += 1
                reasons.append("SMA20 > SMA50 — uptrend")
            else:
                score -= 1
                reasons.append("SMA20 < SMA50 — downtrend")

            if momentum_30 > 0.05:
                score += 2
                reasons.append(f"30d momentum +{momentum_30*100:.1f}% — strong rally")
            elif momentum_30 < -0.05:
                score -= 2
                reasons.append(f"30d momentum {momentum_30*100:.1f}% — declining")
            else:
                reasons.append(f"30d momentum {momentum_30*100:.1f}% — flat")

            if weight > 0.20:
                score += 1
                reasons.append(f"Optimizer allocates {weight*100:.1f}% — high conviction")
            elif weight < 0.05:
                score -= 1
                reasons.append(f"Optimizer allocates {weight*100:.1f}% — low conviction")

            # ── Decision ───────────────────────────────────────────
            if score >= 3:
                action = "BUY"
            elif score <= -2:
                action = "SELL"
            else:
                action = "WAIT"

            signals[ticker] = {
                "action": action,
                "score": score,
                "rsi": round(latest_rsi, 1),
                "sma20": round(sma20, 2),
                "sma50": round(sma50, 2),
                "momentum_30d": round(momentum_30 * 100, 2),
                "weight": round(weight * 100, 2),
                "reasons": reasons,
                "annualized_return": round(float(self.mean_returns[ticker]) * 100, 2),
            }
        return signals

    def get_analysis(self, manual_weights=None):
        if self.data is None:
            if not self.fetch_data():
                return None
        
        # Manual Portfolio Stats
        manual_portfolio = None
        if manual_weights is not None and len(manual_weights) == len(self.tickers):
            print(f"[DEBUG] Received manual_weights: {manual_weights}")
            mw = np.array(manual_weights)
            m_ret, m_vol, m_sharpe = self.get_portfolio_stats(mw)
            print(f"[DEBUG] Manual Stats: Ret={m_ret}, Vol={m_vol}, Sharpe={m_sharpe}")
            manual_portfolio = {
                "weights": manual_weights,
                "return": float(m_ret),
                "volatility": float(m_vol),
                "sharpe": float(m_sharpe)
            }
        else:
            print(f"[DEBUG] No valid manual_weights received. Provided: {manual_weights}")
        
        # Min Volatility Portfolio
        min_vol_res = self._solved(self.minimize_volatility())
        min_vol_ret, min_vol_std, min_vol_sharpe = self.get_portfolio_stats(min_vol_res.x)
        
        # Max Sharpe Portfolio
        max_sharpe_res = self._solved(self.maximize_sharpe())
        max_sharpe_ret, max_sharpe_std, max_sharpe_sharpe = self.get_portfolio_stats(max_sharpe_res.x)
        
        # Efficient Frontier
        frontier_ret, frontier_vol = self.calculate_efficient_frontier()
        
        # Monte Carlo
        mc_results, _ = self.monte_carlo_simulation()
        
        # Correlation Matrix
        corr_matrix = self.returns.corr().replace([np.inf, -np.inf], np.nan).fillna(0).values.tolist()
        
        # Historical Data for charting
        hist_returns = (1 + self.returns).cumprod() - 1
        hist_data = hist_returns.replace([np.inf, -np.inf], np.nan).fillna(0).to_dict(orient='list')
        
        # Sanitize Monte Carlo
        mc_returns = np.nan_to_num(mc_results[0], nan=0.0, posinf=1.0, neginf=-1.0).tolist()
        mc_volatility = np.nan_to_num(mc_results[1], nan=0.0, posinf=1.0, neginf=0.0).tolist()
        mc_sharpe = np.nan_to_num(mc_results[2], nan=0.0, posinf=10.0, neginf=-10.0).tolist()

        # Trade Signals
        signals = self.generate_signals(max_sharpe_res.x)

        # ML Intelligence Layer
        try:
            ml_predictions = run_ml_analysis(
                tickers=self.tickers,
                price_data=self.data,
                returns_data=self.returns,
                base_weights=max_sharpe_res.x,
            )
        except Exception as e:
            print(f"[ML] Skipped due to error: {e}")
            ml_predictions = None
        
        # Absolute Price Data for tracker
        price_data = self.data.replace([np.inf, -np.inf], np.nan).fillna(0).to_dict(orient='list')
        dates = self.data.index.strftime('%Y-%m-%d').tolist()
        
        # Prepare raw price data for display using UNIFIED timeline
        raw_price_data = {}
        open_price_data = {}
        adj_price_data = {}

        def _to_list(series_or_df):
            """Safely convert a Series or single-column DataFrame to a Python list, removing NaNs."""
            if isinstance(series_or_df, pd.DataFrame):
                s = series_or_df.squeeze()
            else:
                s = series_or_df
            return s.replace([np.inf, -np.inf, np.nan], 0).fillna(0).tolist()

        for tick in self.tickers:
            raw_price_data[tick] = _to_list(self.raw_data[tick])
            open_price_data[tick] = _to_list(self.raw_open_data[tick])
            adj_price_data[tick] = _to_list(self.tracking_adj_data[tick])

        # Safely convert exchange_rates (may be DataFrame or Series)
        if self.exchange_rates is not None:
            ex_rates = self.exchange_rates
            if isinstance(ex_rates, pd.DataFrame):
                ex_rates = ex_rates.squeeze()
            exchange_rates_list = ex_rates.fillna(83.0).tolist()
        else:
            exchange_rates_list = [83.0] * len(self.tracking_dates)

        return {
            "tickers": self.tickers,
            "notes": self.notes(),
            "period": {
                "start": self.data.index[0].strftime('%Y-%m-%d'),
                "end": self.data.index[-1].strftime('%Y-%m-%d'),
                "count": len(self.data)
            },
            "dates": self.tracking_dates,
            "price_data": raw_price_data,
            "open_price_data": open_price_data,
            "adj_price_data": adj_price_data,
            "exchange_rates": exchange_rates_list,
            "min_volatility": {
                "weights": min_vol_res.x.tolist(),
                "return": min_vol_ret,
                "volatility": min_vol_std,
                "sharpe": min_vol_sharpe
            },
            "max_sharpe": {
                "weights": max_sharpe_res.x.tolist(),
                "return": max_sharpe_ret,
                "volatility": max_sharpe_std,
                "sharpe": max_sharpe_sharpe
            },
            "efficient_frontier": {
                "returns": frontier_ret,
                "volatility": frontier_vol
            },
            "monte_carlo": {
                "returns": mc_returns,
                "volatility": mc_volatility,
                "sharpe": mc_sharpe
            },
            "correlation_matrix": corr_matrix,
            "historical_data": hist_data,
            "signals": signals,
            "ml_predictions": ml_predictions,
            "manual_portfolio": manual_portfolio,
        }

