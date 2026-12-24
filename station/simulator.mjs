/**
 * Deterministic simulator of five sensor stations along the Bosphorus.
 *
 * Every value is a pure function of (station, metric, second), so the REST
 * history and the WebSocket stream always agree, and a run can be repeated.
 * The data is SYNTHETIC. Faults are injected on purpose, and their exact times
 * are published, so the anomaly detector can be graded against the truth.
 */

export const STATIONS = [
  { id: 'sariyer', name: 'Sarıyer', lat: 41.167, lon: 29.057 },
  { id: 'bebek', name: 'Bebek', lat: 41.077, lon: 29.044 },
  { id: 'besiktas', name: 'Beşiktaş', lat: 41.043, lon: 29.007 },
  { id: 'uskudar', name: 'Üsküdar', lat: 41.027, lon: 29.015 },
  { id: 'kadikoy', name: 'Kadıköy', lat: 40.991, lon: 29.024 },
];

export const METRICS = {
  pm25: { label: 'PM2.5', unit: 'conμgm3', base: 24, spread: 4, slow: 5, noise: 0.35 },
  temperature: { label: 'Temperature', unit: 'celsius', base: 14, spread: 1.2, slow: 2, noise: 0.08 },
  humidity: { label: 'Humidity', unit: 'humidity', base: 68, spread: 5, slow: 5, noise: 0.4 },
  wind: { label: 'Wind speed', unit: 'velocitykmh', base: 19, spread: 3, slow: 5, noise: 0.5 },
};

export const FAULT_KINDS = ['spike', 'shift', 'freeze', 'city'];
export const BLOCK_SECONDS = 150;
const DURATION = { spike: 4, shift: 26, freeze: 30, city: 20 };

/** Integer hash -> [0, 1). */
export function hash(seed, n) {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(n | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth random curve in [-1, 1]. */
export function smoothNoise(seed, x) {
  const i = Math.floor(x);
  const f = x - i;
  const s = f * f * (3 - 2 * f);
  return (hash(seed, i) * (1 - s) + hash(seed, i + 1) * s) * 2 - 1;
}

function gaussian(seed, n) {
  const u = Math.max(hash(seed, n), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * hash(seed + 7919, n));
}

const metricSeed = (metric) => Object.keys(METRICS).indexOf(metric) * 1000 + 17;

/** The signal without any injected fault. */
export function cleanValue(stationIndex, metric, t, seed = 0) {
  const m = METRICS[metric];
  const ms = metricSeed(metric) + seed * 100003;
  const ss = ms + (stationIndex + 1) * 31;
  const level = m.base + (hash(ss, 1) - 0.5) * m.spread * 2;
  const wave = 0.45 * m.slow * Math.sin((2 * Math.PI * t) / 240 + hash(ss, 2) * 1.2);
  const city = 0.5 * m.slow * smoothNoise(ms, t / 110);
  const local = 0.2 * m.slow * smoothNoise(ss, t / 35);
  return level + wave + city + local + m.noise * gaussian(ss, t);
}

/** The fault scheduled for one 150-second block, or null. */
export function faultInBlock(block, metric, seed = 0) {
  const s = metricSeed(metric) + 5003 + seed * 100003;
  if (hash(s, block) < 0.12) {
    return null;
  }
  const kind = FAULT_KINDS[Math.floor(hash(s + 1, block) * FAULT_KINDS.length)];
  const start = block * BLOCK_SECONDS + 45 + Math.floor(hash(s + 2, block) * 50);
  return {
    kind,
    station: kind === 'city' ? -1 : Math.floor(hash(s + 3, block) * STATIONS.length),
    start,
    end: start + DURATION[kind],
    sign: hash(s + 4, block) < 0.5 ? -1 : 1,
    size: 0.7 + hash(s + 5, block) * 0.8,
  };
}

export function valueAt(stationIndex, metric, t, seed = 0) {
  const m = METRICS[metric];
  const fault = faultInBlock(Math.floor(t / BLOCK_SECONDS), metric, seed);
  let v;
  if (!fault || t < fault.start || t >= fault.end || (fault.station !== -1 && fault.station !== stationIndex)) {
    v = cleanValue(stationIndex, metric, t, seed);
  } else if (fault.kind === 'freeze') {
    v = cleanValue(stationIndex, metric, fault.start, seed);
  } else {
    const gain = { spike: 1.3, shift: 0.9, city: 0.9 }[fault.kind];
    v = cleanValue(stationIndex, metric, t, seed) + fault.sign * fault.size * gain * m.slow;
  }
  return Math.round(Math.max(v, metric === 'temperature' ? -50 : 0) * 100) / 100;
}

export function faultsBetween(from, to, metric, seed = 0) {
  const out = [];
  for (let b = Math.floor(from / BLOCK_SECONDS); b <= Math.floor(to / BLOCK_SECONDS); b++) {
    const f = faultInBlock(b, metric, seed);
    if (f && f.end > from && f.start <= to) {
      out.push(f);
    }
  }
  return out;
}

export function history(metric, from, to, step, seed = 0) {
  const time = [];
  for (let t = Math.ceil(from / step) * step; t <= to; t += step) {
    time.push(t);
  }
  return { time, values: STATIONS.map((_, i) => time.map((t) => valueAt(i, metric, t, seed))) };
}
