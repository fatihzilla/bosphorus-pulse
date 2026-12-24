import { NumericSeries } from '../../shared/engine/audit';

export type Statistic = 'last' | 'mean' | 'max' | 'min';
export type Order = 'high' | 'low' | 'name';

export interface Row {
  series: NumericSeries;
  index: number;
  value: number;
  /** Mean of the newest tenth minus mean of the oldest tenth. */
  change: number;
}

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

export function summarize(values: number[], statistic: Statistic): number {
  switch (statistic) {
    case 'last':
      return values[values.length - 1];
    case 'mean':
      return mean(values);
    case 'max':
      return Math.max(...values);
    case 'min':
      return Math.min(...values);
  }
}

export function rankSeries(all: NumericSeries[], statistic: Statistic, order: Order): Row[] {
  const rows = all
    .map((series, index) => ({ series, index }))
    .filter(({ series }) => series.values.length > 0)
    .map(({ series, index }) => {
      const tenth = Math.max(1, Math.floor(series.values.length / 10));
      return {
        series,
        index,
        value: summarize(series.values, statistic),
        change: mean(series.values.slice(-tenth)) - mean(series.values.slice(0, tenth)),
      };
    });
  return rows.sort((a, b) =>
    order === 'name'
      ? a.series.name.localeCompare(b.series.name, 'tr')
      : order === 'high'
        ? b.value - a.value
        : a.value - b.value
  );
}

/** Averages neighbours so that a sparkline has at most `limit` points. */
export function thin(values: number[], limit: number): number[] {
  if (values.length <= limit) {
    return values;
  }
  return Array.from({ length: limit }, (_, i) =>
    mean(values.slice(Math.floor((i * values.length) / limit), Math.floor(((i + 1) * values.length) / limit)))
  );
}
