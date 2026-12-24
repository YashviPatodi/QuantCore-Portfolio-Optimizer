import {useMemo, useRef} from 'react';
import {Button} from '@astryxdesign/core/Button';
import {SegmentedControl, SegmentedControlItem} from '@astryxdesign/core/SegmentedControl';
import {Slider} from '@astryxdesign/core/Slider';
import {COLOUR, KIND, NAME, change, month, num, pct} from '../words.js';
import {START} from '../App.jsx';
import {Waiting} from './Shared.jsx';

function Cloth({test, run, at, setAt}) {
  const count = run.months.length;
  const threads = useMemo(() => {
    const top = Array(count).fill(0);
    return test.names.map((name, i) => {
      let d = '';
      run.months.forEach((m, x) => {
        const h = m.w[i] * 100;
        if (h > 0.05) d += `M${x + 0.06} ${top[x].toFixed(2)}h.88v${h.toFixed(2)}h-.88z`;
        top[x] += h;
      });
      return {name, d};
    });
  }, [test, run, count]);
  const from = useRef([0, 0]);
  // A finger may only be scrolling past, so touch needs a tap or a sideways drag.
  const choose = event => {
    if (event.type === 'pointerdown') { from.current = [event.clientX, event.clientY]; if (event.button || event.pointerType === 'touch') return; }
    if (event.type === 'pointermove') {
      if (!(event.buttons & 1)) return;
      const [dx, dy] = [event.clientX - from.current[0], event.clientY - from.current[1]].map(Math.abs);
      if (event.pointerType === 'touch' && (dx < 8 || dx < dy)) return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.min(count - 1, Math.max(0, Math.floor(((event.clientX - box.left) / box.width) * count))));
  };
  const years = run.months.flatMap((m, x) => { const y = test.dates[m.start].slice(0, 4); return x && test.dates[run.months[x - 1].start].slice(0, 4) !== y ? [[y, x]] : []; });
  return (
    <div className="cloth">
      <div className="cloth-body" onPointerDown={choose} onPointerMove={choose} onClick={choose}>
        <svg viewBox={`0 0 ${count} 100`} preserveAspectRatio="none" role="img" aria-label={`Portfolio weights for ${count} months. Use the month slider below to read any one of them.`}>
          {threads.map(t => <path key={t.name} d={t.d} fill={COLOUR[t.name]} />)}
        </svg>
        <span className="cloth-at" style={{left: `${(at / count) * 100}%`, width: `${100 / count}%`}} />
      </div>
      <div className="cloth-years" aria-hidden="true">{years.map(([y, x]) => <span key={y} style={{left: `${(x / count) * 100}%`}}>{y}</span>)}</div>
    </div>
  );
}

const LEDE = {
  max: 'This optimizer looks for the mix with the best past return for its risk, with a limit on any one holding.',
  min: 'With this goal the optimizer looks for the mix that swung least in the past, with a limit on any one holding.',
  equal: 'This is the simple rival: the same money in every investment, evened out each month.',
};

export default function Loom({test, rules, setRules, all, at, setAt, ...loading}) {
  const set = patch => setRules(r => ({...r, ...patch}));
  const run = test?.runs[rules.kind];
  const m = run?.months[at];
  const least = test ? Math.ceil(100 / test.names.length) : 10;
  const flip = a => set({off: rules.off.includes(a) ? rules.off.filter(x => x !== a) : [...rules.off, a]});
  const equal = test?.runs.equal.delivered.sharpe;
  return (
    <section id="test" className="hero" aria-labelledby="test-title">
      <div className="wrap hero-top">
        <div>
          <h1 id="test-title">Perfect on paper</h1>
          <p className="hero-lede">
            {LEDE[rules.kind]} It chooses again every month from January 2018 to November 2026, using only prices
            already seen, then lives with that mix for the month that follows.
          </p>
        </div>
        {run && (
          <div className="score">
            <dl>
              <div><dt>Promised</dt><dd>{num(run.promised)}</dd></div>
              <div><dt>Delivered</dt><dd>{num(run.delivered.sharpe)}</dd></div>
            </dl>
            <p>Sharpe ratio: yearly return above a safe {pct(rules.safe, 0)}, divided by how much it swings. Higher is better.</p>
          </div>
        )}
      </div>
      {!run ? <div className="wrap"><Waiting what="The data" {...loading} /></div> : <>
        <p className="wrap verdict" role="status">
          {rules.kind === 'equal' ? <>Splitting the money equally needs no model. It delivered <b>{num(equal)}</b>, against <b>{num(test.runs.max.delivered.sharpe)}</b> for the optimizer’s best Sharpe mix.</>
            : num(run.delivered.sharpe) === num(equal) ? <>That matches an equal split, which also delivered <b>{num(equal)}</b>.</>
            : run.delivered.sharpe < equal ? <>Splitting the money equally, with no model at all, delivered <b>{num(equal)}</b>.</>
              : <>With these rules it beat an equal split, which delivered <b>{num(equal)}</b>.</>}
        </p>
        <Cloth test={test} run={run} at={at} setAt={setAt} />
        <div className="wrap">
          <div className="reading">
            <Slider label="Month" min={0} max={run.months.length - 1} value={at} onChange={setAt} valueDisplay="none" formatValue={v => month(test.dates[test.months[v]])} />
            <div className="reading-text">
              <p><b>End of {month(test.dates[m.start])}.</b> The record behind this mix: {pct(m.promised.ret)} a year. The month that followed: <b>{change(m.got)}</b>.</p>
              <ul className="holdings">{test.names.map((name, i) => [name, m.w[i]]).filter(([, w]) => w >= 0.005).sort((a, b) => b[1] - a[1]).map(([name, w]) => (
                <li key={name}><i style={{background: COLOUR[name]}} />{NAME[name]} <b>{pct(w, 0)}</b></li>))}</ul>
            </div>
          </div>

          <form className="rules" aria-label="Rules for the test" onSubmit={e => e.preventDefault()}>
            <div><span className="label" aria-hidden="true">Goal</span>
              <SegmentedControl label="Goal" value={rules.kind} onChange={kind => set({kind})}>
                {Object.entries(KIND).map(([k, label]) => <SegmentedControlItem key={k} value={k} label={label} />)}
              </SegmentedControl></div>
            <div><span className="label" aria-hidden="true">Years it looks back</span>
              <SegmentedControl label="Years it looks back" value={String(rules.years)} onChange={y => set({years: Number(y)})}>
                {['1', '2', '3'].map(y => <SegmentedControlItem key={y} value={y} label={y} />)}
              </SegmentedControl></div>
            <Slider label="Most in one holding" min={least} max={100} value={Math.max(least, Math.round(rules.cap * 100))} valueDisplay="text" formatValue={v => `${v}%`} onChange={v => set({cap: v / 100})} />
            <Slider label="Safe return" min={0} max={6} value={rules.safe * 100} valueDisplay="text" formatValue={v => `${v}%`} onChange={v => set({safe: v / 100})} />
            <div className="yarns" role="group" aria-label="Investments in the test">
              {all.map(a => {
                const on = !rules.off.includes(a);
                return <button key={a} type="button" aria-pressed={on} disabled={on && all.length - rules.off.length <= 3} onClick={() => flip(a)}><i style={{background: COLOUR[a]}} />{NAME[a]}</button>;
              })}
            </div>
            <div className="rules-note"><p>{all.length - rules.off.length <= 3 ? 'Three is the fewest it can spread money across.' : 'Tap an investment to leave it out. The whole test reruns.'}</p>
              <Button label="Reset rules" variant="ghost" size="sm" onClick={() => setRules(START)} /></div>
          </form>
        </div>
      </>}
    </section>
  );
}
