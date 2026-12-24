import React from 'react';
import { QueryEditorProps } from '@grafana/data';
import { getTemplateSrv } from '@grafana/runtime';
import { Combobox, ComboboxOption, InlineField, InlineFieldRow, MultiCombobox } from '@grafana/ui';
import { Credit } from '../shared/Credit';
import { PulseDataSource } from './datasource';
import { Bucket, DEFAULT_QUERY, Metric, METRICS, Operation, PulseOptions, PulseQuery, Source, STATIONS } from './types';

type Props = QueryEditorProps<PulseDataSource, PulseQuery, PulseOptions>;

const SOURCES: Array<ComboboxOption<Source>> = [
  { value: 'live', label: 'Live station', description: 'REST history, then WebSocket updates' },
  { value: 'history', label: 'Station history', description: 'REST only, simulated data' },
  { value: 'openmeteo', label: 'Open-Meteo', description: 'Real hourly data for the same places' },
  { value: 'sample', label: 'Offline sample', description: 'Bundled JSON file, no network needed' },
  { value: 'faults', label: 'Injected faults', description: 'The true fault times of the simulator' },
];
const METRIC_OPTIONS = (Object.keys(METRICS) as Metric[]).map((value) => ({ value, label: METRICS[value].label }));
const STEPS = [1, 2, 5, 10, 30].map((value) => ({ value, label: `${value} s` }));
const BUCKETS: Array<ComboboxOption<Bucket>> = [
  { value: 'none', label: 'Raw points' },
  { value: 'avg', label: 'Average' },
  { value: 'min', label: 'Minimum' },
  { value: 'max', label: 'Maximum' },
];
const WIDTHS = [
  { value: 10, label: '10 s' },
  { value: 30, label: '30 s' },
  { value: 60, label: '1 min' },
  { value: 300, label: '5 min' },
  { value: 3600, label: '1 hour' },
  { value: 86400, label: '1 day' },
];
const OPERATIONS: Array<ComboboxOption<Operation>> = [
  { value: 'none', label: 'None' },
  { value: 'smooth', label: 'Moving average' },
  { value: 'rate', label: 'Change per minute' },
];

export function QueryEditor({ query, onChange, onRunQuery }: Props) {
  const q = { ...DEFAULT_QUERY, ...query };
  const update = (change: Partial<PulseQuery>) => {
    onChange({ ...q, ...change });
    onRunQuery();
  };
  const id = (name: string) => `pulse-${name}-${q.refId}`;
  const stationOptions = [
    ...STATIONS.map((s) => ({ value: s.id, label: s.name })),
    ...getTemplateSrv()
      .getVariables()
      .map((v) => ({ value: `$${v.name}`, label: `$${v.name}` })),
  ];
  const fromStation = q.source === 'live' || q.source === 'history';
  const hasValues = q.source !== 'faults';

  return (
    <>
      <InlineFieldRow>
        <InlineField label="Source" labelWidth={12}>
          <Combobox
            id={id('source')}
            width={24}
            options={SOURCES}
            value={q.source}
            onChange={(v) => update({ source: v.value })}
          />
        </InlineField>
        <InlineField label="Metric" labelWidth={12}>
          <Combobox
            id={id('metric')}
            width={20}
            options={METRIC_OPTIONS}
            value={q.metric}
            onChange={(v) => update({ metric: v.value })}
          />
        </InlineField>
        <InlineField
          label="Stations"
          labelWidth={12}
          tooltip="Leave empty for all stations. Dashboard variables work too."
        >
          <MultiCombobox
            id={id('stations')}
            width={40}
            placeholder="All stations"
            options={stationOptions}
            value={q.stations}
            onChange={(v) => update({ stations: v.map((o) => o.value) })}
          />
        </InlineField>
      </InlineFieldRow>
      {hasValues && (
        <InlineFieldRow>
          {fromStation && (
            <InlineField label="Step" labelWidth={12} tooltip="Raised automatically when the time range is long.">
              <Combobox
                id={id('step')}
                width={24}
                options={STEPS}
                value={q.step}
                onChange={(v) => update({ step: v.value })}
              />
            </InlineField>
          )}
          <InlineField label="Aggregate" labelWidth={12}>
            <Combobox
              id={id('bucket')}
              width={20}
              options={BUCKETS}
              value={q.bucket}
              onChange={(v) => update({ bucket: v.value })}
            />
          </InlineField>
          {q.bucket !== 'none' && (
            <InlineField label="Every" labelWidth={12}>
              <Combobox
                id={id('width')}
                width={16}
                options={WIDTHS}
                value={q.bucketSeconds}
                onChange={(v) => update({ bucketSeconds: v.value })}
              />
            </InlineField>
          )}
          <InlineField label="Operation" labelWidth={12}>
            <Combobox
              id={id('operation')}
              width={24}
              options={OPERATIONS}
              value={q.operation}
              onChange={(v) => update({ operation: v.value })}
            />
          </InlineField>
        </InlineFieldRow>
      )}
      <Credit compact />
    </>
  );
}
