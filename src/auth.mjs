import {randomBytes, timingSafeEqual} from 'node:crypto';

const CREDENTIAL = /^[A-Za-z0-9_-]{43}$/;
const SESSION_MS = 12 * 60 * 60 * 1000;
const SESSION_LIMIT = 64;

export function checkCredentials(viewer, reporter) {
  if (typeof viewer !== 'string' || !CREDENTIAL.test(viewer)) {
    throw new Error('Set AOD_VIEWER_TOKEN to a generated 32-byte base64url token.');
  }
  if (reporter !== undefined && (typeof reporter !== 'string' || !CREDENTIAL.test(reporter) || reporter === viewer)) {
    throw new Error('Set AOD_REPORTER_TOKEN to a separately generated 32-byte base64url token.');
  }
}

function matches(actual, expected) {
  return typeof actual === 'string' && typeof expected === 'string' && CREDENTIAL.test(actual)
    && timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

export function createAccess(viewer, reporter) {
  checkCredentials(viewer, reporter);
  const sessions = new Map();
  const cookieName = request => 'aod_session_' + request.socket.localPort;
  const sessionID = request => request.headers.cookie?.split(';').map(pair => pair.trim())
    .find(pair => pair.startsWith(cookieName(request) + '='))?.split('=')[1];
  const bearer = request => /^Bearer ([A-Za-z0-9_-]{43})$/i.exec(request.headers.authorization ?? '')?.[1];
  const cookie = (request, id, age) => cookieName(request) + '=' + id
    + '; Path=/api; HttpOnly; SameSite=Strict; Max-Age=' + age;

  let failures = 0;
  let windowStart = 0;

  return {
    canView(request) {
      if (matches(bearer(request), viewer)) return true;
      return (sessions.get(sessionID(request)) ?? 0) > Date.now();
    },
    canReport(request) {
      return matches(bearer(request), reporter);
    },
    login(request, credential) {
      const now = Date.now();
      if (now - windowStart >= 60000) {
        windowStart = now;
        failures = 0;
      }
      if (failures >= 10) return {status: 429};
      if (!matches(credential, viewer)) {
        failures += 1;
        return {status: 401};
      }

      sessions.delete(sessionID(request));
      for (const [id, expiry] of sessions) {
        if (expiry <= now) sessions.delete(id);
      }
      if (sessions.size >= SESSION_LIMIT) sessions.delete(sessions.keys().next().value);
      const id = randomBytes(32).toString('base64url');
      sessions.set(id, now + SESSION_MS);
      return {status: 204, cookie: cookie(request, id, SESSION_MS / 1000)};
    },
    logout(request) {
      sessions.delete(sessionID(request));
      return cookie(request, '', 0);
    },
  };
}
