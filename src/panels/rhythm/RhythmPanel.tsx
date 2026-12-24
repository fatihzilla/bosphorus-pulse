import React, { useMemo, useState } from 'react';
import { css } from '@emotion/css';
import { dateTimeFormat, GrafanaTheme2, LoadingState, PanelProps } from '@grafana/data';
import { useStyles2, useTheme2 } from '@grafana/ui';
import { Credit } from '../../shared/Credit';
import { heatColor } from '../../shared/colors';
import { formatTime, formatValue } from '../../shared/format';
import { readSeries } from '../../shared/series';
import { SeriesChips } from '../../shared/SeriesChips';
import { calendarGrid, Cell, chooseLayout, Layout, Reducer, stripGrid } from './grid';

export interface RhythmOptions {
  layout: Layout;
  reducer: Reducer;
  showValues: boolean;
}

const ALL = 'All series';
const LABELS = 84;
const AXIS = 18;
const FOOTER = 48;
const CHIPS = 28;

export function RhythmPanel({
  data,
  options,
  width,
  height,
  timeRange,
  timeZone,
  onChangeTimeRange,
}: PanelProps<RhythmOptions>) {
  const theme = useTheme2();
  const s = useStyles2(getStyles);
  const [chosen, setChosen] = useState(ALL);
  const [hover, setHover] = useState<Cell | null>(null);

  const series = useMemo(() => readSeries(data.series), [data.series]);
  const span = timeRange.to.valueOf() - timeRange.from.valueOf();
  const last = series.reduce((m, x) => Math.max(m, x.times[x.times.length - 1] ?? 0), 0);
  const to = data.state === LoadingState.Streaming && last ? last : timeRange.to.valueOf();
  const layout = chooseLayout(options.layout, to - span, to);
  const plotWidth = Math.max(60, width - LABELS);
  const slices = Math.min(60, Math.max(6, Math.floor(plotWidth / 22)));

  const grid = useMemo(() => {
    if (layout === 'calendar') {
      const picked = series.filter((x) => x.name === chosen);
      return calendarGrid(picked.length ? picked : series, timeZone, options.reducer);
    }
    return stripGrid(series, [to - span, to], slices, (t) => formatTime(t, timeZone, span), options.reducer);
  }, [layout, series, chosen, timeZone, options.reducer, to, span, slices]);

  if (grid.cells.length === 0) {
    return (
      <div className={s.empty}>
        <p>Rhythm needs a numeric time series. Add a query or choose a longer time range.</p>
        <Credit />
      </div>
    );
  }

  const withChips = layout === 'calendar' && series.length > 1 && height > 180;
  const plotHeight = Math.max(40, height - AXIS - FOOTER - (withChips ? CHIPS : 0));
  const cellWidth = plotWidth / grid.columns.length;
  const cellHeight = plotHeight / grid.rows.length;
  const every = Math.ceil((layout === 'calendar' ? 24 : 70) / cellWidth);
  const rowEvery = Math.ceil(14 / cellHeight);
  const unit = series[0]?.unit;
  const share = (v: number) => (grid.high > grid.low ? (v - grid.low) / (grid.high - grid.low) : 0.5);
  const hovered = hover && grid.cells.find((c) => c.row === hover.row && c.column === hover.column);

  return (
    <div style={{ width, height }} className={s.panel} data-testid="rhythm-panel">
      {withChips && (
        <div style={{ height: CHIPS }}>
          <SeriesChips
            chips={[{ name: ALL }, ...series.map((x) => ({ name: x.name }))]}
            selected={chosen}
            onSelect={setChosen}
          />
        </div>
      )}
      <svg
        width={width}
        height={plotHeight + AXIS}
        role="img"
        aria-label={`Heat map, ${grid.rows.length} rows by ${grid.columns.length} columns`}
      >
        {grid.rows.map((name, r) =>
          r % rowEvery === 0 ? (
            <text key={name + r} x={LABELS - 8} y={(r + 0.5) * cellHeight + 4} textAnchor="end" className={s.label}>
              {name}
            </text>
          ) : null
        )}
        {grid.columns.map((name, c) =>
          c % every === 0 ? (
            <text key={c} x={LABELS + c * cellWidth} y={plotHeight + 13} className={s.label}>
              {name}
            </text>
          ) : null
        )}
        {grid.cells.map((cell) => (
          <g
            key={`${cell.row}:${cell.column}`}
            className={s.cell}
            data-testid="rhythm-cell"
            onPointerEnter={() => setHover(cell)}
            onPointerLeave={() => setHover(null)}
            onClick={() => onChangeTimeRange({ from: cell.start, to: cell.end })}
          >
            <rect
              x={LABELS + cell.column * cellWidth}
              y={cell.row * cellHeight}
              width={Math.max(1, cellWidth - 1)}
              height={Math.max(1, cellHeight - 1)}
              rx={2}
              fill={heatColor(theme, share(cell.value))}
            />
            {options.showValues && cellWidth > 26 && cellHeight > 15 && (
              <text
                x={LABELS + (cell.column + 0.5) * cellWidth}
                y={(cell.row + 0.5) * cellHeight + 4}
                textAnchor="middle"
                fontSize={10}
                fill={share(cell.value) > 0.5 === theme.isDark ? '#0b0b0b' : '#ffffff'}
              >
                {cell.value.toFixed(0)}
              </text>
            )}
          </g>
        ))}
      </svg>
      <div className={s.footer}>
        {hovered ? (
          <span>
            {layout === 'strips' && `${grid.rows[hovered.row]}, `}
            {dateTimeFormat(hovered.start, { timeZone, format: 'ddd DD MMM HH:mm:ss' })}:{' '}
            <b>{formatValue(hovered.value, unit)}</b> ({options.reducer} of {hovered.count}). Click to zoom.
          </span>
        ) : (
          <span className={s.legend}>
            {formatValue(grid.low, unit)}
            <span
              className={s.ramp}
              style={{
                background: `linear-gradient(90deg, ${heatColor(theme, 0)}, ${heatColor(theme, 0.5)}, ${heatColor(theme, 1)})`,
              }}
            />
            {formatValue(grid.high, unit)}
          </span>
        )}
        <Credit compact={width < 420} />
      </div>
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  panel: css({ overflow: 'hidden', fontSize: theme.typography.bodySmall.fontSize }),
  label: css({ fill: theme.colors.text.secondary, fontSize: 11 }),
  cell: css({ cursor: 'pointer', '&:hover rect': { stroke: theme.colors.text.primary, strokeWidth: 2 } }),
  footer: css({
    height: FOOTER,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    '& > span': { display: 'flex', alignItems: 'center', gap: 6, height: 22 },
  }),
  legend: css({ color: theme.colors.text.secondary }),
  ramp: css({ width: 120, height: 8, borderRadius: 4 }),
  empty: css({
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
  }),
});
