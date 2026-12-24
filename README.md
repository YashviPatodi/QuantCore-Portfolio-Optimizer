# 📈 QuantCore Portfolio Intelligence

QuantCore is an advanced, production-grade financial portfolio optimization engine that combines traditional **Modern Portfolio Theory (MPT)** with state-of-the-art **Machine Learning** and **Econometric models**. 

It uses a multi-layered predictive architecture to forecast asset returns, evaluate market regimes, and project volatility, delivering optimal asset allocations under changing market conditions.

**[Try it in your browser](https://yashvipatodi.github.io/QuantCore-Portfolio-Optimizer/)**: rerun the
optimizer month by month on nine years of prices it had not seen, and compare what it promised with
what it delivered. The site is in `site/` and runs a JavaScript port of the optimizer, tested against
this one.

---

## 🚀 Key Features

*   **Multi-Model Predictive Engine**:
    *   **XGBoost**: Predicts forward-looking asset returns using historical price metrics, technical indicators, and statistical features.
    *   **Hidden Markov Models (HMM)**: Detects underlying market regimes (e.g., bull vs. bear, high vs. low volatility) to dynamically adjust optimizer constraints.
    *   **GARCH (Generalized Autoregressive Conditional Heteroskedasticity)**: Models time-varying volatility clustering for robust downside risk assessment.
*   **Modern Portfolio Optimization**:
    *   **Maximum Sharpe Ratio (Mean-Variance Optimization)**: Maximizes risk-adjusted returns using projected covariance and ML return forecasts.
    *   **Risk Parity (Equal Risk Contribution)**: Distributes risk equally across assets, eliminating concentration risk.
*   **Stunning Interactive Dashboard**:
    *   Dynamic asset allocation charts (Pie & Bar charts).
    *   Interactive covariance and correlation heatmaps.
    *   Interactive regime detection visualization.
    *   Granular model diagnostics (XGBoost confidence scores, GARCH volatility forecasts, HMM state transition probabilities).
*   **Production Ready**: Serve-ready Single Page Application (SPA) where the FastAPI backend serves the React production bundle, optimized for 1-click deployment on platforms like Render.

---

## 🛠️ Tech Stack

### Frontend
*   **React (Vite)** — Fast, lightweight interactive client
*   **Victory** — Responsive, highly customizable financial charting
*   **Lucide React** — Beautiful modern iconography

### Backend
*   **FastAPI** — High-performance Python web framework
*   **yFinance** — Real-time market data ingestion
*   **scikit-learn** & **SciPy** — Optimization solvers and standard ML models
*   **XGBoost** — Advanced gradient boosted decision trees for returns forecasting
*   **hmmlearn** — Hidden Markov Models for market regime classification
*   **arch** — GARCH model implementation for statistical volatility forecasting

---

## 📦 Project Directory Structure

```text
├── backend/
│   ├── main.py             # FastAPI Server & static file serving configuration
│   ├── ml_engine.py        # Machine learning pipeline (XGBoost, GARCH, HMM)
│   ├── optimizer.py        # Optimization engine (Mean-Variance & Risk Parity)
│   └── requirements.txt    # Locked Python dependencies
├── frontend/
│   ├── src/
│   │   ├── components/     # Interactive dashboard components
│   │   ├── App.jsx         # Dashboard core logic and UI structure
│   │   └── main.jsx        # Entry point
│   ├── package.json        # Frontend dependencies
│   └── vite.config.js      # Build & dev proxy configurations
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
