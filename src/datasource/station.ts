import { Observable } from 'rxjs';
import { Metric, Station, STATIONS, Table } from './types';

export interface HistoryResponse {
  time: number[];
  series: Array<{ id: string; name: string; values: number[] }>;
}

export interface FaultResponse {
  faults: Array<{ kind: string; station: string; start: number; end: number }>;
}

export interface LiveMessage {
  t: number;
  v: number[];
}

export type LiveEvent = { type: 'open' } | { type: 'point'; point: LiveMessage } | { type: 'lost'; retryInMs: number };

const FIRST_RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;

export function socketUrl(stationUrl: string, metric: Metric, step: number): string {
  const url = new URL('/ws', stationUrl);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.searchParams.set('metric', metric);
  url.searchParams.set('step', String(step));
  return url.toString();
}

export function parseMessage(text: unknown): LiveMessage | null {
  try {
    const data = JSON.parse(String(text));
    const valid = Number.isFinite(data?.t) && Array.isArray(data.v) && data.v.length === STATIONS.length;
    return valid ? data : null;
  } catch {
    return null;
  }
}

/** Live feed that reconnects on its own, waiting longer after every failure. */
export function liveFeed(
  url: string,
  open: (url: string) => WebSocket = (u) => new WebSocket(u)
): Observable<LiveEvent> {
  return new Observable((subscriber) => {
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let wait = FIRST_RETRY_MS;
    let stopped = false;

    const connect = () => {
      socket = open(url);
      socket.onopen = () => {
        wait = FIRST_RETRY_MS;
        subscriber.next({ type: 'open' });
      };
      socket.onmessage = (message) => {
        const point = parseMessage(message.data);
        if (point) {
          subscriber.next({ type: 'point', point });
        }
      };
      // A failed connection also fires "close", so this is the only retry path.
      socket.onclose = () => {
        if (stopped) {
          return;
        }
        subscriber.next({ type: 'lost', retryInMs: wait });
        timer = setTimeout(connect, wait);
        wait = Math.min(wait * 2, MAX_RETRY_MS);
      };
    };
    connect();

    return () => {
      stopped = true;
      clearTimeout(timer);
      socket.close();
    };
  });
}

/** Station history grows in place while the feed is open. */
export class LiveBuffer {
  private time: number[] = [];
  private columns: number[][] = STATIONS.map(() => []);

  constructor(private readonly windowMs: number) {}

  get lastSecond(): number {
    return this.time.length ? this.time[this.time.length - 1] / 1000 : 0;
  }

  addHistory(history: HistoryResponse) {
    history.time.forEach((t, i) => this.add({ t, v: STATIONS.map((s) => valueOf(history, s.id, i)) }));
  }

  /** Ignores points that are already stored, so refilling a gap is safe. */
  add(point: LiveMessage): boolean {
    if (point.t <= this.lastSecond) {
      return false;
    }
    this.time.push(point.t * 1000);
    this.columns.forEach((c, i) => c.push(point.v[i]));
    const oldest = point.t * 1000 - this.windowMs;
    let drop = 0;
    while (this.time[drop] < oldest) {
      drop++;
    }
    if (drop) {
      this.time.splice(0, drop);
      this.columns.forEach((c) => c.splice(0, drop));
    }
    return true;
  }

  table(stations: Station[]): Table {
    return {
      time: [...this.time],
      series: stations.map((station) => ({
        station,
        values: [...this.columns[STATIONS.findIndex((s) => s.id === station.id)]],
      })),
    };
  }
}

function valueOf(history: HistoryResponse, id: string, index: number): number {
  return history.series.find((s) => s.id === id)?.values[index] ?? NaN;
}
