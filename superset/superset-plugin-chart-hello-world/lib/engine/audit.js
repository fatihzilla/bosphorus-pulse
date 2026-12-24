"use strict";

exports.__esModule = true;
exports.Auditor = void 0;
exports.crossCheck = crossCheck;
exports.groupEvents = groupEvents;
exports.samplePeriod = samplePeriod;
var _detector = require("./detector");
var _stats = require("./stats");
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/** Alarms closer than this many samples belong to one event. */
var MERGE_GAP = 4;
/** Points read on each side of an event to see whether the level came back. */
var LEVEL_POINTS = 3;
/** A neighbour "agrees" when its own error is among its 5 % most unusual. */
var AGREE_P = 0.05;
var AGREE_WINDOW = 2;
function samplePeriod(times) {
  var gaps = [];
  for (var i = Math.max(1, times.length - 200); i < times.length; i++) {
    gaps.push(times[i] - times[i - 1]);
  }
  return (0, _stats.median)(gaps) || 1;
}

/** True when the values after an event stayed closer to the event than to the old level. */
function levelMoved(judgements, start, end, peak) {
  var first = judgements.findIndex(j => j.time === start);
  var last = judgements.findIndex(j => j.time === end);
  var before = judgements.slice(Math.max(0, first - LEVEL_POINTS), first).map(j => j.value);
  var after = judgements.slice(last + 1, last + 1 + LEVEL_POINTS).map(j => j.value);
  if (before.length === 0 || after.length < LEVEL_POINTS) {
    return last - first >= LEVEL_POINTS;
  }
  var old = (0, _stats.median)(before);
  return Math.abs((0, _stats.median)(after) - old) > 0.5 * Math.abs(peak - old);
}
function groupEvents(series, judgements, period) {
  var events = [];
  var open = [];
  var close = () => {
    if (open.length === 0) {
      return;
    }
    var start = open[0].time;
    var end = open[open.length - 1].time;
    var surprising = open.filter(j => !j.frozen);
    var frozen = open.length - surprising.length >= Math.max(2, open.length / 2);
    var pool = frozen || surprising.length === 0 ? open : surprising;
    var peak = pool.reduce((a, b) => b.severity > a.severity ? b : a);
    var shape = frozen ? 'freeze' : levelMoved(judgements, start, end, peak.value) ? 'shift' : 'spike';
    events.push({
      id: series + "@" + start,
      series,
      start,
      end,
      shape,
      peak,
      verdict: 'unknown',
      agreeing: [],
      compared: 0
    });
    open = [];
  };
  for (var j of judgements) {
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
function crossCheck(event, others, period) {
  var agreeing = [];
  var compared = 0;
  var reach = AGREE_WINDOW * period;
  for (var other of others) {
    var near = other.judgements.filter(j => j.time >= event.start - reach && j.time <= event.start + reach);
    if (near.length === 0) {
      continue;
    }
    compared++;
    if (near.some(j => j.p <= AGREE_P && !j.frozen)) {
      agreeing.push(other.series.name);
    }
  }
  var verdict = 'unknown';
  if (event.shape === 'freeze') {
    verdict = 'sensor';
  } else if (compared >= 2) {
    verdict = agreeing.length / compared > 0.5 ? 'city' : 'sensor';
  }
  return _extends({}, event, {
    verdict,
    agreeing,
    compared
  });
}

/**
 * Keeps one detector per series between renders, so a live stream only costs
 * the new points instead of a full retraining every second.
 */
class Auditor {
  /** @param budgets per-series alarm budgets that replace the common one. */
  constructor(config, budgets) {
    if (config === void 0) {
      config = {};
    }
    if (budgets === void 0) {
      budgets = {};
    }
    this.config = config;
    this.budgets = budgets;
    this.detectors = new Map();
  }
  audit(all) {
    var audits = all.map(s => this.auditOne(s));
    return audits.map(a => {
      var others = audits.filter(o => o !== a && !o.skipped);
      var period = samplePeriod(a.series.times);
      return _extends({}, a, {
        events: a.events.map(e => crossCheck(e, others, period))
      });
    });
  }
  auditOne(series) {
    var {
      times,
      values,
      name
    } = series;
    if (times.length < _detector.MIN_POINTS) {
      return {
        series,
        judgements: [],
        events: [],
        coverage: NaN,
        skipped: 'too-short'
      };
    }
    var known = this.detectors.get(name);
    var detector = known == null ? void 0 : known.detector;
    // Restart when the user moved to other data, not when the live window slid.
    if (!detector || times[0] < known.firstTime || times[0] > detector.lastTime) {
      var _this$config$warmup, _ref, _this$budgets$name;
      var warmup = Math.min((_this$config$warmup = this.config.warmup) != null ? _this$config$warmup : _detector.DEFAULT_CONFIG.warmup, Math.floor(times.length * 0.5));
      detector = new _detector.SeriesDetector(times.slice(0, warmup), values.slice(0, warmup), _extends({}, this.config, {
        budget: (_ref = (_this$budgets$name = this.budgets[name]) != null ? _this$budgets$name : this.config.budget) != null ? _ref : _detector.DEFAULT_CONFIG.budget
      }));
      this.detectors.set(name, {
        detector,
        firstTime: times[0]
      });
      for (var i = warmup; i < times.length; i++) {
        detector.step(times[i], values[i]);
      }
    } else {
      var last = detector.lastTime;
      for (var _i = times.length - 1; _i >= 0 && times[_i] > last; _i--) {
        if (_i === 0 || times[_i - 1] <= last) {
          for (var k = _i; k < times.length; k++) {
            detector.step(times[k], values[k]);
          }
          break;
        }
      }
    }
    var judgements = detector.judgements.filter(j => j.time >= times[0] && j.time <= times[times.length - 1]);
    var inside = judgements.filter(j => j.value >= j.low && j.value <= j.high).length;
    return {
      series,
      judgements,
      events: groupEvents(name, judgements, samplePeriod(times)),
      coverage: judgements.length ? inside / judgements.length : NaN
    };
  }
}
exports.Auditor = Auditor;