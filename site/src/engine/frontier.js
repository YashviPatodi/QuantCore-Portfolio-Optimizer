// The optimizer from backend/optimizer.py: fully invested, no shorting, a cap on each holding.
// Python searches for each answer numerically. Here the critical line method walks the whole
// efficient frontier exactly, corner by corner, from the highest return to the lowest risk.

/** Solve A x = b for several right-hand sides at once, by elimination with pivoting. */
function solve(A, rights) {
  const n = A.length;
  const m = A.map((row, i) => [...row, ...rights.map(b => b[i])]);
  for (let c = 0; c < n; c += 1) {
    let p = c;
    for (let r = c + 1; r < n; r += 1) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < n; r += 1) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      if (f) for (let k = c; k < m[r].length; k += 1) m[r][k] -= f * m[c][k];
    }
  }
  return rights.map((_, j) => m.map((row, i) => row[n + j] / row[i]));
}

const sum = xs => xs.reduce((s, v) => s + v, 0);
export const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i += 1) s += a[i] * b[i]; return s; };
export const times = (S, w) => S.map(row => dot(row, w));

export function portfolio(w, mean, cov, safe) {
  const ret = dot(w, mean);
  const vol = Math.sqrt(dot(w, times(cov, w)));
  return {w, ret, vol, sharpe: (ret - safe) / vol};
}

/** Corner portfolios of the efficient frontier, highest return first. Between corners, weights move in straight lines. */
export function corners(mean, cov, cap) {
  const n = mean.length;
  if (n * cap <= 1 + 1e-9) return [Array(n).fill(1 / n)];
  const limit = cap * (1 + 1e-10); // a cap that divides 1 exactly would leave no holding free to move
  const w = Array(n).fill(0);
  const state = Array(n).fill('low');
  let left = 1;
  for (const i of [...mean.keys()].sort((a, b) => mean[b] - mean[a])) {
    w[i] = Math.min(limit, left);
    state[i] = w[i] < limit ? 'free' : 'high';
    left -= w[i];
    if (state[i] === 'free') break;
  }
  const out = [[...w]];
  let lambda = Infinity;
  for (let step = 0; step < 40 * n; step += 1) {
    const free = [...state.keys()].filter(i => state[i] === 'free');
    const held = [...state.keys()].filter(i => state[i] === 'high');
    const pull = free.map(i => sum(held.map(j => cov[i][j] * limit)));
    const [a, b, c] = solve(free.map(i => free.map(j => cov[i][j])), [free.map(i => mean[i]), free.map(() => 1), pull]);
    // weights and the budget multiplier are straight lines in lambda: value = base + slope * lambda
    const gBase = (1 - held.length * limit + sum(c)) / sum(b);
    const gSlope = -sum(a) / sum(b);
    const base = Array(n).fill(0), slope = Array(n).fill(0);
    held.forEach(i => { base[i] = limit; });
    free.forEach((i, k) => { base[i] = gBase * b[k] - c[k]; slope[i] = a[k] + gSlope * b[k]; });

    let next = 0, mover = -1, to = '';
    const consider = (at, i, target) => { if (at > next && at < lambda * (1 - 1e-12)) { next = at; mover = i; to = target; } };
    if (free.length > 1) {
      for (const i of free) {
        if (slope[i] > 0) consider(-base[i] / slope[i], i, 'low');
        else if (slope[i] < 0) consider((limit - base[i]) / slope[i], i, 'high');
      }
    }
    for (let i = 0; i < n; i += 1) {
      if (state[i] === 'free') continue;
      const p = dot(cov[i], base) - gBase, q = dot(cov[i], slope) - mean[i] - gSlope;
      if (state[i] === 'low' ? q > 0 : q < 0) consider(-p / q, i, 'free');
    }
    out.push(base.map((v, i) => Math.min(limit, Math.max(0, v + slope[i] * next))));
    if (mover < 0) break;
    state[mover] = to;
    lambda = next;
  }
  return out;
}

/**
 * When every mix trails the safe return, more swing raises the ratio, so the best mix leaves the
 * frontier. The ratio is then lowest in the middle and highest at an extreme mix: as many holdings
 * at the cap as fit, and one more with whatever is left.
 */
function bestExtreme(mean, cov, cap, safe) {
  const n = mean.length;
  const full = Math.min(n, Math.floor(1 / cap + 1e-9));
  const rest = Math.max(0, 1 - full * cap);
  let best = null;
  const visit = (from, left, w) => {
    if (left) { for (let i = from; i <= n - left; i += 1) { w[i] = cap; visit(i + 1, left - 1, w); w[i] = 0; } return; }
    for (let i = 0; i < n; i += 1) {
      if (rest > 1e-9 && w[i]) continue;
      const p = portfolio(rest > 1e-9 ? w.map((v, j) => (j === i ? rest : v)) : [...w], mean, cov, safe);
      if (!best || p.sharpe > best.sharpe) best = p;
      if (rest <= 1e-9) break;
    }
  };
  visit(0, full, Array(n).fill(0));
  return best;
}

/** Highest Sharpe ratio of any allowed mix. `points` are the frontier corners for the same cap. */
export function maxSharpe(points, mean, cov, safe, cap) {
  let best = portfolio(points[0], mean, cov, safe);
  for (let k = 1; k < points.length; k += 1) {
    const [u, v] = [points[k - 1], points[k]];
    const [cu, cv] = [times(cov, u), times(cov, v)];
    const [uu, uv, vv] = [dot(u, cu), dot(u, cv), dot(v, cv)];
    const [ru, rv] = [dot(u, mean) - safe, dot(v, mean) - safe];
    const at = t => (ru + (rv - ru) * t) / Math.sqrt((1 - t) ** 2 * uu + 2 * t * (1 - t) * uv + t * t * vv);
    // stationary point of (p + qt) / sqrt(A + Bt + Ct^2)
    const [q, A, B, C] = [rv - ru, uu, 2 * (uv - uu), uu - 2 * uv + vv];
    const t = (q * A - ru * B / 2) / (ru * C - q * B / 2);
    for (const s of [1, t]) if (s >= 0 && s <= 1 && at(s) > best.sharpe) best = portfolio(u.map((x, i) => x + (v[i] - x) * s), mean, cov, safe);
  }
  return best.sharpe < 0 && mean.length * cap > 1 + 1e-9 ? bestExtreme(mean, cov, cap, safe) : best;
}

export const minVolatility = (points, mean, cov, safe) => portfolio(points.at(-1), mean, cov, safe);

/** Evenly spaced points along the frontier, for drawing. */
export function curve(points, mean, cov, safe, perLeg = 8) {
  const out = [portfolio(points[0], mean, cov, safe)];
  for (let k = 1; k < points.length; k += 1) {
    for (let s = 1; s <= perLeg; s += 1) out.push(portfolio(points[k - 1].map((x, i) => x + (points[k][i] - x) * (s / perLeg)), mean, cov, safe));
  }
  return out;
}
