import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import test from 'node:test';
import {fileURLToPath} from 'node:url';
import {codexReport} from '../scripts/codex-report.mjs';

const script = fileURLToPath(new URL('../scripts/codex-report.mjs', import.meta.url));
const started = [{type: 'thread.started', thread_id: 'synthetic-thread-id'}, {type: 'turn.started'}];
const fixedClock = () => Date.parse('2026-01-15T14:00:00Z');
function wire(events) {
  const input = Buffer.from(events.map(event => JSON.stringify(event)).join('\r\n'));
  return Readable.from([input.subarray(0, 7), input.subarray(7)]);
}

test('imports only lifecycle facts and operator labels', async () => {
  const output = await codexReport(wire([
    ...started,
    {type: 'item.completed', item: {type: 'reasoning', text: 'synthetic text that must never appear'}},
    {type: 'item.completed', item: {type: 'command_execution', aggregated_output: 'synthetic tool output'}},
    {type: 'turn.completed', usage: {input_tokens: 802}},
  ]), {project: 'docs-work', task: 'Check the setup guide', now: fixedClock});

  assert.deepEqual(output.projects, [{id: 'docs-work', title: 'Docs Work', theme: 'violet'}]);
  assert.deepEqual(output.events.map(event => event.status), ['done', 'working']);
  assert.equal(output.desks[0].task, 'Check the setup guide');
  assert.equal(output.desks[0].checkedAt, '2026-01-15T14:00:00.000Z');
  assert.equal(output.dispatch, null);
  assert.doesNotMatch(JSON.stringify(output), /synthetic thread|synthetic-thread|synthetic text|synthetic tool|input_tokens/);
});

test('reports a confirmed failure without copying error messages', async () => {
  const snapshot = await codexReport(wire([
    ...started, {type: 'error', message: 'synthetic sensitive message'},
    {type: 'turn.failed', error: {message: 'synthetic failure'}},
  ]), {now: fixedClock});
  assert.equal(snapshot.desks[0].status, 'blocked');
  assert.match(snapshot.events[0].detail, /turn failed/);
  assert.doesNotMatch(JSON.stringify(snapshot), /sensitive message|synthetic failure/);
});

test('rejects incomplete, mixed, oversized and malformed streams', async () => {
  await assert.rejects(codexReport(wire(started)), /confirmed turn outcome/);
  await assert.rejects(codexReport(wire([...started, ...started])), /one Codex CLI run/);
  await assert.rejects(codexReport(wire([{type: 'turn.completed'}])), /out of order/);
  await assert.rejects(codexReport(Readable.from(['[broken\n'])), /JSON event/);
  await assert.rejects(codexReport(Readable.from(['x'.repeat(4 * 1024 * 1024 + 1)])), /size limit/);
});

test('sample command creates a labeled standalone report and preserves existing files', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'agent-ops-codex-'));
  t.after(() => rm(dir, {recursive: true, force: true}));
  const path = join(dir, 'nested', 'snapshot.json');
  const args = [script, '--sample', '--out', path];
  const first = spawnSync(process.execPath, args, {encoding: 'utf8'});
  assert.equal(first.status, 0, first.stderr);
  const content = await readFile(path, 'utf8');
  assert.match(content, /Synthetic Codex walkthrough/);
  const second = spawnSync(process.execPath, args, {encoding: 'utf8'});
  assert.equal(second.status, 1);
  assert.match(second.stderr, /new writable output path/);
  assert.equal(await readFile(path, 'utf8'), content);
});
