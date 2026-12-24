import { t, validateNonEmpty } from '@superset-ui/core';
import {
  ControlPanelConfig,
  sharedControls,
} from '@superset-ui/chart-controls';

const config: ControlPanelConfig = {
  controlPanelSections: [
    {
      label: t('Query'),
      expanded: true,
      controlSetRows: [
        [
          {
            name: 'time_column',
            config: {
              ...sharedControls.entity,
              label: t('Time column'),
              description: t('Date and time of each reading'),
              validators: [validateNonEmpty],
            },
          },
        ],
        [
          {
            name: 'series_column',
            config: {
              ...sharedControls.entity,
              label: t('Series column'),
              description: t('One line per value, for example one per sensor'),
              validators: [],
            },
          },
        ],
        ['metric'],
        ['adhoc_filters'],
        [{ name: 'row_limit', config: sharedControls.row_limit }],
      ],
    },
    {
      label: t('Detector'),
      expanded: true,
      controlSetRows: [
        [
          {
            name: 'budget',
            config: {
              type: 'SliderControl',
              label: t('Alarm budget (%)'),
              description: t(
                'Share of ordinary points you accept as alarms',
              ),
              default: 0.5,
              min: 0.1,
              max: 5,
              step: 0.1,
              renderTrigger: true,
            },
          },
        ],
        [
          {
            name: 'show_band',
            config: {
              type: 'CheckboxControl',
              label: t('Show normal range'),
              default: true,
              renderTrigger: true,
            },
          },
        ],
      ],
    },
  ],
};

export default config;
