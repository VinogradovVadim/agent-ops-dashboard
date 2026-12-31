// Snapshot facts come from the selected adapter.
export const SLOT_MAX_AGE_MS = 15 * 60 * 1000;
export const STATUSES = [
  'working', 'review', 'waiting_owner', 'waiting_dependency', 'waiting_schedule',
  'paused', 'done', 'blocked',
];

const THEMES = ['violet', 'teal', 'amber', 'rose', 'blue'];
const ID = /^[a-z][a-z0-9-]{0,39}$/;
const STAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const cleanText = (value, max) => typeof value === 'string' && value.trim().length > 0
  && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value);
const positiveNumber = value => Number.isInteger(value) && value >= 1 && value <= 99999;
const boundedArray = (value, max) => Array.isArray(value) && value.length <= max;
const deskFields = ['project', 'number', 'role', 'task', 'status', 'checkedAt'];

function requireValid(valid, message) {
  if (!valid) throw new Error(message);
}

function fields(value, required, optional = []) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && required.every(key => Object.hasOwn(value, key))
    && Object.keys(value).every(key => required.includes(key) || optional.includes(key));
}

function timestamp(value, now) {
  if (typeof value !== 'string' || !STAMP.test(value)) return false;
  const ms = Date.parse(value);
  return Number.isFinite(ms) && ms <= now + 120000
    && new Date(ms).toISOString() === (value.length === 20 ? value.slice(0, -1) + '.000Z' : value);
}

export const identity = record => record.project + ':' + record.number;
const eventIdentity = event => JSON.stringify([
  identity(event), Date.parse(event.checkedAt), event.role, event.task, event.status, event.detail ?? null,
]);

export function validateSnapshot(snapshot, {now = Date.now()} = {}) {
  requireValid(fields(snapshot, ['schema', 'mode', 'projects', 'desks', 'events', 'dispatch']), 'invalid snapshot fields');
  requireValid(snapshot.schema === 1 && ['demo', 'recorded'].includes(snapshot.mode), 'invalid schema or mode');
  requireValid(boundedArray(snapshot.projects, 100), 'invalid projects');
  const projects = new Set();
  for (const project of snapshot.projects) {
    requireValid(fields(project, ['id', 'title', 'theme']) && typeof project.id === 'string'
      && ID.test(project.id) && cleanText(project.title, 80) && THEMES.includes(project.theme)
      && !projects.has(project.id), 'invalid or duplicate project');
    projects.add(project.id);
  }

  const validDesk = record => projects.has(record.project) && positiveNumber(record.number)
    && cleanText(record.role, 80) && cleanText(record.task, 240) && STATUSES.includes(record.status)
    && timestamp(record.checkedAt, now);

  requireValid(boundedArray(snapshot.desks, 5000), 'invalid desks');
  const desks = new Set();
  for (const desk of snapshot.desks) {
    requireValid(fields(desk, deskFields) && validDesk(desk)
      && !desks.has(identity(desk)), 'invalid or duplicate desk');
    desks.add(identity(desk));
  }

  requireValid(boundedArray(snapshot.events, 5000), 'invalid events');
  const events = new Set();
  for (const event of snapshot.events) {
    requireValid(fields(event, deskFields, ['detail']) && validDesk(event)
      && desks.has(identity(event)) && (!Object.hasOwn(event, 'detail') || cleanText(event.detail, 600)),
    'invalid event');
    const key = eventIdentity(event);
    requireValid(!events.has(key), 'duplicate event');
    events.add(key);
  }

  if (snapshot.dispatch !== null) {
    validateDispatch(snapshot.dispatch, projects, desks, now);
  }
  return structuredClone(snapshot);
}

function validateDispatch(dispatch, projects, desks, now) {
  requireValid(fields(dispatch, ['observedAt', 'limit', 'active', 'queue'])
    && timestamp(dispatch.observedAt, now) && positiveNumber(dispatch.limit) && dispatch.limit <= 500
    && boundedArray(dispatch.active, dispatch.limit) && boundedArray(dispatch.queue, 5000), 'invalid dispatch');
  const slots = new Set();
  for (const slot of dispatch.active) {
    requireValid(fields(slot, ['project', 'number', 'state']) && projects.has(slot.project) && positiveNumber(slot.number)
      && desks.has(identity(slot)) && ['running', 'idle'].includes(slot.state)
      && !slots.has(identity(slot)), 'invalid or duplicate slot');
    slots.add(identity(slot));
  }

  const queue = new Set();
  for (const item of dispatch.queue) {
    requireValid(fields(item, ['project', 'number', 'task', 'reason', 'queuedAt'])
      && projects.has(item.project) && (item.number === null || (positiveNumber(item.number) && desks.has(identity(item))))
      && cleanText(item.task, 240) && ['slot', 'dependency'].includes(item.reason)
      && timestamp(item.queuedAt, now) && Date.parse(item.queuedAt) <= Date.parse(dispatch.observedAt), 'invalid queue');
    const key = JSON.stringify([item.project, item.number, item.task, item.reason, Date.parse(item.queuedAt)]);
    requireValid(!queue.has(key), 'duplicate queue entry');
    queue.add(key);
  }
}

export function slotFreshness(snapshot, now = Date.now()) {
  const dispatch = snapshot.dispatch;
  if (!dispatch) return {kind: 'unknown', ageMs: null, occupied: null, limit: null, queued: null};
  const ageMs = Math.max(0, now - Date.parse(dispatch.observedAt));
  return {
    kind: ageMs > SLOT_MAX_AGE_MS ? 'stale' : 'observed',
    ageMs,
    occupied: dispatch.active.length,
    limit: dispatch.limit,
    queued: dispatch.queue.length,
  };
}

export function projectRoster(snapshot, project, now = Date.now()) {
  const slots = snapshot.dispatch?.active.filter(slot => slot.project === project) ?? [];
  const active = new Set(slots.map(identity));
  const desks = snapshot.desks.filter(desk => desk.project === project).sort((a, b) => a.number - b.number);
  const byNumber = new Map(desks.map(desk => [desk.number, desk]));
  return {
    freshness: slotFreshness(snapshot, now).kind,
    slots: slots.map(slot => ({...slot, desk: byNumber.get(slot.number)})),
    other: desks.filter(desk => !active.has(identity(desk))),
    queue: snapshot.dispatch?.queue.filter(item => item.project === project) ?? [],
  };
}

export function agentHistory(snapshot, project, number) {
  return snapshot.events.filter(event => event.project === project && event.number === number)
    .sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt));
}

export function newestTask(snapshot) {
  return [...snapshot.desks, ...snapshot.events].reduce((latest, desk) =>
    !latest || Date.parse(desk.checkedAt) > Date.parse(latest) ? desk.checkedAt : latest, null);
}

export function normalizeLayout(projects, input) {
  const ids = projects.map(project => project.id);
  const known = new Set(ids);
  const order = Array.isArray(input?.order) ? input.order : [];
  const hidden = Array.isArray(input?.hidden) ? input.hidden : [];
  return {
    order: [...new Set([...order, ...ids])].filter(id => known.has(id)),
    hidden: [...new Set(hidden)].filter(id => known.has(id)),
  };
}
