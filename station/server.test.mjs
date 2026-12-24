import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createStation } from './server.mjs';
import { cleanValue, faultInBlock, faultsBetween, history, valueAt } from './simulator.mjs';

const server = createStation();
let base;
before(async () => {
  await new Promise((done) => server.listen(0, done));
  base = `localhost:${server.address().port}`;
});
after(() => server.close());

const get = async (path) => {
  const response = await fetch(`http://${base}${path}`);
  return { status: response.status, body: await response.json() };
};

test('history and single values agree', () => {
  const { time, values } = history('pm25', 1000, 1100, 5);
  time.forEach((t, i) => values.forEach((column, s) => assert.equal(column[i], valueAt(s, 'pm25', t))));
});

test('a frozen sensor repeats one value, and other faults change it', () => {
  const kinds = new Set();
  for (let block = 0; block < 200; block++) {
    const f = faultInBlock(block, 'pm25');
    if (!f) {
      continue;
    }
    kinds.add(f.kind);
    const s = Math.max(f.station, 0);
    if (f.kind === 'freeze') {
      assert.equal(valueAt(s, 'pm25', f.start), valueAt(s, 'pm25', f.end - 1));
    } else {
      assert.ok(Math.abs(valueAt(s, 'pm25', f.start) - cleanValue(s, 'pm25', f.start)) > 1);
    }
  }
  assert.deepEqual([...kinds].sort(), ['city', 'freeze', 'shift', 'spike']);
  assert.ok(faultsBetween(0, 3000, 'pm25').length > 5);
});

test('REST answers and errors', async () => {
  assert.equal((await get('/health')).body.status, 'ok');
  const now = Math.floor(Date.now() / 1000);
  const ok = await get(`/api/history?metric=wind&from=${now - 60}&to=${now}&step=10`);
  assert.equal(ok.body.series.length, 5);
  assert.equal(ok.body.series[0].values.length, ok.body.time.length);
  for (const bad of ['metric=nope', 'step=0', 'from=abc', 'from=0&step=1', 'metric=toString']) {
    assert.equal((await get(`/api/history?${bad}`)).status, 400, bad);
  }
  assert.equal((await get('/nothing')).status, 404);
});

test('WebSocket sends new points that match the simulator', { skip: typeof WebSocket === 'undefined' }, async () => {
  const socket = new WebSocket(`ws://${base}/ws?metric=pm25&step=1`);
  const point = await new Promise((done, fail) => {
    socket.onmessage = (m) => done(JSON.parse(m.data));
    socket.onerror = fail;
  });
  socket.close();
  assert.deepEqual(
    point.v,
    [0, 1, 2, 3, 4].map((s) => valueAt(s, 'pm25', point.t))
  );
});
