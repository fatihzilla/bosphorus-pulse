"use strict";

exports.__esModule = true;
exports.default = buildQuery;
var _core = require("@superset-ui/core");
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
/** One row per time and series, oldest first. */
function buildQuery(formData) {
  var {
    time_column: time,
    series_column: series,
    metric
  } = formData;
  return (0, _core.buildQueryContext)(formData, base => [_extends({}, base, {
    columns: [time, series].filter(Boolean),
    metrics: [metric],
    orderby: [[time, true]]
  })]);
}