import {createHash} from 'node:crypto';
import {mkdir, open} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

function canonicalJSON(value) {
  return JSON.stringify(value, (_key, item) => {
    if (item === null || typeof item !== 'object' || Array.isArray(item)) return item;
    return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]));
  });
}

export async function openReportStore(filename) {
  const path = resolve(filename);
  await mkdir(dirname(path), {recursive: true, mode: 0o700});
  const file = await open(path, 'a', 0o600);
  await file.close();
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS receipts (
        report_id TEXT PRIMARY KEY, digest TEXT NOT NULL, received_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS receipts_digest ON receipts(digest);
      CREATE TABLE IF NOT EXISTS latest (
        singleton INTEGER PRIMARY KEY CHECK(singleton = 1), body TEXT NOT NULL
      );
    `);
  } catch (error) {
    db.close();
    throw error;
  }
  const byID = db.prepare('SELECT digest, received_at FROM receipts WHERE report_id = ?');
  const byDigest = db.prepare('SELECT received_at FROM receipts WHERE digest = ? LIMIT 1');
  const insertReceipt = db.prepare('INSERT INTO receipts VALUES (?, ?, ?)');
  const setLatest = db.prepare('INSERT OR REPLACE INTO latest VALUES (1, ?)');
  const getLatest = db.prepare('SELECT body FROM latest WHERE singleton = 1');

  return {
    latest() {
      const row = getLatest.get();
      return row ? JSON.parse(row.body) : null;
    },
    accept(id, snapshot) {
      const body = canonicalJSON(snapshot);
      const digest = createHash('sha256').update(body).digest('hex');

      db.exec('BEGIN IMMEDIATE');
      try {
        const existing = byID.get(id);
        const result = existing
          ? {kind: existing.digest === digest ? 'duplicate' : 'conflict', receivedAt: existing.received_at}
          : insertReport(id, digest, body);
        db.exec('COMMIT');
        return result;
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
    },
    close() {
      db.close();
    },
  };

  function insertReport(id, digest, body) {
    const duplicate = byDigest.get(digest);
    const receivedAt = duplicate?.received_at ?? new Date().toISOString();
    insertReceipt.run(id, digest, receivedAt);
    if (!duplicate) setLatest.run(body);
    return {kind: duplicate ? 'duplicate' : 'accepted', receivedAt};
  }
}
