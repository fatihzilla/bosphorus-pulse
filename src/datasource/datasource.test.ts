import { firstValueFrom, lastValueFrom, of, take, throwError, toArray } from 'rxjs';
import { DataQueryRequest, dateTime, LoadingState } from '@grafana/data';
import { PulseDataSource, safeStep } from './datasource';
import { openMeteoRequest, parseOpenMeteo } from './openMeteo';
import { applyOperation, bucketize, toFrames } from './operations';
import { readSample } from './sample';
import { LiveBuffer, liveFeed, parseMessage, socketUrl } from './station';
import { DEFAULT_QUERY, PulseQuery, STATIONS, Table } from './types';

const fetchMock = jest.fn();
jest.mock('@grafana/runtime', () => ({
  getBackendSrv: () => ({ fetch: fetchMock }),
  getTemplateSrv: () => ({ replace: (text: string) => (text === '$station' ? 'bebek,kadikoy' : text) }),
}));

class FakeSocket {
  static all: FakeSocket[] = [];
  onopen?: () => void;
  onmessage?: (m: { data: string }) => void;
  onclose?: () => void;
  close = jest.fn();
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
}

const table: Table = {
  time: [0, 30_000, 60_000, 90_000],
  series: [{ station: STATIONS[0], values: [1, 3, null, 8] }],
};
const query: PulseQuery = { ...DEFAULT_QUERY, refId: 'A', source: 'history' };

const request = (q: Partial<PulseQuery>) =>
  ({
    targets: [{ ...query, ...q }],
    range: { from: dateTime(Date.now() - 60_000), to: dateTime(Date.now()) },
    scopedVars: {},
  }) as unknown as DataQueryRequest<PulseQuery>;

const source = () => new PulseDataSource({ jsonData: { stationUrl: 'http://station:8090/' } } as never);

beforeEach(() => {
  fetchMock.mockReset();
  FakeSocket.all = [];
});

describe('operations', () => {
  it('aggregates into buckets and ignores gaps', () => {
    const result = bucketize(table, 'avg', 60);
    expect(result.time).toEqual([0, 60_000]);
    expect(result.series[0].values).toEqual([2, 8]);
    expect(bucketize(table, 'max', 60).series[0].values).toEqual([3, 8]);
    expect(bucketize(table, 'none', 60)).toBe(table);
  });

  it('computes change per minute and moving average', () => {
    expect(applyOperation(table, 'rate').series[0].values).toEqual([null, 4, null, null]);
    expect(applyOperation(table, 'smooth').series[0].values).toEqual([1, 2, null, 4]);
  });

  it('makes one time series frame per station', () => {
    const [frame] = toFrames(table, query);
    expect(frame.fields.map((f) => f.type)).toEqual(['time', 'number']);
    expect(frame.fields[1].config.displayNameFromDS).toBe('Sarıyer');
  });

  it('raises the step for long ranges', () => {
    expect(safeStep(2, { from: 0, to: 900_000 })).toBe(2);
    expect(safeStep(2, { from: 0, to: 86_400_000 })).toBe(44);
  });
});

describe('Open-Meteo', () => {
  it('asks for all places in one request', () => {
    const { url, params } = openMeteoRequest('pm25', STATIONS.slice(0, 2), Date.UTC(2026, 9, 1), Date.UTC(2026, 9, 3));
    expect(url).toContain('air-quality');
    expect(params).toMatchObject({
      latitude: '41.167,41.077',
      hourly: 'pm2_5',
      start_date: '2026-10-01',
      end_date: '2026-10-03',
    });
  });

  it('reads one place (object) and several places (array)', () => {
    const place = { hourly: { time: [3600, 7200, 10800], pm2_5: [5, null, 7] } };
    const one = parseOpenMeteo(place, 'pm25', [STATIONS[0]], 3_600_000, 7_200_000);
    expect(one).toEqual({ time: [3_600_000, 7_200_000], series: [{ station: STATIONS[0], values: [5, null] }] });
    const two = parseOpenMeteo([place, place], 'pm25', STATIONS.slice(0, 2), 0, 20_000_000);
    expect(two.series[1].values).toEqual([5, null, 7]);
  });
});

describe('offline sample', () => {
  it('has a value for every hour of any range', () => {
    const from = Date.UTC(2026, 0, 1);
    const result = readSample('wind', STATIONS, from, from + 40 * 86_400_000);
    expect(result.time).toHaveLength(961);
    expect(result.series).toHaveLength(5);
    expect(result.series.every((s) => s.values.every((v) => typeof v === 'number'))).toBe(true);
  });
});

describe('live feed', () => {
  it('builds the socket address', () => {
    expect(socketUrl('https://a.b:1', 'wind', 5)).toBe('wss://a.b:1/ws?metric=wind&step=5');
  });

  it('drops broken messages', () => {
    expect(parseMessage('{"t":1,"v":[1,2,3,4,5]}')).toEqual({ t: 1, v: [1, 2, 3, 4, 5] });
    expect(parseMessage('{"t":1,"v":[1]}')).toBeNull();
    expect(parseMessage('oops')).toBeNull();
  });

  it('reconnects with growing pauses, and stops when nobody listens', () => {
    jest.useFakeTimers();
    const events: unknown[] = [];
    const subscription = liveFeed('ws://x', (u) => new FakeSocket(u) as never).subscribe((e) => events.push(e));
    FakeSocket.all[0].onclose!();
    jest.advanceTimersByTime(1000);
    FakeSocket.all[1].onclose!();
    expect(events).toEqual([
      { type: 'lost', retryInMs: 1000 },
      { type: 'lost', retryInMs: 2000 },
    ]);
    jest.advanceTimersByTime(2000);
    expect(FakeSocket.all).toHaveLength(3);
    subscription.unsubscribe();
    expect(FakeSocket.all[2].close).toHaveBeenCalled();
    FakeSocket.all[2].onclose!();
    jest.runAllTimers();
    expect(FakeSocket.all).toHaveLength(3);
    jest.useRealTimers();
  });

  it('keeps a sliding window without duplicates', () => {
    const buffer = new LiveBuffer(4000);
    [1, 2, 2, 3, 6].forEach((t) => buffer.add({ t, v: [t, 0, 0, 0, 0] }));
    expect(buffer.table([STATIONS[0]])).toEqual({
      time: [2000, 3000, 6000],
      series: [{ station: STATIONS[0], values: [2, 3, 6] }],
    });
  });
});

describe('PulseDataSource', () => {
  const history = { time: [1, 2], series: STATIONS.map((s, i) => ({ id: s.id, name: s.name, values: [i, i + 1] })) };

  it('filters stations with a dashboard variable', async () => {
    fetchMock.mockReturnValue(of({ data: history }));
    const result = await lastValueFrom(source().query(request({ stations: ['$station'] })));
    expect(result.data.map((f) => f.name)).toEqual(['Bebek', 'Kadıköy']);
    expect(fetchMock.mock.calls[0][0].url).toBe('http://station:8090/api/history');
  });

  it('streams new points after the history', async () => {
    fetchMock.mockReturnValue(of({ data: history }));
    const original = global.WebSocket;
    global.WebSocket = FakeSocket as never;
    const results = firstValueFrom(
      source()
        .query(request({ source: 'live' }))
        .pipe(take(2), toArray())
    );
    await new Promise((r) => setTimeout(r));
    FakeSocket.all[0].onmessage!({ data: '{"t":3,"v":[7,7,7,7,7]}' });
    const [first, second] = await results;
    global.WebSocket = original;
    expect(first.state).toBe(LoadingState.Streaming);
    expect(first.data[0].length).toBe(2);
    expect(second.data[0].fields[1].values).toEqual([0, 1, 7]);
  });

  it('explains an unreachable station', async () => {
    fetchMock.mockReturnValue(throwError(() => new TypeError('Failed to fetch')));
    const result = await lastValueFrom(source().query(request({})));
    expect(result.state).toBe(LoadingState.Error);
    expect(result.errors![0].message).toContain('Cannot reach the station at http://station:8090');
    await expect(source().testDatasource()).resolves.toMatchObject({ status: 'error' });
  });

  it('asks Open-Meteo without extra headers and passes on its errors', async () => {
    const original = global.fetch;
    const plainFetch = jest
      .fn()
      .mockResolvedValue({ ok: false, status: 400, json: async () => ({ reason: 'bad date' }) });
    global.fetch = plainFetch;
    const result = await lastValueFrom(source().query(request({ source: 'openmeteo' })));
    global.fetch = original;
    expect(plainFetch.mock.calls[0]).toEqual([expect.stringContaining('air-quality-api.open-meteo.com')]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.errors![0].message).toBe('The API refused the request (400): bad date');
  });

  it('returns fault times that annotations can use', async () => {
    fetchMock.mockReturnValue(
      of({
        data: {
          faults: [
            { kind: 'city', station: 'all', start: 5, end: 9 },
            { kind: 'spike', station: 'sariyer', start: 1, end: 2 },
          ],
        },
      })
    );
    const result = await lastValueFrom(source().query(request({ source: 'faults', stations: ['bebek'] })));
    expect(result.data[0].fields.map((f: { name: string }) => f.name)).toEqual([
      'time',
      'timeEnd',
      'title',
      'text',
      'kind',
      'station',
    ]);
    expect(result.data[0].length).toBe(1);
  });

  it('answers station variables and an empty request', async () => {
    expect(await source().metricFindQuery()).toHaveLength(5);
    const empty = { ...request({}), targets: [] };
    expect(await lastValueFrom(source().query(empty))).toEqual({ data: [] });
  });
});
