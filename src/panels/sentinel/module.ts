import { PanelPlugin } from '@grafana/data';
import { SentinelPanel } from './SentinelPanel';
import { SentinelOptions } from './types';

export const plugin = new PanelPlugin<SentinelOptions>(SentinelPanel).setPanelOptions((builder) =>
  builder
    .addSliderInput({
      path: 'budget',
      name: 'Alarm budget (%)',
      description: 'Share of ordinary points you accept as alarms. Lower means fewer alarms, but more missed problems.',
      defaultValue: 0.5,
      settings: { min: 0.1, max: 5, step: 0.1 },
    })
    .addRadio({
      path: 'language',
      name: 'Explanation language',
      defaultValue: 'en',
      settings: {
        options: [
          { value: 'en', label: 'English' },
          { value: 'tr', label: 'Türkçe' },
        ],
      },
    })
    .addBooleanSwitch({ path: 'showBand', name: 'Show normal range', defaultValue: true })
    .addBooleanSwitch({ path: 'showOthers', name: 'Show other series', defaultValue: true })
    .addBooleanSwitch({ path: 'showEvents', name: 'Show event list', defaultValue: true })
    .addSliderInput({ path: 'lineWidth', name: 'Line width', defaultValue: 2, settings: { min: 1, max: 5, step: 0.5 } })
);
