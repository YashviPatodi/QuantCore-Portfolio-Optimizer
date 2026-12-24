import {useMemo} from 'react';
import {KIND, num, pct} from '../words.js';
import {Section, Waiting} from './Shared.jsx';

const [W, H] = [1000, 360];
const TICKS = [0.5, 1, 2, 3, 5, 10, 20, 50];
const KINDS = ['equal', 'max', 'min'];

export default function Growth({test, ...loading}) {
  const plot = useMemo(() => {
    if (!test) return null;
    const all = KINDS.flatMap(k => test.runs[k].delivered.path);
    const [low, high] = [Math.log(Math.min(0.95, ...all)), Math.log(Math.max(...all) * 1.05)];
    const y = v => H - ((Math.log(v) - low) / (high - low)) * H;
    const last = test.runs.max.days.length;
    const first = test.months[0];
    const line = k => `M0 ${y(1).toFixed(1)}` + test.runs[k].delivered.path.map((v, i) => ((i + 1) % 4 && i + 1 < last ? '' : `L${(((i + 1) / last) * W).toFixed(1)} ${y(v).toFixed(1)}`)).join('');
    const years = [];
    for (let i = 1; i <= last; i += 1) { const now = test.dates[first + i].slice(0, 4); if (now !== test.dates[first + i - 1].slice(0, 4) && i > 30) years.push([now, (i / last) * 100]); }
    return {lines: Object.fromEntries(KINDS.map(k => [k, line(k)])), ends: KINDS.map(k => [k, (y(test.runs[k].delivered.growth) / H) * 100]).sort((a, b) => a[1] - b[1]),
      ticks: TICKS.filter(t => Math.log(t) >= low && Math.log(t) <= high).map(t => [t, (y(t) / H) * 100]), years};
  }, [test]);
  if (plot) for (let i = 1; i < plot.ends.length; i += 1) plot.ends[i][1] = Math.max(plot.ends[i][1], plot.ends[i - 1][1] + 7);
  return (
    <Section id="growth" title="What $1 became" lede="The same test, followed day by day. Each step up the chart is a proportional gain, so equal slopes mean equal growth.">
      {!test ? <Waiting what="The data" {...loading} /> : <>
        <p className="key growth-key" aria-hidden="true">{plot.ends.map(([k]) => <span key={k}><i className={`dash ${k}`} />{KIND[k]} <b>${num(test.runs[k].delivered.growth)}</b></span>)}</p>
        <div className="growth">
          <div className="growth-plot" role="img" aria-label={KINDS.map(k => `${KIND[k]}: $1 became $${num(test.runs[k].delivered.growth)}`).join('. ')}>
            {plot.ticks.map(([t, top]) => <span key={t} className="tick" style={{top: `${top}%`}}><em>${t}</em></span>)}
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">{KINDS.map(k => <path key={k} className={`line ${k}`} d={plot.lines[k]} vectorEffect="non-scaling-stroke" />)}</svg>
            {plot.ends.map(([k, top]) => <span key={k} className={`end ${k}`} style={{top: `${top}%`}}>{KIND[k]} <b>${num(test.runs[k].delivered.growth)}</b></span>)}
          </div>
          <div className="growth-years" aria-hidden="true">{plot.years.map(([y, left]) => <span key={y} style={{left: `${left}%`}}>{y}</span>)}</div>
        </div>
        <div className="scroll" tabIndex={0} role="region" aria-label="Results by goal">
          <table className="plain">
            <thead><tr><th scope="col">Goal</th><th scope="col">Promised</th><th scope="col">Delivered</th><th scope="col">Yearly return</th><th scope="col">Yearly swing</th><th scope="col">Worst fall</th></tr></thead>
            <tbody>{KINDS.map(k => { const r = test.runs[k], d = r.delivered; return (
              <tr key={k}><th scope="row"><i className={`dash ${k}`} />{KIND[k]}</th><td>{num(r.promised)}</td><td><b>{num(d.sharpe)}</b></td><td>{pct(d.ret)}</td><td>{pct(d.vol)}</td><td>{pct(d.worst, 0)}</td></tr>); })}</tbody>
          </table>
        </div>
        <p className="note">Promised and delivered are Sharpe ratios. A promise is the average of what each month’s mix had scored over the years it was picked from. Yearly return is the average daily return scaled to a year, so it won’t compound exactly to the $1 figure. Trading costs and tax are left out.</p>
      </>}
    </Section>
  );
}
