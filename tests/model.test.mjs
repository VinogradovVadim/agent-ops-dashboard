import assert from 'node:assert/strict';
import test from 'node:test';
import {makeDemo} from '../fixtures/demo.mjs';
import {
  SLOT_MAX_AGE_MS, agentHistory, identity, newestTask, normalizeLayout, projectRoster,
  slotFreshness, validateSnapshot,
} from '../src/model.mjs';

const now = Date.parse('2026-01-01T12:00:00Z');
const data = () => makeDemo(now);

test('synthetic fixture is valid, cloned and explicitly marked', () => {
  const snapshot = data();
  const validated = validateSnapshot(snapshot, {now});
  assert.deepEqual(validated, snapshot);
  assert.notEqual(validated, snapshot);
  assert.equal(validated.mode, 'demo');
  assert.equal(validated.desks.length, 7);
  assert.equal(validated.dispatch.active.length, 3);
});

test('identities are project scoped and other desks do not occupy slots', () => {
  const snapshot = data();
  assert.notEqual(identity(snapshot.desks[0]), identity(snapshot.desks[3]));
  const roster = projectRoster(snapshot, 'compiler-lab', now);
  assert.deepEqual(roster.slots.map(slot => slot.number), [1]);
  assert.deepEqual(roster.other.map(desk => desk.number), [2, 3]);
  assert.equal(roster.queue[0].reason, 'dependency');
});

test('slot observations age independently of tasks and reads', () => {
  const snapshot = data();
  const before = JSON.stringify(snapshot);
  const observed = Date.parse(snapshot.dispatch.observedAt);
  assert.equal(slotFreshness(snapshot, now).kind, 'observed');
  assert.equal(slotFreshness(snapshot, observed + SLOT_MAX_AGE_MS).kind, 'observed');
  assert.equal(slotFreshness(snapshot, observed + SLOT_MAX_AGE_MS + 1).kind, 'stale');
  assert.equal(newestTask(snapshot), snapshot.desks[0].checkedAt);
  assert.equal(JSON.stringify(snapshot), before);
  snapshot.dispatch = null;
  assert.deepEqual(slotFreshness(snapshot, now), {kind: 'unknown', ageMs: null, occupied: null, limit: null, queued: null});
});

test('history scopes matching agent numbers to their projects', () => {
  const snapshot = data();
  const history = agentHistory(snapshot, 'compiler-lab', 1);
  assert.equal(history.length, 2);
  assert.ok(history.every(event => event.project === 'compiler-lab' && event.number === 1));
  assert.ok(history[0].detail);
  assert.ok(Date.parse(history[0].checkedAt) > Date.parse(history[1].checkedAt));
  assert.equal(agentHistory(snapshot, 'docs-workshop', 1).length, 2);
});

test('rejects invalid types, calendar dates, references, fields and duplicates', () => {
  const invalidEdits = [
    snapshot => { snapshot.dispatch.active.push(snapshot.dispatch.active[0]); },
    snapshot => { snapshot.dispatch.active[0].number = '1'; },
    snapshot => { snapshot.dispatch.active[0].project = 'other'; },
    snapshot => { snapshot.desks[0].extra = 'unexpected'; },
    snapshot => { snapshot.desks[0].checkedAt = '2099-01-01T00:00:00Z'; },
    snapshot => { snapshot.desks[0].checkedAt = '2025-02-31T00:00:00Z'; },
    snapshot => { snapshot.events[0].number = 999; },
    snapshot => { snapshot.events[0].detail = 'a'.repeat(601); },
    snapshot => { snapshot.events.push(snapshot.events[0]); },
    snapshot => { snapshot.projects.push(snapshot.projects[0]); },
    snapshot => { snapshot.projects[0].id = ['compiler-lab']; },
    snapshot => { snapshot.dispatch.queue[0].reason = 'unknown'; },
    snapshot => { snapshot.dispatch.queue[0].queuedAt = new Date(now).toISOString(); },
    snapshot => { snapshot.dispatch.queue.push(snapshot.dispatch.queue[0]); },
    snapshot => { snapshot.projects[0].theme = 'arbitrary'; },
  ];
  for (const edit of invalidEdits) {
    const snapshot = data();
    edit(snapshot);
    assert.throws(() => validateSnapshot(snapshot, {now}));
  }
});

test('new projects appear without losing accepted order and hidden rooms', () => {
  const snapshot = data();
  const first = normalizeLayout(snapshot.projects, {
    order: ['docs-workshop', 'compiler-lab', 'docs-workshop', 'retired'],
    hidden: ['compiler-lab', 'retired'],
  });
  assert.deepEqual(first.order, ['docs-workshop', 'compiler-lab', 'release-office']);
  assert.deepEqual(first.hidden, ['compiler-lab']);
  snapshot.projects.push({id: 'new-project', title: 'New Project', theme: 'rose'});
  assert.deepEqual(normalizeLayout(snapshot.projects, first), {...first, order: [...first.order, 'new-project']});
  assert.deepEqual(normalizeLayout(snapshot.projects, null).hidden, []);
});
