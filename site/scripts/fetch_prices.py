"""Refresh the price snapshot. Not run by the build: the site shows a fixed, dated snapshot.

Prices come from Yahoo Finance, adjusted for splits and dividends, and are stored
as growth of 1 from the first day rather than as quotes.
"""
from pathlib import Path
import yfinance as yf

ASSETS = "AAPL MSFT GOOGL AMZN TSLA JPM JNJ XOM KO DIS GLD TLT".split()
prices = yf.download(ASSETS, start="2014-12-01", end="2026-12-01", auto_adjust=True, progress=False)["Close"][ASSETS].dropna()
(prices / prices.iloc[0]).round(6).to_csv(Path(__file__).parents[1] / "data" / "prices.csv", date_format="%Y-%m-%d")
print(prices.shape, prices.index[0].date(), prices.index[-1].date())
