import { ChartProps, getMetricLabel } from '@superset-ui/core';
import { NumericSeries } from '../engine/audit';

type Row = Record<string, string | number | null>;

const DEFAULT_SERIES = 'All rows';

/** Turns long rows (time, series, value) into one sorted series per name. */
export function toSeries(
  rows: Row[],
  time: string,
  metric: string,
  series?: string,
): NumericSeries[] {
  const groups = new Map<string, NumericSeries>();
  rows.forEach(row => {
    const raw = row[time];
    const at = typeof raw === 'number' ? raw : Date.parse(String(raw));
    const value = row[metric];
    if (!Number.isFinite(at) || typeof value !== 'number') {
      return;
    }
    const name = series ? String(row[series]) : DEFAULT_SERIES;
    const group = groups.get(name) ?? { name, times: [], values: [] };
    group.times.push(at);
    group.values.push(value);
    groups.set(name, group);
  });
  return Array.from(groups.values()).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

export default function transformProps(chartProps: ChartProps) {
  const { width, height, formData, queriesData } = chartProps;
  const { timeColumn, seriesColumn, metric, budget, showBand } = formData;
  return {
    width,
    height,
    budget: Number(budget ?? 0.5),
    showBand: showBand !== false,
    series: toSeries(
      queriesData[0].data as Row[],
      timeColumn,
      getMetricLabel(metric),
      seriesColumn,
    ),
  };
}
