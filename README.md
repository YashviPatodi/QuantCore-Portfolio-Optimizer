# 📈 QuantCore Portfolio Intelligence

QuantCore is a portfolio optimizer built on **Modern Portfolio Theory (MPT)**. It finds the mix of assets with the best past return for its risk, then adjusts that mix with three models: XGBoost for direction, GARCH for volatility and a Hidden Markov Model for the state of the market.

It also checks itself. Each direction forecast is scored on days the model had not seen, and it is left out of the weights if it does no better than always guessing "up".

**[Try it in your browser](https://yashvipatodi.github.io/QuantCore-Portfolio-Optimizer/)**: rerun the
optimizer month by month on nine years of prices it had not seen, and compare what it promised with
what it delivered. The site is in `site/` and runs a JavaScript port of the optimizer, tested against
this one.

---

## 🚀 Key Features

*   **Portfolio optimization** (`optimizer.py`)
    *   **Maximum Sharpe ratio** and **minimum volatility** portfolios, fully invested, with no shorting and at most 40% in one asset. The limit is lifted, with a notice, when there are fewer than three assets.
    *   **Efficient frontier** from the calmest portfolio to the highest return the limit allows, plus 2,000 random portfolios for comparison.
    *   **Buy, wait and sell signals** from RSI, moving averages, 30-day momentum and the optimizer's own weight.
*   **Prediction models** (`ml_engine.py`)
    *   **XGBoost** estimates the chance that each asset rises the next day. It does not forecast returns, and the optimizer itself uses past returns only.
    *   **GARCH(1,1)** forecasts each asset's volatility over the next 10 days.
    *   **Hidden Markov Model** sorts the market into bull, bear and high-volatility states.
*   **How the models change the weights**
    *   A strong up or down forecast moves an asset's weight by 20%, but only if that model beat the "always up" guess on unseen days.
    *   A high volatility forecast trims that asset by 10%.
    *   The market state sets how much stays invested: 100% in bull, 95% in high volatility and 90% in bear markets. The rest is cash.
*   **Dashboard**
    *   Asset price history, allocation pie, frontier scatter plot and correlation heatmap.
    *   Each model's forecast, its score on unseen days, and the weights before and after adjustment.
    *   A tracker for your own holdings in USD or INR.

---

## 🔍 What testing showed

The [website](https://yashvipatodi.github.io/QuantCore-Portfolio-Optimizer/) reruns the optimizer every month from January 2018 to November 2026 on 12 assets, using only the three years before each month.

| Portfolio | Sharpe ratio promised | Sharpe ratio delivered |
| --- | --- | --- |
| Maximum Sharpe | 1.77 | 0.65 |
| Minimum volatility | 0.87 | 0.72 |
| Equal split, no model | 1.05 | 1.01 |

A strong past record did not carry over: the optimizer trailed a plain equal split. The test leaves out trading costs, and its 12 assets were chosen with hindsight.

---

### Do the prediction models help?

Each model saw only the three years before each month, with the 40% limit and a safe rate of 2%.

| Model | Result | Compared with |
| --- | --- | --- |
| XGBoost, next-day direction | 51.6% right over 1,284 calls | 53.9% for always saying "up" |
| GARCH, 10-day volatility | off by 9.3 points on average | 10.1 for repeating the last 20 days |
| Hidden Markov Model, market state | equal split swung 12% a year after "bull", 16% after "bear", 22% after "high volatility" | |

With all three switched on, the maximum Sharpe portfolio delivered a Sharpe ratio of 0.69 instead of 0.65, and its worst fall was 35% instead of 41%. One small gap on one set of assets is not evidence that they work.

---

## 🛠️ Tech Stack

### Frontend
*   **React (Vite)** — Fast, lightweight interactive client
*   **Recharts** — Line, scatter and pie charts
*   **Lucide React** — Beautiful modern iconography

### Backend
*   **FastAPI** — High-performance Python web framework
*   **yfinance** — Historical and latest prices from Yahoo Finance
*   **SciPy** — The SLSQP solver behind the optimizer
*   **scikit-learn** — Time-ordered splits for checking the direction model
*   **XGBoost** — Gradient boosted trees for next-day direction
*   **hmmlearn** — Hidden Markov Models for market regime classification
*   **arch** — GARCH model implementation for statistical volatility forecasting

---

## 📦 Project Directory Structure

```text
├── backend/
│   ├── main.py             # FastAPI Server & static file serving configuration
│   ├── ml_engine.py        # Machine learning pipeline (XGBoost, GARCH, HMM)
│   ├── optimizer.py        # Optimization engine (maximum Sharpe & minimum volatility)
│   ├── tests/              # Offline tests for the engine and the API
│   └── requirements.txt    # Locked Python dependencies
├── frontend/
│   ├── src/
│   │   ├── components/     # Interactive dashboard components
│   │   ├── App.jsx         # Dashboard core logic and UI structure
│   │   └── main.jsx        # Entry point
│   ├── package.json        # Frontend dependencies
│   └── vite.config.js      # Build & dev proxy configurations
├── site/                   # The website, with a JavaScript port of the optimizer
├── .gitignore              # Production-grade git excludes
├── build.sh                # Render deployment build script
└── render.yaml             # Render Blueprint configuration
```

---

## 💻 Local Setup & Development

### 1. Backend Setup
1. Navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Create and activate a virtual environment:
   ```bash
   python -m venv venv
   # On Windows:
   .\venv\Scripts\activate
   # On macOS/Linux:
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Start the FastAPI development server:
   ```bash
   uvicorn main:app --reload
   ```
   The backend will be running at `http://127.0.0.1:8000`.
5. Run the tests (they need no internet connection):
   ```bash
   pip install pytest
   python -m pytest
   ```

### 2. Frontend Setup
1. Open a new terminal and navigate to the frontend directory:
   ```bash
   cd frontend
   ```
2. Install npm packages:
   ```bash
   npm install
   ```
3. Start the Vite dev server:
   ```bash
   npm run dev
   ```
   The frontend will be running at `http://localhost:5173`. Any API calls will be automatically proxied to the backend.

---

## 🌐 Deploying to Production (Render)

QuantCore is fully configured to deploy to Render under a single Web Service. The FastAPI backend serves both the API endpoints and the built frontend static files.

For detailed, step-by-step instructions on deploying, check out the [walkthrough guide](https://render.com/docs/deploy-flask-fastapi-react).
