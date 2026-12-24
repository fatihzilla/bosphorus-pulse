import React from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { PluginPage } from '@grafana/runtime';
import { LinkButton, useStyles2 } from '@grafana/ui';
import { Credit } from '../shared/Credit';

const PARTS = [
  ['Bosphorus Pulse data source', 'Live WebSocket feed, REST history, real Open-Meteo data and an offline sample.'],
  [
    'Sentinel panel',
    'A small neural network learns each series in your browser, flags unusual moments and explains them.',
  ],
  ['Rhythm panel', 'A heat map that shows how values repeat over the hours of the day.'],
  ['Station Board panel', 'Ranks the stations and filters the whole dashboard with one click.'],
];

export function AboutPage() {
  const s = useStyles2(getStyles);
  return (
    <PluginPage subTitle="Is it the sensor, or is it the city?">
      <div className={s.page}>
        <p>
          When a sensor reports a strange value, someone has to decide whether the sensor broke or the world changed.
          This app learns what is normal for each station, then asks the neighbouring stations before it gives its
          answer. All of the AI runs in this browser tab. No data leaves it.
        </p>
        <div className={s.actions}>
          <LinkButton href="/d/bosphorus-live" icon="apps">
            Open the live dashboard
          </LinkButton>
          <LinkButton href="/d/bosphorus-week" icon="calendar-alt" variant="secondary">
            Open the two-week dashboard
          </LinkButton>
        </div>
        <dl className={s.parts}>
          {PARTS.map(([name, text]) => (
            <React.Fragment key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </React.Fragment>
          ))}
        </dl>
        <p className={s.note}>
          The live station is a simulator with faults added on purpose. The Open-Meteo source is real data.
        </p>
        <Credit />
      </div>
    </PluginPage>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  page: css({ maxWidth: 720 }),
  actions: css({ display: 'flex', flexWrap: 'wrap', gap: theme.spacing(1), margin: theme.spacing(2, 0, 3) }),
  parts: css({
    dt: { fontWeight: theme.typography.fontWeightMedium },
    dd: { marginBottom: theme.spacing(1.5), color: theme.colors.text.secondary },
  }),
  note: css({ color: theme.colors.text.secondary }),
});
