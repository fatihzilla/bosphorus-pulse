import { createRandom } from './random';

const HUBER_DELTA = 1;
const BETA1 = 0.9;
const BETA2 = 0.999;
const EPSILON = 1e-8;

/**
 * One-hidden-layer neural network (tanh -> linear, one output) trained with Adam
 * on the Huber loss. It is written by hand so the whole model stays in the
 * browser, adds no megabytes to the plugin, and can be read in one sitting.
 */
export class TinyNetwork {
  readonly inputs: number;
  readonly hidden: number;
  /** Flat layout: hidden weights + biases, then output weights + bias. */
  readonly weights: Float64Array;
  private readonly m: Float64Array;
  private readonly v: Float64Array;
  private readonly grad: Float64Array;
  private readonly activations: Float64Array;
  private updates = 0;

  constructor(inputs: number, hidden: number, seed = 1) {
    this.inputs = inputs;
    this.hidden = hidden;
    const size = hidden * (inputs + 1) + hidden + 1;
    const random = createRandom(seed);
    const scale = Math.sqrt(6 / (inputs + hidden));
    this.weights = Float64Array.from({ length: size }, () => (random() * 2 - 1) * scale);
    // The output layer starts at zero, so an untrained network predicts "no change".
    this.weights.fill(0, hidden * (inputs + 1));
    this.m = new Float64Array(size);
    this.v = new Float64Array(size);
    this.grad = new Float64Array(size);
    this.activations = new Float64Array(hidden);
  }

  predict(x: ArrayLike<number>): number {
    const { inputs, hidden, weights, activations } = this;
    const out = hidden * (inputs + 1);
    let y = weights[out + hidden];
    for (let h = 0; h < hidden; h++) {
      const row = h * (inputs + 1);
      let sum = weights[row + inputs];
      for (let i = 0; i < inputs; i++) {
        sum += weights[row + i] * x[i];
      }
      activations[h] = Math.tanh(sum);
      y += weights[out + h] * activations[h];
    }
    return y;
  }

  /** One gradient step on one example. Returns the error before the step. */
  learn(x: ArrayLike<number>, target: number, rate: number): number {
    const { inputs, hidden, weights, grad, activations } = this;
    const error = this.predict(x) - target;
    const slope = Math.max(-HUBER_DELTA, Math.min(HUBER_DELTA, error));
    const out = hidden * (inputs + 1);
    grad[out + hidden] = slope;
    for (let h = 0; h < hidden; h++) {
      grad[out + h] = slope * activations[h];
      const back = slope * weights[out + h] * (1 - activations[h] * activations[h]);
      const row = h * (inputs + 1);
      for (let i = 0; i < inputs; i++) {
        grad[row + i] = back * x[i];
      }
      grad[row + inputs] = back;
    }
    this.adam(rate);
    return error;
  }

  private adam(rate: number) {
    const { weights, grad, m, v } = this;
    this.updates++;
    const c1 = 1 - Math.pow(BETA1, this.updates);
    const c2 = 1 - Math.pow(BETA2, this.updates);
    for (let i = 0; i < weights.length; i++) {
      m[i] = BETA1 * m[i] + (1 - BETA1) * grad[i];
      v[i] = BETA2 * v[i] + (1 - BETA2) * grad[i] * grad[i];
      weights[i] -= (rate * (m[i] / c1)) / (Math.sqrt(v[i] / c2) + EPSILON);
    }
  }
}
