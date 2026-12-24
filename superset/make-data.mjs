/** Writes data/stations.csv: 30 minutes of the simulated stations, long format. */
import { writeFileSync } from 'node:fs';
import { history, STATIONS } from '../station/simulator.mjs';

const START = Date.UTC(2026, 11, 1, 9) / 1000;
const { time, values } = history('pm25', START, START + 1800, 2);
const rows = time.flatMap((t, i) =>
  STATIONS.map((s, k) => `${new Date(t * 1000).toISOString().slice(0, 19).replace('T', ' ')},${s.name},${values[k][i]}`)
);
writeFileSync(new URL('./data/stations.csv', import.meta.url), ['reading_time,station,pm25', ...rows].join('\n') + '\n');
