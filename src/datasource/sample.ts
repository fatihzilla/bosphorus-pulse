import sample from './data/sample.json';
import { Metric, Station, Table } from './types';

const HOUR_MS = 3_600_000;

/**
 * Bundled hourly JSON file for work without any network. It holds 14 days and
 * repeats, so every time range has data.
 */
export function readSample(metric: Metric, stations: Station[], from: number, to: number): Table {
  const columns = sample.metrics[metric] as Record<string, number[]>;
  const length = columns[stations[0]?.id]?.length ?? 1;
  const time: number[] = [];
  for (let t = Math.ceil(from / HOUR_MS) * HOUR_MS; t <= to; t += HOUR_MS) {
    time.push(t);
  }
  return {
    time,
    series: stations.map((station) => ({
      station,
      values: time.map((t) => columns[station.id][(t / HOUR_MS) % length]),
    })),
  };
}
