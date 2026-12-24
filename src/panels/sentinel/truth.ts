import { DataFrame } from '@grafana/data';
import { AnomalyEvent, SeriesAudit } from '../../shared/engine/audit';

export interface TrueFault {
  start: number;
  end: number;
  station: string;
}

export interface Grade {
  caught: number;
  faults: number;
  falseAlarms: number;
}

const ALL = 'all stations';

/** Reads the simulator's fault log when the panel has an "Injected faults" query. */
export function readTruth(frames: DataFrame[]): TrueFault[] | null {
  const frame = frames.find(
    (f) => f.fields.some((x) => x.name === 'kind') && f.fields.some((x) => x.name === 'timeEnd')
  );
  if (!frame) {
    return null;
  }
  const column = (name: string) => frame.fields.find((f) => f.name === name)?.values ?? [];
  const [start, end, station] = [column('time'), column('timeEnd'), column('station')];
  return Array.from({ length: frame.length }, (_, i) => ({ start: start[i], end: end[i], station: station[i] }));
}

/** Grades the detector against the truth. A fault counts once per affected series. */
export function grade(audits: SeriesAudit[], truth: TrueFault[], tolerance: number): Grade {
  const result: Grade = { caught: 0, faults: 0, falseAlarms: 0 };
  const overlaps = (e: AnomalyEvent, f: TrueFault) => e.start <= f.end + tolerance && e.end >= f.start - tolerance;
  // The fault log is loaded once, so alarms after its last refresh are not graded.
  const lastKnown = truth.reduce((max, f) => Math.max(max, f.end), 0);
  for (const { judgements, events, series } of audits) {
    if (judgements.length === 0) {
      continue;
    }
    const from = judgements[0].time;
    const to = judgements[judgements.length - 1].time;
    const mine = truth.filter((f) => f.station === series.name || f.station === ALL);
    const visible = mine.filter((f) => f.start >= from && f.end <= to);
    result.faults += visible.length;
    result.caught += visible.filter((f) => events.some((e) => overlaps(e, f))).length;
    result.falseAlarms += events.filter((e) => e.start <= lastKnown && !mine.some((f) => overlaps(e, f))).length;
  }
  return result;
}
