/**
 * Adaptive conformal calibration.
 *
 * Conformal prediction turns any forecaster into one with a calibrated interval:
 * the interval width is a quantile of the errors the model really made recently.
 * The adaptive step (Gibbs & Candès, 2021) nudges the working level after every
 * point, so the long-run miss rate returns to the target when the data drifts.
 */
export class ConformalCalibrator {
  private readonly scores: number[] = [];
  private sorted: number[] = [];
  private level: number;

  constructor(
    private target: number,
    private readonly rate: number,
    private readonly capacity: number
  ) {
    this.level = target;
  }

  get size() {
    return this.scores.length;
  }

  get workingLevel() {
    return this.level;
  }

  /** Radius that should contain a new error with probability 1 - level. */
  radius(): number {
    const n = this.sorted.length;
    if (n === 0) {
      return Infinity;
    }
    const rank = Math.ceil((n + 1) * (1 - this.level));
    if (rank <= n) {
      return this.sorted[Math.max(rank, 1) - 1];
    }
    // More certainty than n samples can give. Theory says "infinite"; a finite
    // margin above the worst recent error keeps the detector useful instead.
    return this.sorted[n - 1] * 1.25;
  }

  /** Largest error in memory. */
  get worst(): number {
    return this.sorted[this.sorted.length - 1] ?? 0;
  }

  /** Share of recent errors at least this large: small means surprising. */
  pValue(score: number): number {
    const n = this.sorted.length;
    return (n - lowerBound(this.sorted, score) + 1) / (n + 1);
  }

  observe(score: number, missed: boolean) {
    this.level += this.rate * (this.target - (missed ? 1 : 0));
    this.level = Math.min(Math.max(this.level, this.target / 3), Math.min(0.5, this.target * 5));
    this.add(score);
  }

  add(score: number) {
    this.scores.push(score);
    this.sorted.splice(lowerBound(this.sorted, score), 0, score);
    if (this.scores.length > this.capacity) {
      const old = this.scores.shift()!;
      this.sorted.splice(lowerBound(this.sorted, old), 1);
    }
  }
}

/** First index whose value is >= x in an ascending array. */
export function lowerBound(sorted: number[], x: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < x) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo;
}
