import _pt from "prop-types";
var _templateObject;
function _taggedTemplateLiteralLoose(e, t) { return t || (t = e.slice(0)), e.raw = t, e; }
import React, { useMemo, useState } from 'react';
import { styled } from '@superset-ui/core';
import { Auditor } from './engine/audit';
var COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
var EVENT_COLOR = {
  sensor: '#dc3c3d',
  city: '#fbb315',
  unknown: '#f18a59'
};
var SHAPE = {
  spike: 'Spike',
  shift: 'Level shift',
  freeze: 'Frozen reading'
};
var MARGIN = {
  top: 8,
  right: 12,
  bottom: 22,
  left: 44
};
var HEADER = 62;
var FOOTER = 22;
var Panel = styled.div(_templateObject || (_templateObject = _taggedTemplateLiteralLoose(["\n  font-size: 12px;\n  overflow: hidden;\n  color: ", ";\n  .chips {\n    display: flex;\n    gap: 6px;\n    height: 28px;\n    overflow-x: auto;\n  }\n  .chips button {\n    display: inline-flex;\n    align-items: center;\n    gap: 6px;\n    height: 24px;\n    padding: 0 10px;\n    border: 1px solid ", ";\n    border-radius: 12px;\n    background: transparent;\n    white-space: nowrap;\n    cursor: pointer;\n  }\n  .chips button[aria-pressed='true'] {\n    background: ", ";\n    font-weight: 600;\n  }\n  .chips i {\n    width: 8px;\n    height: 8px;\n    border-radius: 4px;\n  }\n  .story {\n    height: ", "px;\n    line-height: 16px;\n    overflow: hidden;\n  }\n  text {\n    font-size: 11px;\n    fill: ", ";\n  }\n  .credit {\n    height: ", "px;\n    line-height: ", "px;\n  }\n"])), _ref => {
  var {
    theme
  } = _ref;
  return theme.colors.grayscale.dark1;
}, _ref2 => {
  var {
    theme
  } = _ref2;
  return theme.colors.grayscale.light2;
}, _ref3 => {
  var {
    theme
  } = _ref3;
  return theme.colors.grayscale.light3;
}, HEADER - 28, _ref4 => {
  var {
    theme
  } = _ref4;
  return theme.colors.grayscale.base;
}, FOOTER, FOOTER);
var path = points => points.map((_ref5, i) => {
  var [x, y] = _ref5;
  return "" + (i ? 'L' : 'M') + x.toFixed(1) + "," + y.toFixed(1);
}).join('');
var clock = time => new Date(time).toISOString().slice(11, 19);
export function describe(event) {
  var {
    peak,
    series,
    shape,
    verdict,
    agreeing,
    compared
  } = event;
  var reading = shape === 'freeze' ? series + " got stuck at " + peak.value.toFixed(1) + "." : series + " read " + peak.value.toFixed(1) + ", but the model expected " + peak.expected.toFixed(1) + " (normal range " + peak.low.toFixed(1) + " to " + peak.high.toFixed(1) + ").";
  var cause = {
    sensor: shape === 'freeze' ? 'A working sensor always shows some noise, so check this sensor first.' : agreeing.length + " of " + compared + " other series changed too, so check this sensor first.",
    city: agreeing.length + " of " + compared + " other series changed too, so this looks like a real change.",
    unknown: 'At least two more series are needed to compare.'
  }[verdict];
  return SHAPE[shape] + " at " + clock(event.start) + ". " + reading + " " + cause;
}
export default function SentinelChart(_ref6) {
  var _audits$find, _current$events$find;
  var {
    width,
    height,
    budget,
    showBand,
    series
  } = _ref6;
  var [chosen, setChosen] = useState('');
  var [eventId, setEventId] = useState('');
  var audits = useMemo(() => new Auditor({
    budget: budget / 100
  }).audit(series), [series, budget]);
  var current = (_audits$find = audits.find(a => a.series.name === chosen)) != null ? _audits$find : audits[0];
  var credit = /*#__PURE__*/React.createElement("div", {
    className: "credit"
  }, /*#__PURE__*/React.createElement("b", null, "Developed by Muhammet Fatih Engin"), " \xB7 MIS 233 \xB7 Fall 2026");
  if (!current || audits.every(a => a.skipped)) {
    return /*#__PURE__*/React.createElement(Panel, {
      style: {
        width,
        height
      }
    }, /*#__PURE__*/React.createElement("p", null, "This chart needs a time column and at least 48 numeric points."), credit);
  }
  var selected = (_current$events$find = current.events.find(e => e.id === eventId)) != null ? _current$events$find : current.events[current.events.length - 1];
  var plotHeight = Math.max(80, height - HEADER - FOOTER);
  var all = audits.reduce((m, a) => m.concat(a.series.values), []);
  var low = all.reduce((m, v) => Math.min(m, v), Infinity);
  var high = all.reduce((m, v) => Math.max(m, v), -Infinity);
  var start = Math.min(...audits.map(a => {
    var _a$series$times$;
    return (_a$series$times$ = a.series.times[0]) != null ? _a$series$times$ : Infinity;
  }));
  var end = Math.max(...audits.map(a => {
    var _a$series$times;
    return (_a$series$times = a.series.times[a.series.times.length - 1]) != null ? _a$series$times : -Infinity;
  }));
  var right = width - MARGIN.right;
  var bottom = plotHeight - MARGIN.bottom;
  var x = t => MARGIN.left + (t - start) / (end - start || 1) * (right - MARGIN.left);
  var y = v => bottom - (v - low) / (high - low || 1) * (bottom - MARGIN.top);
  var color = a => COLORS[audits.indexOf(a) % COLORS.length];
  var line = a => path(a.series.times.map((t, i) => [x(t), y(a.series.values[i])]));
  var clamp = v => Math.min(high, Math.max(low, v));
  var {
    judgements
  } = current;
  return /*#__PURE__*/React.createElement(Panel, {
    style: {
      width,
      height
    }
  }, /*#__PURE__*/React.createElement("div", {
    className: "chips",
    role: "group",
    "aria-label": "Series"
  }, audits.map(a => /*#__PURE__*/React.createElement("button", {
    key: a.series.name,
    type: "button",
    "aria-pressed": a === current,
    onClick: () => setChosen(a.series.name)
  }, /*#__PURE__*/React.createElement("i", {
    style: {
      background: color(a)
    }
  }), a.series.name, " ", a.events.length || ''))), /*#__PURE__*/React.createElement("div", {
    className: "story",
    "aria-live": "polite"
  }, selected ? describe(selected) : 'No unusual events in this series.'), /*#__PURE__*/React.createElement("svg", {
    width: width,
    height: plotHeight,
    role: "img",
    "aria-label": current.series.name + ": " + current.events.length + " unusual events"
  }, [0, 0.25, 0.5, 0.75, 1].map(share => {
    var v = low + share * (high - low);
    return /*#__PURE__*/React.createElement("g", {
      key: share
    }, /*#__PURE__*/React.createElement("line", {
      x1: MARGIN.left,
      x2: right,
      y1: y(v),
      y2: y(v),
      stroke: "#8884"
    }), /*#__PURE__*/React.createElement("text", {
      x: MARGIN.left - 6,
      y: y(v) + 4,
      textAnchor: "end"
    }, v.toFixed(1)));
  }), [0.1, 0.3, 0.5, 0.7, 0.9].map(share => /*#__PURE__*/React.createElement("text", {
    key: share,
    x: x(start + share * (end - start)),
    y: plotHeight - 6,
    textAnchor: "middle"
  }, clock(start + share * (end - start)))), current.events.map(e => /*#__PURE__*/React.createElement("rect", {
    key: e.id,
    x: x(e.start) - 3,
    width: Math.max(6, x(e.end) - x(e.start) + 6),
    y: MARGIN.top,
    height: bottom - MARGIN.top,
    fill: EVENT_COLOR[e.verdict],
    opacity: e === selected ? 0.3 : 0.13
  })), showBand && judgements.length > 1 && /*#__PURE__*/React.createElement("path", {
    d: path([...judgements.map(j => [x(j.time), y(clamp(j.high))]), ...judgements.map(j => [x(j.time), y(clamp(j.low))]).reverse()]) + "Z",
    fill: color(current),
    opacity: 0.2
  }), audits.filter(a => a !== current).map(a => /*#__PURE__*/React.createElement("path", {
    key: a.series.name,
    d: line(a),
    fill: "none",
    stroke: color(a),
    opacity: 0.35
  })), /*#__PURE__*/React.createElement("path", {
    d: line(current),
    fill: "none",
    stroke: color(current),
    strokeWidth: 2
  }), current.events.map(e => /*#__PURE__*/React.createElement("circle", {
    key: e.id,
    cx: x(e.peak.time),
    cy: y(e.peak.value),
    r: 6,
    fill: EVENT_COLOR[e.verdict],
    stroke: "#fff",
    strokeWidth: 2,
    style: {
      cursor: 'pointer'
    },
    onClick: () => setEventId(e.id)
  }, /*#__PURE__*/React.createElement("title", null, describe(e))))), credit);
}
SentinelChart.propTypes = {
  width: _pt.number.isRequired,
  height: _pt.number.isRequired,
  budget: _pt.number.isRequired,
  showBand: _pt.bool.isRequired,
  series: _pt.array.isRequired
};