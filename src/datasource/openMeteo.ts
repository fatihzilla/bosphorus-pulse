import { Metric, Station, Table } from './types';

const DAY_MS = 86_400_000;

const WEATHER = 'https://api.open-meteo.com/v1/forecast';
const AIR = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const VARIABLES: Record<Metric, { url: string; name: string }> = {
  pm25: { url: AIR, name: 'pm2_5' },
  temperature: { url: WEATHER, name: 'temperature_2m' },
  humidity: { url: WEATHER, name: 'relative_humidity_2m' },
  wind: { url: WEATHER, name: 'wind_speed_10m' },
};

interface Place {
  hourly: { time: number[] } & Record<string, Array<number | null>>;
}
/** One place comes back as an object, several places as an array. */
export type OpenMeteoResponse = Place | Place[];

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function openMeteoRequest(metric: Metric, stations: Station[], from: number, to: number) {
  const { url, name } = VARIABLES[metric];
  return {
    url,
    params: {
      latitude: stations.map((s) => s.lat).join(','),
      longitude: stations.map((s) => s.lon).join(','),
      hourly: name,
      timeformat: 'unixtime',
      start_date: day(from),
      end_date: day(Math.max(from, Math.min(to, Date.now() + DAY_MS))),
    },
  };
}

export function parseOpenMeteo(
  body: OpenMeteoResponse,
  metric: Metric,
  stations: Station[],
  from: number,
  to: number
): Table {
  const places = Array.isArray(body) ? body : [body];
  const { name } = VARIABLES[metric];
  const allTimes = (places[0]?.hourly?.time ?? []).map((t) => t * 1000);
  // The API answers in whole days and includes the forecast; keep measured hours.
  const end = Math.min(to, Date.now());
  const keep = allTimes.map((t, i) => (t >= from && t <= end ? i : -1)).filter((i) => i >= 0);
  return {
    time: keep.map((i) => allTimes[i]),
    series: stations.map((station, s) => ({
      station,
      values: keep.map((i) => places[s]?.hourly?.[name]?.[i] ?? null),
    })),
  };
}
