import {useMemo} from 'react';
import {Slider} from '@astryxdesign/core/Slider';
import {signal} from '../engine/signals.js';
import {COLOUR, NAME, change, day, month, n, pct} from '../words.js';
import {Section, Waiting} from './Shared.jsx';

const AHEAD = 21;
const WORD = {BUY: 'Buy', WAIT: 'Wait', SELL: 'Sell'};
const points = v => (v > 0 ? `+${v}` : `${v}`.replace('-', '−'));

export default function Signals({test, at, setAt, ...loading}) {
  const table = useMemo(() => {
    if (!test) return null;
    const record = {BUY: [], WAIT: [], SELL: []};
    const rows = test.runs.max.months.map(m => test.growth.map((g, i) => {
      const s = signal(g.slice(m.start - 60, m.start + 1), m.w[i]);
      const next = m.start + AHEAD < g.length ? g[m.start + AHEAD] / g[m.start] - 1 : null;
      if (next !== null) record[s.action].push(next);
      return {...s, next};
    }));
    return {rows, record: Object.entries(record).map(([k, v]) => ({k, count: v.length, mean: v.reduce((a, b) => a + b, 0) / v.length}))};
  }, [test]);
  if (!table) return <Section id="signals" title="Buy, wait or sell?"><Waiting what="The data" {...loading} /></Section>;
  const rows = table.rows[at];
  const top = Math.max(...table.record.map(r => Math.abs(r.mean || 0)));
  const [buy, , sell] = table.record;
  return (
    <Section id="signals" tone="blush" title="Buy, wait or sell?" lede="Each investment gets points for four things: whether it looks oversold or overbought, its trend, its last 30 trading days, and its weight in the best Sharpe mix. Three or more means buy. Minus two or less means sell.">
      <div className="record">
        <div>
          <h3>Did the advice work?</h3>
          <p>{!buy.count || !sell.count ? 'With these rules there are too few buy or sell calls to compare.'
            : change(buy.mean) === change(sell.mean) ? 'No. With these rules, buys and sells were followed by about the same average month.'
            : buy.mean > sell.mean ? 'Not reliably. With these rules the month after a buy averaged more than the month after a sell, but the order depends on the rules you pick. A gap this size can be chance.'
              : 'Not reliably. With these rules the month after a sell averaged more than the month after a buy, but the order depends on the rules you pick. A gap this size can be chance.'}</p>
        </div>
        <dl>{table.record.map(r => (
          <div key={r.k}><dt>{WORD[r.k]} <span>{n(r.count)} calls</span></dt><dd><i className={r.mean < 0 ? 'loss' : ''} style={{width: r.count ? `calc((100% - 5em) * ${Math.abs(r.mean) / top})` : 0}} aria-hidden="true" /><b>{r.count ? change(r.mean) : '–'}</b></dd></div>))}
        </dl>
      </div>
      <div className="month-pick">
        <Slider label="Month" min={0} max={test.months.length - 1} value={at} onChange={setAt} valueDisplay="none" formatValue={v => month(test.dates[test.months[v]])} />
        <p role="status"><b>{day(test.dates[test.months[at]])}.</b> {rows.filter(r => r.action === 'BUY').length} to buy, {rows.filter(r => r.action === 'WAIT').length} to wait on, {rows.filter(r => r.action === 'SELL').length} to sell.</p>
      </div>
      <div className="scroll" tabIndex={0} role="region" aria-label="Signals for each investment">
        <table className="plain signals">
          <thead><tr><th scope="col">Investment</th><th scope="col">Advice</th><th scope="col">Total</th><th scope="col">RSI</th><th scope="col">Trend</th><th scope="col">Last 30 days</th><th scope="col">Weight</th><th scope="col">Next month</th></tr></thead>
          <tbody>{rows.map((r, i) => { const a = test.names[i]; return (
            <tr key={a}><th scope="row"><i className="swatch" style={{background: COLOUR[a]}} />{NAME[a]}</th>
              <td><span className={`advice ${r.action}`}>{WORD[r.action]}</span></td><td><b>{points(r.score)}</b></td>
              <td>{r.rsi.toFixed(0)} <em>{points(r.parts.rsi)}</em></td><td>{r.parts.trend > 0 ? 'Up' : 'Down'} <em>{points(r.parts.trend)}</em></td>
              <td>{change(r.momentum)} <em>{points(r.parts.momentum)}</em></td><td>{pct(r.weight, 0)} <em>{points(r.parts.weight)}</em></td>
              <td>{r.next === null ? 'Not yet known' : change(r.next)}</td></tr>); })}</tbody>
        </table>
      </div>
      <p className="note">RSI runs from 0 to 100. Below 35 counts as oversold and above 65 as overbought. “Next month” is the following {AHEAD} trading days.</p>
    </Section>
  );
}
