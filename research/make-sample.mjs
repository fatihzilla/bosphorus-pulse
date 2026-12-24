/** Writes the bundled offline sample: 14 synthetic days with a daily rhythm. */
import { writeFileSync } from 'node:fs';
import { hash, METRICS, smoothNoise, STATIONS } from '../station/simulator.mjs';

const HOURS = 14 * 24;
const peak = { pm25: 8, temperature: 14, humidity: 5, wind: 16 };
const metrics = {};
Object.entries(METRICS).forEach(([metric, m], k) => {
  metrics[metric] = {};
  STATIONS.forEach((s, i) => {
    metrics[metric][s.id] = Array.from({ length: HOURS }, (_, h) => {
      const local = (h + 3) % 24; // Istanbul time
      const daily = m.slow * Math.cos((2 * Math.PI * (local - peak[metric])) / 24);
      const drift = 0.8 * m.slow * smoothNoise(k * 50 + 3, h / 30);
      const own = (hash(k * 50 + i, 1) - 0.5) * m.spread + 0.3 * m.slow * smoothNoise(k * 50 + i, h / 7);
      return Math.round((m.base + daily + drift + own) * 10) / 10;
    });
  });
});
writeFileSync('src/datasource/data/sample.json', JSON.stringify({ note: 'Synthetic hourly sample', metrics }));
