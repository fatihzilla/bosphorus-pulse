import React from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { TimeZone } from '@grafana/schema';
import { Button, useStyles2 } from '@grafana/ui';
import { EVENT_COLORS } from '../../shared/colors';
import { AnomalyEvent } from '../../shared/engine/audit';
import { formatTime, formatValue } from '../../shared/format';
import { eventTitle, explain } from './explain';
import { Language } from './types';

interface Props {
  events: AnomalyEvent[];
  selected?: AnomalyEvent;
  language: Language;
  timeZone: TimeZone;
  span: number;
  unitOf: (series: string) => string | undefined;
  onSelect: (event: AnomalyEvent) => void;
  onFeedback: (event: AnomalyEvent, real: boolean) => void;
}

const TEXT = {
  en: {
    sensor: 'this sensor',
    city: 'whole area',
    unknown: 'unclear',
    real: 'Real problem',
    fake: 'False alarm',
    none: 'No unusual events in this range.',
    list: 'Events',
  },
  tr: {
    sensor: 'bu sensör',
    city: 'tüm bölge',
    unknown: 'belirsiz',
    real: 'Gerçek sorun',
    fake: 'Yanlış alarm',
    none: 'Bu aralıkta olağan dışı olay yok.',
    list: 'Olaylar',
  },
};

export function EventPanel({ events, selected, language, timeZone, span, unitOf, onSelect, onFeedback }: Props) {
  const s = useStyles2(getStyles);
  const text = TEXT[language];
  const story =
    selected &&
    explain(selected, {
      language,
      value: (n) => formatValue(n, unitOf(selected.series)),
      time: (t) => formatTime(t, timeZone, span),
    });

  return (
    <div className={s.wrap}>
      {selected && story && (
        <section
          className={s.card}
          style={{ borderLeftColor: EVENT_COLORS[selected.verdict] }}
          data-testid="sentinel-explanation"
          aria-live="polite"
        >
          <strong>{story.title}</strong>
          <p>{story.what}</p>
          <p>
            {story.shape} {story.verdict}
          </p>
          {story.basis && <p className={s.muted}>{story.basis}</p>}
          <div className={s.actions}>
            <Button size="sm" variant="secondary" icon="check" onClick={() => onFeedback(selected, true)}>
              {text.real}
            </Button>
            <Button size="sm" variant="secondary" icon="bell-slash" onClick={() => onFeedback(selected, false)}>
              {text.fake}
            </Button>
          </div>
        </section>
      )}
      {events.length === 0 && <p className={s.muted}>{text.none}</p>}
      <ul className={s.list} aria-label={text.list}>
        {events.map((e) => (
          <li key={e.id}>
            <button
              type="button"
              className={cx(s.row, e.id === selected?.id && s.active)}
              onClick={() => onSelect(e)}
              data-testid="sentinel-event"
            >
              <span
                className={cx(s.mark, e.verdict === 'city' && s.round)}
                style={{ background: EVENT_COLORS[e.verdict] }}
              />
              <span className={s.time}>{formatTime(e.start, timeZone, span)}</span>
              <span className={s.name}>{e.series}</span>
              <span className={s.muted}>
                {eventTitle(e, language)}, {text[e.verdict]}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  wrap: css({
    height: '100%',
    overflowY: 'auto',
    fontSize: theme.typography.bodySmall.fontSize,
    p: { margin: '4px 0' },
  }),
  card: css({
    padding: theme.spacing(1),
    marginBottom: theme.spacing(1),
    background: theme.colors.background.secondary,
    borderLeft: '3px solid',
    borderRadius: theme.shape.radius.default,
  }),
  muted: css({ color: theme.colors.text.secondary }),
  actions: css({ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }),
  list: css({ listStyle: 'none' }),
  row: css({
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    padding: '4px 6px',
    border: 0,
    borderRadius: theme.shape.radius.default,
    background: 'transparent',
    textAlign: 'left',
    fontSize: 'inherit',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    '&:hover': { background: theme.colors.action.hover },
    '&:focus-visible': { outline: `2px solid ${theme.colors.primary.main}` },
  }),
  active: css({ background: theme.colors.action.selected }),
  mark: css({ width: 9, height: 9, transform: 'rotate(45deg)', flexShrink: 0 }),
  round: css({ borderRadius: 5 }),
  time: css({ fontVariantNumeric: 'tabular-nums' }),
  name: css({ fontWeight: theme.typography.fontWeightMedium }),
});
