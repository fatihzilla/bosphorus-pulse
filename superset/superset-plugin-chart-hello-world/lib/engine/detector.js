"use strict";

exports.__esModule = true;
exports.SeriesDetector = exports.MIN_POINTS = exports.DEFAULT_CONFIG = void 0;
var _conformal = require("./conformal");
var _network = require("./network");
var _stats = require("./stats");
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
var DEFAULT_CONFIG = exports.DEFAULT_CONFIG = {
  budget: 0.005,
  lags: 8,
  hidden: 10,
  warmup: 120,
  epochs: 40,
  seed: 7
};
var MIN_POINTS = exports.MIN_POINTS = 48;
var DAY_MS = 86400000;
var LEARNING_RATE = 0.01;
var ONLINE_RATE = 0.001;
var ADAPTATION = 0.005;
var CALIBRATION_SIZE = 800;
/** Warm-up errors above this many times the median are treated as faults. */
var WARMUP_CAP = 6;
var FREEZE_WINDOW = 6;
/** This many alarms in a row mean the level really moved: accept the new normal. */
var REGIME_LENGTH = 6;
/** Judges one time series point by point. Feed points in time order. */
class SeriesDetector {
  constructor(warmupTimes, warmupValues, config) {
    if (config === void 0) {
      config = {};
    }
    this.config = void 0;
    this.judgements = [];
    this.network = void 0;
    this.calibrator = void 0;
    this.recentScores = [];
    this.recentValues = [];
    this.center = 0;
    this.scale = 1;
    this.lags = [];
    this.usualRange = 0;
    this.streak = [];
    this.usesClock = false;
    this.config = _extends({}, DEFAULT_CONFIG, config);
    var {
      lags,
      hidden,
      budget,
      seed,
      epochs
    } = this.config;
    if (warmupValues.length < lags + 10) {
      throw new Error("The detector needs at least " + (lags + 10) + " warm-up points");
    }
    this.network = new _network.TinyNetwork(lags + 2, hidden, seed);
    this.calibrator = new _conformal.ConformalCalibrator(budget, ADAPTATION, CALIBRATION_SIZE);
    this.fit(warmupTimes, warmupValues, epochs);
  }
  get lastTime() {
    return this.judgements.length ? this.judgements[this.judgements.length - 1].time : -Infinity;
  }
  fit(times, values, epochs) {
    var {
      lags
    } = this.config;
    // Over a few minutes the time of day is constant, so it could only mislead.
    this.usesClock = times[times.length - 1] - times[0] >= DAY_MS / 2;
    this.center = (0, _stats.median)(values);
    // A constant warm-up has zero spread; fall back to 1 so nothing divides by zero.
    this.scale = (0, _stats.robustSpread)(values) || (0, _stats.range)(values) || 1;
    var z = values.map(v => (v - this.center) / this.scale);
    // Train on the first 60 %, calibrate on the rest: errors on data the network
    // has already seen would be too small and the interval too narrow.
    var split = Math.max(lags + 5, Math.floor(z.length * 0.6));
    for (var e = 0; e < epochs; e++) {
      var rate = LEARNING_RATE * (1 - 0.9 * e / epochs);
      for (var i = lags; i < split; i++) {
        this.network.learn(this.features(z.slice(i - lags, i), times[i]), z[i] - z[i - 1], rate);
      }
    }
    var scores = [];
    for (var _i = split; _i < z.length; _i++) {
      var predicted = z[_i - 1] + this.network.predict(this.features(z.slice(_i - lags, _i), times[_i]));
      scores.push(Math.abs(z[_i] - predicted));
    }
    // The warm-up can contain a fault too. Cap its errors, or one early spike
    // would make the detector accept anything afterwards.
    var cap = WARMUP_CAP * (0, _stats.median)(scores) || Infinity;
    scores.forEach(s => this.remember(Math.min(s, cap)));
    var ranges = [];
    for (var _i2 = FREEZE_WINDOW; _i2 <= values.length; _i2++) {
      ranges.push((0, _stats.range)(values.slice(_i2 - FREEZE_WINDOW, _i2)));
    }
    this.usualRange = (0, _stats.median)(ranges);
    this.lags = z.slice(-lags);
    this.recentValues.push(...values.slice(-FREEZE_WINDOW));
  }
  remember(score) {
    this.calibrator.add(score);
    this.keepScore(score);
  }
  keepScore(score) {
    this.recentScores.push(score);
    if (this.recentScores.length > 100) {
      this.recentScores.shift();
    }
  }

  /** Inputs: latest level, distance of older lags from it, and the time of day. */
  features(window, time) {
    var n = window.length;
    var x = new Float64Array(n + 2);
    var latest = window[n - 1];
    x[0] = latest * 0.3;
    for (var k = 1; k < n; k++) {
      x[k] = window[n - 1 - k] - latest;
    }
    if (this.usesClock) {
      var angle = 2 * Math.PI * (time % DAY_MS) / DAY_MS;
      x[n] = Math.sin(angle);
      x[n + 1] = Math.cos(angle);
    }
    return x;
  }
  step(time, value) {
    var {
      lags
    } = this.config;
    var z = (value - this.center) / this.scale;
    var latest = this.lags[lags - 1];
    var x = this.features(this.lags, time);
    var expected = latest + this.network.predict(x);
    var score = Math.abs(z - expected);
    var radius = this.calibrator.radius();
    var surprising = score > radius;
    this.recentValues.push(value);
    if (this.recentValues.length > FREEZE_WINDOW) {
      this.recentValues.shift();
    }
    var frozen = this.usualRange > 0 && (0, _stats.range)(this.recentValues) < this.usualRange * 0.02;
    var typical = (0, _stats.median)(this.recentScores) || 1e-9;
    var judgement = {
      time,
      value,
      expected: expected * this.scale + this.center,
      low: (expected - radius) * this.scale + this.center,
      high: (expected + radius) * this.scale + this.center,
      p: this.calibrator.pValue(score),
      alarm: surprising || frozen,
      frozen,
      severity: score / typical,
      influences: surprising ? this.explainForecast(x) : []
    };
    this.judgements.push(judgement);
    this.adapt(x, z, expected, radius, score, surprising);
    return judgement;
  }
  adapt(x, z, expected, radius, score, surprising) {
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
      var recent = this.streak.slice(-this.config.lags);
      var pad = Array.from({
        length: this.config.lags - recent.length
      }, () => recent[0]);
      this.lags = [...pad, ...recent];
      this.streak = [];
      return;
    }
    // Keep a wild value out of the model's memory, or one spike would spoil the
    // next forecasts and ring the alarm several times.
    this.pushLag(Math.max(expected - radius, Math.min(expected + radius, z)));
  }
  pushLag(z) {
    this.lags.push(z);
    this.lags.shift();
  }

  /** Occlusion test: silence one group of inputs and see how the forecast moves. */
  explainForecast(x) {
    var n = this.config.lags;
    var full = this.network.predict(x);
    var groups = [['latest', [0]], ['trend', [1, 2]], ['history', Array.from({
      length: n - 3
    }, (_, i) => i + 3)], ['clock', [n, n + 1]]];
    return groups.map(_ref => {
      var [name, indexes] = _ref;
      var muted = Float64Array.from(x);
      indexes.forEach(i => muted[i] = 0);
      return {
        name,
        effect: (full - this.network.predict(muted)) * this.scale
      };
    }).sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  }
}
exports.SeriesDetector = SeriesDetector;