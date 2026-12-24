# Bosphorus Pulse

**A Grafana app that answers one question: is it the sensor, or is it the city?**

Developed by **Muhammet Fatih Engin** · MIS 233.01 Advanced Web Development · Boğaziçi University · Fall 2026
Individual project (one member).

![Live dashboard](docs/live-dashboard.png)

**[Watch the demo video (92 seconds)](https://youtu.be/1xBlwEucM1s)**

A sensor reports a strange value. Did the sensor break, or did the air really change? A fixed limit cannot tell. Bosphorus Pulse learns what is normal for each station, notices when something is not normal, and then asks the neighbouring stations before it answers. The AI runs in the browser tab, inside the plugin. It needs no API key and sends no data anywhere.

## Run it

You need [Docker](https://docs.docker.com/get-started/get-docker/). The built plugin is already in `dist/`, so there is nothing to compile.

```bash
docker compose up
```

Open <http://localhost:3000>. The live dashboard is the home page, and no login is needed. Stop with `Ctrl+C`.

To build from source (Node.js 22 or newer):

```bash
npm install
npm run build
```

## What is inside

| Plugin               | Type        | What it does                                                                                                   |
| -------------------- | ----------- | -------------------------------------------------------------------------------------------------------------- |
| Bosphorus Pulse      | App         | Bundles the four plugins below and adds an About page                                                          |
| Bosphorus Pulse      | Data source | Live WebSocket feed, REST history, real Open-Meteo data, an offline JSON sample, and the simulator's fault log |
| **Sentinel (AI)**    | Panel       | Learns each series, flags unusual moments, explains them in English or Turkish                                 |
| Rhythm               | Panel       | Heat map: days by hours for long ranges, one strip per station for short ones                                  |
| Station Board        | Panel       | Ranks stations with sparklines and filters the dashboard on click                                              |
| Muhammet Fatih Engin | Superset    | The same AI as an [Apache Superset 4.1 chart](#superset-plugin)                                                |

```
station/server.mjs ──REST history──┐
   (simulator)     ──WebSocket────┤
Open-Meteo (real)  ──REST─────────┼─► data source ─► Sentinel, Rhythm, Station Board
sample.json (offline) ────────────┘                  and Grafana's own panels
```

The live station is a **simulator**. It adds faults on purpose and publishes their exact times, so the detector can be graded against the truth, live on the dashboard. The second dashboard uses **real** hourly data from Open-Meteo for the same five places.

## The AI: how Sentinel works

1. **Learn.** A small neural network (8 past values and the time of day → 10 hidden units → 1 output) is trained in the browser on the first part of each series. It is written from scratch in [`network.ts`](src/shared/engine/network.ts), about 100 lines, with no AI library.
2. **Forecast.** For every new point, the network says what it expects. It keeps learning from ordinary points while the live feed runs.
3. **Calibrate.** How large an error is "too large"? Sentinel uses _adaptive conformal prediction_ ([`conformal.ts`](src/shared/engine/conformal.ts)): the normal range is as wide as the errors the model really made recently, and it adjusts itself when the data drifts. So the user sets one meaningful number, the **alarm budget**: the share of ordinary points that may raise an alarm.
4. **Ask the neighbours.** When a station is flagged, Sentinel checks whether the other stations were surprised at the same moment. If more than half were, the area changed. If not, the sensor is the likely problem.
5. **Explain.** The panel states what it expected, what it saw, how unusual that is, and which inputs the forecast relied on. The text is built only from measured numbers, so it cannot invent a reason the way a language model can.
6. **Listen.** "Real problem" and "False alarm" adjust the alarm budget for that station, in this browser.

### Does it work?

`npm run benchmark` replays 20 simulated hours for five stations and compares Sentinel with three common methods. A fault counts as caught when an alarm overlaps it.

| Method                 | Faults caught | Precision | F1    | False alarms / hour / station | Spike  | Shift  | Freeze | City   |
| ---------------------- | ------------- | --------- | ----- | ----------------------------- | ------ | ------ | ------ | ------ |
| Fixed limits (3 sigma) | 34.3%         | 59.6%     | 0.436 | 2.1                           | 51.8%  | 43.7%  | 0.0%   | 34.6%  |
| Rolling z-score        | 72.5%         | 29.6%     | 0.421 | 15.8                          | 87.5%  | 81.6%  | 32.9%  | 74.2%  |
| Jump z-score           | 96.5%         | 61.1%     | 0.748 | 9.5                           | 100.0% | 100.0% | 67.1%  | 100.0% |
| Sentinel, budget 0.5%  | 98.0%         | 91.2%     | 0.945 | 1.4                           | 100.0% | 95.4%  | 100.0% | 97.7%  |
| Sentinel, budget 1%    | 99.0%         | 80.4%     | 0.888 | 3.6                           | 100.0% | 97.7%  | 100.0% | 98.8%  |
| Sentinel, budget 2%    | 99.9%         | 60.3%     | 0.752 | 9.9                           | 100.0% | 98.9%  | 100.0% | 100.0% |

Verdict "sensor or city" correct for 1350 of 1354 detected events (99.7%).
20 simulated hours, 5 stations, one value every 2 s.

Precision is the share of alarms that were real faults. F1 combines it with the share of faults caught.

**How to read this honestly**

- The data is simulated, and I built the simulator. Real sensors are messier, so expect lower numbers in practice.
- Settings were chosen on seeds 900 to 919. The table uses seeds 1 to 20.
- The simple "jump" rule is a strong rival: it catches nearly everything here, but with about seven times as many false alarms.
- The three simple methods have no rule for a frozen sensor. Sentinel does, and that is part of its lead.
- Conformal prediction promises its error rate only when past and future errors look alike. During long faults this is not true, so the alarm budget is a target and not a guarantee.
- The first 120 points of a series are used for learning and get no verdict.
- Neighbours only help when they are independent. Open-Meteo gives one air quality value for a wide area, so nearby stations can share the same number, and their agreement is then weaker evidence.

**Sources of the method:** A. Angelopoulos and S. Bates, [A Gentle Introduction to Conformal Prediction](https://arxiv.org/abs/2107.07511) (2021). I. Gibbs and E. Candès, [Adaptive Conformal Inference Under Distribution Shift](https://arxiv.org/abs/2106.00170) (2021).

## Bonus checklist

Every item of the Bonus Point Guide, and where to find it.

| Category         | Where                                                                                                                                                                                                                   |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Datasource usage | Live dashboard, last panel: Sentinel on Grafana's own **TestData** source                                                                                                                                               |
| Datasource ops   | Station filter with dashboard variables, time buckets (average, minimum, maximum), moving average, change per minute, automatic step, annotations, health check ([`operations.ts`](src/datasource/operations.ts))       |
| Datasource add   | New data source plugin with query and config editors, REST and JSON sources, time series output and clear error messages ([`src/datasource`](src/datasource))                                                           |
| Panel ops        | Hover with a cursor shared between panels, drag to zoom, click to filter, click a cell to zoom, series selection, event list, CSV download, feedback, six options in Sentinel, light and dark themes, responsive layout |
| Additional panel | Two more panels: Rhythm and Station Board                                                                                                                                                                               |
| AI               | The Sentinel panel, described above                                                                                                                                                                                     |
| GitHub           | This repository                                                                                                                                                                                                         |
| Documentation    | This file                                                                                                                                                                                                               |
| Good code        | TypeScript in strict mode, ESLint without warnings, small modules, no AI or chart library                                                                                                                               |
| Superset         | [`superset/`](superset): chart type named "Muhammet Fatih Engin"                                                                                                                                                        |
| WebSocket        | [`station/server.mjs`](station/server.mjs) sends, [`station.ts`](src/datasource/station.ts) receives, reconnects and fills the gap                                                                                      |
| YouTube          | Demo video: <https://youtu.be/1xBlwEucM1s>                                                                                                                                                                              |
| Test             | 51 unit tests, 4 station tests and 5 browser tests                                                                                                                                                                      |
| VBB              | Idea: neighbours as witnesses. Method: calibrated alarms, tested against known faults, with limits stated                                                                                                               |

The name "Developed by Muhammet Fatih Engin" is visible in all three panels, the About page, the query editor and the data source settings.

## Screenshots

Two weeks of real data from Open-Meteo:

![Two weeks of real data](docs/two-weeks-real-data.png)

| Offline sample                         | Query editor and options         |
| -------------------------------------- | -------------------------------- |
| ![Heat map](docs/offline-heat-map.png) | ![Editor](docs/panel-editor.png) |

_How the pictures were made: the live dashboard and the real data dashboard were captured in Grafana 12.4.18, started with `docker compose up`. The two small pictures and the Grafana part of the video show the same Grafana web interface, built from its official source code, with a small local program in place of the Grafana server. The Superset pictures come from Superset 4.1.4._

## Superset plugin

![Superset](docs/superset-chart.png)

```bash
bash superset/install.sh
```

The script follows the steps of the assignment. It clones Superset 4.1, adds `:rw` and `/root` to the volumes in `docker-compose.yml`, copies the plugin to `superset-frontend/packages/superset-plugin-chart-hello-world`, and registers it in `package.json` and `MainPreset.js`. Then:

1. Run `docker compose up` in the new folder. The first start takes about 30 minutes.
2. Open <http://localhost:8088> and sign in with `admin` / `admin`.
3. Upload [`superset/data/stations.csv`](superset/data/stations.csv) and mark `reading_time` as a date column.
4. Create a chart, choose **View all charts**, then **Muhammet Fatih Engin**. Set Time column to `reading_time`, Series column to `station`, and Metric to `AVG(pm25)`.

## Tests

```bash
npm test             # unit tests and station tests
npm run e2e          # browser tests, while "docker compose up" is running
npm run benchmark    # the comparison table above
```

GitHub Actions runs all of them on every push, against the official Grafana Docker image, and keeps screenshots of the result.

## Project layout

```
src/datasource      data source plugin
src/panels          sentinel, rhythm, board
src/shared/engine   neural network, conformal calibration, event detection
station             simulator, REST API and WebSocket server (no dependencies)
provisioning        data sources and two ready dashboards (JSON)
research            benchmark and its results
superset            Superset chart plugin, sample data, install script
tests               browser tests
dist                built plugin
```

## Problems?

| What you see                     | What to do                                                                                      |
| -------------------------------- | ----------------------------------------------------------------------------------------------- |
| "Cannot reach the station"       | Check that `docker compose up` is still running and that port 8090 is free                      |
| "Cannot reach Open-Meteo"        | Check the internet connection. The "Offline sample" source works without one                    |
| Port 3000 is already in use      | Stop the other program, or change `127.0.0.1:3000:3000` in `docker-compose.yaml`                |
| Docker does not start on Windows | Turn on virtualization in the BIOS, install WSL2, and turn on WSL integration in Docker Desktop |

## Data and license

Real data: [Open-Meteo](https://open-meteo.com/), with air quality from the CAMS ensemble. The free API is for non-commercial use. Code: Apache License 2.0.
