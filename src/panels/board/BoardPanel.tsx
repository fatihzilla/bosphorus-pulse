import React, { useMemo } from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2, PanelProps } from '@grafana/data';
import { getTemplateSrv, locationService } from '@grafana/runtime';
import { useStyles2, useTheme2 } from '@grafana/ui';
import { STATIONS } from '../../datasource/types';
import { Credit } from '../../shared/Credit';
import { seriesColor } from '../../shared/colors';
import { formatValue } from '../../shared/format';
import { linearScale } from '../../shared/scale';
import { readSeries } from '../../shared/series';
import { Order, rankSeries, Statistic, thin } from './rank';

export interface BoardOptions {
  statistic: Statistic;
  order: Order;
  variable: string;
  showSparkline: boolean;
}

const FOOTER = 20;
const SPARK_HEIGHT = 26;

const variableValue = (seriesName: string) => STATIONS.find((s) => s.name === seriesName)?.id ?? seriesName;

export function BoardPanel({ data, options, width, height, replaceVariables }: PanelProps<BoardOptions>) {
  const theme = useTheme2();
  const s = useStyles2(getStyles);
  const rows = useMemo(
    () => rankSeries(readSeries(data.series), options.statistic, options.order),
    [data.series, options.statistic, options.order]
  );
  const name = options.variable.trim().replace(/^\$/, '');
  const linked =
    name !== '' &&
    getTemplateSrv()
      .getVariables()
      .some((v) => v.name === name);
  const active = linked ? replaceVariables(`\${${name}:csv}`) : '';

  if (rows.length === 0) {
    return (
      <div className={s.empty}>
        <p>Station Board needs a numeric time series. Add a query.</p>
        <Credit />
      </div>
    );
  }

  const low = Math.min(...rows.map((r) => Math.min(...r.series.values)));
  const high = Math.max(...rows.map((r) => Math.max(...r.series.values)));
  const spark = options.showSparkline && width >= 320 ? Math.min(220, width - 270) : 0;
  const pick = (value: string) =>
    locationService.partial({ [`var-${name}`]: value === active ? '$__all' : value }, true);

  return (
    <div className={s.panel} style={{ width, height }} data-testid="board-panel">
      <ol className={s.list} style={{ height: height - FOOTER }}>
        {rows.map(({ series, value, change, index }) => {
          const id = variableValue(series.name);
          const color = seriesColor(theme, series.name, index);
          const points = spark ? thin(series.values, 60) : [];
          // One shared scale, so heights can be compared between rows.
          const x = linearScale([0, Math.max(1, points.length - 1)], [2, spark - 2]);
          const y = linearScale([low, high], [SPARK_HEIGHT - 2, 2]);
          return (
            <li key={series.name}>
              <button
                type="button"
                className={cx(s.row, active === id && s.active)}
                disabled={!linked}
                aria-pressed={active === id}
                title={linked ? (active === id ? 'Show all stations' : `Show only ${series.name}`) : undefined}
                onClick={() => pick(id)}
                data-testid="board-row"
              >
                <span className={s.dot} style={{ background: color }} />
                <span className={s.name}>{series.name}</span>
                {spark > 0 && (
                  <svg width={spark} height={SPARK_HEIGHT} aria-hidden>
                    <polyline
                      points={points.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}
                      fill="none"
                      stroke={color}
                      strokeWidth={1.5}
                    />
                  </svg>
                )}
                <span className={s.value}>{formatValue(value, series.unit)}</span>
                <span className={s.change} title="Change from the start to the end of the range">
                  {change >= 0 ? '▲' : '▼'} {Math.abs(change).toFixed(1)}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      <Credit compact={width < 420} />
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  panel: css({ display: 'flex', flexDirection: 'column', overflow: 'hidden' }),
  list: css({
    listStyle: 'none',
    overflowY: 'auto',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-evenly',
  }),
  row: css({
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    padding: '3px 8px',
    border: 0,
    borderRadius: theme.shape.radius.default,
    background: 'transparent',
    textAlign: 'left',
    '&:hover:enabled': { background: theme.colors.action.hover },
    '&:focus-visible': { outline: `2px solid ${theme.colors.primary.main}` },
  }),
  active: css({ background: theme.colors.action.selected }),
  dot: css({ width: 10, height: 10, borderRadius: 5, flexShrink: 0 }),
  name: css({
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    fontWeight: theme.typography.fontWeightMedium,
  }),
  value: css({
    minWidth: 76,
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
    fontWeight: theme.typography.fontWeightMedium,
  }),
  change: css({
    minWidth: 48,
    textAlign: 'right',
    color: theme.colors.text.secondary,
    fontSize: theme.typography.bodySmall.fontSize,
    fontVariantNumeric: 'tabular-nums',
  }),
  empty: css({
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
  }),
});
