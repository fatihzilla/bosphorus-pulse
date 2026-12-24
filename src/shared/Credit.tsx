import React from 'react';
import { css } from '@emotion/css';
import { GrafanaTheme2 } from '@grafana/data';
import { useStyles2 } from '@grafana/ui';
import { COURSE, CREDIT } from './author';

export function Credit({ compact = false }: { compact?: boolean }) {
  const style = useStyles2(getStyle);
  return (
    <div className={style} data-testid="credit">
      <strong>{CREDIT}</strong>
      {!compact && <span> · {COURSE}</span>}
    </div>
  );
}

const getStyle = (theme: GrafanaTheme2) =>
  css({
    color: theme.colors.text.secondary,
    fontSize: theme.typography.bodySmall.fontSize,
    lineHeight: '18px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    strong: { fontWeight: theme.typography.fontWeightMedium, color: theme.colors.text.primary },
  });
