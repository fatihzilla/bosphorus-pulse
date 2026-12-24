import { getMetricLabel } from '@superset-ui/core';
var DEFAULT_SERIES = 'All rows';

/** Turns long rows (time, series, value) into one sorted series per name. */
export function toSeries(rows, time, metric, series) {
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
export default function transformProps(chartProps) {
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
    series: toSeries(queriesData[0].data, timeColumn, getMetricLabel(metric), seriesColumn)
  };
}