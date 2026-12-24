import { dateTimeForTimeZone } from '@grafana/data';
import { TimeZone } from '@grafana/schema';
import { NumericSeries } from '../../shared/engine/audit';

export type Layout = 'auto' | 'calendar' | 'strips';
export type Reducer = 'mean' | 'max' | 'min';

export interface Cell {
  row: number;
  column: number;
  value: number;
  count: number;
  start: number;
  end: number;
}

export interface Grid {
  rows: string[];
  columns: string[];
  cells: Cell[];
  low: number;
  high: number;
}

const HOUR_MS = 3_600_000;

const reduce: Record<Reducer, (v: number[]) => number> = {
  mean: (v) => v.reduce((a, b) => a + b, 0) / v.length,
  max: (v) => Math.max(...v),
  min: (v) => Math.min(...v),
};

export function chooseLayout(layout: Layout, from: number, to: number): Exclude<Layout, 'auto'> {
  return layout === 'auto' ? (to - from > 48 * HOUR_MS ? 'calendar' : 'strips') : layout;
}

interface Bin {
  values: number[];
  start: number;
  end: number;
}

function finish(rows: string[], columns: string[], bins: Map<string, Bin>, reducer: Reducer): Grid {
  const cells = [...bins.entries()].map(([key, bin]) => {
    const [row, column] = key.split(':').map(Number);
    return {
      row,
      column,
      value: reduce[reducer](bin.values),
      count: bin.values.length,
      start: bin.start,
      end: bin.end,
    };
  });
  const values = cells.map((c) => c.value);
  return { rows, columns, cells, low: Math.min(...values), high: Math.max(...values) };
}

function put(bins: Map<string, Bin>, key: string, value: number, start: number, end: number) {
  const bin = bins.get(key);
  if (bin) {
    bin.values.push(value);
  } else {
    bins.set(key, { values: [value], start, end });
  }
}

/** Days as rows and hours as columns: daily habits show up as vertical stripes. */
export function calendarGrid(series: NumericSeries[], timeZone: TimeZone, reducer: Reducer): Grid {
  const rows: string[] = [];
  const bins = new Map<string, Bin>();
  const points = series.flatMap((s) => s.times.map((t, i) => [t, s.values[i]])).sort((a, b) => a[0] - b[0]);
  for (const [t, value] of points) {
    const local = dateTimeForTimeZone(timeZone, t);
    const label = local.format('ddd DD MMM');
    if (rows[rows.length - 1] !== label) {
      rows.push(label);
    }
    const start = Math.floor(t / HOUR_MS) * HOUR_MS;
    put(bins, `${rows.length - 1}:${local.hour?.() ?? 0}`, value, start, start + HOUR_MS);
  }
  return finish(
    rows,
    Array.from({ length: 24 }, (_, h) => String(h).padStart(2, '0')),
    bins,
    reducer
  );
}

/** Series as rows and equal time slices as columns: good for short, live ranges. */
export function stripGrid(
  series: NumericSeries[],
  [from, to]: [number, number],
  slices: number,
  label: (t: number) => string,
  reducer: Reducer
): Grid {
  const width = (to - from) / slices;
  const bins = new Map<string, Bin>();
  series.forEach((s, row) =>
    s.times.forEach((t, i) => {
      const column = Math.min(slices - 1, Math.floor((t - from) / width));
      if (column >= 0 && t <= to) {
        put(bins, `${row}:${column}`, s.values[i], from + column * width, from + (column + 1) * width);
      }
    })
  );
  return finish(
    series.map((s) => s.name),
    Array.from({ length: slices }, (_, i) => label(from + i * width)),
    bins,
    reducer
  );
}
