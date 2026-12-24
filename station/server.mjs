/**
 * Sensor station: REST history + WebSocket live feed, with no npm dependency.
 *
 *   GET /health
 *   GET /api/stations
 *   GET /api/history?metric=pm25&from=<sec>&to=<sec>&step=2
 *   GET /api/faults?metric=pm25&from=<sec>&to=<sec>
 *   WS  /ws?metric=pm25&step=2
 */
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { faultsBetween, history, METRICS, STATIONS, valueAt } from './simulator.mjs';

const MAX_POINTS = 5000;
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const nowSec = () => Math.floor(Date.now() / 1000);

class BadRequest extends Error {}

function readParams(url) {
  const metric = url.searchParams.get('metric') ?? 'pm25';
  if (!Object.hasOwn(METRICS, metric)) {
    throw new BadRequest(`Unknown metric "${metric}". Use one of: ${Object.keys(METRICS).join(', ')}`);
  }
  const step = Number(url.searchParams.get('step') ?? 2);
  if (!Number.isInteger(step) || step < 1 || step > 86400) {
    throw new BadRequest('"step" must be a whole number of seconds between 1 and 86400');
  }
  return { metric, step };
}

function readRange(url, step) {
  const from = Number(url.searchParams.get('from') ?? nowSec() - 900);
  const to = Math.min(Number(url.searchParams.get('to') ?? nowSec()), nowSec());
  if (!Number.isFinite(from) || !Number.isFinite(to)) {
    throw new BadRequest('"from" and "to" must be Unix times in seconds');
  }
  if ((to - from) / step > MAX_POINTS) {
    throw new BadRequest(`Too many points. Raise "step" to at least ${Math.ceil((to - from) / MAX_POINTS)}`);
  }
  return { from, to };
}

function route(url) {
  if (url.pathname === '/health') {
    return { status: 'ok', stations: STATIONS.length };
  }
  if (url.pathname === '/api/stations') {
    return { stations: STATIONS, metrics: METRICS };
  }
  if (url.pathname === '/api/history') {
    const { metric, step } = readParams(url);
    const { from, to } = readRange(url, step);
    const { time, values } = history(metric, from, to, step);
    return { metric, step, time, series: STATIONS.map((s, i) => ({ id: s.id, name: s.name, values: values[i] })) };
  }
  if (url.pathname === '/api/faults') {
    const { metric } = readParams(url);
    const { from, to } = readRange(url, 86400);
    const name = (f) => (f.station === -1 ? 'all' : STATIONS[f.station].id);
    return {
      faults: faultsBetween(from, to, metric).map((f) => ({
        kind: f.kind,
        station: name(f),
        start: f.start,
        end: f.end,
      })),
    };
  }
  return null;
}

/** One unfragmented server-to-client frame (RFC 6455, section 5.2). */
export function encodeFrame(payload, opcode = 0x1) {
  const body = Buffer.from(payload);
  let head;
  if (body.length < 126) {
    head = Buffer.from([0x80 | opcode, body.length]);
  } else {
    head = Buffer.alloc(4);
    head[0] = 0x80 | opcode;
    head[1] = 126;
    head.writeUInt16BE(body.length, 2);
  }
  return Buffer.concat([head, body]);
}

function openSocket(req, socket) {
  const url = new URL(req.url, 'http://station');
  let params;
  try {
    if (url.pathname !== '/ws' || !req.headers['sec-websocket-key']) {
      throw new BadRequest('not a WebSocket route');
    }
    params = readParams(url);
  } catch {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
    return;
  }
  const accept = createHash('sha1')
    .update(req.headers['sec-websocket-key'] + WS_GUID)
    .digest('base64');
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  const { metric, step } = params;
  let last = Math.floor(nowSec() / step) * step;
  const timer = setInterval(() => {
    const t = Math.floor(nowSec() / step) * step;
    for (let s = last + step; s <= t; s += step) {
      socket.write(encodeFrame(JSON.stringify({ t: s, v: STATIONS.map((_, i) => valueAt(i, metric, s)) })));
    }
    last = Math.max(last, t);
  }, 250);
  const stop = () => {
    clearInterval(timer);
    socket.destroy();
  };
  // The client only ever sends control frames; a close frame ends the feed.
  socket.on('data', (d) => (d[0] & 0x0f) === 0x8 && stop());
  socket.on('error', stop);
  socket.on('close', stop);
}

export function createStation() {
  const server = createServer((req, res) => {
    const send = (code, body) => {
      res.writeHead(code, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
      });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'OPTIONS') {
      return send(200, {});
    }
    try {
      const body = route(new URL(req.url, 'http://station'));
      return body ? send(200, body) : send(404, { error: 'Not found' });
    } catch (e) {
      return e instanceof BadRequest ? send(400, { error: e.message }) : send(500, { error: 'Internal error' });
    }
  });
  server.on('upgrade', openSocket);
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT ?? 8090);
  createStation().listen(port, () => console.log(`Bosphorus station listening on :${port}`));
}
