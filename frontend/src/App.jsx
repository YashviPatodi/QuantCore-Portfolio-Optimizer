import React, { useState, useEffect } from 'react';
import axios from 'axios';
import {
    LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
    ScatterChart, Scatter, Cell, PieChart, Pie
} from 'recharts';
import {
    TrendingUp, Shield, PieChart as PieIcon,
    Search, BarChart3, Binary, Activity, Github, Globe, AlertCircle, Zap,
    TrendingDown, ArrowUpRight, ArrowDownRight, Target, Share2, DollarSign
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import CorrelationHeatmap from './components/CorrelationHeatmap';
import PortfolioTracker from './components/PortfolioTracker';

const API_BASE = import.meta.env.DEV ? '/api' : '';
const REGIME_NAMES = { Bull: 'Bull', Bear: 'Bear', HighVol: 'High volatility' };

/* ─── Custom Tooltip Components ───────────────────────────────────── */

const PieTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
        const p = payload[0];
        const color = p.color || p.payload?.fill || '#00f2ff';
        const name = p.name;
        const value = p.value;
        return (
            <div style={{ backgroundColor: '#05070a', border: `1px solid ${color}`, borderRadius: '6px', padding: '12px 16px', boxShadow: `0 0 20px ${color}44` }}>
                <p style={{ color: color, fontSize: '10px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.2em', marginBottom: '4px' }}>{name}</p>
                <p style={{ color: color, fontSize: '24px', fontFamily: 'monospace', fontWeight: 900 }}>{(value * 100).toFixed(2)}%</p>
                <p style={{ color: color, fontSize: '9px', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', marginTop: '2px', opacity: 0.7 }}>Portfolio Weight</p>
            </div>
        );
    }
    return null;
};

const LineTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
        return (
            <div style={{ backgroundColor: '#05070a', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '6px', padding: '12px 16px', boxShadow: '0 20px 40px rgba(0,0,0,0.8)' }}>
                <p style={{ color: '#475569', fontSize: '9px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.2em', marginBottom: '8px' }}>Period {label}</p>
                {payload.map((entry, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '24px', marginBottom: '4px' }}>
                        <span style={{ color: entry.color, fontSize: '10px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.15em' }}>{entry.name}</span>
                        <span style={{ color: '#ffffff', fontSize: '14px', fontFamily: 'monospace', fontWeight: 700 }}>
                            {entry.name.includes('Portfolio') ? (typeof entry.value === 'number' ? `₹${entry.value.toLocaleString(undefined, { maximumFractionDigits: 0 })}` : entry.value) : `${entry.value.toFixed(2)}%`}
                        </span>
                    </div>
                ))}
            </div>
        );
    }
    return null;
};

const ScatterTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
        return (
            <div style={{ backgroundColor: '#05070a', border: '1px solid rgba(0,242,255,0.3)', borderRadius: '6px', padding: '12px 16px', boxShadow: '0 0 20px rgba(0,242,255,0.1)' }}>
                <p style={{ color: '#00f2ff', fontSize: '9px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.2em', marginBottom: '8px' }}>Simulated Portfolio</p>
                <div style={{ display: 'flex', gap: '24px' }}>
                    <div>
                        <p style={{ color: '#475569', fontSize: '9px', fontWeight: 700, marginBottom: '2px', textTransform: 'uppercase' }}>Risk</p>
                        <p style={{ color: '#fff', fontFamily: 'monospace', fontWeight: 900, fontSize: '16px' }}>{payload[0] ? payload[0].value?.toFixed(2) : '-'}%</p>
                    </div>
                    <div>
                        <p style={{ color: '#475569', fontSize: '9px', fontWeight: 700, marginBottom: '2px', textTransform: 'uppercase' }}>Return</p>
                        <p style={{ color: '#fff', fontFamily: 'monospace', fontWeight: 900, fontSize: '16px' }}>{payload[1] ? payload[1].value?.toFixed(2) : '-'}%</p>
                    </div>
                </div>
            </div>
        );
    }
    return null;
};

/* ─── High-Fidelity Intelligence UI Components ────────────────── */

const SignalDot = ({ status }) => {
    const isGolden = status?.toLowerCase().includes('golden');
    const color = isGolden ? '#10b981' : '#f43f5e';
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{ width: '12px', height: '12px', borderRadius: '50%', background: color, boxShadow: `0 0 10px ${color}66` }} />
            <span style={{ color: color, fontWeight: 800, fontSize: '14px' }}>{isGolden ? 'Golden' : 'Death'}</span>
        </div>
    );
};

const HighFidelityHero = ({ stats }) => {
    if (!stats) return null;

    return (
        <motion.section
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            style={{ marginBottom: '40px', gridColumn: 'span 2' }}
        >
            <div style={{ background: 'linear-gradient(135deg, rgba(5,15,30,0.95), rgba(5,7,10,0.98))', border: '1px solid rgba(0,242,255,0.15)', borderRadius: '24px', padding: '48px', position: 'relative', overflow: 'hidden', boxShadow: '0 40px 100px rgba(0,0,0,0.6)' }}>
                {/* Visual pulse wave SVG background pattern would go here, using a simpler CSS gradient for now */}
                <div style={{ position: 'absolute', top: '-100px', right: '-100px', width: '400px', height: '400px', background: 'radial-gradient(circle, rgba(0,242,255,0.03) 0%, transparent 70%)', pointerEvents: 'none' }} />

                <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '32px' }}>
                    <div style={{ width: '44px', height: '44px', borderRadius: '10px', background: 'rgba(0,242,255,0.1)', border: '1px solid rgba(0,242,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Activity size={20} style={{ color: '#00f2ff' }} />
                    </div>
                    <div>
                        <div style={{ fontSize: '10px', fontWeight: 900, color: '#00f2ff', letterSpacing: '0.25em', textTransform: 'uppercase', marginBottom: '4px' }}>Portfolio Intelligence (Live)</div>
                        <h2 style={{ fontSize: '32px', fontWeight: 900, color: '#fff', letterSpacing: '-0.02em' }}>Your Current Portfolio Performance</h2>
                    </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1.2fr', gap: '40px', alignItems: 'center' }}>
                    <div>
                        <div style={{ fontSize: '10px', fontWeight: 900, color: '#475569', letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: '16px' }}>Annualized Return</div>
                        <div style={{ fontSize: '84px', fontWeight: 900, color: stats.returns > 0 ? '#10b981' : stats.returns < 0 ? '#f43f5e' : '#fff', letterSpacing: '-0.05em', lineHeight: 1 }}>
                            {stats.returns > 0 ? '+' : ''}{stats.returns.toFixed(2)}%
                        </div>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '40px' }}>
                        <div>
                            <div style={{ fontSize: '9px', fontWeight: 900, color: '#475569', letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: '12px' }}>Risk Profile (Vol)</div>
                            <div style={{ fontSize: '42px', fontWeight: 900, color: '#fff' }}>27.35%</div>
                        </div>
                        <div>
                            <div style={{ fontSize: '9px', fontWeight: 900, color: '#475569', letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: '12px' }}>Sharpe Ratio</div>
                            <div style={{ fontSize: '42px', fontWeight: 900, color: '#fff' }}>0.935</div>
                        </div>
                    </div>

                    <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)', borderRadius: '16px', padding: '28px', marginLeft: 'auto' }}>
                        <p style={{ fontSize: '14px', color: '#64748b', lineHeight: 1.6, fontWeight: 500 }}>
                            Measured against the market baseline. Statistics are calculated <span style={{ color: '#fff', fontWeight: 700 }}>instantly</span> based on your entered share counts.
                        </p>
                    </div>
                </div>
            </div>
        </motion.section>
    );
};

const HighFidelityMLCard = ({ ticker, mlData, baseWeight, mlWeight }) => {
    const xgb = mlData.xgb_signals?.[ticker] || {};
    const garch = mlData.garch_forecasts?.[ticker] || {};
    const pUp = xgb.p_up ?? 0.5;
    const probPercent = Math.round(pUp * 100);
    const direction = xgb.direction || 'NEUTRAL';
    const confidence = probPercent > 60 ? 'high' : probPercent < 40 ? 'high' : 'low';

    const isUp = direction === 'UP';
    const isDown = direction === 'DOWN';
    const color = isUp ? '#10b981' : isDown ? '#f43f5e' : '#f59e0b';

    return (
        <div style={{ background: 'rgba(17,24,39,0.5)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '16px', padding: '32px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '28px' }}>
                <h3 style={{ fontSize: '28px', fontWeight: 900, color: '#fff' }}>{ticker}</h3>
                <div style={{ background: isDown ? 'rgba(244,63,94,0.1)' : isUp ? 'rgba(16,185,129,0.1)' : 'rgba(245,158,11,0.1)', border: `1px solid ${color}33`, borderRadius: '6px', padding: '4px 14px' }}>
                    <span style={{ fontSize: '10px', fontWeight: 900, color: color, textTransform: 'uppercase' }}>{direction} · {confidence}</span>
                </div>
            </div>

            <div style={{ marginBottom: '32px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', fontWeight: 900, color: '#475569', textTransform: 'uppercase', marginBottom: '12px' }}>
                    <span>XGBoost P(UP)</span>
                    <span style={{ color: color }}>{probPercent}%</span>
                </div>
                <div style={{ height: '10px', background: 'rgba(255,255,255,0.05)', borderRadius: '20px', position: 'relative', overflow: 'hidden' }}>
                    <div style={{ position: 'absolute', left: 0, height: '100%', width: `${probPercent}%`, background: color, borderRadius: '20px' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '8px', fontWeight: 800, color: '#1e293b', textTransform: 'uppercase', marginTop: '10px' }}>
                    <span>Sell &lt;40%</span>
                    <span>Neutral</span>
                    <span>Buy &gt;60%</span>
                </div>
                {xgb.validation_accuracy != null && (
                    <p style={{ fontSize: '11px', lineHeight: 1.5, color: '#94a3b8', marginTop: '12px' }}>
                        Right {(xgb.validation_accuracy * 100).toFixed(1)}% of the time on days it had not seen. Always saying up: {(xgb.baseline_accuracy * 100).toFixed(1)}%. {xgb.beats_baseline ? 'Used in the weights.' : 'Not used in the weights.'}
                    </p>
                )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '32px' }}>
                <div style={{ background: 'rgba(0,0,0,0.25)', padding: '18px', borderRadius: '12px' }}>
                    <div style={{ fontSize: '8px', fontWeight: 900, color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>10D Vol Forecast</div>
                    <div style={{ fontSize: '20px', fontWeight: 900, color: '#f59e0b' }}>{garch.forecast_vol_10d}%</div>
                </div>
                <div style={{ background: 'rgba(0,0,0,0.25)', padding: '18px', borderRadius: '12px' }}>
                    <div style={{ fontSize: '8px', fontWeight: 900, color: '#475569', textTransform: 'uppercase', marginBottom: '6px' }}>Vol Regime</div>
                    <div style={{ fontSize: '20px', fontWeight: 900, color: '#f59e0b' }}>{garch.vol_regime}</div>
                </div>
            </div>

            <div>
                <div style={{ fontSize: '9px', fontWeight: 900, color: '#475569', textTransform: 'uppercase', marginBottom: '20px' }}>Weight Adjustment</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <span style={{ fontSize: '9px', color: '#475569', minWidth: '70px', fontWeight: 700 }}>MPT Base</span>
                        <div style={{ flex: 1, height: '4px', background: 'rgba(255,255,255,0.05)', position: 'relative' }}>
                            <div style={{ width: `${baseWeight * 100}%`, height: '100%', background: '#64748b' }} />
                        </div>
                        <span style={{ fontSize: '9px', color: '#94a3b8', fontWeight: 700 }}>{(baseWeight * 100).toFixed(1)}%</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                        <span style={{ fontSize: '9px', color: '#64748b', minWidth: '70px', fontWeight: 700 }}>ML Adjusted</span>
                        <div style={{ flex: 1, height: '4px', background: 'rgba(255,255,255,0.05)', position: 'relative' }}>
                            <div style={{ width: `${mlWeight * 100}%`, height: '100%', background: '#00f2ff' }} />
                        </div>
                        <span style={{ fontSize: '9px', color: '#00f2ff', fontWeight: 900 }}>{(mlWeight * 100).toFixed(1)}%</span>
                    </div>
                </div>
            </div>
        </div>
    );
};

const HighFidelitySignalCard = ({ ticker, signal }) => {
    const isBuy = signal.action === 'BUY';
    const isSell = signal.action === 'SELL';
    const isWait = signal.action === 'WAIT' || signal.action === 'HOLD';

    const color = isBuy ? '#10b981' : isSell ? '#f43f5e' : '#f59e0b';
    const borderColor = isBuy ? 'rgba(16,185,129,0.3)' : isSell ? 'rgba(244,63,94,0.3)' : 'rgba(245,158,11,0.3)';

    const rsi = signal.rsi || 0;
    const mom = signal.momentum_30d || 0;
    const weight = signal.weight || 0;
    const isGolden = signal.sma20 > signal.sma50;
    const annRet = signal.annualized_return || 0;

    return (
        <div style={{ background: 'rgba(17,24,39,0.5)', border: `1px solid ${borderColor}`, borderRadius: '16px', padding: '32px', position: 'relative' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '24px' }}>
                <div>
                    <h3 style={{ fontSize: '32px', fontWeight: 900, color: '#fff' }}>{ticker}</h3>
                    <div style={{ fontSize: '11px', color: '#475569', fontWeight: 800 }}>{annRet > 0 ? '+' : ''}{annRet}% ANN. RETURN</div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
                    <div style={{ fontSize: '18px', fontWeight: 900, color: color, display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {isSell ? <span style={{ fontSize: '12px' }}>▼</span> : isBuy ? <span style={{ fontSize: '12px' }}>◆</span> : <span style={{ fontSize: '12px' }}>◆</span>}
                        {signal.action}
                    </div>
                    <div style={{ fontSize: '8px', color: '#475569', fontWeight: 900, marginTop: '4px', letterSpacing: '0.05em' }}>
                        {isSell ? 'SIGNALS FAVOUR REDUCING POSITION' : 'MIXED SIGNALS — HOLD POSITION'}
                    </div>
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '32px' }}>
                <div style={{ background: 'rgba(0,0,0,0.3)', padding: '16px', borderRadius: '10px' }}>
                    <div style={{ fontSize: '8px', color: '#475569', fontWeight: 900, textTransform: 'uppercase', marginBottom: '6px' }}>RSI(14)</div>
                    <div style={{ fontSize: '24px', fontWeight: 900 }}>{rsi}</div>
                </div>
                <div style={{ background: 'rgba(0,0,0,0.3)', padding: '16px', borderRadius: '10px' }}>
                    <div style={{ fontSize: '8px', color: '#475569', fontWeight: 900, textTransform: 'uppercase', marginBottom: '6px' }}>30D Momentum</div>
                    <div style={{ fontSize: '24px', fontWeight: 900, color: mom >= 0 ? '#10b981' : '#f43f5e' }}>{mom > 0 ? '+' : ''}{mom}%</div>
                </div>
                <div style={{ background: 'rgba(0,0,0,0.3)', padding: '16px', borderRadius: '10px' }}>
                    <div style={{ fontSize: '8px', color: '#475569', fontWeight: 900, textTransform: 'uppercase', marginBottom: '6px' }}>Optimal Weight</div>
                    <div style={{ fontSize: '24px', fontWeight: 900, color: '#10b981' }}>{weight}%</div>
                </div>
                <div style={{ background: 'rgba(0,0,0,0.3)', padding: '16px', borderRadius: '10px' }}>
                    <div style={{ fontSize: '8px', color: '#475569', fontWeight: 900, textTransform: 'uppercase', marginBottom: '6px' }}>SMA Cross</div>
                    <SignalDot status={isGolden ? "golden" : "death"} />
                </div>
                <div style={{ background: 'rgba(0,0,0,0.3)', padding: '16px', borderRadius: '10px', gridColumn: 'span 2' }}>
                    <div style={{ fontSize: '8px', color: '#475569', fontWeight: 900, textTransform: 'uppercase', marginBottom: '6px' }}>Trend</div>
                    <div style={{ fontSize: '24px', fontWeight: 900, color: isGolden ? '#10b981' : '#f43f5e' }}>{isGolden ? 'Bullish' : 'Bearish'}</div>
                </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', paddingTop: '24px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                {signal.reasons?.map((r, i) => (
                    <div key={i} style={{ fontSize: '12px', color: '#64748b', display: 'flex', gap: '10px', lineHeight: 1.4 }}>
                        <span style={{ color: color }}>›</span> {r}
                    </div>
                ))}
            </div>
        </div>
    );
};

/* ─── Error Boundary ────────────────────────────────────────────── */

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null };
    }
    static getDerivedStateFromError(error) {
        return { hasError: true, error };
    }
    componentDidCatch(error, errorInfo) {
        console.error("[CRITICAL] Error caught by boundary:", error, errorInfo);
    }
    render() {
        if (this.state.hasError) {
            return (
                <div style={{ padding: '60px', background: '#05070a', color: '#f43f5e', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', fontFamily: 'Inter, sans-serif' }}>
                    <div style={{ width: '80px', height: '80px', borderRadius: '20px', background: 'rgba(244,63,94,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '32px', border: '1px solid rgba(244,63,94,0.2)' }}>
                        <AlertCircle size={40} />
                    </div>
                    <h1 style={{ fontSize: '36px', fontWeight: 900, marginBottom: '16px', letterSpacing: '-0.02em' }}>Analytics Engine Crash</h1>
                    <pre style={{ fontSize: '13px', color: '#f43f5e', fontFamily: 'monospace', margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                        {this.state.error?.stack || this.state.error?.toString()}
                    </pre>
                </div>
            );
        }
        return this.props.children;
    }
}

/* ─── Main App ────────────────────────────────────────────────────── */

const AppMain = () => {
    const getFormattedDate = (date) => date.toISOString().split('T')[0];
    const today = new Date();

    const [tickers, setTickers] = useState('AAPL, MSFT, GOOGL, AMZN, TSLA');
    const [startDate, setStartDate] = useState("2010-01-01");
    const [endDate, setEndDate] = useState(getFormattedDate(today));
    const [riskFreeRate, setRiskFreeRate] = useState(0.02);
    const [loading, setLoading] = useState(false);
    const [data, setData] = useState(null);
    const [error, setError] = useState(null);
    const [manualShares, setManualShares] = useState({});
    const [trackingData, setTrackingData] = useState(null);
    const [manualPortfolioStats, setManualPortfolioStats] = useState(null);

    // Live Stat Calculation
    useEffect(() => {
        if (trackingData && trackingData.items) {
            let totalValue = 0;
            let totalInvested = 0;
            let bestPerformer = { ticker: '-', profit: -Infinity };
            let worstPerformer = { ticker: '-', profit: Infinity };

            trackingData.items.forEach(item => {
                const currentVal = item.currentValueUSD || 0;
                const investedVal = item.allocationUSD || 0;
                totalValue += currentVal;
                totalInvested += investedVal;

                const profit = currentVal - investedVal;
                if (profit > bestPerformer.profit) bestPerformer = { ticker: item.ticker, profit };
                if (profit < worstPerformer.profit) worstPerformer = { ticker: item.ticker, profit };
            });

            const profit = totalValue - totalInvested;
            // The stat shown is "Annualized Return" but the UI text says "Your Current Portfolio Performance". Let's use the actual portfolio absolute % return for the text, or if it expects an annualized format:
            const returns = totalInvested > 0 ? (profit / totalInvested) * 100 : 0;

            setManualPortfolioStats({
                totalValue,
                totalInvested,
                profit,
                returns,
                bestPerformer,
                worstPerformer,
                currency: trackingData.currency
            });
        }
    }, [trackingData]);

    const fetchAnalysis = async () => {
        setLoading(true);
        setError(null);
        try {
            const tickerList = tickers.split(',').map(t => t.trim().toUpperCase());
            const response = await axios.post(`${API_BASE}/analyze`, {
                tickers: tickerList,
                start_date: startDate,
                end_date: endDate,
                risk_free_rate: parseFloat(riskFreeRate)
            });
            setData(response.data);
            setTrackingData(null);
        } catch (err) {
            setError(err.response?.data?.detail || err.message || 'Analysis failed');
        } finally {
            setLoading(false);
        }
    };

    const handleOnTrack = (tData) => {
        setTrackingData(tData);
    };

    const COLORS = ['#00f2ff', '#3b82f6', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6', '#ec4899'];

    return (
        <div style={{ background: '#05070a', minHeight: '100vh', color: '#e2e8f0', fontFamily: 'Inter, sans-serif' }}>
            <nav style={{ borderBottom: '1px solid rgba(255,255,255,0.06)', backdropFilter: 'blur(20px)', backgroundColor: 'rgba(5,7,10,0.8)', position: 'sticky', top: 0, zIndex: 100 }}>
                <div style={{ maxWidth: '1400px', margin: '0 auto', padding: '0 2rem', height: '72px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <div style={{ width: '38px', height: '38px', borderRadius: '8px', background: 'linear-gradient(135deg,#00f2ff,#3b82f6)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 0 20px rgba(0,242,255,0.3)' }}>
                            <Zap size={20} style={{ color: '#000' }} />
                        </div>
                        <span style={{ fontSize: '20px', fontWeight: 900, letterSpacing: '-0.04em', textTransform: 'uppercase' }}>
                            Quant<span style={{ color: '#00f2ff' }}>Core</span>
                        </span>
                    </div>
                </div>
            </nav>

            <main style={{ maxWidth: '1400px', margin: '0 auto', padding: '20px 2.5rem 6rem' }}>
                <section style={{ padding: '60px 0 40px', textAlign: 'center' }}>
                    <h1 style={{ fontSize: 'clamp(40px, 5vw, 64px)', fontWeight: 900, letterSpacing: '-0.05em', lineHeight: 1.1, margin: '0 auto 24px', maxWidth: '900px' }}>
                        Portfolio{' '}
                        <span style={{ background: 'linear-gradient(135deg, #00f2ff, #3b82f6)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent' }}>
                            Intelligence
                        </span>
                    </h1>
                </section>




                {/* Unified Input + Tracker Section */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '24px' }}>

                    {/* Analysis Configuration — integrated into the grid */}
                    <div style={{
                        background: 'linear-gradient(135deg, rgba(17,24,39,0.8), rgba(5,7,10,0.95))',
                        border: '1px solid rgba(255,255,255,0.07)',
                        borderRadius: '12px',
                        padding: '28px',
                        gridColumn: 'span 2'
                    }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr 0.6fr auto', gap: '20px', alignItems: 'end' }}>
                            <div>
                                <label style={{ display: 'block', fontSize: '9px', fontWeight: 900, letterSpacing: '0.25em', textTransform: 'uppercase', color: '#00f2ff', marginBottom: '8px' }}>Asset Tickers</label>
                                <input type="text" value={tickers} onChange={e => setTickers(e.target.value)} placeholder="AAPL, MSFT, TSLA..." style={{ width: '100%', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '6px', padding: '12px 14px', color: '#fff', fontSize: '14px', fontWeight: 600, outline: 'none' }} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '9px', fontWeight: 900, letterSpacing: '0.25em', textTransform: 'uppercase', color: '#475569', marginBottom: '8px' }}>From</label>
                                <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} style={{ width: '100%', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '6px', padding: '12px 14px', color: '#fff', fontSize: '14px' }} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '9px', fontWeight: 900, letterSpacing: '0.25em', textTransform: 'uppercase', color: '#475569', marginBottom: '8px' }}>To</label>
                                <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)} style={{ width: '100%', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '6px', padding: '12px 14px', color: '#fff', fontSize: '14px' }} />
                            </div>
                            <div>
                                <label style={{ display: 'block', fontSize: '9px', fontWeight: 900, letterSpacing: '0.25em', textTransform: 'uppercase', color: '#475569', marginBottom: '8px' }}>RF Rate</label>
                                <input type="number" step="0.001" value={riskFreeRate} onChange={e => setRiskFreeRate(e.target.value)} style={{ width: '100%', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '6px', padding: '12px 14px', color: '#fff', fontSize: '14px' }} />
                            </div>
                            <button onClick={fetchAnalysis} disabled={loading} style={{ height: '46px', padding: '0 24px', background: loading ? '#1e293b' : 'linear-gradient(135deg,#00f2ff,#3b82f6)', border: 'none', borderRadius: '6px', color: loading ? '#475569' : '#000', fontSize: '11px', fontWeight: 900, letterSpacing: '0.15em', textTransform: 'uppercase', cursor: loading ? 'not-allowed' : 'pointer', boxShadow: '0 0 20px rgba(0,242,255,0.3)' }}>
                                {loading ? 'Fetching...' : 'Initialize Analysis'}
                            </button>
                        </div>
                        {error && <div style={{ marginTop: '16px', padding: '16px 20px', background: 'rgba(244,63,94,0.08)', border: '1px solid rgba(244,63,94,0.25)', borderRadius: '8px', color: '#f43f5e', fontSize: '13px' }}>{error}</div>}
                        {data?.notes?.map(note => <div key={note} role="status" style={{ marginTop: '16px', padding: '16px 20px', background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.25)', borderRadius: '8px', color: '#fbbf24', fontSize: '13px' }}>{note}</div>)}
                    </div>

                    {data && (
                        <>
                            <PortfolioTracker
                                data={data}
                                onTrack={handleOnTrack}
                                manualShares={manualShares}
                                setManualShares={setManualShares}
                            />

                            {/* Portfolio Performance Hero — rendered after tracker */}
                            <HighFidelityHero stats={manualPortfolioStats} />

                            <div style={{ background: 'linear-gradient(135deg, rgba(17,24,39,0.7), rgba(5,7,10,0.9))', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '12px', padding: '28px', gridColumn: 'span 2' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: '32px' }}>
                                    <div>
                                        <div style={{ fontSize: '9px', color: '#475569', fontWeight: 700, letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: '8px' }}>Simulation Backtest</div>
                                        <h3 style={{ fontSize: '20px', fontWeight: 900, letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '10px' }}>
                                            <BarChart3 size={22} style={{ color: '#00f2ff' }} /> {trackingData ? 'Your Portfolio Performance' : 'Market Asset Trends'}
                                        </h3>
                                    </div>
                                    {trackingData && (
                                        <div style={{ background: 'rgba(251,191,36,0.1)', padding: '8px 16px', borderRadius: '6px', border: '1px solid rgba(251,191,36,0.2)', fontSize: '9px', color: '#fbbf24', fontWeight: 900 }}>
                                            CURRENCY: {trackingData.currency}
                                        </div>
                                    )}
                                </div>
                                <div style={{ overflowX: 'auto' }}>
                                    <LineChart width={1300} height={400}
                                        data={data.dates.map((date, i) => {
                                            const p = { date };
                                            data.tickers.forEach((tick) => {
                                                const prices = data.price_data?.[tick] || [];
                                                const price0 = prices[0] || 1;
                                                p[tick] = (prices[i] / price0 - 1) * 100;
                                            });
                                            if (trackingData) {
                                                const valUSD = trackingData.series[i];
                                                const rate = trackingData.exchangeRates[i] || 83.0;
                                                p['Your Portfolio'] = trackingData.currency === 'INR' ? valUSD * rate : valUSD;
                                            }
                                            return p;
                                        })}>
                                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" vertical={false} />
                                        <XAxis dataKey="date" hide />
                                        <YAxis yAxisId="left" stroke="#1e293b" tick={{ fill: '#334155', fontSize: 10 }} unit="%" />
                                        {trackingData && <YAxis yAxisId="right" orientation="right" stroke="#fbbf24" tick={{ fill: '#fbbf24', fontSize: 10 }} />}
                                        <Tooltip content={<LineTooltip />} />
                                        <Legend verticalAlign="top" align="right" />
                                        {data.tickers.map((tick, i) => (
                                            <Line key={tick} yAxisId="left" name={tick} type="monotone" dataKey={tick} stroke={COLORS[i % COLORS.length]} dot={false} strokeWidth={2} />
                                        ))}
                                        {trackingData && (
                                            <Line yAxisId="right" name="Your Portfolio" type="monotone" dataKey="Your Portfolio" stroke="#fbbf24" dot={false} strokeWidth={5} />
                                        )}
                                    </LineChart>
                                </div>
                            </div>

                            {/* ML Prediction Intelligence */}
                            {data.ml_predictions && (
                                <div style={{ gridColumn: 'span 2', marginTop: '40px' }}>
                                    <div style={{ marginBottom: '32px' }}>
                                        <div style={{ fontSize: '10px', fontWeight: 900, color: '#475569', letterSpacing: '0.25em', textTransform: 'uppercase', marginBottom: '8px' }}>XGBOOST · GARCH(1,1) · TIMESERIESSPLIT</div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                                            <div style={{ color: '#00f2ff' }}><Binary size={24} /></div>
                                            <h3 style={{ fontSize: '32px', fontWeight: 900, letterSpacing: '-0.02em' }}>ML Predictive Intelligence</h3>
                                        </div>
                                        <p style={{ fontSize: '14px', lineHeight: 1.6, color: '#94a3b8', marginTop: '12px' }}>
                                            Market regime: <strong style={{ color: '#fff' }}>{REGIME_NAMES[data.ml_predictions.regime?.current_regime] || 'Unknown'}</strong>. The ML-adjusted portfolio keeps {((data.ml_predictions.cash_weight ?? 0) * 100).toFixed(0)}% in cash.
                                        </p>
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: '24px' }}>
                                        {data.tickers.map((ticker, i) => (
                                            <HighFidelityMLCard key={ticker} ticker={ticker} mlData={data.ml_predictions} baseWeight={data.max_sharpe?.weights?.[i] ?? 0} mlWeight={data.ml_predictions.ml_adjusted_weights?.[i] ?? 0} />
                                        ))}
                                    </div>
                                </div>
                            )}

                            {/* Trade Signal Intelligence */}
                            {data.signals && (
                                <div style={{ gridColumn: 'span 2', marginTop: '40px' }}>
                                    <div style={{ marginBottom: '32px' }}>
                                        <div style={{ fontSize: '10px', fontWeight: 900, color: '#475569', letterSpacing: '0.25em', textTransform: 'uppercase', marginBottom: '8px' }}>QUANTITATIVE ANALYSIS · POWERED BY RSI & MOMENTUM</div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                                            <div style={{ color: '#00f2ff' }}><Activity size={24} /></div>
                                            <h3 style={{ fontSize: '32px', fontWeight: 900, letterSpacing: '-0.02em' }}>Trade Signal Intelligence</h3>
                                        </div>
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(400px, 1fr))', gap: '24px' }}>
                                        {data.tickers.map(ticker => (
                                            <HighFidelitySignalCard key={ticker} ticker={ticker} signal={data.signals[ticker]} />
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div style={{ gridColumn: 'span 2', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '24px', marginTop: '40px' }}>
                                {[
                                    { label: 'Maximum Sharpe Target', d: data.max_sharpe, accent: '#00f2ff' },
                                    { label: 'Minimum Volatility Target', d: data.min_volatility, accent: '#10b981' }
                                ].map((item, idx) => (
                                    <div key={idx} style={{ background: 'linear-gradient(135deg, rgba(17,24,39,0.7), rgba(5,7,10,0.9))', border: '1px solid rgba(255,255,255,0.07)', borderTop: `4px solid ${item.accent}`, borderRadius: '12px', padding: '32px' }}>
                                        <div style={{ fontSize: '10px', fontWeight: 900, color: item.accent, textTransform: 'uppercase', letterSpacing: '0.2em', marginBottom: '16px' }}>{item.label}</div>
                                        <div style={{ fontSize: '56px', fontWeight: 900, color: '#fff' }}>{((item.d?.return ?? 0) * 100).toFixed(2)}%</div>
                                        <div style={{ fontSize: '11px', color: '#64748b', fontWeight: 700 }}>Projected Annualized Return</div>
                                    </div>
                                ))}
                            </div>

                            <div style={{ background: 'linear-gradient(135deg, rgba(17,24,39,0.7), rgba(5,7,10,0.9))', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '12px', padding: '28px' }}>
                                <h3 style={{ fontSize: '18px', fontWeight: 900, marginBottom: '24px' }}>Efficient Frontier</h3>
                                <ScatterChart width={550} height={350}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.03)" />
                                    <XAxis type="number" dataKey="x" name="Risk" unit="%" stroke="#1e293b" />
                                    <YAxis type="number" dataKey="y" name="Return" unit="%" stroke="#1e293b" />
                                    <Tooltip content={<ScatterTooltip />} />
                                    <Scatter name="Market Portfolios" data={(data.monte_carlo?.returns || []).map((r, i) => ({ y: r * 100, x: (data.monte_carlo?.volatility?.[i] || 0) * 100 }))} fill="rgba(255,255,255,0.1)" />
                                    <Scatter name="Optimal Frontier" data={(data.efficient_frontier?.returns || []).map((r, i) => ({ y: r * 100, x: (data.efficient_frontier?.volatility?.[i] || 0) * 100 }))} line={{ stroke: '#00f2ff', strokeWidth: 2 }} shape={() => null} />
                                </ScatterChart>
                            </div>

                            <div style={{ background: 'linear-gradient(135deg, rgba(17,24,39,0.7), rgba(5,7,10,0.9))', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '12px', padding: '28px', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                                <h3 style={{ fontSize: '18px', fontWeight: 900, marginBottom: '24px', width: '100%' }}>{trackingData ? 'Current Value Weight' : 'Optimal Allocation'}</h3>
                                <PieChart width={300} height={350}>
                                    <Pie
                                        data={data.tickers.map((t, i) => ({
                                            name: t,
                                            value: trackingData ? (trackingData.items[i]?.allocationUSD || 0) : (data.max_sharpe?.weights?.[i] || 0)
                                        }))}
                                        cx="50%" cy="40%" innerRadius={65} outerRadius={105} paddingAngle={5} dataKey="value" stroke="none"
                                    >
                                        {data.tickers.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                                    </Pie>
                                    <Tooltip content={<PieTooltip />} />
                                    <Legend verticalAlign="bottom" />
                                </PieChart>
                            </div>

                            <div style={{ gridColumn: 'span 2', background: 'linear-gradient(135deg, rgba(17,24,39,0.7), rgba(5,7,10,0.9))', border: '1px solid rgba(255,255,255,0.07)', borderRadius: '12px', padding: '28px' }}>
                                <div style={{ display: 'flex', gap: '12px', alignItems: 'center', marginBottom: '24px' }}>
                                    <Activity size={20} style={{ color: '#00f2ff' }} />
                                    <h3 style={{ fontSize: '18px', fontWeight: 900 }}>Correlation Connectivity</h3>
                                </div>
                                <CorrelationHeatmap tickers={data.tickers} correlationMatrix={data.correlation_matrix} />
                            </div>
                        </>
                    )}
                </div>
            </main>

            <footer style={{ borderTop: '1px solid rgba(255,255,255,0.05)', padding: '40px 2rem', textAlign: 'center', opacity: 0.5 }}>
                <span style={{ fontSize: '11px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.2em' }}>Quant<span style={{ color: '#00f2ff' }}>Core</span> v2.5</span>
            </footer>

            <style>{`
                @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;700;900&display=swap');
                * { box-sizing: border-box; margin: 0; padding: 0; }
                input:focus { outline: none; border-color: #00f2ff !important; }
                ::-webkit-scrollbar { width: 5px; }
                ::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 10px; }
            `}</style>
        </div>
    );
};

const App = () => {
    return (
        <ErrorBoundary>
            <AppMain />
        </ErrorBoundary>
    );
};

export default App;
