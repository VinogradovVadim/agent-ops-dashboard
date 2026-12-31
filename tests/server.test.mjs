import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import http from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {promisify} from 'node:util';
import {makeDemo} from '../fixtures/demo.mjs';
import {createDashboard} from '../server.mjs';
import {openReportStore} from '../src/store.mjs';

const randomToken = () => randomBytes(32).toString('base64url');
const viewing = randomToken();
const reporting = randomToken();
const bearer = token => ({Authorization: 'Bearer ' + token});
const makeReport = () => ({...makeDemo(), mode: 'recorded'});

async function serve(t, snapshot, options) {
  const server = createDashboard(snapshot, options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  }));
  return 'http://127.0.0.1:' + server.address().port;
}

async function storeFor(t) {
  const directory = await mkdtemp(join(tmpdir(), 'agent-ops-test-'));
  const filename = join(directory, 'reports.sqlite');
  const store = await openReportStore(filename);
  t.after(async () => {
    store.close();
    await rm(directory, {recursive: true, force: true});
  });
  return {store, filename};
}

function submit(base, id, snapshot, options = {}) {
  const {token = reporting, headers = {}, body = JSON.stringify(snapshot)} = options;
  return fetch(base + '/api/reports', {
    method: 'POST',
    headers: {...bearer(token), 'Content-Type': 'application/json', 'Idempotency-Key': id, ...headers},
    body,
  });
}

function login(base, token, origin = base) {
  return fetch(base + '/api/session', {
    method: 'POST',
    headers: {Origin: origin, 'Content-Type': 'application/json'},
    body: JSON.stringify({token}),
  });
}

test('demo is static, labeled and restricted to public routes and allowed hosts', async t => {
  const fixture = makeDemo();
  const base = await serve(t, fixture);
  const response = await fetch(base + '/api/snapshot');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.deepEqual(await response.json(), fixture);
  assert.deepEqual(await (await fetch(base + '/api/snapshot')).json(), fixture);
  assert.deepEqual(await (await fetch(base + '/health')).json(), {ok: true, mode: 'demo'});
  assert.equal((await submit(base, 'demo-report', fixture)).status, 405);
  for (const path of ['/server.mjs', '/.env', '/.runtime/reports.sqlite', '/fixtures/demo.mjs']) {
    assert.equal((await fetch(base + path)).status, 404);
  }
  assert.equal((await fetch(base + '/model.mjs')).status, 200);
  const forbiddenHost = await new Promise((resolve, reject) => {
    http.get(base, {headers: {Host: 'untrusted.invalid'}}, response => {
      response.resume();
      resolve(response.statusCode);
    }).on('error', reject);
  });
  assert.equal(forbiddenHost, 403);
});

test('recorded file mode requires viewer authentication and offers no write route', async t => {
  const fixture = makeReport();
  assert.throws(() => createDashboard(fixture), /AOD_VIEWER_TOKEN/);
  const base = await serve(t, fixture, {viewerToken: viewing});
  assert.equal((await fetch(base + '/api/snapshot')).status, 401);
  assert.equal((await fetch(base + '/api/snapshot', {headers: bearer(reporting)})).status, 401);
  assert.deepEqual(await (await fetch(base + '/api/snapshot', {headers: bearer(viewing)})).json(), fixture);
  assert.equal((await submit(base, 'read-only-report', fixture)).status, 405);
});

test('same-origin browser session is HttpOnly, authorizes only reads, and logout revokes it', async t => {
  const {store} = await storeFor(t);
  const base = await serve(t, null, {viewerToken: viewing, reporterToken: reporting, store});
  assert.equal((await login(base, viewing, 'http://foreign.invalid')).status, 403);
  assert.equal((await login(base, reporting)).status, 401);
  assert.equal((await fetch(base + '/api/session', {method: 'DELETE'})).status, 403);
  const authenticated = await login(base, viewing);
  assert.equal(authenticated.status, 204);
  const rawCookie = authenticated.headers.get('set-cookie');
  assert.match(rawCookie, /Path=\/api; HttpOnly; SameSite=Strict/);
  assert.ok(!rawCookie.includes(viewing));
  const cookie = rawCookie.split(';')[0];
  assert.equal((await fetch(base + '/api/snapshot', {headers: {Cookie: cookie}})).status, 404);
  assert.equal((await submit(base, 'cookie-report', makeReport(), {token: viewing, headers: {Cookie: cookie}})).status, 401);
  assert.equal((await submit(base, 'browser-report', makeReport(), {headers: {Origin: base}})).status, 403);
  assert.equal((await submit(base, 'manual-report', makeReport())).status, 201);
  assert.equal((await fetch(base + '/api/snapshot', {headers: {Cookie: cookie}})).status, 200);
  assert.equal((await fetch(base + '/api/session', {
    method: 'DELETE', headers: {Origin: base, Cookie: cookie},
  })).status, 204);
  assert.equal((await fetch(base + '/api/snapshot', {headers: {Cookie: cookie}})).status, 401);
});

test('report intake rejects missing keys, invalid JSON/schema, demo and oversized bodies', async t => {
  const {store} = await storeFor(t);
  const base = await serve(t, null, {viewerToken: viewing, reporterToken: reporting, store});
  const data = makeReport();
  assert.equal((await fetch(base + '/api/reports', {method: 'POST'})).status, 401);
  assert.equal((await submit(base, 'short', data)).status, 400);
  assert.equal((await submit(base, 'report-a', data, {body: '{'})).status, 400);
  assert.equal((await submit(base, 'report-a', data, {body: Buffer.from([0xff])})).status, 400);
  assert.equal((await submit(base, 'report-a', data, {headers: {'Content-Type': 'text/plain'}})).status, 415);
  assert.equal((await submit(base, 'report-a', {...data, unknown: true})).status, 422);
  assert.equal((await submit(base, 'report-a', {...data, mode: 'demo'})).status, 422);
  assert.equal((await submit(base, 'report-a', data, {body: 'x'.repeat(2 * 1024 * 1024 + 1)})).status, 413);
  const streamed = await new Promise((resolve, reject) => {
    const request = http.request(base + '/api/reports', {
      method: 'POST',
      headers: {...bearer(reporting), 'Content-Type': 'application/json', 'Idempotency-Key': 'report-a-stream'},
    }, response => {
      response.resume();
      resolve(response.statusCode);
    });
    request.on('error', reject);
    request.write('x'.repeat(1024 * 1024));
    request.write('x'.repeat(1024 * 1024));
    request.end('x');
  });
  assert.equal(streamed, 413);
  assert.equal(store.latest(), null);
});

test('concurrent retry is idempotent and a conflicting report ID does not alter the latest data', async t => {
  const {store} = await storeFor(t);
  const base = await serve(t, null, {viewerToken: viewing, reporterToken: reporting, store});
  const data = makeReport();
  const results = await Promise.all([
    submit(base, 'report-alpha', data), submit(base, 'report-alpha', data),
  ]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
  const receipts = await Promise.all(results.map(result => result.json()));
  assert.equal(receipts[0].receivedAt, receipts[1].receivedAt);

  const newer = {...data, dispatch: null};
  assert.equal((await submit(base, 'report-alpha', newer)).status, 409);
  assert.equal((await submit(base, 'report-beta', newer)).status, 201);
  assert.equal((await submit(base, 'report-alias', data)).status, 200);
  const reorderedFields = Object.fromEntries(Object.entries(data).reverse());
  assert.equal((await submit(base, 'report-alias', reorderedFields)).status, 200);
  assert.deepEqual(await (await fetch(base + '/api/snapshot', {headers: bearer(viewing)})).json(), newer);
  assert.equal((await fetch(base + '/api/snapshot', {headers: bearer(reporting)})).status, 401);
});

test('accepted report and deduplication survive opening the database again', async t => {
  const {store, filename} = await storeFor(t);
  const report = makeReport();
  const result = store.accept('long-lived-report', report);
  const reader = await openReportStore(filename);
  try {
    assert.deepEqual(reader.latest(), report);
    assert.deepEqual(reader.accept('long-lived-report', report), {...result, kind: 'duplicate'});
  } finally {
    reader.close();
  }
});

test('viewer and reporter credentials must be separate', () => {
  assert.throws(() => createDashboard(null, {viewerToken: viewing, reporterToken: viewing}), /AOD_REPORTER_TOKEN/);
});

const example = fileURLToPath(new URL('../scripts/submit-demo.mjs', import.meta.url));
const runExample = (args, token) => promisify(execFile)(process.execPath, [example, ...args], {
  env: {AOD_REPORTER_TOKEN: token},
});

test('REST example submits a fresh recorded fixture and retries the same report', async t => {
  const {store} = await storeFor(t);
  const ids = [];
  const recording = {
    ...store,
    accept(id, snapshot) {
      ids.push(id);
      return store.accept(id, snapshot);
    },
  };
  const base = await serve(t, null, {viewerToken: viewing, reporterToken: reporting, store: recording});
  const start = makeDemo();
  const {stdout} = await runExample([base, '--repeat'], reporting);
  const [first, second] = stdout.trim().split('\n');
  assert.match(first, /^201 accepted /);
  assert.equal(second, first.replace('201 accepted', '200 duplicate'));
  assert.equal(ids.length, 2);
  assert.equal(ids[0], ids[1]);
  const snapshot = store.latest();
  assert.equal(snapshot.mode, 'recorded');
  assert.deepEqual(snapshot.projects, start.projects);
  assert.ok(snapshot.dispatch.observedAt >= start.dispatch.observedAt);
  assert.ok(snapshot.dispatch.observedAt <= makeDemo().dispatch.observedAt);
});

test('REST example rejects a remote address, missing credentials and a refused report', async t => {
  const base = await serve(t, makeDemo());
  await assert.rejects(runExample(['https://example.invalid'], reporting), {stderr: /Usage:/});
  await assert.rejects(runExample([base], ''), {stderr: /AOD_REPORTER_TOKEN/});
  await assert.rejects(runExample([base], reporting), {stderr: /HTTP 405/});
});
