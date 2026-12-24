import React from 'react';
import { css, cx } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';

export interface Chip {
  name: string;
  color?: string;
  badge?: number;
}

interface Props {
  chips: Chip[];
  selected: string;
  onSelect: (name: string) => void;
}

export function SeriesChips({ chips, selected, onSelect }: Props) {
  const s = useStyles2(getStyles);
  return (
    <div className={s.row} role="group" aria-label="Series">
      {chips.map((chip) => (
        <button
          key={chip.name}
          type="button"
          className={cx(s.chip, chip.name === selected && s.active)}
          aria-pressed={chip.name === selected}
          onClick={() => onSelect(chip.name)}
        >
          {chip.color && <span className={s.dot} style={{ background: chip.color }} />}
          {chip.name}
          {!!chip.badge && <span className={s.badge}>{chip.badge}</span>}
        </button>
      ))}
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  row: css({ display: 'flex', gap: 4, overflowX: 'auto', scrollbarWidth: 'none', flexShrink: 0 }),
  chip: css({
    display: 'inline-flex',
    flexShrink: 0,
    whiteSpace: 'nowrap',
    alignItems: 'center',
    gap: 6,
    padding: '2px 8px',
    border: `1px solid ${theme.colors.border.weak}`,
    borderRadius: 12,
    background: 'transparent',
    color: theme.colors.text.secondary,
    fontSize: theme.typography.bodySmall.fontSize,
    '&:hover': { background: theme.colors.action.hover },
    '&:focus-visible': { outline: `2px solid ${theme.colors.primary.main}` },
  }),
  active: css({
    background: theme.colors.action.selected,
    color: theme.colors.text.primary,
    borderColor: theme.colors.border.strong,
  }),
  dot: css({ width: 8, height: 8, borderRadius: 4 }),
  badge: css({
    fontVariantNumeric: 'tabular-nums',
    color: theme.colors.text.primary,
    fontWeight: theme.typography.fontWeightMedium,
  }),
});
