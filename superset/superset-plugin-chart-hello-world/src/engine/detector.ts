import { ConformalCalibrator } from './conformal';
import { TinyNetwork } from './network';
import { median, range, robustSpread } from './stats';

export interface DetectorConfig {
  /** Alarm budget: share of ordinary points that may be flagged, e.g. 0.005. */
  budget: number;
  lags: number;
  hidden: number;
  /** Points used to train and calibrate before the first verdict. */
  warmup: number;
  epochs: number;
  seed: number;
}

export const DEFAULT_CONFIG: DetectorConfig = { budget: 0.005, lags: 8, hidden: 10, warmup: 120, epochs: 40, seed: 7 };
export const MIN_POINTS = 48;

const DAY_MS = 86_400_000;
const LEARNING_RATE = 0.01;
const ONLINE_RATE = 0.001;
const ADAPTATION = 0.005;
const CALIBRATION_SIZE = 800;
/** Warm-up errors above this many times the median are treated as faults. */
const WARMUP_CAP = 6;
const FREEZE_WINDOW = 6;
/** This many alarms in a row mean the level really moved: accept the new normal. */
const REGIME_LENGTH = 6;

export type Influence = 'latest' | 'trend' | 'history' | 'clock';

export interface InfluenceShare {
  name: Influence;
  /** How far the forecast moves without this input, in the unit of the data. */
  effect: number;
}

export interface Judgement {
  time: number;
  value: number;
  expected: number;
  low: number;
  high: number;
  /** Conformal p-value: how unusual this error is among recent errors. */
  p: number;
  alarm: boolean;
  frozen: boolean;
  /** Error divided by the typical (median) recent error. */
  severity: number;
  /** What the forecast was based on. Only computed for alarms. */
  influences: InfluenceShare[];
}

/** Judges one time series point by point. Feed points in time order. */
export class SeriesDetector {
  readonly config: DetectorConfig;
  readonly judgements: Judgement[] = [];
  private readonly network: TinyNetwork;
  private readonly calibrator: ConformalCalibrator;
  private readonly recentScores: number[] = [];
  private readonly recentValues: number[] = [];
  private center = 0;
  private scale = 1;
  private lags: number[] = [];
  private usualRange = 0;
  private streak: number[] = [];
  private usesClock = false;

  constructor(warmupTimes: number[], warmupValues: number[], config: Partial<DetectorConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    const { lags, hidden, budget, seed, epochs } = this.config;
    if (warmupValues.length < lags + 10) {
      throw new Error(`The detector needs at least ${lags + 10} warm-up points`);
    }
    this.network = new TinyNetwork(lags + 2, hidden, seed);
    this.calibrator = new ConformalCalibrator(budget, ADAPTATION, CALIBRATION_SIZE);
    this.fit(warmupTimes, warmupValues, epochs);
  }

  get lastTime(): number {
    return this.judgements.length ? this.judgements[this.judgements.length - 1].time : -Infinity;
  }

  private fit(times: number[], values: number[], epochs: number) {
    const { lags } = this.config;
    // Over a few minutes the time of day is constant, so it could only mislead.
    this.usesClock = times[times.length - 1] - times[0] >= DAY_MS / 2;
    this.center = median(values);
    // A constant warm-up has zero spread; fall back to 1 so nothing divides by zero.
    this.scale = robustSpread(values) || range(values) || 1;
    const z = values.map((v) => (v - this.center) / this.scale);
    // Train on the first 60 %, calibrate on the rest: errors on data the network
    // has already seen would be too small and the interval too narrow.
    const split = Math.max(lags + 5, Math.floor(z.length * 0.6));
    for (let e = 0; e < epochs; e++) {
      const rate = LEARNING_RATE * (1 - (0.9 * e) / epochs);
      for (let i = lags; i < split; i++) {
        this.network.learn(this.features(z.slice(i - lags, i), times[i]), z[i] - z[i - 1], rate);
      }
    }
    const scores: number[] = [];
    for (let i = split; i < z.length; i++) {
      const predicted = z[i - 1] + this.network.predict(this.features(z.slice(i - lags, i), times[i]));
      scores.push(Math.abs(z[i] - predicted));
    }
    // The warm-up can contain a fault too. Cap its errors, or one early spike
    // would make the detector accept anything afterwards.
    const cap = WARMUP_CAP * median(scores) || Infinity;
    scores.forEach((s) => this.remember(Math.min(s, cap)));
    const ranges: number[] = [];
    for (let i = FREEZE_WINDOW; i <= values.length; i++) {
      ranges.push(range(values.slice(i - FREEZE_WINDOW, i)));
    }
    this.usualRange = median(ranges);
    this.lags = z.slice(-lags);
    this.recentValues.push(...values.slice(-FREEZE_WINDOW));
  }

  private remember(score: number) {
    this.calibrator.add(score);
    this.keepScore(score);
  }

  private keepScore(score: number) {
    this.recentScores.push(score);
    if (this.recentScores.length > 100) {
      this.recentScores.shift();
    }
  }

  /** Inputs: latest level, distance of older lags from it, and the time of day. */
  private features(window: number[], time: number): Float64Array {
    const n = window.length;
    const x = new Float64Array(n + 2);
    const latest = window[n - 1];
    x[0] = latest * 0.3;
    for (let k = 1; k < n; k++) {
      x[k] = window[n - 1 - k] - latest;
    }
    if (this.usesClock) {
      const angle = (2 * Math.PI * (time % DAY_MS)) / DAY_MS;
      x[n] = Math.sin(angle);
      x[n + 1] = Math.cos(angle);
    }
    return x;
  }

  step(time: number, value: number): Judgement {
    const { lags } = this.config;
    const z = (value - this.center) / this.scale;
    const latest = this.lags[lags - 1];
    const x = this.features(this.lags, time);
    const expected = latest + this.network.predict(x);
    const score = Math.abs(z - expected);
    const radius = this.calibrator.radius();
    const surprising = score > radius;

    this.recentValues.push(value);
    if (this.recentValues.length > FREEZE_WINDOW) {
      this.recentValues.shift();
    }
    const frozen = this.usualRange > 0 && range(this.recentValues) < this.usualRange * 0.02;

    const typical = median(this.recentScores) || 1e-9;
    const judgement: Judgement = {
      time,
      value,
      expected: expected * this.scale + this.center,
      low: (expected - radius) * this.scale + this.center,
      high: (expected + radius) * this.scale + this.center,
      p: this.calibrator.pValue(score),
      alarm: surprising || frozen,
      frozen,
      severity: score / typical,
      influences: surprising ? this.explainForecast(x) : [],
    };
    this.judgements.push(judgement);
    this.adapt(x, z, expected, radius, score, surprising);
    return judgement;
  }

  private adapt(x: Float64Array, z: number, expected: number, radius: number, score: number, surprising: boolean) {
    // An alarm never counts as more than the worst ordinary error, or a few alarms
    // in a row would inflate the interval until it hides the next problem.
    this.calibrator.observe(surprising ? Math.min(score, this.calibrator.worst) : score, surprising);
    if (!surprising) {
      this.keepScore(score);
      this.network.learn(x, z - this.lags[this.lags.length - 1], ONLINE_RATE);
      this.streak = [];
      this.pushLag(z);
      return;
    }
    this.streak.push(z);
    if (this.streak.length >= REGIME_LENGTH) {
      const recent = this.streak.slice(-this.config.lags);
      const pad = Array.from({ length: this.config.lags - recent.length }, () => recent[0]);
      this.lags = [...pad, ...recent];
      this.streak = [];
      return;
    }
    // Keep a wild value out of the model's memory, or one spike would spoil the
    // next forecasts and ring the alarm several times.
    this.pushLag(Math.max(expected - radius, Math.min(expected + radius, z)));
  }

  private pushLag(z: number) {
    this.lags.push(z);
    this.lags.shift();
  }

  /** Occlusion test: silence one group of inputs and see how the forecast moves. */
  private explainForecast(x: Float64Array): InfluenceShare[] {
    const n = this.config.lags;
    const full = this.network.predict(x);
    const groups: Array<[Influence, number[]]> = [
      ['latest', [0]],
      ['trend', [1, 2]],
      ['history', Array.from({ length: n - 3 }, (_, i) => i + 3)],
      ['clock', [n, n + 1]],
    ];
    return groups
      .map(([name, indexes]) => {
        const muted = Float64Array.from(x);
        indexes.forEach((i) => (muted[i] = 0));
        return { name, effect: (full - this.network.predict(muted)) * this.scale };
      })
      .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  }
}
