import { DataSourcePlugin } from '@grafana/data';
import { ConfigEditor } from './ConfigEditor';
import { PulseDataSource } from './datasource';
import { QueryEditor } from './QueryEditor';
import { PulseOptions, PulseQuery } from './types';

export const plugin = new DataSourcePlugin<PulseDataSource, PulseQuery, PulseOptions>(PulseDataSource)
  .setConfigEditor(ConfigEditor)
  .setQueryEditor(QueryEditor);
