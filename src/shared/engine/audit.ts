import { DEFAULT_CONFIG, DetectorConfig, Judgement, MIN_POINTS, SeriesDetector } from './detector';
import { median } from './stats';

export interface NumericSeries {
  name: string;
  times: number[];
  values: number[];
  unit?: string;
}

export type Shape = 'spike' | 'shift' | 'freeze';
export type Verdict = 'sensor' | 'city' | 'unknown';

export interface AnomalyEvent {
  id: string;
  series: string;
  start: number;
  end: number;
  shape: Shape;
  /** The most surprising moment of the event. */
  peak: Judgement;
  verdict: Verdict;
  /** Other series that also behaved oddly at the same moment. */
  agreeing: string[];
  /** Other series that had data to compare with. */
  compared: number;
}

export interface SeriesAudit {
  series: NumericSeries;
  judgements: Judgement[];
  events: AnomalyEvent[];
  /** Share of judged points inside their interval (events included). */
  coverage: number;
  /** Filled when the series could not be judged. */
  skipped?: 'too-short';
}

/** Alarms closer than this many samples belong to one event. */
const MERGE_GAP = 4;
/** Points read on each side of an event to see whether the level came back. */
const LEVEL_POINTS = 3;
/** A neighbour "agrees" when its own error is among its 5 % most unusual. */
const AGREE_P = 0.05;
const AGREE_WINDOW = 2;

export function samplePeriod(times: number[]): number {
  const gaps: number[] = [];
  for (let i = Math.max(1, times.length - 200); i < times.length; i++) {
    gaps.push(times[i] - times[i - 1]);
  }
  return median(gaps) || 1;
}

/** True when the values after an event stayed closer to the event than to the old level. */
function levelMoved(judgements: Judgement[], start: number, end: number, peak: number): boolean {
  const first = judgements.findIndex((j) => j.time === start);
  const last = judgements.findIndex((j) => j.time === end);
  const before = judgements.slice(Math.max(0, first - LEVEL_POINTS), first).map((j) => j.value);
  const after = judgements.slice(last + 1, last + 1 + LEVEL_POINTS).map((j) => j.value);
  if (before.length === 0 || after.length < LEVEL_POINTS) {
    return last - first >= LEVEL_POINTS;
  }
  const old = median(before);
  return Math.abs(median(after) - old) > 0.5 * Math.abs(peak - old);
}

export function groupEvents(series: string, judgements: Judgement[], period: number): AnomalyEvent[] {
  const events: AnomalyEvent[] = [];
  let open: Judgement[] = [];
  const close = () => {
    if (open.length === 0) {
      return;
    }
    const start = open[0].time;
    const end = open[open.length - 1].time;
    const surprising = open.filter((j) => !j.frozen);
    const frozen = open.length - surprising.length >= Math.max(2, open.length / 2);
    const pool = frozen || surprising.length === 0 ? open : surprising;
    const peak = pool.reduce((a, b) => (b.severity > a.severity ? b : a));
    const shape: Shape = frozen ? 'freeze' : levelMoved(judgements, start, end, peak.value) ? 'shift' : 'spike';
    events.push({
      id: `${series}@${start}`,
      series,
      start,
      end,
      shape,
      peak,
      verdict: 'unknown',
      agreeing: [],
      compared: 0,
    });
    open = [];
  };
  for (const j of judgements) {
    if (!j.alarm) {
      continue;
    }
    if (open.length && j.time - open[open.length - 1].time > MERGE_GAP * period) {
      close();
    }
    open.push(j);
  }
  close();
  return events;
}

/** Asks the neighbours: did the city change, or only this sensor? */
export function crossCheck(event: AnomalyEvent, others: SeriesAudit[], period: number): AnomalyEvent {
  const agreeing: string[] = [];
  let compared = 0;
  const reach = AGREE_WINDOW * period;
  for (const other of others) {
    const near = other.judgements.filter((j) => j.time >= event.start - reach && j.time <= event.start + reach);
    if (near.length === 0) {
      continue;
    }
    compared++;
    if (near.some((j) => j.p <= AGREE_P && !j.frozen)) {
      agreeing.push(other.series.name);
    }
  }
  let verdict: Verdict = 'unknown';
  if (event.shape === 'freeze') {
    verdict = 'sensor';
  } else if (compared >= 2) {
    verdict = agreeing.length / compared > 0.5 ? 'city' : 'sensor';
  }
  return { ...event, verdict, agreeing, compared };
}

/**
 * Keeps one detector per series between renders, so a live stream only costs
 * the new points instead of a full retraining every second.
 */
export class Auditor {
  private readonly detectors = new Map<string, { detector: SeriesDetector; firstTime: number }>();

  /** @param budgets per-series alarm budgets that replace the common one. */
  constructor(
    private readonly config: Partial<DetectorConfig> = {},
    private readonly budgets: Record<string, number> = {}
  ) {}

  audit(all: NumericSeries[]): SeriesAudit[] {
    const audits = all.map((s) => this.auditOne(s));
    return audits.map((a) => {
      const others = audits.filter((o) => o !== a && !o.skipped);
      const period = samplePeriod(a.series.times);
      return { ...a, events: a.events.map((e) => crossCheck(e, others, period)) };
    });
  }

  private auditOne(series: NumericSeries): SeriesAudit {
    const { times, values, name } = series;
    if (times.length < MIN_POINTS) {
      return { series, judgements: [], events: [], coverage: NaN, skipped: 'too-short' };
    }
    const known = this.detectors.get(name);
    let detector = known?.detector;
    // Restart when the user moved to other data, not when the live window slid.
    if (!detector || times[0] < known!.firstTime || times[0] > detector.lastTime) {
      const warmup = Math.min(this.config.warmup ?? DEFAULT_CONFIG.warmup, Math.floor(times.length * 0.5));
      detector = new SeriesDetector(times.slice(0, warmup), values.slice(0, warmup), {
        ...this.config,
        budget: this.budgets[name] ?? this.config.budget ?? DEFAULT_CONFIG.budget,
      });
      this.detectors.set(name, { detector, firstTime: times[0] });
      for (let i = warmup; i < times.length; i++) {
        detector.step(times[i], values[i]);
      }
    } else {
      const last = detector.lastTime;
      for (let i = times.length - 1; i >= 0 && times[i] > last; i--) {
        if (i === 0 || times[i - 1] <= last) {
          for (let k = i; k < times.length; k++) {
            detector.step(times[k], values[k]);
          }
          break;
        }
      }
    }
    const judgements = detector.judgements.filter((j) => j.time >= times[0] && j.time <= times[times.length - 1]);
    const inside = judgements.filter((j) => j.value >= j.low && j.value <= j.high).length;
    return {
      series,
      judgements,
      events: groupEvents(name, judgements, samplePeriod(times)),
      coverage: judgements.length ? inside / judgements.length : NaN,
    };
  }
}
