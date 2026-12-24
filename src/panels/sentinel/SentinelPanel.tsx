import React, { useMemo, useState } from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2, LoadingState, PanelProps } from '@grafana/data';
import { IconButton, useStyles2, useTheme2 } from '@grafana/ui';
import { Credit } from '../../shared/Credit';
import { seriesColor } from '../../shared/colors';
import { AnomalyEvent, Auditor, samplePeriod } from '../../shared/engine/audit';
import { MIN_POINTS } from '../../shared/engine/detector';
import { readSeries } from '../../shared/series';
import { SeriesChips } from '../../shared/SeriesChips';
import { Chart } from './Chart';
import { downloadCsv } from './csv';
import { EventPanel } from './EventPanel';
import { applyFeedback, useFeedback } from './feedback';
import { grade, readTruth } from './truth';
import { SentinelOptions } from './types';

const HEADER = 56;
const FOOTER = 20;
const SIDE_WIDTH = 300;
const WIDE = 720;
const GAP = 12;

const percent = (share: number) => `${(share * 100).toFixed(1)}%`;

export function SentinelPanel({
  data,
  options,
  width,
  height,
  timeRange,
  timeZone,
  eventBus,
  onChangeTimeRange,
}: PanelProps<SentinelOptions>) {
  const theme = useTheme2();
  const s = useStyles2(getStyles);
  const { trust, save } = useFeedback();
  const [chosen, setChosen] = useState('');
  const [eventId, setEventId] = useState('');

  const budget = options.budget / 100;
  const auditor = useMemo(
    () =>
      new Auditor(
        { budget },
        Object.fromEntries(Object.entries(trust).map(([k, v]) => [k, Math.min(0.2, budget * v)]))
      ),
    [budget, trust]
  );
  const series = useMemo(() => readSeries(data.series), [data.series]);
  const audits = useMemo(() => auditor.audit(series), [auditor, series]);
  const truth = useMemo(() => readTruth(data.series), [data.series]);

  const current = audits.find((a) => a.series.name === chosen) ?? audits[0];
  const events = useMemo(() => audits.flatMap((a) => a.events).sort((a, b) => b.start - a.start), [audits]);

  if (!current || audits.every((a) => a.skipped)) {
    return (
      <div className={s.empty}>
        <p>
          {data.state === LoadingState.Loading
            ? 'Waiting for data.'
            : `Sentinel needs at least one numeric time series with ${MIN_POINTS} points. Choose a longer time range or add a query.`}
        </p>
        <Credit />
      </div>
    );
  }

  const selected = events.find((e) => e.id === eventId) ?? current.events[current.events.length - 1] ?? events[0];
  const select = (event: AnomalyEvent) => {
    setEventId(event.id);
    setChosen(event.series);
  };

  // A live feed runs past the dashboard range, so the window follows the data.
  const lastTime = Math.max(...audits.map((a) => a.series.times[a.series.times.length - 1] ?? 0));
  const span = timeRange.to.valueOf() - timeRange.from.valueOf();
  const end =
    data.state === LoadingState.Streaming ? Math.max(lastTime, timeRange.from.valueOf() + 1) : timeRange.to.valueOf();
  const domain: [number, number] = [end - span, end];

  const wide = width >= WIDE;
  const roomy = height >= 220;
  const listed = options.showEvents && (wide || height >= 420);
  const bodyHeight = Math.max(60, height - FOOTER - (roomy ? HEADER : 0));
  const chartHeight = listed && !wide ? Math.round(bodyHeight * 0.55) : bodyHeight;
  const chartWidth = Math.max(120, listed && wide ? width - SIDE_WIDTH - GAP : width);

  const sensorEvents = events.filter((e) => e.verdict === 'sensor').length;
  const cityEvents = events.filter((e) => e.verdict === 'city').length;
  const score = truth?.length ? grade(audits, truth, 3 * samplePeriod(current.series.times)) : null;
  const tuned = Object.keys(trust).length > 0;

  return (
    <div className={s.panel} style={{ width, height }} data-testid="sentinel-panel">
      {roomy && (
        <header className={s.header} style={{ height: HEADER }}>
          <SeriesChips
            chips={audits.map((a, i) => ({
              name: a.series.name,
              color: seriesColor(theme, a.series.name, i),
              badge: a.events.length,
            }))}
            selected={current.series.name}
            onSelect={(name) => {
              setChosen(name);
              setEventId('');
            }}
          />
          <div className={s.stats}>
            <span title="Share of ordinary points that may be flagged. You set it in the panel options.">
              Alarm budget <b>{options.budget}%</b>
            </span>
            <span title="Share of points that really fell inside the normal range.">
              Inside range <b>{percent(current.coverage)}</b>
            </span>
            <span>
              Events <b>{events.length}</b>
              {width >= WIDE && ` (${sensorEvents} sensor, ${cityEvents} area)`}
            </span>
            {score && (
              <span title="Checked against the simulator's own fault log." data-testid="sentinel-grade">
                Caught <b>{score.caught}</b> of <b>{score.faults}</b> injected faults, <b>{score.falseAlarms}</b> false
              </span>
            )}
            <IconButton
              name="download-alt"
              size="sm"
              tooltip="Download events as CSV"
              disabled={!events.length}
              onClick={() => downloadCsv(events)}
            />
            {tuned && <IconButton name="history" size="sm" tooltip="Forget my feedback" onClick={() => save({})} />}
          </div>
        </header>
      )}
      <div className={s.body} style={{ flexDirection: wide ? 'row' : 'column', height: bodyHeight }}>
        <Chart
          width={chartWidth}
          height={chartHeight}
          audits={audits}
          current={current}
          domain={domain}
          timeZone={timeZone}
          lineWidth={options.lineWidth}
          showBand={options.showBand}
          showOthers={options.showOthers}
          selectedEvent={selected?.id}
          eventBus={eventBus}
          onSelectEvent={select}
          onZoom={(from, to) => onChangeTimeRange({ from, to })}
        />
        {listed && (
          <div style={wide ? { width: SIDE_WIDTH, height: bodyHeight } : { height: bodyHeight - chartHeight - GAP }}>
            <EventPanel
              events={events}
              selected={selected}
              language={options.language}
              timeZone={timeZone}
              span={span}
              unitOf={(name) => series.find((x) => x.name === name)?.unit}
              onSelect={select}
              onFeedback={(event, real) => save(applyFeedback(trust, event.series, real))}
            />
          </div>
        )}
      </div>
      <Credit compact={width < 420} />
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  panel: css({ display: 'flex', flexDirection: 'column', overflow: 'hidden' }),
  header: css({
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
    paddingBottom: 4,
    overflow: 'hidden',
  }),
  stats: css({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(2),
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    color: theme.colors.text.secondary,
    fontSize: theme.typography.bodySmall.fontSize,
    b: {
      color: theme.colors.text.primary,
      fontWeight: theme.typography.fontWeightMedium,
      fontVariantNumeric: 'tabular-nums',
    },
  }),
  body: css({ display: 'flex', gap: GAP, minHeight: 0 }),
  empty: css({
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
  }),
});
