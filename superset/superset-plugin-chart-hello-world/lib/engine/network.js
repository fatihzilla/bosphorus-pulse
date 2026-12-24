"use strict";

exports.__esModule = true;
exports.TinyNetwork = void 0;
var _random = require("./random");
var HUBER_DELTA = 1;
var BETA1 = 0.9;
var BETA2 = 0.999;
var EPSILON = 1e-8;

/**
 * One-hidden-layer neural network (tanh -> linear, one output) trained with Adam
 * on the Huber loss. It is written by hand so the whole model stays in the
 * browser, adds no megabytes to the plugin, and can be read in one sitting.
 */
class TinyNetwork {
  constructor(inputs, hidden, seed) {
    if (seed === void 0) {
      seed = 1;
    }
    this.inputs = void 0;
    this.hidden = void 0;
    /** Flat layout: hidden weights + biases, then output weights + bias. */
    this.weights = void 0;
    this.m = void 0;
    this.v = void 0;
    this.grad = void 0;
    this.activations = void 0;
    this.updates = 0;
    this.inputs = inputs;
    this.hidden = hidden;
    var size = hidden * (inputs + 1) + hidden + 1;
    var random = (0, _random.createRandom)(seed);
    var scale = Math.sqrt(6 / (inputs + hidden));
    this.weights = Float64Array.from({
      length: size
    }, () => (random() * 2 - 1) * scale);
    // The output layer starts at zero, so an untrained network predicts "no change".
    this.weights.fill(0, hidden * (inputs + 1));
    this.m = new Float64Array(size);
    this.v = new Float64Array(size);
    this.grad = new Float64Array(size);
    this.activations = new Float64Array(hidden);
  }
  predict(x) {
    var {
      inputs,
      hidden,
      weights,
      activations
    } = this;
    var out = hidden * (inputs + 1);
    var y = weights[out + hidden];
    for (var h = 0; h < hidden; h++) {
      var row = h * (inputs + 1);
      var sum = weights[row + inputs];
      for (var i = 0; i < inputs; i++) {
        sum += weights[row + i] * x[i];
      }
      activations[h] = Math.tanh(sum);
      y += weights[out + h] * activations[h];
    }
    return y;
  }

  /** One gradient step on one example. Returns the error before the step. */
  learn(x, target, rate) {
    var {
      inputs,
      hidden,
      weights,
      grad,
      activations
    } = this;
    var error = this.predict(x) - target;
    var slope = Math.max(-HUBER_DELTA, Math.min(HUBER_DELTA, error));
    var out = hidden * (inputs + 1);
    grad[out + hidden] = slope;
    for (var h = 0; h < hidden; h++) {
      grad[out + h] = slope * activations[h];
      var back = slope * weights[out + h] * (1 - activations[h] * activations[h]);
      var row = h * (inputs + 1);
      for (var i = 0; i < inputs; i++) {
        grad[row + i] = back * x[i];
      }
      grad[row + inputs] = back;
    }
    this.adam(rate);
    return error;
  }
  adam(rate) {
    var {
      weights,
      grad,
      m,
      v
    } = this;
    this.updates++;
    var c1 = 1 - Math.pow(BETA1, this.updates);
    var c2 = 1 - Math.pow(BETA2, this.updates);
    for (var i = 0; i < weights.length; i++) {
      m[i] = BETA1 * m[i] + (1 - BETA1) * grad[i];
      v[i] = BETA2 * v[i] + (1 - BETA2) * grad[i] * grad[i];
      weights[i] -= rate * (m[i] / c1) / (Math.sqrt(v[i] / c2) + EPSILON);
    }
  }
}
exports.TinyNetwork = TinyNetwork;