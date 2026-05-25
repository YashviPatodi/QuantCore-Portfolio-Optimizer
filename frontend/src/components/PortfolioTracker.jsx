import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
    ChevronLeft, ChevronRight, Wallet, Calendar,
    TrendingUp, TrendingDown, Info, Briefcase,
    ArrowUpRight, ArrowDownRight, DollarSign
} from 'lucide-react';

const ShareInput = ({ ticker, value, onChange }) => {
    const [localValue, setLocalValue] = useState(value || '');

    useEffect(() => {
        setLocalValue(value || '');
    }, [value]);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (Number(localValue) !== value) {
                onChange(Number(localValue));
            }
        }, 300);
        return () => clearTimeout(timer);
    }, [localValue]);

    return (
        <input
            type="number"
            value={localValue}
            placeholder="0"
            onChange={(e) => setLocalValue(e.target.value)}
            style={{
                width: '70px',
                background: 'rgba(0,242,255,0.05)',
                border: '1px solid rgba(0,242,255,0.3)',
                borderRadius: '4px',
                color: '#fff',
                fontSize: '11px',
                fontWeight: 900,
                padding: '4px 8px',
                outline: 'none',
                fontFamily: 'monospace'
            }}
        />
    );
};

const PortfolioTracker = ({ data, onTrack, manualShares, setManualShares }) => {
    const [portfolioItems, setPortfolioItems] = useState([]);
    const [isCalculating, setIsCalculating] = useState(false);
    const [isTracking, setIsTracking] = useState(false);
    const [currency, setCurrency] = useState('INR');

    const [localShares, setLocalShares] = useState(manualShares);
    const [assetDates, setAssetDates] = useState({});

    useEffect(() => {
        setLocalShares(manualShares);
    }, [manualShares]);

    useEffect(() => {
        if (data && data.tickers && data.dates && data.dates.length > 0) {
            const initialDates = {};
            data.tickers.forEach(ticker => {
                initialDates[ticker] = data.dates[0];
            });
            setAssetDates(initialDates);
        }
    }, [data]);

    const handleTrack = () => {
        if (!data || !data.dates) return;

        setIsCalculating(true);
        setTimeout(() => {
            const tickers = data.tickers;
            const dates = data.dates;
            const exchangeRates = data.exchange_rates || [];

            try {
                // Time series for the unified portfolio
                const portfolioSeries = dates.map(() => 0);

                const stocks = tickers.map((ticker) => {
                    const tickerDate = assetDates[ticker] || dates[0];

                    let startIndex = dates.indexOf(tickerDate);
                    if (startIndex === -1) {
                        startIndex = dates.findIndex(d => d >= tickerDate);
                        if (startIndex === -1) startIndex = dates.length - 1;
                    }

                    const rawPrices = data.price_data?.[ticker] || [];
                    const openPrices = data.open_price_data?.[ticker] || [];
                    const adjPrices = data.adj_price_data?.[ticker] || [];

                    let validIdx = startIndex;
                    if (!openPrices[validIdx] || openPrices[validIdx] === 0) {
                        let found = false;
                        for (let offset = 1; offset < 31 && (validIdx + offset) < openPrices.length; offset++) {
                            if (openPrices[validIdx + offset] > 0) {
                                validIdx = validIdx + offset;
                                found = true;
                                break;
                            }
                        }
                        if (!found) {
                            for (let offset = 1; offset < 31 && (validIdx - offset) >= 0; offset++) {
                                if (openPrices[validIdx - offset] > 0) {
                                    validIdx = validIdx - offset;
                                    found = true;
                                    break;
                                }
                            }
                        }
                    }

                    const entryPriceUSD = openPrices[validIdx] || 0;
                    const currentPriceUSD = rawPrices[rawPrices.length - 1] ?? 0;
                    const adjEntry = adjPrices[validIdx] || 1.0;

                    const shares = localShares[ticker] || 0;

                    const finalEntryPriceUSD = entryPriceUSD > 0 ? entryPriceUSD : (currentPriceUSD > 0 ? currentPriceUSD : 1.0);
                    const finalAdjEntry = adjEntry > 0 ? adjEntry : 1.0;

                    const entryFX = exchangeRates[validIdx] || 83.0;
                    const currentFX = exchangeRates[exchangeRates.length - 1] || 83.0;

                    const allocationUSD = shares * finalEntryPriceUSD;

                    // Build contribution to the portfolio series
                    adjPrices.forEach((adjPriceAtT, t) => {
                        if (t >= validIdx) {
                            const plAtT = ((adjPriceAtT / finalAdjEntry) - 1);
                            const valUSDAtT = allocationUSD * (1 + plAtT);
                            // Add to global series (this is in USD)
                            portfolioSeries[t] += valUSDAtT;
                        }
                    });

                    const plPercent = ((adjPrices[adjPrices.length - 1] / finalAdjEntry) - 1) * 100;
                    const currentValueUSD = allocationUSD * (1 + plPercent / 100);
                    const plUSD = currentValueUSD - allocationUSD;

                    return {
                        ticker,
                        shares,
                        entryPriceUSD: finalEntryPriceUSD,
                        currentPriceUSD: currentPriceUSD,
                        entryFX,
                        currentFX,
                        allocationUSD,
                        currentValueUSD,
                        plUSD,
                        plPercent,
                        purchaseDate: dates[validIdx] || dates[0]
                    };
                });

                setPortfolioItems(stocks);
                setIsTracking(true);
                setManualShares(localShares);

                // Notify parent of the new tracking data
                if (onTrack) {
                    onTrack({
                        series: portfolioSeries,
                        items: stocks,
                        currency: currency,
                        exchangeRates: exchangeRates
                    });
                }
            } catch (err) {
                console.error("Error calculating tracking:", err);
            } finally {
                setIsCalculating(false);
            }
        }, 800);
    };

    const formatCurrency = (val) => {
        if (currency === 'INR') {
            return new Intl.NumberFormat('en-IN', {
                style: 'currency',
                currency: 'INR',
                maximumFractionDigits: 0
            }).format(val);
        }
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            maximumFractionDigits: 0
        }).format(val);
    };

    const convert = (valUSD, rate = null) => {
        if (currency === 'USD') return valUSD;
        const currentRate = rate || (data.exchange_rates ? data.exchange_rates[data.exchange_rates.length - 1] : 83.0);
        return valUSD * currentRate;
    };

    const totalInvestedUSD = portfolioItems.reduce((acc, item) => acc + item.allocationUSD, 0);
    const totalCurrentValueUSD = portfolioItems.reduce((acc, item) => acc + item.currentValueUSD, 0);
    const netPLUSD = totalCurrentValueUSD - totalInvestedUSD;
    const netPLPercent = totalInvestedUSD > 0 ? (netPLUSD / totalInvestedUSD) * 100 : 0;

    if (!data) return null;

    return (
        <div style={{
            background: 'linear-gradient(135deg, rgba(17,24,39,0.7), rgba(5,7,10,0.9))',
            border: '1px solid rgba(255,255,255,0.07)',
            borderRadius: '12px',
            padding: '28px',
            gridColumn: 'span 2'
        }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{ padding: '8px', borderRadius: '8px', background: 'rgba(0,242,255,0.1)', color: '#00f2ff' }}>
                        <Briefcase size={20} />
                    </div>
                    <h2 style={{ fontSize: '18px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>Performance Tracker</h2>
                </div>

                <div style={{
                    display: 'flex',
                    background: 'rgba(255,255,255,0.05)',
                    padding: '2px',
                    borderRadius: '6px',
                    border: '1px solid rgba(255,255,255,0.1)'
                }}>
                    {['INR', 'USD'].map(curr => (
                        <button
                            key={curr}
                            onClick={() => setCurrency(curr)}
                            style={{
                                padding: '6px 12px',
                                fontSize: '10px',
                                fontWeight: 900,
                                background: currency === curr ? '#00f2ff' : 'transparent',
                                color: currency === curr ? '#000' : '#475569',
                                border: 'none',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                transition: 'all 0.2s'
                            }}
                        >
                            {curr}
                        </button>
                    ))}
                </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '40px' }}>
                {/* Configuration Area */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div style={{ fontSize: '9px', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.2em', color: '#475569', marginBottom: '12px' }}>
                        Configure Holdings
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                        {data.tickers.map(ticker => (
                            <div key={ticker} style={{
                                background: 'rgba(0,0,0,0.3)',
                                padding: '16px',
                                borderRadius: '12px',
                                border: '1px solid rgba(255,255,255,0.05)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '12px'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span style={{ fontSize: '14px', fontWeight: 900, color: '#fff' }}>{ticker}</span>
                                    <ShareInput
                                        ticker={ticker}
                                        value={localShares[ticker]}
                                        onChange={(val) => setLocalShares(prev => ({ ...prev, [ticker]: val }))}
                                    />
                                </div>
                                <input
                                    type="date"
                                    value={assetDates[ticker] || ''}
                                    onChange={(e) => setAssetDates(prev => ({ ...prev, [ticker]: e.target.value }))}
                                    style={{
                                        background: 'rgba(0,0,0,0.2)',
                                        border: '1px solid rgba(255,255,255,0.05)',
                                        borderRadius: '6px',
                                        padding: '8px',
                                        color: '#fff',
                                        fontSize: '11px',
                                        colorScheme: 'dark',
                                        width: '100%'
                                    }}
                                />
                            </div>
                        ))}
                    </div>

                    <button
                        onClick={handleTrack}
                        disabled={isCalculating}
                        style={{
                            width: '100%',
                            padding: '16px',
                            background: isCalculating ? 'rgba(0,242,255,0.1)' : 'linear-gradient(135deg, #00f2ff, #3b82f6)',
                            border: 'none',
                            borderRadius: '8px',
                            color: '#000',
                            fontSize: '12px',
                            fontWeight: 900,
                            letterSpacing: '0.2em',
                            textTransform: 'uppercase',
                            cursor: 'pointer',
                            marginTop: '12px',
                            boxShadow: isCalculating ? 'none' : '0 0 30px rgba(0,242,255,0.3)'
                        }}
                    >
                        {isCalculating ? "Calculating Engine..." : "Sync Portfolio Analytics"}
                    </button>
                </div>

                {/* Tracking Results Area */}
                <div style={{ background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.04)', padding: '24px' }}>
                    <AnimatePresence mode='wait'>
                        {!isTracking ? (
                            <motion.div
                                initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                                style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', color: '#475569' }}
                            >
                                <Info size={32} style={{ marginBottom: '16px', opacity: 0.3 }} />
                                <p style={{ fontSize: '13px', lineHeight: 1.6 }}>Enter your shares and purchase dates,<br />then click Sync to update the dashboard charts.</p>
                            </motion.div>
                        ) : (
                            <motion.div
                                initial={{ opacity: 0, x: 20 }}
                                animate={{ opacity: 1, x: 0 }}
                                style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}
                            >
                                <div style={{
                                    background: 'linear-gradient(145deg, rgba(0,242,255,0.1), rgba(59,130,246,0.1))',
                                    padding: '24px',
                                    borderRadius: '16px',
                                    border: '1px solid rgba(0,242,255,0.2)'
                                }}>
                                    <div style={{ fontSize: '10px', fontWeight: 900, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>Portfolio Outcome</div>
                                    <div style={{ fontSize: '32px', fontWeight: 900, color: '#fff', marginBottom: '20px' }}>
                                        {formatCurrency(convert(totalCurrentValueUSD))}
                                    </div>
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                                        <div>
                                            <div style={{ fontSize: '8px', color: '#475569', fontWeight: 700 }}>INVESTED</div>
                                            <div style={{ fontSize: '14px', fontWeight: 800 }}>{formatCurrency(convert(totalInvestedUSD))}</div>
                                        </div>
                                        <div>
                                            <div style={{ fontSize: '8px', color: '#475569', fontWeight: 700 }}>NET P/L</div>
                                            <div style={{ fontSize: '14px', fontWeight: 800, color: netPLUSD >= 0 ? '#10b981' : '#ef4444' }}>
                                                {netPLPercent >= 0 ? '+' : ''}{netPLPercent.toFixed(2)}%
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                    {portfolioItems.map(item => (
                                        <div key={item.ticker} style={{
                                            background: 'rgba(255,255,255,0.03)',
                                            padding: '12px 16px',
                                            borderRadius: '8px',
                                            border: '1px solid rgba(255,255,255,0.05)',
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            alignItems: 'center'
                                        }}>
                                            <div>
                                                <div style={{ fontWeight: 800, fontSize: '14px' }}>{item.ticker} <span style={{ opacity: 0.5, fontSize: '11px', fontWeight: 500 }}>× {item.shares}</span></div>
                                                <div style={{ fontSize: '9px', color: '#475569', marginTop: '2px' }}>Bought on {item.purchaseDate} @ {currency === 'INR' ? formatCurrency(item.entryPriceUSD * item.entryFX) : formatCurrency(item.entryPriceUSD)}/share</div>
                                            </div>
                                            <div style={{ textAlign: 'right' }}>
                                                <div style={{ color: item.plUSD >= 0 ? '#10b981' : '#ef4444', fontWeight: 900, fontSize: '14px' }}>
                                                    {item.plUSD >= 0 ? '+' : ''}{formatCurrency(convert(item.plUSD))}
                                                </div>
                                                <div style={{ fontSize: '9px', color: '#475569', fontWeight: 700 }}>
                                                    {item.plPercent >= 0 ? '+' : ''}{item.plPercent.toFixed(1)}%
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>
            </div>
        </div>
    );
};

export default PortfolioTracker;
