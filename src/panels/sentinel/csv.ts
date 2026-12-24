import { AnomalyEvent } from '../../shared/engine/audit';

const quote = (value: string | number) => {
  const text = String(value);
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const safe = typeof value === 'string' && /^[=+\-@]/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

export function eventsToCsv(events: AnomalyEvent[]): string {
  const header = [
    'series',
    'start',
    'end',
    'shape',
    'verdict',
    'value',
    'expected',
    'low',
    'high',
    'p_value',
    'agreeing',
  ];
  const rows = events.map((e) => [
    e.series,
    new Date(e.start).toISOString(),
    new Date(e.end).toISOString(),
    e.shape,
    e.verdict,
    e.peak.value,
    ...[e.peak.expected, e.peak.low, e.peak.high].map((n) => Number(n.toFixed(3))),
    Number(e.peak.p.toFixed(4)),
    e.agreeing.join('; '),
  ]);
  return [header, ...rows].map((r) => r.map(quote).join(',')).join('\n');
}

export function downloadCsv(events: AnomalyEvent[]) {
  const url = URL.createObjectURL(new Blob([eventsToCsv(events)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'sentinel-events.csv';
  link.click();
  URL.revokeObjectURL(url);
}
