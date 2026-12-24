import {
  createDataFrame,
  DataFrame,
  DataQueryRequest,
  DataQueryResponse,
  DataSourceApi,
  DataSourceInstanceSettings,
  FieldType,
  LoadingState,
  MetricFindValue,
  ScopedVars,
  TestDataSourceResponse,
} from '@grafana/data';
import { getBackendSrv, getTemplateSrv } from '@grafana/runtime';
import { catchError, concatMap, filter, from, lastValueFrom, map, merge, Observable, of, startWith } from 'rxjs';
import { openMeteoRequest, OpenMeteoResponse, parseOpenMeteo } from './openMeteo';
import { toFrames } from './operations';
import { readSample } from './sample';
import { FaultResponse, HistoryResponse, LiveBuffer, LiveEvent, liveFeed, socketUrl } from './station';
import { DEFAULT_QUERY, DEFAULT_STATION_URL, PulseOptions, PulseQuery, Station, STATIONS } from './types';

const MAX_POINTS = 2000;

interface Range {
  from: number;
  to: number;
}

export class PulseDataSource extends DataSourceApi<PulseQuery, PulseOptions> {
  readonly stationUrl: string;

  constructor(settings: DataSourceInstanceSettings<PulseOptions>) {
    super(settings);
    this.stationUrl = (settings.jsonData.stationUrl || DEFAULT_STATION_URL).replace(/\/+$/, '');
    // Lets dashboards use fault times as annotations with the same query editor.
    this.annotations = {
      getDefaultQuery: () => ({ ...DEFAULT_QUERY, source: 'faults' }),
    };
  }

  getDefaultQuery(): Partial<PulseQuery> {
    return DEFAULT_QUERY;
  }

  filterQuery(query: PulseQuery): boolean {
    return !query.hide;
  }

  query(request: DataQueryRequest<PulseQuery>): Observable<DataQueryResponse> {
    const range = { from: request.range.from.valueOf(), to: request.range.to.valueOf() };
    const targets = request.targets.map((t) => ({ ...DEFAULT_QUERY, ...t }));
    return targets.length ? merge(...targets.map((t) => this.run(t, range, request.scopedVars))) : of({ data: [] });
  }

  private run(query: PulseQuery, range: Range, scopedVars: ScopedVars): Observable<DataQueryResponse> {
    const stations = this.resolveStations(query.stations, scopedVars);
    const response: Observable<DataQueryResponse> =
      query.source === 'live'
        ? this.live(query, stations, range)
        : from(this.once(query, stations, range)).pipe(map((data) => ({ data, state: LoadingState.Done })));
    return response.pipe(
      map((r) => ({ ...r, key: query.refId })),
      catchError((error) =>
        of({
          data: [],
          key: query.refId,
          state: LoadingState.Error,
          errors: [{ refId: query.refId, message: this.describeError(error, query) }],
        })
      )
    );
  }

  private async once(query: PulseQuery, stations: Station[], range: Range): Promise<DataFrame[]> {
    switch (query.source) {
      case 'openmeteo': {
        const { url, params } = openMeteoRequest(query.metric, stations, range.from, range.to);
        const body = await fetchPublic<OpenMeteoResponse>(url, params);
        return toFrames(parseOpenMeteo(body, query.metric, stations, range.from, range.to), query);
      }
      case 'sample':
        return toFrames(readSample(query.metric, stations, range.from, Math.min(range.to, Date.now())), query);
      case 'faults':
        return [await this.faults(query, stations, range)];
      default: {
        const buffer = new LiveBuffer(Infinity);
        buffer.addHistory(await this.history(query, range));
        return toFrames(buffer.table(stations), query);
      }
    }
  }

  private live(query: PulseQuery, stations: Station[], range: Range): Observable<DataQueryResponse> {
    const width = range.to - range.from;
    const step = safeStep(query.step, range);
    const buffer = new LiveBuffer(width);
    const frames = () => toFrames(buffer.table(stations), query);

    const refill = async (since: number) =>
      buffer.addHistory(await this.history(query, { from: since, to: Date.now() }));

    const handle = async (event: LiveEvent): Promise<DataQueryResponse | null> => {
      if (event.type === 'open') {
        // Covers the gap between the history request and the socket, or an outage.
        await refill(buffer.lastSecond * 1000 + 1).catch(() => undefined);
      } else if (event.type === 'point') {
        if (!buffer.add(event.point)) {
          return null;
        }
      } else {
        const message = `Live feed lost. Reconnecting in ${Math.round(event.retryInMs / 1000)} s.`;
        return { data: frames(), state: LoadingState.Streaming, errors: [{ refId: query.refId, message }] };
      }
      return { data: frames(), state: LoadingState.Streaming };
    };

    return from(refill(Date.now() - width)).pipe(
      concatMap(() =>
        liveFeed(socketUrl(this.stationUrl, query.metric, step)).pipe(
          concatMap(handle),
          filter((r): r is DataQueryResponse => r !== null),
          startWith<DataQueryResponse>({ data: frames(), state: LoadingState.Streaming })
        )
      )
    );
  }

  private history(query: PulseQuery, range: Range): Promise<HistoryResponse> {
    return this.get<HistoryResponse>(`${this.stationUrl}/api/history`, {
      metric: query.metric,
      from: Math.ceil(range.from / 1000),
      to: Math.floor(range.to / 1000),
      step: safeStep(query.step, range),
    });
  }

  private async faults(query: PulseQuery, stations: Station[], range: Range): Promise<DataFrame> {
    const { faults } = await this.get<FaultResponse>(`${this.stationUrl}/api/faults`, {
      metric: query.metric,
      from: Math.floor(range.from / 1000),
      to: Math.floor(range.to / 1000),
    });
    const ids = new Set(stations.map((s) => s.id));
    const shown = faults.filter((f) => f.station === 'all' || ids.has(f.station));
    const nameOf = (id: string) => STATIONS.find((s) => s.id === id)?.name ?? 'all stations';
    return createDataFrame({
      refId: query.refId,
      name: 'Injected faults',
      fields: [
        { name: 'time', type: FieldType.time, values: shown.map((f) => f.start * 1000) },
        { name: 'timeEnd', type: FieldType.time, values: shown.map((f) => f.end * 1000) },
        { name: 'title', type: FieldType.string, values: shown.map((f) => `Injected ${f.kind}`) },
        { name: 'text', type: FieldType.string, values: shown.map((f) => nameOf(f.station)) },
        { name: 'kind', type: FieldType.string, values: shown.map((f) => f.kind) },
        { name: 'station', type: FieldType.string, values: shown.map((f) => nameOf(f.station)) },
      ],
    });
  }

  private async get<T>(url: string, params: Record<string, string | number>): Promise<T> {
    const response = await lastValueFrom(
      getBackendSrv().fetch<T>({ url, params, method: 'GET', showErrorAlert: false })
    );
    return response.data;
  }

  private resolveStations(ids: string[], scopedVars: ScopedVars): Station[] {
    const wanted = ids.flatMap((id) => getTemplateSrv().replace(id, scopedVars, 'csv').split(','));
    const found = STATIONS.filter((s) => wanted.includes(s.id));
    return found.length ? found : STATIONS;
  }

  private describeError(error: unknown, query: PulseQuery): string {
    const e = error as { status?: number; data?: { error?: unknown; reason?: string } };
    const detail = e.data?.reason ?? (typeof e.data?.error === 'string' ? e.data.error : undefined);
    if (e.status) {
      return `The API refused the request (${e.status})${detail ? `: ${detail}` : ''}`;
    }
    return query.source === 'openmeteo'
      ? 'Cannot reach Open-Meteo. Check the internet connection, or use the "Offline sample" source.'
      : `Cannot reach the station at ${this.stationUrl}. Start it with "docker compose up", or use the "Offline sample" source.`;
  }

  async metricFindQuery(): Promise<MetricFindValue[]> {
    return STATIONS.map((s) => ({ text: s.name, value: s.id }));
  }

  async testDatasource(): Promise<TestDataSourceResponse> {
    try {
      const health = await this.get<{ stations: number }>(`${this.stationUrl}/health`, {});
      return { status: 'success', message: `Station is online with ${health.stations} sensors.` };
    } catch (error) {
      return { status: 'error', message: this.describeError(error, { ...DEFAULT_QUERY, refId: 'health' }) };
    }
  }
}

/**
 * Plain browser request for public APIs. Grafana's own client adds an
 * "X-Grafana-Device-Id" header, which makes the browser ask for a CORS
 * permission that public APIs do not give.
 */
async function fetchPublic<T>(url: string, params: Record<string, string>): Promise<T> {
  const response = await fetch(`${url}?${new URLSearchParams(params)}`);
  const data = await response.json().catch(() => undefined);
  if (!response.ok) {
    throw { status: response.status, data };
  }
  return data;
}

/** Raises the step when the chosen range would need too many points. */
export function safeStep(step: number, range: Range): number {
  const needed = Math.ceil((range.to - range.from) / 1000 / MAX_POINTS);
  return Math.max(1, Math.round(step) || 1, needed);
}
