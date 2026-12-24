import React from 'react';
import { DataSourcePluginOptionsEditorProps } from '@grafana/data';
import { InlineField, Input } from '@grafana/ui';
import { Credit } from '../shared/Credit';
import { DEFAULT_STATION_URL, PulseOptions } from './types';

export function ConfigEditor({ options, onOptionsChange }: DataSourcePluginOptionsEditorProps<PulseOptions>) {
  return (
    <>
      <InlineField
        label="Station URL"
        labelWidth={20}
        tooltip="Address of the sensor station as your browser sees it. The live feed uses the same host."
      >
        <Input
          id="station-url"
          width={50}
          placeholder={DEFAULT_STATION_URL}
          value={options.jsonData.stationUrl ?? ''}
          onChange={(e) =>
            onOptionsChange({ ...options, jsonData: { ...options.jsonData, stationUrl: e.currentTarget.value.trim() } })
          }
        />
      </InlineField>
      <Credit />
    </>
  );
}
