import { PanelPlugin } from '@grafana/data';
import { BoardOptions, BoardPanel } from './BoardPanel';

export const plugin = new PanelPlugin<BoardOptions>(BoardPanel).setPanelOptions((builder) =>
  builder
    .addSelect({
      path: 'statistic',
      name: 'Value',
      defaultValue: 'last',
      settings: {
        options: [
          { value: 'last', label: 'Latest' },
          { value: 'mean', label: 'Mean' },
          { value: 'max', label: 'Maximum' },
          { value: 'min', label: 'Minimum' },
        ],
      },
    })
    .addRadio({
      path: 'order',
      name: 'Order',
      defaultValue: 'high',
      settings: {
        options: [
          { value: 'high', label: 'Highest first' },
          { value: 'low', label: 'Lowest first' },
          { value: 'name', label: 'Name' },
        ],
      },
    })
    .addTextInput({
      path: 'variable',
      name: 'Dashboard variable to filter',
      description: 'Clicking a row sets this variable. Leave empty to turn clicking off.',
      defaultValue: 'station',
    })
    .addBooleanSwitch({ path: 'showSparkline', name: 'Show sparklines', defaultValue: true })
);
