from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pydantic import BaseModel
from typing import List, Optional
from optimizer import PortfolioOptimizer
import uvicorn
import os

app = FastAPI(title="Quant Portfolio Optimizer API")

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class AnalysisRequest(BaseModel):
    tickers: List[str]
    start_date: str
    end_date: str
    risk_free_rate: float = 0.02
    manual_weights: Optional[List[float]] = None

@app.post("/analyze")
async def analyze_portfolio(request: AnalysisRequest):
    try:
        optimizer = PortfolioOptimizer(
            tickers=request.tickers,
            start_date=request.start_date,
            end_date=request.end_date,
            risk_free_rate=request.risk_free_rate
        )
        
        analysis = optimizer.get_analysis(manual_weights=request.manual_weights)
        
        if analysis is None:
            raise HTTPException(status_code=400, detail="Failed to fetch data or compute analysis. Please check the tickers and date range.")
            
        return analysis
    except Exception as e:
        import traceback
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

# ─── Serve the built frontend in production ─────────────────────────────────
# In production (Render), the frontend is built into ../frontend/dist
# and served as static files. The SPA catch-all ensures client-side routing works.
FRONTEND_DIR = os.path.join(os.path.dirname(__file__), "..", "frontend", "dist")

if os.path.isdir(FRONTEND_DIR):
    # Serve static assets (JS, CSS, images, etc.)
    app.mount("/assets", StaticFiles(directory=os.path.join(FRONTEND_DIR, "assets")), name="static-assets")
    
    # Serve other static files at root level (favicon, vite.svg, etc.)
    @app.get("/{full_path:path}")
    async def serve_frontend(full_path: str):
        """SPA catch-all: serve index.html for any non-API route."""
        file_path = os.path.join(FRONTEND_DIR, full_path)
        if full_path and os.path.isfile(file_path):
            return FileResponse(file_path)
        # Fall back to index.html for client-side routing
        return FileResponse(os.path.join(FRONTEND_DIR, "index.html"))
else:
    # Local development — frontend served by Vite dev server
    @app.get("/")
    async def root():
        return {"status": "online", "message": "Quant Portfolio Optimizer API is running"}

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8000))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
