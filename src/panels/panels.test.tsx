import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { createDataFrame, dateTime, EventBusSrv, FieldType, LoadingState, PanelProps } from '@grafana/data';
import { AUTHOR } from '../shared/author';
import { BoardOptions, BoardPanel } from './board/BoardPanel';
import { rankSeries, thin } from './board/rank';
import { calendarGrid, chooseLayout, stripGrid } from './rhythm/grid';
import { RhythmOptions, RhythmPanel } from './rhythm/RhythmPanel';
import { eventsToCsv } from './sentinel/csv';
import { explain } from './sentinel/explain';
import { applyFeedback, readTrust } from './sentinel/feedback';
import { SentinelPanel } from './sentinel/SentinelPanel';
import { grade } from './sentinel/truth';
import { SentinelOptions } from './sentinel/types';
import { AnomalyEvent, Auditor } from '../shared/engine/audit';

const partial = jest.fn();
jest.mock('@grafana/runtime', () => ({
  getTemplateSrv: () => ({ getVariables: () => [{ name: 'station' }] }),
  locationService: { partial: (...args: unknown[]) => partial(...args) },
}));

const START = Date.UTC(2026, 9, 5, 10);
const LENGTH = 300;
const times = Array.from({ length: LENGTH }, (_, i) => START + i * 2000);
const value = (i: number, k: number) => 20 + k + 3 * Math.sin(i / 15) + 0.3 * Math.sin(i * 12.9898 * (k + 1));
const names = ['Sarıyer', 'Bebek', 'Kadıköy'];
const frames = names.map((name, k) =>
  createDataFrame({
    name,
    fields: [
      { name: 'Time', type: FieldType.time, values: times },
      {
        name: 'PM2.5',
        type: FieldType.number,
        values: times.map((_, i) => value(i, k) + (k === 1 && i === 250 ? 9 : 0)),
        config: { displayName: name },
      },
    ],
  })
);

function props<T>(options: T, series = frames): PanelProps<T> {
  const range = { from: dateTime(times[0]), to: dateTime(times[LENGTH - 1]) };
  return {
    options,
    width: 1000,
    height: 500,
    timeZone: 'utc',
    timeRange: { ...range, raw: range },
    data: { series, state: LoadingState.Done, timeRange: { ...range, raw: range } },
    eventBus: new EventBusSrv(),
    onChangeTimeRange: jest.fn(),
    replaceVariables: () => '',
  } as unknown as PanelProps<T>;
}

const sentinel: SentinelOptions = {
  budget: 0.5,
  language: 'en',
  showBand: true,
  showOthers: true,
  showEvents: true,
  lineWidth: 2,
};
const rhythm: RhythmOptions = { layout: 'auto', reducer: 'mean', showValues: false };
const board: BoardOptions = { statistic: 'last', order: 'high', variable: 'station', showSparkline: true };

beforeEach(() => {
  partial.mockReset();
  window.localStorage.clear();
});

describe('every panel shows the author, with and without data', () => {
  it.each([
    ['Sentinel', (s: typeof frames) => <SentinelPanel {...props(sentinel, s)} />],
    ['Rhythm', (s: typeof frames) => <RhythmPanel {...props(rhythm, s)} />],
    ['Station Board', (s: typeof frames) => <BoardPanel {...props(board, s)} />],
  ])('%s', (_, panel) => {
    const { unmount } = render(panel(frames));
    expect(screen.getByTestId('credit')).toHaveTextContent(`Developed by ${AUTHOR}`);
    unmount();
    render(panel([]));
    expect(screen.getByTestId('credit')).toHaveTextContent(`Developed by ${AUTHOR}`);
  });
});

describe('Sentinel', () => {
  it('finds the injected spike and explains it', () => {
    render(<SentinelPanel {...props(sentinel)} />);
    fireEvent.click(within(screen.getByRole('group', { name: 'Series' })).getByText('Bebek'));
    const card = screen.getByTestId('sentinel-explanation');
    expect(card).toHaveTextContent('Bebek read');
    expect(card).toHaveTextContent('The problem is probably in this sensor.');
  });

  it('remembers feedback in this browser', () => {
    render(<SentinelPanel {...props(sentinel)} />);
    fireEvent.click(screen.getByText('False alarm'));
    expect(Object.values(readTrust(window.localStorage))).toEqual([0.7]);
  });

  it('keeps feedback inside safe limits and ignores broken storage', () => {
    let trust = {};
    for (let i = 0; i < 50; i++) {
      trust = applyFeedback(trust, 'a', false);
    }
    expect(trust).toEqual({ a: 0.2 });
    expect(readTrust({ getItem: () => 'not json' })).toEqual({});
    expect(readTrust({ getItem: () => '{"a":99,"b":1.2}' })).toEqual({ b: 1.2 });
  });

  const audits = new Auditor().audit(
    names.map((name, k) => ({ name, times, values: times.map((_, i) => value(i, k) + (k === 1 && i === 250 ? 9 : 0)) }))
  );
  const event = audits[1].events.find((e) => e.start === times[250]) as AnomalyEvent;

  it('explains in Turkish too', () => {
    const story = explain(event, { language: 'tr', value: (n) => n.toFixed(1), time: () => '10:08' });
    expect(story.title).toBe('Ani sıçrama');
    expect(story.verdict).toContain('Sorun büyük olasılıkla bu sensörde');
  });

  it('grades itself against known faults', () => {
    const only = [audits[1]].map((a) => ({ ...a, events: [event] }));
    const fault = { start: times[249], end: times[251], station: 'Bebek' };
    expect(grade(only, [fault], 2000)).toEqual({ caught: 1, faults: 1, falseAlarms: 0 });
    expect(grade(only, [{ ...fault, station: 'Kadıköy' }], 2000)).toEqual({ caught: 0, faults: 0, falseAlarms: 1 });
  });

  it('writes safe CSV', () => {
    const csv = eventsToCsv([{ ...event, series: '=cmd,"x"' }]);
    expect(csv.split('\n')[1]).toMatch(/^"'=cmd,""x"""/);
  });
});

describe('Rhythm', () => {
  const day = 86_400_000;
  const series = [{ name: 'a', times: [0, 1000, day], values: [2, 4, 9] }];

  it('picks a layout from the time range', () => {
    expect(chooseLayout('auto', 0, day)).toBe('strips');
    expect(chooseLayout('auto', 0, 7 * day)).toBe('calendar');
  });

  it('groups by local day and hour', () => {
    const grid = calendarGrid(series, 'Europe/Istanbul', 'mean');
    expect(grid.rows).toHaveLength(2);
    expect(grid.cells[0]).toMatchObject({ row: 0, column: 2, value: 3, count: 2 });
  });

  it('cuts short ranges into slices', () => {
    const grid = stripGrid(series, [0, 2000], 2, String, 'max');
    expect(grid.cells.map((c) => [c.column, c.value])).toEqual([
      [0, 2],
      [1, 4],
    ]);
  });

  it('zooms when a cell is clicked', () => {
    const p = props(rhythm);
    render(<RhythmPanel {...p} />);
    fireEvent.click(screen.getAllByTestId('rhythm-cell')[0]);
    expect(p.onChangeTimeRange).toHaveBeenCalledWith({ from: times[0], to: expect.any(Number) });
  });
});

describe('Station Board', () => {
  it('ranks series and thins sparklines', () => {
    const rows = rankSeries(
      [
        { name: 'a', times: [1, 2], values: [1, 5] },
        { name: 'b', times: [1, 2], values: [9, 2] },
      ],
      'last',
      'high'
    );
    expect(rows.map((r) => r.series.name)).toEqual(['a', 'b']);
    expect(thin([1, 3, 5, 7], 2)).toEqual([2, 6]);
  });

  it('sets the dashboard variable on click', () => {
    render(<BoardPanel {...props(board)} />);
    fireEvent.click(screen.getByText('Bebek'));
    expect(partial).toHaveBeenCalledWith({ 'var-station': 'bebek' }, true);
  });
});
