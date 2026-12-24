"use strict";

exports.__esModule = true;
exports.default = void 0;
var _core = require("@superset-ui/core");
var _chartControls = require("@superset-ui/chart-controls");
function _extends() { return _extends = Object.assign ? Object.assign.bind() : function (n) { for (var e = 1; e < arguments.length; e++) { var t = arguments[e]; for (var r in t) ({}).hasOwnProperty.call(t, r) && (n[r] = t[r]); } return n; }, _extends.apply(null, arguments); }
var config = {
  controlPanelSections: [{
    label: (0, _core.t)('Query'),
    expanded: true,
    controlSetRows: [[{
      name: 'time_column',
      config: _extends({}, _chartControls.sharedControls.entity, {
        label: (0, _core.t)('Time column'),
        description: (0, _core.t)('Date and time of each reading'),
        validators: [_core.validateNonEmpty]
      })
    }], [{
      name: 'series_column',
      config: _extends({}, _chartControls.sharedControls.entity, {
        label: (0, _core.t)('Series column'),
        description: (0, _core.t)('One line per value, for example one per sensor'),
        validators: []
      })
    }], ['metric'], ['adhoc_filters'], [{
      name: 'row_limit',
      config: _chartControls.sharedControls.row_limit
    }]]
  }, {
    label: (0, _core.t)('Detector'),
    expanded: true,
    controlSetRows: [[{
      name: 'budget',
      config: {
        type: 'SliderControl',
        label: (0, _core.t)('Alarm budget (%)'),
        description: (0, _core.t)('Share of ordinary points you accept as alarms'),
        default: 0.5,
        min: 0.1,
        max: 5,
        step: 0.1,
        renderTrigger: true
      }
    }], [{
      name: 'show_band',
      config: {
        type: 'CheckboxControl',
        label: (0, _core.t)('Show normal range'),
        default: true,
        renderTrigger: true
      }
    }]]
  }]
};
var _default = exports.default = config;