import React, { PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { css } from '@emotion/css';
import { DataHoverClearEvent, DataHoverEvent, dateTimeForTimeZone, EventBus, GrafanaTheme2 } from '@grafana/data';
import { TimeZone } from '@grafana/schema';
import { useStyles2, useTheme2 } from '@grafana/ui';
import { EVENT_COLORS, seriesColor } from '../../shared/colors';
import { AnomalyEvent, SeriesAudit } from '../../shared/engine/audit';
import { formatTime, formatValue } from '../../shared/format';
import { linearScale, nearestIndex, Scale, ticks, timeTicks } from '../../shared/scale';

const MARGIN = { top: 10, right: 12, bottom: 22, left: 52 };
const MIN_BRUSH = 8;

interface Props {
  width: number;
  height: number;
  audits: SeriesAudit[];
  current: SeriesAudit;
  domain: [number, number];
  timeZone: TimeZone;
  lineWidth: number;
  showBand: boolean;
  showOthers: boolean;
  selectedEvent?: string;
  eventBus: EventBus;
  onSelectEvent: (event: AnomalyEvent) => void;
  onZoom: (from: number, to: number) => void;
}

const linePath = (times: number[], values: number[], x: Scale, y: Scale) =>
  times.map((t, i) => `${i ? 'L' : 'M'}${x(t).toFixed(1)},${y(values[i]).toFixed(1)}`).join('');

function valueDomain(current: SeriesAudit, others: SeriesAudit[], band: boolean): [number, number] {
  let low = Infinity;
  let high = -Infinity;
  const include = (v: number) => {
    low = Math.min(low, v);
    high = Math.max(high, v);
  };
  [current, ...others].forEach((a) => a.series.values.forEach(include));
  if (band) {
    current.judgements.forEach((j) => [j.low, j.high].filter(Number.isFinite).forEach(include));
  }
  const pad = (high - low) * 0.06 || 1;
  return [low - pad, high + pad];
}

export function Chart(props: Props) {
  const { width, height, audits, current, domain, timeZone, lineWidth, showBand, showOthers, eventBus } = props;
  const theme = useTheme2();
  const s = useStyles2(getStyles);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [remote, setRemote] = useState(false);
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const svg = useRef<SVGSVGElement>(null);

  const right = width - MARGIN.right;
  const bottom = height - MARGIN.bottom;
  const others = useMemo(() => (showOthers ? audits.filter((a) => a !== current) : []), [audits, current, showOthers]);
  const x = linearScale(domain, [MARGIN.left, right]);
  const y = linearScale(valueDomain(current, others, showBand), [bottom, MARGIN.top]);
  const span = domain[1] - domain[0];
  const offset = dateTimeForTimeZone(timeZone, domain[1]).utcOffset() * 60_000;
  const { series, judgements, events } = current;
  const unit = series.unit;
  const colorOf = (a: SeriesAudit) => seriesColor(theme, a.series.name, audits.indexOf(a));

  // Follow the cursor of other panels on the dashboard.
  useEffect(() => {
    const subscriptions = [
      eventBus.subscribe(DataHoverEvent, (e) => {
        const time = e.payload?.point?.time;
        if (e.origin !== eventBus && typeof time === 'number') {
          setHoverTime(time);
          setRemote(true);
        }
      }),
      eventBus.subscribe(DataHoverClearEvent, (e) => {
        if (e.origin !== eventBus) {
          setHoverTime(null);
        }
      }),
    ];
    return () => subscriptions.forEach((x) => x.unsubscribe());
  }, [eventBus]);

  const pointerX = (e: PointerEvent) => {
    const box = svg.current!.getBoundingClientRect();
    // Grafana can scale panels, so convert from screen pixels to chart pixels.
    const px = ((e.clientX - box.left) / box.width) * width;
    return Math.min(right, Math.max(MARGIN.left, px));
  };
  const onMove = (e: PointerEvent) => {
    const px = pointerX(e);
    const time = x.invert(px);
    setHoverTime(time);
    setRemote(false);
    setBrush((b) => (b ? [b[0], px] : null));
    eventBus.publish(new DataHoverEvent({ point: { time } }));
  };
  const onLeave = () => {
    setHoverTime(null);
    setBrush(null);
    eventBus.publish(new DataHoverClearEvent());
  };
  const onUp = () => {
    if (brush && Math.abs(brush[1] - brush[0]) > MIN_BRUSH) {
      const [a, b] = [...brush].sort((p, q) => p - q);
      props.onZoom(x.invert(a), x.invert(b));
    }
    setBrush(null);
  };

  const inHover = hoverTime !== null && hoverTime >= domain[0] && hoverTime <= domain[1] && series.times.length > 0;
  const index = inHover ? nearestIndex(series.times, hoverTime) : -1;
  const time = index >= 0 ? series.times[index] : 0;
  const judged =
    index >= 0
      ? judgements[
          nearestIndex(
            judgements.map((j) => j.time),
            time
          )
        ]
      : undefined;
  const judgement = judged?.time === time ? judged : undefined;
  const band = judgements.filter((j) => Number.isFinite(j.low));
  const learnedAt = judgements[0]?.time;

  return (
    <div className={s.wrap} style={{ width, height }}>
      <svg
        ref={svg}
        width={width}
        height={height}
        className={s.svg}
        role="img"
        aria-label={`${series.name}: ${events.length} unusual events in ${judgements.length} judged points`}
        data-testid="sentinel-chart"
        onPointerDown={(e) => setBrush([pointerX(e), pointerX(e)])}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerLeave={onLeave}
      >
        <clipPath id={`clip-${series.name.replace(/\W/g, '')}-${width}`}>
          <rect x={MARGIN.left} y={0} width={Math.max(0, right - MARGIN.left)} height={height} />
        </clipPath>
        {ticks(y.domain, Math.max(2, Math.floor(height / 50))).map((t) => (
          <g key={t}>
            <line x1={MARGIN.left} x2={right} y1={y(t)} y2={y(t)} className={s.grid} />
            <text x={MARGIN.left - 6} y={y(t) + 4} textAnchor="end" className={s.tick}>
              {formatValue(t)}
            </text>
          </g>
        ))}
        {timeTicks(domain, Math.max(2, Math.floor(width / 110)), offset)
          .filter((t) => x(t) < right - 24 && x(t) > MARGIN.left + 10)
          .map((t) => (
            <text key={t} x={x(t)} y={height - 6} textAnchor="middle" className={s.tick}>
              {formatTime(t, timeZone, span)}
            </text>
          ))}
        <g clipPath={`url(#clip-${series.name.replace(/\W/g, '')}-${width})`}>
          {learnedAt !== undefined && x(learnedAt) > MARGIN.left + 2 && (
            <>
              <rect
                x={MARGIN.left}
                y={MARGIN.top}
                width={x(learnedAt) - MARGIN.left}
                height={bottom - MARGIN.top}
                className={s.learning}
              />
              {x(learnedAt) - MARGIN.left > 70 && (
                <text x={MARGIN.left + 6} y={MARGIN.top + 14} className={s.tick}>
                  learning
                </text>
              )}
            </>
          )}
          {events.map((e) => (
            <rect
              key={e.id}
              x={x(e.start) - 3}
              width={Math.max(6, x(e.end) - x(e.start) + 6)}
              y={MARGIN.top}
              height={bottom - MARGIN.top}
              fill={EVENT_COLORS[e.verdict]}
              opacity={e.id === props.selectedEvent ? 0.3 : 0.13}
            />
          ))}
          {showBand && band.length > 1 && (
            <path
              d={`${linePath(
                band.map((j) => j.time),
                band.map((j) => j.high),
                x,
                y
              )}${linePath(band.map((j) => j.time).reverse(), band.map((j) => j.low).reverse(), x, y).replace(
                'M',
                'L'
              )}Z`}
              fill={colorOf(current)}
              opacity={0.2}
            />
          )}
          {others.map((a) => (
            <path
              key={a.series.name}
              d={linePath(a.series.times, a.series.values, x, y)}
              stroke={colorOf(a)}
              strokeWidth={1}
              opacity={0.35}
              fill="none"
            />
          ))}
          <path
            d={linePath(series.times, series.values, x, y)}
            stroke={colorOf(current)}
            strokeWidth={lineWidth}
            strokeLinejoin="round"
            fill="none"
          />
          {events.map((e) => (
            <Marker
              key={e.id}
              event={e}
              cx={x(e.peak.time)}
              cy={y(e.peak.value)}
              onClick={() => props.onSelectEvent(e)}
            />
          ))}
          {index >= 0 && (
            <g pointerEvents="none">
              <line x1={x(time)} x2={x(time)} y1={MARGIN.top} y2={bottom} className={s.cursor} />
              <circle cx={x(time)} cy={y(series.values[index])} r={4} fill={colorOf(current)} className={s.ring} />
            </g>
          )}
        </g>
        {brush && (
          <rect
            x={Math.min(...brush)}
            width={Math.abs(brush[1] - brush[0])}
            y={MARGIN.top}
            height={bottom - MARGIN.top}
            className={s.brush}
          />
        )}
      </svg>
      {index >= 0 && !remote && (
        <div
          className={s.tooltip}
          style={{
            top: MARGIN.top,
            ...(x(time) > width / 2 ? { right: width - x(time) + 10 } : { left: x(time) + 10 }),
          }}
        >
          <div>{formatTime(time, timeZone, span)}</div>
          <strong>{formatValue(series.values[index], unit)}</strong>
          {judgement ? (
            <>
              <div>expected {formatValue(judgement.expected, unit)}</div>
              <div>
                normal {formatValue(judgement.low)} to {formatValue(judgement.high)}
              </div>
            </>
          ) : (
            <div>used for learning</div>
          )}
        </div>
      )}
    </div>
  );
}

/** Diamond = this sensor, circle = the whole area, so colour is never the only cue. */
function Marker({ event, cx, cy, onClick }: { event: AnomalyEvent; cx: number; cy: number; onClick: () => void }) {
  const s = useStyles2(getStyles);
  const common = { fill: EVENT_COLORS[event.verdict], className: s.ring };
  return (
    <g className={s.marker} onPointerDown={(e) => e.stopPropagation()} onClick={onClick} data-testid="sentinel-marker">
      <circle cx={cx} cy={cy} r={12} fill="transparent" />
      {event.verdict === 'city' ? (
        <circle cx={cx} cy={cy} r={5.5} {...common} />
      ) : (
        <rect x={cx - 5} y={cy - 5} width={10} height={10} transform={`rotate(45 ${cx} ${cy})`} {...common} />
      )}
    </g>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  wrap: css({ position: 'relative' }),
  svg: css({ display: 'block', cursor: 'crosshair', touchAction: 'pan-y', userSelect: 'none' }),
  grid: css({ stroke: theme.colors.border.weak, strokeWidth: 1 }),
  tick: css({ fill: theme.colors.text.secondary, fontSize: 11 }),
  learning: css({ fill: theme.colors.text.primary, opacity: 0.05 }),
  cursor: css({ stroke: theme.colors.text.secondary, strokeDasharray: '3 3' }),
  ring: css({ stroke: theme.colors.background.primary, strokeWidth: 2 }),
  brush: css({ fill: theme.colors.primary.main, opacity: 0.25 }),
  marker: css({ cursor: 'pointer' }),
  tooltip: css({
    position: 'absolute',
    pointerEvents: 'none',
    padding: theme.spacing(0.5, 1),
    background: theme.colors.background.elevated,
    border: `1px solid ${theme.colors.border.medium}`,
    borderRadius: theme.shape.radius.default,
    boxShadow: theme.shadows.z2,
    fontSize: theme.typography.bodySmall.fontSize,
    whiteSpace: 'nowrap',
  }),
});
