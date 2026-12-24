export interface Scale {
  (value: number): number;
  invert(pixel: number): number;
  domain: [number, number];
}

export function linearScale(domain: [number, number], output: [number, number]): Scale {
  const span = domain[1] - domain[0] || 1;
  const size = output[1] - output[0] || 1;
  const scale = (value: number) => output[0] + ((value - domain[0]) / span) * size;
  return Object.assign(scale, { invert: (p: number) => domain[0] + ((p - output[0]) / size) * span, domain });
}

const TIME_STEPS = [
  1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 345600, 604800,
  1209600, 2592000,
].map((s) => s * 1000);

/** Smallest round step that gives at most `count` intervals. */
export function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  const power = Math.pow(10, Math.floor(Math.log10(raw)));
  return ([1, 2, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
}

export function ticks([from, to]: [number, number], count: number): number[] {
  if (!(to > from)) {
    return [];
  }
  return multiples(from, to, niceStep(to - from, count));
}

/** Round clock times. `offset` (ms) lines day steps up with local midnight. */
export function timeTicks([from, to]: [number, number], count: number, offset = 0): number[] {
  if (!(to > from)) {
    return [];
  }
  const step = TIME_STEPS.find((s) => (to - from) / s <= count) ?? to - from;
  return multiples(from + offset, to + offset, step).map((t) => t - offset);
}

function multiples(from: number, to: number, step: number): number[] {
  const out: number[] = [];
  for (let k = Math.ceil(from / step); k * step <= to; k++) {
    out.push(k * step);
  }
  return out;
}

export function nearestIndex(times: number[], time: number): number {
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] < time) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo > 0 && time - times[lo - 1] < times[lo] - time ? lo - 1 : lo;
}
