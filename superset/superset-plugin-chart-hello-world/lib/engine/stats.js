"use strict";

exports.__esModule = true;
exports.median = median;
exports.range = range;
exports.robustSpread = robustSpread;
function median(values) {
  if (values.length === 0) {
    return NaN;
  }
  var s = [...values].sort((a, b) => a - b);
  var mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Median absolute deviation, scaled to match a standard deviation. */
function robustSpread(values) {
  var m = median(values);
  return 1.4826 * median(values.map(v => Math.abs(v - m)));
}
function range(values) {
  return Math.max(...values) - Math.min(...values);
}