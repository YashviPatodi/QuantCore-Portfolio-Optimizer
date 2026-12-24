import {useMemo, useState} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {Slider} from '@astryxdesign/core/Slider';
import {corners, curve, portfolio} from '../engine/frontier.js';
import {YEAR, choose, cloud, hold, moments, outcome} from '../engine/walk.js';
import {COLOUR, KIND, NAME, day, month, num, pct} from '../words.js';
import {Section, Waiting} from './Shared.jsx';

const seeded = seed => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const [W, H] = [640, 460];
const step = span => [0.01, 0.02, 0.05, 0.1, 0.2, 0.5].find(s => span / s <= 7) ?? 1;
const range = (a, b) => { const s = step(b - a); const out = []; for (let v = Math.ceil(a / s - 1e-9) * s; v <= b + 1e-9; v += s) out.push(Math.abs(v) < 1e-9 ? 0 : v); return out; };

export default function Month({test, at, setAt, ...loading}) {
  const [parts, setParts] = useState({AAPL: 5, TLT: 5});
  const [mine, setMine] = useState(false);
  const view = useMemo(() => {
    if (!test) return null;
    const start = test.months[at];
    const {mean, cov} = moments(test.growth, start, test.window);
    const points = corners(mean, cov, test.cap);
    const last = test.growth[0].length - 1;
    return {start, mean, cov, line: curve(points, mean, cov, test.safe), dots: cloud(700, mean, cov, test.safe, test.cap, seeded(7)), enough: start + YEAR <= last,
      picks: ['max', 'min', 'equal'].map(k => ({k, ...choose(k, points, mean, cov, test.safe, test.cap)}))};
  }, [test, at]);
  if (!view) return <Section id="month" title="One month up close"><Waiting what="The data" {...loading} /></Section>;

  const total = test.names.reduce((s, a) => s + (parts[a] ?? 0), 0);
  const picks = [...view.picks];
  if (mine && total > 0) picks.push({k: 'mine', ...portfolio(test.names.map(a => (parts[a] ?? 0) / total), view.mean, view.cov, test.safe)});
  const shown = picks.map(p => ({...p, after: view.enough ? outcome(hold(test.growth, p.w, view.start, view.start + YEAR), test.safe) : null}));
  const label = {...KIND, mine: 'Your mix'};
  const all = [...view.line, ...view.dots, ...shown, ...shown.flatMap(p => (p.after ? [p.after] : []))];
  const pad = (lo, hi) => [lo - (hi - lo) * 0.06, hi + (hi - lo) * 0.1];
  const [x0, x1] = pad(Math.min(...all.map(p => p.vol)), Math.max(...all.map(p => p.vol)));
  const [y0, y1] = pad(Math.min(0, ...all.map(p => p.ret)), Math.max(...all.map(p => p.ret)));
  const x = v => ((v - x0) / (x1 - x0)) * W;
  const y = v => H - ((v - y0) / (y1 - y0)) * H;
  const best = shown[0];
  return (
    <Section id="month" title="One month up close" lede="Every mix is a dot: how much it swung against how much it earned. The curve is the best available within the limit on each holding. Rings show where the same mixes landed over the following year, once a year has passed.">
      <div className="month-pick">
        <Slider label="Month" min={0} max={test.months.length - 1} value={at} onChange={setAt} valueDisplay="none" formatValue={v => month(test.dates[test.months[v]])} />
        <p role="status"><b>{day(test.dates[view.start])}.</b> {best.after
          ? <>The best Sharpe mix had averaged {pct(best.ret)} a year. Over the next year it made {pct(best.after.growth - 1)}.</>
          : <>The best Sharpe mix had averaged {pct(best.ret)} a year. A full year has not passed yet, so there is no result to show.</>}</p>
      </div>
      <div className="month-grid">
        <figure>
          <div className="map">
            <svg viewBox={`-70 -34 ${W + 86} ${H + 104}`} role="img" aria-label={shown.map(p => `${label[p.k]}: past return ${pct(p.ret)}, swing ${pct(p.vol)}${p.after ? `; next year return ${pct(p.after.ret)}, swing ${pct(p.after.vol)}` : ''}`).join('. ')}>
              {range(y0, y1).map(v => <g key={v}><line className={v === 0 ? 'zero' : 'grid'} x1="0" x2={W} y1={y(v)} y2={y(v)} /><text x="-8" y={y(v) + 5} textAnchor="end">{pct(v, 0)}</text></g>)}
              {range(x0, x1).map(v => <text key={v} x={x(v)} y={H + 28} textAnchor="middle">{pct(v, 0)}</text>)}
              <text className="axis-name" x={W} y={H + 60} textAnchor="end">Yearly swing</text>
              <text className="axis-name" x="-62" y="-12">Yearly return</text>
              {view.dots.map((p, i) => <circle key={i} className="dot" cx={x(p.vol)} cy={y(p.ret)} r="2.6" />)}
              <path className="curve" d={view.line.map((p, i) => `${i ? 'L' : 'M'}${x(p.vol).toFixed(1)} ${y(p.ret).toFixed(1)}`).join('')} />
              {shown.map(p => p.after && <line key={p.k} className={`fall ${p.k}`} x1={x(p.vol)} y1={y(p.ret)} x2={x(p.after.vol)} y2={y(p.after.ret)} />)}
              {shown.map(p => <g key={p.k} className={`mark ${p.k}`}><circle cx={x(p.vol)} cy={y(p.ret)} r="9" />{p.after && <circle className="ring" cx={x(p.after.vol)} cy={y(p.after.ret)} r="8" />}</g>)}
            </svg>
          </div>
          <figcaption className="key">{shown.map(p => <span key={p.k}><i className={`blob ${p.k}`} />{label[p.k]}</span>)}{view.enough && <span><i className="blob ring" />a year later</span>}<span><i className="blob dots" />random mixes</span></figcaption>
          <p className="note">The chart scales average daily returns to a year, so a ring can sit a little away from the compounded result.</p>
        </figure>
        <div>
          <div className="scroll" tabIndex={0} role="region" aria-label="Weights and results of each mix">
            <table className="plain mixes">
              <thead><tr><th scope="col">Investment</th>{shown.map(p => <th key={p.k} scope="col">{label[p.k]}</th>)}</tr></thead>
              <tbody>
                {test.names.map((a, i) => (
                  <tr key={a}><th scope="row"><i className="swatch" style={{background: COLOUR[a]}} />{NAME[a]}</th>
                    {shown.map(p => <td key={p.k}>{p.w[i] < 0.0005 ? <span className="none">0%</span> : pct(p.w[i], p.k === 'equal' && 100 % test.names.length ? 1 : 0)}</td>)}</tr>))}
                <tr className="rule"><th scope="row">Past Sharpe</th>{shown.map(p => <td key={p.k}>{num(p.sharpe)}</td>)}</tr>
                <tr><th scope="row">Next year’s Sharpe</th>{shown.map(p => <td key={p.k}><b>{p.after ? num(p.after.sharpe) : '–'}</b></td>)}</tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div className="own">
        <Button label={mine ? 'Remove your mix' : 'Try your own mix'} onClick={() => setMine(!mine)} />
        {mine && <>
          <p role="status">{total > 0 ? 'Set how many parts of each to hold. Your mix is the blue dot, and it may go over the limit.' : 'Give at least one investment some parts to see your mix.'}</p>
          <div className="own-parts">{test.names.map(a => (
            <Slider key={a} label={NAME[a]} min={0} max={10} value={parts[a] ?? 0} valueDisplay="text" formatValue={v => (total > 0 ? pct(v / total, 0) : '0%')} onChange={v => setParts(o => ({...o, [a]: v}))} />))}</div>
        </>}
      </div>
    </Section>
  );
}
