import assert from 'node:assert/strict';
import {mkdtemp, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import test from 'node:test';
import {buildDemo} from '../scripts/build-demo.mjs';
import {slotFreshness, validateSnapshot} from '../src/model.mjs';

test('static demo is a deterministic, self-contained Pages artifact', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-ops-demo-'));
  t.after(() => rm(directory, {recursive: true, force: true}));
  const output = pathToFileURL(join(directory, '/'));
  await buildDemo(output);
  assert.deepEqual((await readdir(output)).sort(), [
    'app.js', 'favicon.png', 'index.html', 'model.js', 'snapshot.json', 'style.css',
  ]);
  const html = await readFile(new URL('index.html', output), 'utf8');
  const app = await readFile(new URL('app.js', output), 'utf8');
  const clock = /name="agent-ops-demo-clock" content="([^"]+)"/.exec(html)?.[1];
  const now = Date.parse(clock);
  assert.ok(Number.isFinite(now));
  assert.match(html, /src="\.\/app\.js"/);
  assert.match(html, /href="\.\/style\.css"/);
  assert.match(html, /github\.com\/VinogradovVadim\/agent-ops-dashboard#import-a-codex-run/);
  assert.match(app, /from '\.\/model\.js'/);
  const fixture = new URL('snapshot.json', output);
  const before = await readFile(fixture, 'utf8');
  const snapshot = validateSnapshot(JSON.parse(before), {now});
  assert.equal(snapshot.mode, 'demo');
  assert.equal(slotFreshness(snapshot, now).occupied, 3);
  await buildDemo(output);
  assert.equal(await readFile(fixture, 'utf8'), before);

  await writeFile(new URL('unexpected.json', output), '{}');
  await assert.rejects(buildDemo(output), /unexpected entries/);
});
