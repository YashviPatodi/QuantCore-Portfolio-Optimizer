// Port of generate_signals in backend/optimizer.py and adjust_weights in backend/ml_engine.py.
const average = xs => xs.reduce((s, v) => s + v, 0) / xs.length;

/** `closes` ends on the day of the signal. Returns the score, its parts and BUY, WAIT or SELL. */
export function signal(closes, weight) {
  let up = 0, down = 0;
  for (let i = closes.length - 14; i < closes.length; i += 1) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) up += change; else down -= change;
  }
  const rsi = 100 - 100 / (1 + (up / 14) / (down / 14 || 1e-9));
  const short = average(closes.slice(-20)), long = average(closes.slice(-50));
  const momentum = closes.at(-1) / closes.at(-30) - 1;
  const parts = {
    rsi: rsi < 35 ? 2 : rsi > 65 ? -2 : 0,
    trend: short > long ? 1 : -1,
    momentum: momentum > 0.05 ? 2 : momentum < -0.05 ? -2 : 0,
    weight: weight > 0.2 ? 1 : weight < 0.05 ? -1 : 0,
  };
  const score = parts.rsi + parts.trend + parts.momentum + parts.weight;
  return {rsi, short, long, momentum, weight, parts, score, action: score >= 3 ? 'BUY' : score <= -2 ? 'SELL' : 'WAIT'};
}

export const volBand = forecast => (forecast < 20 ? 'Low' : forecast < 40 ? 'Medium' : 'High');

export const LIMIT = 0.4;
export const EXPOSURE = {Bull: 1, HighVol: 0.95, Bear: 0.9};

/**
 * Tilt weights by the models' opinions, keeping each holding within the limit, then invest only as
 * much as the market regime allows. The result adds up to the invested share; the rest is cash.
 */
export function tilt(weights, chancesUp, trusted, bands, regime) {
  let w = weights.map((v, i) => v * (!trusted[i] ? 1 : chancesUp[i] > 0.6 ? 1.2 : chancesUp[i] < 0.4 ? 0.8 : 1) * (bands[i] === 'High' ? 0.9 : 1));
  const total = w.reduce((s, v) => s + v, 0);
  w = w.map(v => v / total);
  for (let k = 0; k < w.length && Math.max(...w) > LIMIT + 1e-12; k += 1) {
    const free = w.filter(v => v < LIMIT);
    const room = 1 - LIMIT * (w.length - free.length);
    const open = free.reduce((s, v) => s + v, 0);
    w = w.map(v => (v >= LIMIT ? LIMIT : (open > 0 ? v / open : 1 / free.length) * room));
  }
  return w.map(v => v * (EXPOSURE[regime] ?? 1));
}
