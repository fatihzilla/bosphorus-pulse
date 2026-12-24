import { createDataFrame, DataFrame, FieldType } from '@grafana/data';
import { Bucket, METRICS, Operation, PulseQuery, Table } from './types';

const SMOOTH_POINTS = 5;

const present = (values: Array<number | null>): number[] => values.filter((v): v is number => v !== null);

const reducers: Record<Exclude<Bucket, 'none'>, (v: number[]) => number> = {
  avg: (v) => v.reduce((a, b) => a + b, 0) / v.length,
  min: (v) => Math.min(...v),
  max: (v) => Math.max(...v),
};

/** Groups points into fixed time buckets and reduces each group to one value. */
export function bucketize(table: Table, bucket: Bucket, seconds: number): Table {
  if (bucket === 'none' || table.time.length === 0) {
    return table;
  }
  const width = Math.max(1, seconds) * 1000;
  const groups = new Map<number, number[]>();
  table.time.forEach((t, i) => {
    const start = Math.floor(t / width) * width;
    const group = groups.get(start);
    if (group) {
      group.push(i);
    } else {
      groups.set(start, [i]);
    }
  });
  const reduce = reducers[bucket];
  return {
    time: [...groups.keys()],
    series: table.series.map(({ station, values }) => ({
      station,
      values: [...groups.values()].map((indexes) => {
        const group = present(indexes.map((i) => values[i]));
        return group.length ? reduce(group) : null;
      }),
    })),
  };
}

export function applyOperation(table: Table, operation: Operation): Table {
  if (operation === 'none') {
    return table;
  }
  const smooth = (values: Array<number | null>) =>
    values.map((v, i) => {
      const window = present(values.slice(Math.max(0, i - SMOOTH_POINTS + 1), i + 1));
      return v === null || window.length === 0 ? null : reducers.avg(window);
    });
  // Change per minute, so the result does not depend on the sampling step.
  const rate = (values: Array<number | null>) =>
    values.map((v, i) => {
      const before = i > 0 ? values[i - 1] : null;
      const minutes = i > 0 ? (table.time[i] - table.time[i - 1]) / 60000 : 0;
      return v === null || before === null || minutes === 0 ? null : (v - before) / minutes;
    });
  const change = operation === 'smooth' ? smooth : rate;
  return { time: table.time, series: table.series.map((s) => ({ ...s, values: change(s.values) })) };
}

/** One frame per station: the format time series panels expect. */
export function toFrames(table: Table, query: PulseQuery): DataFrame[] {
  const result = applyOperation(bucketize(table, query.bucket, query.bucketSeconds), query.operation);
  const { label, unit } = METRICS[query.metric];
  return result.series.map(({ station, values }) =>
    createDataFrame({
      refId: query.refId,
      name: station.name,
      fields: [
        { name: 'Time', type: FieldType.time, values: result.time },
        {
          name: label,
          type: FieldType.number,
          values,
          labels: { station: station.id },
          config: { displayNameFromDS: station.name, unit: query.operation === 'rate' ? 'short' : unit },
        },
      ],
    })
  );
}
