import {readFileSync} from 'node:fs';
import {expect, test} from 'vitest';
import {corners, dot, maxSharpe, minVolatility, times} from '../src/engine/frontier.js';
import {cloud, moments, walkForward} from '../src/engine/walk.js';
import {signal, tilt} from '../src/engine/signals.js';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url)));
const {assets, growth, dates} = read('../public/data/prices.json');
const models = read('../public/data/signals.json');
const parity = read('./fixtures/parity.json');
const pick = names => names.map(a => growth[assets.indexOf(a)]);

test('best and calmest portfolios match optimizer.py on 60 random set-ups', () => {
  for (const c of parity.cases) {
    const {mean, cov} = moments(pick(c.assets), c.i, c.window);
    const points = corners(mean, cov, 0.4);
    for (const [got, want, stats] of [[maxSharpe(points, mean, cov, c.rf, 0.4), c.max, c.maxStats], [minVolatility(points, mean, cov, c.rf), c.min, c.minStats]]) {
      expect(got.w.reduce((s, v) => s + v, 0)).toBeCloseTo(1, 8);
      expect(Math.max(...got.w)).toBeLessThanOrEqual(0.4 + 1e-8);
      expect(Math.min(...got.w)).toBeGreaterThanOrEqual(0);
      const k = want === c.max ? 'sharpe' : 'vol';
      // The exact answer may beat the numerical one by a hair, and must never lose to it.
      const [mine, theirs] = k === 'sharpe' ? [got.sharpe, stats[2]] : [-got.vol, -stats[1]];
      expect(mine).toBeGreaterThan(theirs - 1e-7);
      expect(mine).toBeLessThan(theirs + 1e-3);
      got.w.forEach((w, i) => expect(Math.abs(w - want[i])).toBeLessThan(0.02));
    }
  }
});

test('every frontier corner is optimal for any cap, with nothing to gain from a swap', () => {
  for (const cap of [0.1, 0.15, 0.25, 0.4, 0.5, 1]) {
    const {mean, cov} = moments(growth, models.months[50], 504);
    const points = corners(mean, cov, cap);
    expect(points.length).toBeGreaterThan(3);
    points.reduce((above, w) => {
      expect(dot(w, mean)).toBeLessThanOrEqual(dot(above, mean) + 1e-9);
      expect(dot(w, times(cov, w))).toBeLessThanOrEqual(dot(above, times(cov, above)) + 1e-9);
      return w;
    });
    const w = points.at(-1), slope = times(cov, w);
    const canGive = slope.filter((_, i) => w[i] > 1e-6), canTake = slope.filter((_, i) => w[i] < cap - 1e-6);
    expect(Math.max(...canGive) - Math.min(...canTake)).toBeLessThan(1e-6);
  }
});

test('best Sharpe is still best when every mix trails the safe return', () => {
  const g = pick(['AMZN', 'DIS', 'TLT']), at = dates.indexOf('2022-12-30');
  const {mean, cov} = moments(g, at, 252);
  const got = maxSharpe(corners(mean, cov, 0.4), mean, cov, 0.06, 0.4);
  got.w.forEach((w, i) => expect(w).toBeCloseTo([0.4, 0.4, 0.2][i], 6)); // what optimizer.py returns
  let seed = 5;
  const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
  let checked = 0;
  for (const month of models.months) for (const cap of [0.1, 0.25, 0.4, 1]) {
    const m = moments(growth, month, 252);
    const best = maxSharpe(corners(m.mean, m.cov, cap), m.mean, m.cov, 0.3, cap);
    const mixes = cloud(60, m.mean, m.cov, 0.3, cap, random);
    expect(Math.max(...mixes.flatMap(p => p.w))).toBeLessThanOrEqual(cap + 1e-9);
    expect(Math.max(...mixes.map(p => p.sharpe))).toBeLessThanOrEqual(best.sharpe + 1e-9);
    checked += best.sharpe < 0;
  }
  expect(checked).toBeGreaterThan(20);
});

test('the figure quoted without big tech is right', () => {
  const g = pick(assets.filter(a => !['AAPL', 'MSFT', 'GOOGL', 'AMZN', 'TSLA'].includes(a)));
  const runs = walkForward(g, models.months, {window: 756, cap: 0.4, safe: 0.02});
  expect(runs.equal.delivered.sharpe.toFixed(2)).toBe('0.70');
  expect(runs.min.delivered.sharpe.toFixed(2)).toBe('0.69');
});

test('the month-by-month test matches Python for all three strategies', () => {
  const runs = walkForward(growth, models.months, {window: 756, cap: 0.4, safe: 0.02});
  for (const [kind, want] of Object.entries(parity.walk)) {
    expect(runs[kind].days).toHaveLength(want.days);
    // Python's search stops a hair early on some months, so the averages differ in the third decimal.
    expect(Math.abs(runs[kind].promised - want.promised)).toBeLessThan(0.002);
    expect(runs[kind].delivered.sharpe).toBeCloseTo(want.delivered, 2);
    expect(Math.abs(runs[kind].delivered.growth / want.growth - 1)).toBeLessThan(0.005);
  }
});

test('signals match generate_signals', () => {
  for (const c of parity.cases) {
    pick(c.assets).forEach((g, i) => {
      const want = c.signals[c.assets[i]];
      const got = signal(g.slice(c.i - c.window, c.i + 1), c.max[i]);
      expect([got.action, got.score]).toEqual([want.action, want.score]);
      expect(Math.abs(got.rsi - want.rsi)).toBeLessThan(0.051);
      expect(Math.abs(got.momentum * 100 - want.momentum_30d)).toBeLessThan(0.0051);
    });
  }
});

test('model tilts match adjust_weights, and the market regime changes nothing', () => {
  const base = [0.4, 0.3, 0.2, 0.1];
  for (const {p, vol, regime, want} of parity.adjust) {
    tilt(base, p, vol, regime).forEach((w, i) => expect(Math.abs(w - want[i])).toBeLessThan(0.000051));
    expect(tilt(base, p, vol, regime).map(w => w.toFixed(12))).toEqual(tilt(base, p, vol, 'Bull').map(w => w.toFixed(12)));
  }
});

test('the snapshot is complete', () => {
  expect(assets).toHaveLength(12);
  for (const g of growth) { expect(g).toHaveLength(dates.length); expect(Math.min(...g)).toBeGreaterThan(0); }
  expect(models.months).toHaveLength(107);
  for (const a of models.assets) expect(a).toHaveLength(107);
});
