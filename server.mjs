import http from 'node:http';
import {open, readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeDemo} from './fixtures/demo.mjs';
import {checkCredentials, createAccess} from './src/auth.mjs';
import {validateSnapshot} from './src/model.mjs';

const MAX_BYTES = 2 * 1024 * 1024;
const STATIC = new Map([
  ['/', ['public/index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['public/style.css', 'text/css; charset=utf-8']],
  ['/app.mjs', ['public/app.mjs', 'text/javascript; charset=utf-8']],
  ['/model.mjs', ['src/model.mjs', 'text/javascript; charset=utf-8']],
  ['/favicon.png', ['public/favicon.png', 'image/png']],
]);
const HEADERS = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};
const JSON_TYPE = 'application/json; charset=utf-8';
const REPORT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{7,79}$/;

class RequestError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

function requireRequest(condition, status, code) {
  if (!condition) throw new RequestError(status, code);
}

async function readJSON(request, limit) {
  requireRequest(/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers['content-type'] ?? ''),
    415, 'json_required');
  requireRequest(Number(request.headers['content-length'] ?? 0) <= limit, 413, 'body_too_large');

  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({destroyOnReturn: false})) {
    size += chunk.length;
    if (size > limit) {
      request.resume();
      throw new RequestError(413, 'body_too_large');
    }
    chunks.push(chunk);
  }

  try {
    return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks, size)));
  } catch {
    throw new RequestError(400, 'invalid_json');
  }
}

function ensureMethod(request, ...methods) {
  requireRequest(methods.includes(request.method), 405, 'method_not_allowed');
}

export function createDashboard(snapshot, {viewerToken, reporterToken, store} = {}) {
  const initial = snapshot === null ? null : validateSnapshot(snapshot);
  const mode = initial?.mode ?? 'recorded';
  if (store && (initial || reporterToken === undefined ||
    ['latest', 'accept'].some(method => typeof store[method] !== 'function'))) {
    throw new Error('A writable dashboard requires an empty initial snapshot and a report store and token.');
  }
  const access = mode === 'recorded' ? createAccess(viewerToken, reporterToken) : null;

  return http.createServer({requestTimeout: 15000, headersTimeout: 10000}, async (request, response) => {
    const send = (status, body, type = JSON_TYPE, headers = {}) => {
      response.writeHead(status, {...HEADERS, 'Content-Type': type, ...headers});
      response.end(body);
    };
    const json = (status, body, headers) => send(status, JSON.stringify(body), JSON_TYPE, headers);
    const {host, origin} = request.headers;

    try {
      const port = request.socket.localPort;
      const suffix = port === 80 ? '(?::80)?' : ':' + port;
      const validHost = new RegExp('^(?:127\\.0\\.0\\.1|localhost)' + suffix + '$', 'i');
      requireRequest(validHost.test(host ?? ''), 403, 'loopback_host_required');
      requireRequest(origin === undefined || origin === 'http://' + host, 403, 'origin_not_allowed');
      requireRequest(request.url?.startsWith('/') && !request.url.startsWith('//'), 400, 'invalid_target');

      const path = request.url.split('?')[0];
      if (path === '/health') {
        ensureMethod(request, 'GET');
        return json(200, {ok: true, mode});
      }
      if (path === '/api/snapshot') {
        ensureMethod(request, 'GET');
        if (access) requireRequest(access.canView(request), 401, 'viewer_required');
        const current = store ? store.latest() : initial;
        return current ? json(200, current) : json(404, {error: 'no_report'});
      }
      if (path === '/api/session' && access) {
        requireRequest(origin === 'http://' + host, 403, 'origin_required');
        ensureMethod(request, 'POST', 'DELETE');
        if (request.method === 'DELETE') {
          return send(204, undefined, JSON_TYPE, {'Set-Cookie': access.logout(request)});
        }
        const body = await readJSON(request, 512);
        requireRequest(body && typeof body === 'object' && Object.keys(body).length === 1
          && typeof body.token === 'string', 400, 'invalid_credentials');
        const result = access.login(request, body.token);
        if (result.status === 429) return json(429, {error: 'try_again_later'}, {'Retry-After': '60'});
        if (result.status === 401) return json(401, {error: 'invalid_credentials'});
        return send(204, undefined, JSON_TYPE, {'Set-Cookie': result.cookie});
      }
      if (path === '/api/reports' && store) {
        ensureMethod(request, 'POST');
        requireRequest(origin === undefined, 403, 'reporter_client_required');
        requireRequest(access.canReport(request), 401, 'reporter_required');
        const reportID = request.headers['idempotency-key'];
        requireRequest(typeof reportID === 'string' && REPORT_ID.test(reportID), 400, 'invalid_idempotency_key');
        const body = await readJSON(request, MAX_BYTES);
        let validated;
        try {
          validated = validateSnapshot(body);
        } catch {
          return json(422, {error: 'invalid_snapshot'});
        }
        requireRequest(validated.mode === 'recorded', 422, 'recorded_snapshot_required');
        const result = store.accept(reportID, validated);
        if (result.kind === 'conflict') return json(409, {error: 'idempotency_conflict'});
        return json(result.kind === 'accepted' ? 201 : 200,
          {status: result.kind, receivedAt: result.receivedAt});
      }

      ensureMethod(request, 'GET');
      const file = STATIC.get(path);
      if (!file) return json(404, {error: 'not_found'});
      return send(200, await readFile(new URL(file[0], import.meta.url)), file[1]);
    } catch (error) {
      if (response.destroyed) return;
      if (error instanceof RequestError) {
        request.resume();
        return json(error.status, {error: error.message});
      }
      return json(500, {error: 'local_service_error'});
    }
  });
}

async function readSnapshotFile(path) {
  const file = await open(path, 'r');
  try {
    const stats = await file.stat();
    if (!stats.isFile() || stats.size > MAX_BYTES) throw new Error('invalid file');
    const buffer = Buffer.alloc(MAX_BYTES + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const {bytesRead} = await file.read(buffer, offset, buffer.length - offset, null);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset > MAX_BYTES) throw new Error('oversized file');
    const validated = validateSnapshot(JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(buffer.subarray(0, offset))));
    return {...validated, mode: 'recorded'};
  } catch {
    throw new Error('Snapshot file must be a valid UTF-8 snapshot of at most 2 MiB.');
  } finally {
    await file.close();
  }
}

async function start(args) {
  const port = Number(process.env.PORT || '4178');
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('PORT must be 1024–65535.');
  const writeMode = args.length === 1 && args[0] === '--recorded';
  const fileMode = args.length === 2 && args[0] === '--snapshot';
  if (args.length && !writeMode && !fileMode) throw new Error('Usage: node server.mjs [--recorded | --snapshot FILE]');

  const viewerToken = process.env.AOD_VIEWER_TOKEN;
  const reporterToken = writeMode ? process.env.AOD_REPORTER_TOKEN ?? '' : undefined;
  if (writeMode || fileMode) checkCredentials(viewerToken, reporterToken);
  let store;
  let snapshot;
  try {
    if (writeMode) {
      const {openReportStore} = await import('./src/store.mjs');
      store = await openReportStore(process.env.AOD_DB_PATH || '.runtime/reports.sqlite');
      snapshot = null;
    } else {
      snapshot = fileMode ? await readSnapshotFile(args[1]) : makeDemo();
    }

    const server = createDashboard(snapshot, {store, viewerToken, reporterToken});
    if (store) server.once('close', () => store.close());
    server.once('error', () => {
      if (store) store.close();
      console.error('Could not start the dashboard on the requested loopback port.');
      process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () => {
      console.log('Dashboard (' + (snapshot?.mode ?? 'recorded') + '): http://127.0.0.1:' + port);
    });
  } catch {
    if (store) store.close();
    throw new Error('Could not open the recorded source. Check the file, schema and local storage permissions.');
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try {
    await start(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
