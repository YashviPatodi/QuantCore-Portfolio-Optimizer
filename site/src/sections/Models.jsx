import {useMemo} from 'react';
import {tilt, volBand} from '../engine/signals.js';
import {hold, outcome, walkForward} from '../engine/walk.js';
import {n, num, pct} from '../words.js';
import {Section, Waiting} from './Shared.jsx';

const BINS = [[0, 0.3], [0.3, 0.4], [0.4, 0.5], [0.5, 0.6], [0.6, 0.7], [0.7, 1.01]];
const MOOD = {Bull: 'Bull', Bear: 'Bear', HighVol: 'High volatility'};
const mean = xs => xs.reduce((s, v) => s + v, 0) / xs.length;

export default function Models({data, ...loading}) {
  const facts = useMemo(() => {
    if (!data) return null;
    const {months, assets, regimes} = data.models;
    const calls = assets.flat();
    const right = mean(calls.map(([p, next]) => Number((p > 0.5) === (next > 0))));
    const up = mean(calls.map(([, next]) => Number(next > 0)));
    const known = calls.filter(c => c[4] !== null);
    const last = data.growth[0].length - 1;
    const run = walkForward(data.growth, months, {window: 756, cap: 0.4, safe: 0.02, kinds: ['max', 'equal']});
    const tilted = run.max.months.flatMap((m, i) => hold(data.growth, tilt(m.w, assets.map(a => a[i][0]), assets.map(a => a[i][5]), assets.map(a => volBand(a[i][2])), regimes[i]), m.start, months[i + 1] ?? last, 0.02));
    return {count: calls.length, right, up,
      bins: BINS.map(([lo, hi]) => { const inside = calls.filter(([p]) => p >= lo && p < hi); return {lo, hi, count: inside.length, up: mean(inside.map(c => Number(c[1] > 0)))}; }),
      garch: mean(known.map(c => Math.abs(c[2] - c[4]))), recent: mean(known.map(c => Math.abs(c[3] - c[4]))),
      plain: run.max.delivered, tilted: outcome(tilted, 0.02), passed: calls.filter(c => c[5]).length,
      moods: Object.keys(MOOD).map(key => {
        const swings = run.equal.months.filter((_, i) => regimes[i] === key).map(m => outcome(hold(data.growth, m.w, m.start, m.end), 0).vol);
        return {key, count: swings.length, swing: mean(swings)};
      })};
  }, [data]);
  return (
    <Section id="models" tone="wine" title="Do the prediction models help?" lede="Three models sit on top of the optimizer. Each saw only the three years before each month. This section always uses the starting rules: all 12 investments, a 40% limit and a safe 2%.">
      {!facts ? <Waiting what="The data" {...loading} /> : <>
        <div className="model">
          <div>
            <h3>XGBoost: will tomorrow be up?</h3>
            <p className="big">{pct(facts.right)} right</p>
            <p>Always saying “up” would have been right {pct(facts.up)} of the time over the same {n(facts.count)} calls. {facts.right < facts.up ? 'This pattern-finding model did no better than that.' : ''}</p>
            <p className="note">The calls cover {data.models.months.length} days across {data.assets.length} investments that often move together. The engine tests each model on past days first, and only uses it if it beat “always up” there. That happened in {n(facts.passed)} of the {n(facts.count)} cases.</p>
          </div>
          <div className="scroll" tabIndex={0} role="region" aria-label="How often the next day was up, by the model’s stated chance">
            <table className="bins">
              <caption>How often the next day really was up</caption>
              <tbody>
                <tr aria-hidden="true" className="bin-bars"><td />{facts.bins.map(b => <td key={b.lo}><i style={{height: `${b.up * 100}%`}} /></td>)}</tr>
                <tr><th scope="row">Model said</th>{facts.bins.map(b => <td key={b.lo}>{b.lo === 0 ? 'under 30%' : b.hi > 1 ? '70% or more' : `${Math.round(b.lo * 100)} to ${Math.round(b.hi * 100)}%`}</td>)}</tr>
                <tr><th scope="row">It was</th>{facts.bins.map(b => <td key={b.lo}><b>{pct(b.up, 0)}</b></td>)}</tr>
              </tbody>
            </table>
            <p className="note">If the model knew something, the bars would climb from left to right.</p>
          </div>
        </div>
        <div className="model">
          <div>
            <h3>GARCH: how rough will it get?</h3>
            <p className="big">Off by {num(facts.garch, 1)} points</p>
            <p>It models how rough patches cluster, and forecasts the swing over the next 10 days, scaled to a year. Assuming the last 20 days simply repeat misses by {num(facts.recent, 1)}, so this one earns a little.</p>
          </div>
          <div><dl className="errors">
            <div className="ours"><dt>GARCH forecast</dt><dd><i style={{width: `calc((100% - 4em) * ${facts.garch / 12})`}} aria-hidden="true" /><b>{num(facts.garch, 1)}</b></dd></div>
            <div><dt>Last 20 days repeated</dt><dd><i style={{width: `calc((100% - 4em) * ${facts.recent / 12})`}} aria-hidden="true" /><b>{num(facts.recent, 1)}</b></dd></div>
          </dl><p className="note">Average miss, in percentage points. Shorter is better.</p></div>
        </div>
        <div className="model">
          <div>
            <h3>Hidden Markov model: what state is the market in?</h3>
            <p className="big">Spots rough markets</p>
            <p>It sorts the market into three states. The rougher the state it named, the more an equal split swung over the next month. It says little about returns.</p>
            <p className="note">The engine keeps everything invested in a bull market, 95% in high volatility and 90% in a bear market. The rest waits in cash.</p>
          </div>
          <div><dl className="errors">
            {facts.moods.map(m => (
              <div key={m.key} className="ours"><dt>{MOOD[m.key]} <span>{m.count} months</span></dt><dd><i style={{width: `calc((100% - 4em) * ${m.swing / 0.25})`}} aria-hidden="true" /><b>{pct(m.swing, 0)}</b></dd></div>))}
          </dl><p className="note">Average yearly swing in the month after each label.</p></div>
        </div>
        <p className="model-sum">With all three switched on, the best Sharpe mix delivered <b>{num(facts.tilted.sharpe)}</b> instead of <b>{num(facts.plain.sharpe)}</b>, and its worst fall was {pct(facts.tilted.worst, 0)} instead of {pct(facts.plain.worst, 0)}. One small gap, on one set of investments, is not evidence that they work.</p>
      </>}
    </Section>
  );
}
