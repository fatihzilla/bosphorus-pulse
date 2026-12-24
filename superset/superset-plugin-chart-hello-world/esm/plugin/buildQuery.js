function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
import { buildQueryContext } from '@superset-ui/core';

/** One row per time and series, oldest first. */
export default function buildQuery(formData) {
  var {
    time_column: time,
    series_column: series,
    metric
  } = formData;
  return buildQueryContext(formData, base => [_extends({}, base, {
    columns: [time, series].filter(Boolean),
    metrics: [metric],
    orderby: [[time, true]]
  })]);
}