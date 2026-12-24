import { PanelPlugin } from '@grafana/data';
import { RhythmOptions, RhythmPanel } from './RhythmPanel';

export const plugin = new PanelPlugin<RhythmOptions>(RhythmPanel).setPanelOptions((builder) =>
  builder
    .addRadio({
      path: 'layout',
      name: 'Layout',
      description: 'Auto uses days by hours for ranges over two days, and one strip per series for shorter ones.',
      defaultValue: 'auto',
      settings: {
        options: [
          { value: 'auto', label: 'Auto' },
          { value: 'calendar', label: 'Days by hours' },
          { value: 'strips', label: 'Strips' },
        ],
      },
    })
    .addRadio({
      path: 'reducer',
      name: 'Value of a cell',
      defaultValue: 'mean',
      settings: {
        options: [
          { value: 'mean', label: 'Mean' },
          { value: 'max', label: 'Maximum' },
          { value: 'min', label: 'Minimum' },
        ],
      },
    })
    .addBooleanSwitch({ path: 'showValues', name: 'Show numbers in cells', defaultValue: false })
);
