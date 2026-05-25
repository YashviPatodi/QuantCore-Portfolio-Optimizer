import React from 'react';

const CorrelationHeatmap = ({ tickers, correlationMatrix }) => {
    if (!correlationMatrix || !tickers) return null;

    const getColor = (value) => {
        // Value is between -1 and 1
        // 1 -> bright cyan
        // 0 -> dark blue/black
        // -1 -> bright red
        const val = value ?? 0;
        if (val > 0) {
            const alpha = val;
            return `rgba(0, 210, 255, ${alpha})`;
        } else {
            const alpha = Math.abs(val);
            return `rgba(239, 68, 68, ${alpha})`;
        }
    };

    return (
        <div className="overflow-x-auto pb-4 custom-scrollbar">
            <table className="w-full border-separate border-spacing-1">
                <thead>
                    <tr>
                        <th className="p-3"></th>
                        {tickers.map(t => (
                            <th key={t} className="p-3 text-[10px] font-black tracking-widest text-slate-500 uppercase">{t}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {correlationMatrix.map((row, i) => (
                        <tr key={tickers[i]}>
                            <td className="p-3 text-[11px] font-black tracking-widest text-cyan-400 uppercase">{tickers[i]}</td>
                            {row.map((val, j) => (
                                <td
                                    key={`${i}-${j}`}
                                    className="p-3 text-center text-xs font-mono border border-white/5 transition-all duration-200 hover:scale-110 hover:z-10 cursor-default"
                                    style={{
                                        backgroundColor: getColor(val),
                                        color: Math.abs(val) > 0.6 ? 'white' : 'rgba(255,255,255,0.7)',
                                        fontWeight: Math.abs(val) > 0.5 ? '800' : '400',
                                        boxShadow: Math.abs(val) > 0.8 ? `0 0 10px ${getColor(val)}` : 'none'
                                    }}
                                >
                                    {(val ?? 0).toFixed(2)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
};

export default CorrelationHeatmap;
