"use strict";

exports.__esModule = true;
exports.default = transformProps;
exports.toSeries = toSeries;
var _core = require("@superset-ui/core");
var DEFAULT_SERIES = 'All rows';

/** Turns long rows (time, series, value) into one sorted series per name. */
function toSeries(rows, time, metric, series) {
  var groups = new Map();
  rows.forEach(row => {
    var _groups$get;
    var raw = row[time];
    var at = typeof raw === 'number' ? raw : Date.parse(String(raw));
    var value = row[metric];
    if (!Number.isFinite(at) || typeof value !== 'number') {
      return;
    }
    var name = series ? String(row[series]) : DEFAULT_SERIES;
    var group = (_groups$get = groups.get(name)) != null ? _groups$get : {
      name,
      times: [],
      values: []
    };
    group.times.push(at);
    group.values.push(value);
    groups.set(name, group);
  });
  return Array.from(groups.values()).sort((a, b) => a.name.localeCompare(b.name));
}
function transformProps(chartProps) {
  var {
    width,
    height,
    formData,
    queriesData
  } = chartProps;
  var {
    timeColumn,
    seriesColumn,
    metric,
    budget,
    showBand
  } = formData;
  return {
    width,
    height,
    budget: Number(budget != null ? budget : 0.5),
    showBand: showBand !== false,
    series: toSeries(queriesData[0].data, timeColumn, (0, _core.getMetricLabel)(metric), seriesColumn)
  };
}