import {corners, dot, maxSharpe, minVolatility, portfolio} from './frontier.js';

export const YEAR = 252;

/** Yearly mean and covariance of daily returns over the `window` days ending at day `end`. */
export function moments(growth, end, window) {
  const daily = growth.map(g => { const r = new Float64Array(window); for (let d = 0; d < window; d += 1) { const at = end - window + 1 + d; r[d] = g[at] / g[at - 1] - 1; } return r; });
  const mean = daily.map(r => r.reduce((s, v) => s + v, 0) / window);
  const cov = daily.map(() => Array(growth.length));
  for (let i = 0; i < growth.length; i += 1) {
    for (let j = i; j < growth.length; j += 1) {
      let s = 0;
      for (let d = 0; d < window; d += 1) s += (daily[i][d] - mean[i]) * (daily[j][d] - mean[j]);
      cov[i][j] = cov[j][i] = (s / (window - 1)) * YEAR;
    }
  }
  return {mean: mean.map(m => m * YEAR), cov};
}

/** Buy `w` at the close of day `start` and leave it until day `end`: daily returns. Anything uninvested earns `safe` a year. */
export function hold(growth, w, start, end, safe = 0) {
  const cash = Math.max(0, 1 - w.reduce((s, v) => s + v, 0));
  const out = [];
  let before = 1;
  for (let d = start + 1; d <= end; d += 1) {
    let value = cash * (1 + safe / YEAR) ** (d - start);
    for (let i = 0; i < w.length; i += 1) value += w[i] * (growth[i][d] / growth[i][start]);
    out.push(value / before - 1);
    before = value;
  }
  return out;
}

export function outcome(days, safe) {
  const mean = days.reduce((s, v) => s + v, 0) / days.length;
  const spread = Math.sqrt(days.reduce((s, v) => s + (v - mean) ** 2, 0) / (days.length - 1));
  let value = 1, peak = 1, worst = 0;
  const path = days.map(r => { value *= 1 + r; peak = Math.max(peak, value); worst = Math.min(worst, value / peak - 1); return value; });
  const [ret, vol] = [mean * YEAR, spread * Math.sqrt(YEAR)];
  return {ret, vol, sharpe: (ret - safe) / vol, growth: value, worst, path};
}

export function choose(kind, points, mean, cov, safe, cap) {
  if (kind === 'equal') return portfolio(mean.map(() => 1 / mean.length), mean, cov, safe);
  return (kind === 'min' ? minVolatility : maxSharpe)(points, mean, cov, safe, cap);
}

/** Average share of the money that changes hands at each monthly switch, after prices have moved the old mix. */
function turnover(growth, held) {
  let total = 0;
  for (let m = 1; m < held.length; m += 1) {
    const {w, start, end} = held[m - 1];
    const now = w.map((v, i) => v * (growth[i][end] / growth[i][start]));
    const sum = now.reduce((s, v) => s + v, 0);
    total += now.reduce((s, v, i) => s + Math.abs(v / sum - held[m].w[i]), 0) / 2;
  }
  return total / (held.length - 1);
}

/** Each month: look back `window` days, pick weights, hold them until the next month end. */
export function walkForward(growth, months, {window, cap, safe, kinds = ['max', 'min', 'equal']}) {
  const last = growth[0].length - 1;
  const runs = Object.fromEntries(kinds.map(k => [k, {months: [], days: []}]));
  months.forEach((start, m) => {
    const {mean, cov} = moments(growth, start, window);
    const points = corners(mean, cov, cap);
    const end = months[m + 1] ?? last;
    for (const kind of kinds) {
      const pick = choose(kind, points, mean, cov, safe, cap);
      const days = hold(growth, pick.w, start, end);
      runs[kind].months.push({start, end, w: pick.w, promised: pick, got: days.reduce((v, r) => v * (1 + r), 1) - 1});
      runs[kind].days.push(...days);
    }
  });
  for (const run of Object.values(runs)) {
    run.promised = run.months.reduce((s, m) => s + m.promised.sharpe, 0) / run.months.length;
    run.delivered = outcome(run.days, safe);
    run.turnover = turnover(growth, run.months);
  }
  return runs;
}

/** Chance mixes like the original's Monte Carlo cloud. Anything over the cap is shared among the rest. */
export function cloud(count, mean, cov, safe, cap, random) {
  return Array.from({length: count}, () => {
    const raw = mean.map(() => random());
    const total = raw.reduce((s, v) => s + v, 0);
    let w = raw.map(v => v / total);
    for (let k = 0; k < w.length && Math.max(...w) > cap + 1e-12; k += 1) {
      const open = w.reduce((s, v) => s + (v < cap ? v : 0), 0);
      const room = 1 - cap * w.filter(v => v >= cap).length;
      w = w.map(v => (v >= cap ? cap : (v / open) * room));
    }
    return portfolio(w, mean, cov, safe);
  });
}
export const correlation = cov => cov.map((row, i) => row.map((v, j) => v / Math.sqrt(cov[i][i] * cov[j][j])));
export {dot};
