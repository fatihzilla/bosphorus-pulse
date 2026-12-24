import { dateTimeFormat, formattedValueToString, getValueFormat } from '@grafana/data';
import { TimeZone } from '@grafana/schema';

export function formatValue(value: number, unit?: string): string {
  return formattedValueToString(getValueFormat(unit ?? 'short')(value, Math.abs(value) >= 100 ? 0 : 1));
}

export function formatTime(time: number, timeZone: TimeZone, span: number): string {
  const format = span > 2 * 86_400_000 ? 'DD MMM HH:mm' : span > 2 * 3_600_000 ? 'HH:mm' : 'HH:mm:ss';
  return dateTimeFormat(time, { timeZone, format });
}
