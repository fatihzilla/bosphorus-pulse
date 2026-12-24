import React, { useMemo, useState } from 'react';
import { styled } from '@superset-ui/core';
import {
  AnomalyEvent,
  Auditor,
  NumericSeries,
  SeriesAudit,
} from './engine/audit';

interface Props {
  width: number;
  height: number;
  budget: number;
  showBand: boolean;
  series: NumericSeries[];
}

const COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const EVENT_COLOR = { sensor: '#dc3c3d', city: '#fbb315', unknown: '#f18a59' };
const SHAPE = { spike: 'Spike', shift: 'Level shift', freeze: 'Frozen reading' };
const MARGIN = { top: 8, right: 12, bottom: 22, left: 44 };
const HEADER = 62;
const FOOTER = 22;

const Panel = styled.div`
  font-size: 12px;
  overflow: hidden;
  color: ${({ theme }) => theme.colors.grayscale.dark1};
  .chips {
    display: flex;
    gap: 6px;
    height: 28px;
    overflow-x: auto;
  }
  .chips button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 24px;
    padding: 0 10px;
    border: 1px solid ${({ theme }) => theme.colors.grayscale.light2};
    border-radius: 12px;
    background: transparent;
    white-space: nowrap;
    cursor: pointer;
  }
  .chips button[aria-pressed='true'] {
    background: ${({ theme }) => theme.colors.grayscale.light3};
    font-weight: 600;
  }
  .chips i {
    width: 8px;
    height: 8px;
    border-radius: 4px;
  }
  .story {
    height: ${HEADER - 28}px;
    line-height: 16px;
    overflow: hidden;
  }
  text {
    font-size: 11px;
    fill: ${({ theme }) => theme.colors.grayscale.base};
  }
  .credit {
    height: ${FOOTER}px;
    line-height: ${FOOTER}px;
  }
`;

const path = (points: Array<[number, number]>) =>
  points
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join('');

const clock = (time: number) => new Date(time).toISOString().slice(11, 19);

export function describe(event: AnomalyEvent): string {
  const { peak, series, shape, verdict, agreeing, compared } = event;
  const reading =
    shape === 'freeze'
      ? `${series} got stuck at ${peak.value.toFixed(1)}.`
      : `${series} read ${peak.value.toFixed(1)}, but the model expected ${peak.expected.toFixed(1)} (normal range ${peak.low.toFixed(1)} to ${peak.high.toFixed(1)}).`;
  const cause = {
    sensor:
      shape === 'freeze'
        ? 'A working sensor always shows some noise, so check this sensor first.'
        : `${agreeing.length} of ${compared} other series changed too, so check this sensor first.`,
    city: `${agreeing.length} of ${compared} other series changed too, so this looks like a real change.`,
    unknown: 'At least two more series are needed to compare.',
  }[verdict];
  return `${SHAPE[shape]} at ${clock(event.start)}. ${reading} ${cause}`;
}

export default function SentinelChart({
  width,
  height,
  budget,
  showBand,
  series,
}: Props) {
  const [chosen, setChosen] = useState('');
  const [eventId, setEventId] = useState('');
  const audits = useMemo(
    () => new Auditor({ budget: budget / 100 }).audit(series),
    [series, budget],
  );
  const current = audits.find(a => a.series.name === chosen) ?? audits[0];
  const credit = (
    <div className="credit">
      <b>Developed by Muhammet Fatih Engin</b> · MIS 233 · Fall 2026
    </div>
  );

  if (!current || audits.every(a => a.skipped)) {
    return (
      <Panel style={{ width, height }}>
        <p>This chart needs a time column and at least 48 numeric points.</p>
        {credit}
      </Panel>
    );
  }

  const selected =
    current.events.find(e => e.id === eventId) ??
    current.events[current.events.length - 1];
  const plotHeight = Math.max(80, height - HEADER - FOOTER);
  const all = audits.reduce<number[]>((m, a) => m.concat(a.series.values), []);
  const low = all.reduce((m, v) => Math.min(m, v), Infinity);
  const high = all.reduce((m, v) => Math.max(m, v), -Infinity);
  const start = Math.min(...audits.map(a => a.series.times[0] ?? Infinity));
  const end = Math.max(
    ...audits.map(a => a.series.times[a.series.times.length - 1] ?? -Infinity),
  );
  const right = width - MARGIN.right;
  const bottom = plotHeight - MARGIN.bottom;
  const x = (t: number) =>
    MARGIN.left + ((t - start) / (end - start || 1)) * (right - MARGIN.left);
  const y = (v: number) =>
    bottom - ((v - low) / (high - low || 1)) * (bottom - MARGIN.top);
  const color = (a: SeriesAudit) => COLORS[audits.indexOf(a) % COLORS.length];
  const line = (a: SeriesAudit) =>
    path(a.series.times.map((t, i) => [x(t), y(a.series.values[i])]));
  const clamp = (v: number) => Math.min(high, Math.max(low, v));
  const { judgements } = current;

  return (
    <Panel style={{ width, height }}>
      <div className="chips" role="group" aria-label="Series">
        {audits.map(a => (
          <button
            key={a.series.name}
            type="button"
            aria-pressed={a === current}
            onClick={() => setChosen(a.series.name)}
          >
            <i style={{ background: color(a) }} />
            {a.series.name} {a.events.length || ''}
          </button>
        ))}
      </div>
      <div className="story" aria-live="polite">
        {selected ? describe(selected) : 'No unusual events in this series.'}
      </div>
      <svg
        width={width}
        height={plotHeight}
        role="img"
        aria-label={`${current.series.name}: ${current.events.length} unusual events`}
      >
        {[0, 0.25, 0.5, 0.75, 1].map(share => {
          const v = low + share * (high - low);
          return (
            <g key={share}>
              <line x1={MARGIN.left} x2={right} y1={y(v)} y2={y(v)} stroke="#8884" />
              <text x={MARGIN.left - 6} y={y(v) + 4} textAnchor="end">
                {v.toFixed(1)}
              </text>
            </g>
          );
        })}
        {[0.1, 0.3, 0.5, 0.7, 0.9].map(share => (
          <text
            key={share}
            x={x(start + share * (end - start))}
            y={plotHeight - 6}
            textAnchor="middle"
          >
            {clock(start + share * (end - start))}
          </text>
        ))}
        {current.events.map(e => (
          <rect
            key={e.id}
            x={x(e.start) - 3}
            width={Math.max(6, x(e.end) - x(e.start) + 6)}
            y={MARGIN.top}
            height={bottom - MARGIN.top}
            fill={EVENT_COLOR[e.verdict]}
            opacity={e === selected ? 0.3 : 0.13}
          />
        ))}
        {showBand && judgements.length > 1 && (
          <path
            d={`${path([
              ...judgements.map(j => [x(j.time), y(clamp(j.high))] as [number, number]),
              ...judgements
                .map(j => [x(j.time), y(clamp(j.low))] as [number, number])
                .reverse(),
            ])}Z`}
            fill={color(current)}
            opacity={0.2}
          />
        )}
        {audits
          .filter(a => a !== current)
          .map(a => (
            <path key={a.series.name} d={line(a)} fill="none" stroke={color(a)} opacity={0.35} />
          ))}
        <path d={line(current)} fill="none" stroke={color(current)} strokeWidth={2} />
        {current.events.map(e => (
          <circle
            key={e.id}
            cx={x(e.peak.time)}
            cy={y(e.peak.value)}
            r={6}
            fill={EVENT_COLOR[e.verdict]}
            stroke="#fff"
            strokeWidth={2}
            style={{ cursor: 'pointer' }}
            onClick={() => setEventId(e.id)}
          >
            <title>{describe(e)}</title>
          </circle>
        ))}
      </svg>
      {credit}
    </Panel>
  );
}
