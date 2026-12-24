import { DataFrame, FieldType, getFieldDisplayName } from '@grafana/data';
import { NumericSeries } from './engine/audit';

/** Reads every numeric field that has a time field beside it, from any data source. */
export function readSeries(frames: DataFrame[]): NumericSeries[] {
  const result: NumericSeries[] = [];
  for (const frame of frames) {
    const time = frame.fields.find((f) => f.type === FieldType.time);
    if (!time) {
      continue;
    }
    for (const field of frame.fields) {
      if (field.type !== FieldType.number) {
        continue;
      }
      const points: Array<[number, number]> = [];
      for (let i = 0; i < frame.length; i++) {
        const value = field.values[i];
        if (typeof value === 'number' && Number.isFinite(value)) {
          points.push([Number(time.values[i]), value]);
        }
      }
      points.sort((a, b) => a[0] - b[0]);
      let name = getFieldDisplayName(field, frame, frames);
      if (result.some((s) => s.name === name)) {
        name = `${name} (${result.length + 1})`;
      }
      result.push({ name, times: points.map((p) => p[0]), values: points.map((p) => p[1]), unit: field.config.unit });
    }
  }
  return result;
}
