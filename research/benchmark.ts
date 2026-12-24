/**
 * Compares the panel's detector with three common alternatives on simulated
 * stations whose fault times are known. Run: npm run benchmark
 *
 * Settings were chosen on the TUNE seeds only; the table uses other seeds.
 */
import { writeFileSync } from 'node:fs';
import { faultsBetween, history, STATIONS } from '../station/simulator.mjs';
import { Auditor } from '../src/shared/engine/audit';
import { median, robustSpread } from '../src/shared/engine/stats';

const STEP = 2;
const WARMUP = 120;
const POINTS = 1800;
const TUNE = process.argv.includes('--tune');
const SEEDS = Array.from({ length: 20 }, (_, i) => (TUNE ? 900 : 1) + i);
const T0 = 1_760_000_000;
const PAD = 3 * STEP;

type Alarms = Array<{ start: number; end: number }>;
type Method = (times: number[], all: number[][]) => Alarms[];

const merge = (times: number[], flags: boolean[]): Alarms => {
  const out: Alarms = [];
  flags.forEach((f, i) => {
    const last = out[out.length - 1];
    if (f && last && times[i] - last.end <= 4 * STEP) {
      last.end = times[i];
    } else if (f) {
      out.push({ start: times[i], end: times[i] });
    }
  });
  return out;
};

const pointwise =
  (judge: (v: number[], i: number) => boolean): Method =>
  (times, all) =>
    all.map((v) =>
      merge(
        times,
        v.map((_, i) => i >= WARMUP && judge(v, i))
      )
    );

function fixedLimits(times: number[], all: number[][]): Alarms[] {
  return all.map((v) => {
    const warm = v.slice(0, WARMUP);
    const [m, s] = [median(warm), robustSpread(warm)];
    return merge(
      times,
      v.map((x, i) => i >= WARMUP && Math.abs(x - m) > 3 * s)
    );
  });
}

const rollingZ = pointwise((v, i) => {
  const w = v.slice(i - 60, i);
  return Math.abs(v[i] - median(w)) > 3 * robustSpread(w);
});

const jumpZ = pointwise((v, i) => {
  const d = v.slice(i - 61, i).map((x, k, a) => (k ? x - a[k - 1] : 0));
  return Math.abs(v[i] - v[i - 1]) > 3 * robustSpread(d.slice(1));
});

const auditor =
  (budget: number): Method =>
  (times, all) =>
    new Auditor({ budget })
      .audit(all.map((values, i) => ({ name: STATIONS[i].id, times: times.map((t) => t * 1000), values })))
      .map((a) => a.events.map((e) => ({ start: e.start / 1000, end: e.end / 1000 })));

interface Score {
  hits: number;
  faults: number;
  trueAlarms: number;
  alarms: number;
  hours: number;
  kinds: Record<string, [number, number]>;
}

function evaluate(method: Method, seeds: number[]): Score {
  const s: Score = { hits: 0, faults: 0, trueAlarms: 0, alarms: 0, hours: 0, kinds: {} };
  for (const seed of seeds) {
    const { time, values } = history('pm25', T0, T0 + POINTS * STEP, STEP, seed);
    const truth = faultsBetween(T0, T0 + POINTS * STEP, 'pm25', seed).filter(
      (f) => f.start > T0 + WARMUP * STEP && f.end < T0 + POINTS * STEP
    );
    const partial = faultsBetween(T0, T0 + POINTS * STEP, 'pm25', seed);
    method(time, values).forEach((alarms, station) => {
      const affects = (f: { station: number }) => f.station === -1 || f.station === station;
      const overlaps = (a: { start: number; end: number }, f: { start: number; end: number }) =>
        a.start <= f.end + PAD && a.end >= f.start - STEP;
      const mine = truth.filter(affects);
      mine.forEach((f) => {
        const hit = alarms.some((a) => overlaps(a, f));
        s.hits += Number(hit);
        const k = (s.kinds[f.kind] ??= [0, 0]);
        k[0] += Number(hit);
        k[1]++;
      });
      s.faults += mine.length;
      s.alarms += alarms.length;
      s.trueAlarms += alarms.filter((a) => partial.some((f) => affects(f) && overlaps(a, f))).length;
      s.hours += ((POINTS - WARMUP) * STEP) / 3600;
    });
  }
  return s;
}

function verdictAccuracy(seeds: number[]) {
  let right = 0;
  let total = 0;
  for (const seed of seeds) {
    const { time, values } = history('pm25', T0, T0 + POINTS * STEP, STEP, seed);
    const truth = faultsBetween(T0, T0 + POINTS * STEP, 'pm25', seed);
    const audits = new Auditor().audit(
      values.map((v, i) => ({ name: STATIONS[i].id, times: time.map((t) => t * 1000), values: v }))
    );
    audits.forEach((a, i) =>
      a.events.forEach((e) => {
        const f = truth.find(
          (x) =>
            (x.station === -1 || x.station === i) && e.start / 1000 <= x.end + PAD && e.end / 1000 >= x.start - STEP
        );
        if (f) {
          total++;
          right += Number((f.kind === 'city' ? 'city' : 'sensor') === e.verdict);
        }
      })
    );
  }
  return { right, total };
}

const pct = (a: number, b: number) => `${((100 * a) / b).toFixed(1)}%`;
const methods: Array<[string, Method]> = [
  ['Fixed limits (3 sigma)', fixedLimits],
  ['Rolling z-score', rollingZ],
  ['Jump z-score', jumpZ],
  ['Sentinel, budget 0.5%', auditor(0.005)],
  ['Sentinel, budget 1%', auditor(0.01)],
  ['Sentinel, budget 2%', auditor(0.02)],
];
const lines = [
  `| Method | Faults caught | Precision | F1 | False alarms / hour / station | Spike | Shift | Freeze | City |`,
  `|---|---|---|---|---|---|---|---|---|`,
];
for (const [name, method] of methods) {
  const s = evaluate(method, SEEDS);
  const recall = s.hits / s.faults;
  const precision = s.trueAlarms / s.alarms;
  const kind = (k: string) => pct(...(s.kinds[k] ?? [0, 1]));
  lines.push(
    `| ${name} | ${pct(s.hits, s.faults)} | ${pct(s.trueAlarms, s.alarms)} | ${((2 * recall * precision) / (recall + precision)).toFixed(3)} | ${((s.alarms - s.trueAlarms) / s.hours).toFixed(1)} | ${['spike', 'shift', 'freeze', 'city'].map(kind).join(' | ')} |`
  );
}
const v = verdictAccuracy(SEEDS);
const text = `${lines.join('\n')}\n\nVerdict "sensor or city" correct for ${v.right} of ${v.total} detected events (${pct(v.right, v.total)}).\n${SEEDS.length} simulated hours, ${STATIONS.length} stations, one value every ${STEP} s.\n`;
console.log(text);
if (!TUNE) {
  writeFileSync('research/results.md', text);
}
