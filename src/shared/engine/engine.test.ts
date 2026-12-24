import { Auditor, crossCheck, groupEvents, NumericSeries } from './audit';
import { ConformalCalibrator, lowerBound } from './conformal';
import { MIN_POINTS, SeriesDetector } from './detector';
import { TinyNetwork } from './network';
import { createRandom } from './random';

const START = 1_760_000_000_000;
const STEP = 2000;

function wave(
  name: string,
  length: number,
  seed: number,
  change: (value: number, i: number) => number = (v) => v
): NumericSeries {
  const random = createRandom(seed);
  const times = Array.from({ length }, (_, i) => START + i * STEP);
  const values = times.map((_, i) => change(20 + 4 * Math.sin(i / 20) + (random() - 0.5) * 0.6, i));
  return { name, times, values };
}

describe('TinyNetwork', () => {
  it('starts by predicting no change', () => {
    expect(new TinyNetwork(3, 4).predict([1, 2, 3])).toBe(0);
  });

  it('learns a non-linear function', () => {
    const network = new TinyNetwork(2, 8, 3);
    const random = createRandom(1);
    const target = (a: number, b: number) => Math.sin(2 * a) * 0.5 + 0.3 * b;
    for (let i = 0; i < 20000; i++) {
      const [a, b] = [random() * 2 - 1, random() * 2 - 1];
      network.learn([a, b], target(a, b), 0.003);
    }
    let error = 0;
    for (let i = 0; i < 200; i++) {
      const [a, b] = [random() * 2 - 1, random() * 2 - 1];
      error += Math.abs(network.predict([a, b]) - target(a, b)) / 200;
    }
    expect(error).toBeLessThan(0.05);
  });

  it('gives the same result for the same seed', () => {
    expect([...new TinyNetwork(3, 4, 9).weights]).toEqual([...new TinyNetwork(3, 4, 9).weights]);
  });
});

describe('ConformalCalibrator', () => {
  it.each([0.02, 0.05, 0.1])('misses about %s of ordinary points', (target) => {
    const random = createRandom(5);
    const calibrator = new ConformalCalibrator(target, 0.005, 400);
    for (let i = 0; i < 200; i++) {
      calibrator.add(random());
    }
    let missed = 0;
    for (let i = 0; i < 5000; i++) {
      const score = random();
      const miss = score > calibrator.radius();
      missed += Number(miss);
      calibrator.observe(score, miss);
    }
    expect(missed / 5000).toBeGreaterThan(target * 0.6);
    expect(missed / 5000).toBeLessThan(target * 1.4);
  });

  it('gives small p-values to large errors', () => {
    const calibrator = new ConformalCalibrator(0.05, 0.005, 100);
    Array.from({ length: 99 }, (_, i) => calibrator.add(i));
    expect(calibrator.pValue(1000)).toBeCloseTo(0.01);
    expect(calibrator.pValue(-1)).toBe(1);
  });

  it('forgets the oldest score when it is full', () => {
    const calibrator = new ConformalCalibrator(0.05, 0.005, 3);
    [9, 1, 2, 3].forEach((s) => calibrator.add(s));
    expect(calibrator.size).toBe(3);
    expect(calibrator.pValue(4)).toBe(0.25);
  });

  it('finds insert positions', () => {
    expect([0, 1, 2, 5].map((x) => lowerBound([1, 2, 2, 3], x))).toEqual([0, 0, 1, 4]);
  });
});

describe('SeriesDetector', () => {
  it('refuses a warm-up that is too short', () => {
    expect(() => new SeriesDetector([1, 2], [1, 2])).toThrow('warm-up');
  });

  it('survives a constant series', () => {
    const times = Array.from({ length: 80 }, (_, i) => i * STEP);
    const detector = new SeriesDetector(
      times,
      times.map(() => 5)
    );
    const judgement = detector.step(81 * STEP, 5);
    expect(judgement.alarm).toBe(false);
    expect(Number.isFinite(judgement.expected)).toBe(true);
  });
});

describe('Auditor', () => {
  const names = ['a', 'b', 'c', 'd'];

  it('says "sensor" when one series jumps alone', () => {
    const all = names.map((n, k) => wave(n, 400, k + 1, (v, i) => (k === 0 && i === 300 ? v + 6 : v)));
    const [first] = new Auditor().audit(all);
    const event = first.events.find((e) => e.start === START + 300 * STEP)!;
    expect(event).toMatchObject({ verdict: 'sensor', shape: 'spike', compared: 3 });
    expect(event.peak.influences).toHaveLength(4);
  });

  it('says "city" when all series jump together', () => {
    const all = names.map((n, k) => wave(n, 400, k + 1, (v, i) => (i >= 300 && i < 330 ? v + 6 : v)));
    const [first] = new Auditor().audit(all);
    const event = first.events.find((e) => e.start === START + 300 * STEP)!;
    expect(event).toMatchObject({ verdict: 'city', shape: 'shift' });
    expect(event.agreeing).toEqual(['b', 'c', 'd']);
  });

  it('finds a frozen sensor', () => {
    let stuck = 0;
    const all = [
      wave('a', 400, 1, (v, i) => (i === 300 ? (stuck = v) : i > 300 && i < 320 ? stuck : v)),
      wave('b', 400, 2),
    ];
    const [first] = new Auditor().audit(all);
    expect(first.events).toContainEqual(expect.objectContaining({ shape: 'freeze', verdict: 'sensor' }));
  });

  it('gives the same answer point by point as all at once', () => {
    const whole = names.map((n, k) => wave(n, 300, k + 1));
    const cut = (length: number) =>
      whole.map((s) => ({ ...s, times: s.times.slice(0, length), values: s.values.slice(0, length) }));
    const live = new Auditor({ warmup: 100 });
    for (let n = 200; n <= 300; n += 7) {
      live.audit(cut(n));
    }
    expect(live.audit(whole)).toEqual(new Auditor({ warmup: 100 }).audit(whole));
  });

  it('keeps its memory when a live window slides', () => {
    const s = wave('a', 400, 1);
    const auditor = new Auditor();
    auditor.audit([{ ...s, times: s.times.slice(0, 350), values: s.values.slice(0, 350) }]);
    const [result] = auditor.audit([{ ...s, times: s.times.slice(50), values: s.values.slice(50) }]);
    expect(result.judgements[0].time).toBe(START + 120 * STEP);
    expect(result.judgements.at(-1)!.time).toBe(START + 399 * STEP);
  });

  it('skips short series and leaves the verdict open without neighbours', () => {
    const [short] = new Auditor().audit([wave('a', MIN_POINTS - 1, 1)]);
    expect(short.skipped).toBe('too-short');
    const [alone] = new Auditor().audit([wave('a', 400, 1, (v, i) => (i === 300 ? v + 8 : v))]);
    expect(alone.events.find((e) => e.start === START + 300 * STEP)?.verdict).toBe('unknown');
  });
});

describe('events', () => {
  it('returns nothing without alarms', () => {
    expect(groupEvents('a', [], STEP)).toEqual([]);
  });

  it('does not count neighbours without data', () => {
    const [audit] = new Auditor().audit([wave('a', 400, 1, (v, i) => (i === 300 ? v + 8 : v))]);
    const event = audit.events[0];
    expect(crossCheck(event, [{ ...audit, judgements: [] }], STEP)).toMatchObject({ compared: 0, verdict: 'unknown' });
  });
});
