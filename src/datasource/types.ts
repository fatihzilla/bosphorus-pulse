import { DataSourceJsonData } from '@grafana/data';
import { DataQuery } from '@grafana/schema';

export type Source = 'live' | 'history' | 'openmeteo' | 'sample' | 'faults';
export type Metric = 'pm25' | 'temperature' | 'humidity' | 'wind';
export type Bucket = 'none' | 'avg' | 'min' | 'max';
export type Operation = 'none' | 'smooth' | 'rate';

export interface PulseQuery extends DataQuery {
  source: Source;
  metric: Metric;
  /** Station ids or dashboard variables. Empty means every station. */
  stations: string[];
  /** Seconds between two points of the station feed. */
  step: number;
  bucket: Bucket;
  bucketSeconds: number;
  operation: Operation;
}

export interface PulseOptions extends DataSourceJsonData {
  stationUrl?: string;
}

export const DEFAULT_STATION_URL = 'http://localhost:8090';

export const DEFAULT_QUERY: Omit<PulseQuery, 'refId'> = {
  source: 'live',
  metric: 'pm25',
  stations: [],
  step: 2,
  bucket: 'none',
  bucketSeconds: 60,
  operation: 'none',
};

export interface Station {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

/** Same five points as station/simulator.mjs, so real and simulated data line up. */
export const STATIONS: Station[] = [
  { id: 'sariyer', name: 'Sarıyer', lat: 41.167, lon: 29.057 },
  { id: 'bebek', name: 'Bebek', lat: 41.077, lon: 29.044 },
  { id: 'besiktas', name: 'Beşiktaş', lat: 41.043, lon: 29.007 },
  { id: 'uskudar', name: 'Üsküdar', lat: 41.027, lon: 29.015 },
  { id: 'kadikoy', name: 'Kadıköy', lat: 40.991, lon: 29.024 },
];

export const METRICS: Record<Metric, { label: string; unit: string }> = {
  pm25: { label: 'PM2.5', unit: 'conμgm3' },
  temperature: { label: 'Temperature', unit: 'celsius' },
  humidity: { label: 'Humidity', unit: 'humidity' },
  wind: { label: 'Wind speed', unit: 'velocitykmh' },
};

/** One time axis shared by several stations. Times are in milliseconds. */
export interface Table {
  time: number[];
  series: Array<{ station: Station; values: Array<number | null> }>;
}
