"use strict";

exports.__esModule = true;
exports.createRandom = createRandom;
/** Small seeded generator (mulberry32), so training is repeatable. */
function createRandom(seed) {
  var a = seed >>> 0;
  return () => {
    a = a + 0x6d2b79f5 >>> 0;
    var t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}