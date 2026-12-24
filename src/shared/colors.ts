import { GrafanaTheme2 } from '@grafana/data';
import { STATIONS } from '../datasource/types';

/** Colour-blind-safe order, with separate steps for light and dark themes. */
const LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
const DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

export const EVENT_COLORS = { sensor: '#dc3c3d', city: '#fbb315', unknown: '#f18a59' };

/** A station keeps its colour when other stations are filtered out. */
export function seriesColor(theme: GrafanaTheme2, name: string, index: number): string {
  const palette = theme.isDark ? DARK : LIGHT;
  const known = STATIONS.findIndex((s) => s.name === name);
  return palette[(known >= 0 ? known : index) % palette.length];
}

/** One hue from faint to strong; `share` runs from 0 to 1. */
export function heatColor(theme: GrafanaTheme2, share: number): string {
  const [low, high] = theme.isDark
    ? [
        [22, 48, 77],
        [132, 199, 255],
      ]
    : [
        [222, 237, 254],
        [14, 61, 126],
      ];
  const mix = low.map((c, i) => Math.round(c + (high[i] - c) * Math.min(1, Math.max(0, share))));
  return `rgb(${mix.join(',')})`;
}
