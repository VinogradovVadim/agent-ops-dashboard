import {
  agentHistory, identity, newestTask, normalizeLayout, projectRoster, slotFreshness, validateSnapshot,
} from './model.mjs';

const $ = id => document.getElementById(id);
const labels = {
  working: 'Working', review: 'In review', waiting_owner: 'Needs answer', waiting_dependency: 'Dependency',
  waiting_schedule: 'Scheduled', paused: 'Paused', done: 'Done', blocked: 'Blocked',
};
const clock = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'});
const pageSize = 8;
const demoClock = document.querySelector('meta[name="agent-ops-demo-clock"]')?.content;
const observationClock = () => demoClock ? Date.parse(demoClock) : Date.now();
const pages = {agents: 0, queue: 0, decision: 0, activity: 0, detail: 0};
let snapshot = null;
let lastPayload = '';
let mode = '';
let loadedAt = null;
let freshness = '';
let project = '';
let filter = 'all';
let layout = {};
let selected = null;
let triggerKey = null;
let reading = null;
let sessionChanging = false;
let titles = new Map();
let occupied = new Map();

function element(tag, text = '', className = '', children = []) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  node.append(...children);
  return node;
}

function button(text, onClick, className = 'control', key) {
  const node = element('button', text, className);
  node.type = 'button';
  if (key) node.dataset.key = key;
  node.addEventListener('click', onClick);
  return node;
}

function time(value) {
  if (!value) return element('span', '—');
  const date = new Date(value);
  const node = element('time', clock.format(date));
  node.dateTime = typeof value === 'string' ? value : date.toISOString();
  node.title = date.toISOString();
  return node;
}

function term(label, value, className = '') {
  return element('div', '', className, [
    element('dt', label), element('dd', '', '', [value]),
  ]);
}

function textValue(value) {
  return document.createTextNode(String(value));
}

function title(id) {
  return titles.get(id) ?? id;
}

function inScope(record) {
  return project === '' || record.project === project;
}

function note(text = '', isError = false) {
  $('notice').textContent = text;
  $('notice').dataset.error = String(isError);
  $('notice').hidden = !text;
}

function setMode(value) {
  mode = value;
  $('mode').hidden = false;
  $('mode').dataset.mode = mode;
  $('mode').textContent = mode === 'demo' ? 'Synthetic demo' : 'Recorded';
  const demoCaption = demoClock
    ? 'Fictional reports with a fixed observation time.'
    : 'Fictional project and dispatch reports.';
  $('caption').textContent = mode === 'demo' ? demoCaption : 'Reports submitted by your local adapter.';
  $('demo-links').hidden = !demoClock;
}

function layoutKey() {
  if (demoClock) return 'agent-ops-layout-v1-demo:' + new URL('.', document.baseURI).pathname;
  return 'agent-ops-layout-v1' + (mode === 'recorded' ? '-recorded' : '');
}

function loadLayout() {
  try {
    return JSON.parse(localStorage.getItem(layoutKey()) || '{}');
  } catch {
    return {};
  }
}

function saveLayout() {
  try {
    localStorage.setItem(layoutKey(), JSON.stringify(layout));
  } catch {
    // The current tab still supports layout edits when storage is unavailable.
  }
}

function focusKey(key, fallback) {
  const target = key && document.querySelector('[data-key="' + CSS.escape(key) + '"]:not(:disabled)');
  (target || fallback)?.focus({preventScroll: true});
}

function renderOverview() {
  const dispatch = slotFreshness(snapshot, observationClock());
  const all = project === '';
  const queue = snapshot.dispatch?.queue.filter(inScope) ?? [];
  const desks = snapshot.desks.filter(inScope);
  $('facts').replaceChildren(
    term('Project rooms', textValue(all ? snapshot.projects.length : 1), 'metric'),
    term(dispatch.kind === 'stale' ? 'Slots (old)' : all ? 'Occupied slots' : 'Slots in project',
      textValue(dispatch.kind === 'unknown' ? '—' : all
        ? dispatch.occupied + ' / ' + dispatch.limit
        : snapshot.dispatch.active.filter(inScope).length),
      'metric ' + (dispatch.kind === 'stale' ? 'warning' : 'occupied')),
    term('Queued', textValue(dispatch.kind === 'unknown' ? '—' : queue.length), 'metric'),
    term('Need an answer', textValue(desks.filter(desk => desk.status === 'waiting_owner').length), 'metric warning'),
  );
}

function renderSource() {
  $('source').replaceChildren(
    term('Slots observed', time(snapshot.dispatch?.observedAt)),
    term('Last task checkpoint', time(newestTask(snapshot))),
    term('Page data read', time(loadedAt)),
  );
}

function updateRoomLayout(id, action) {
  if (action === 'hide') {
    layout.hidden.push(id);
  } else if (action === 'restore') {
    layout.hidden = layout.hidden.filter(hidden => hidden !== id);
  } else {
    const visible = layout.order.filter(room => !layout.hidden.includes(room));
    const target = visible[visible.indexOf(id) + (action === 'earlier' ? -1 : 1)];
    if (!target) return;
    const from = layout.order.indexOf(id);
    const to = layout.order.indexOf(target);
    [layout.order[from], layout.order[to]] = [layout.order[to], layout.order[from]];
  }
  saveLayout();
  renderRooms();
  focusKey(id + ':' + (action === 'hide' ? 'restore' : action === 'restore' ? 'hide' : action),
    document.querySelector('[data-key="' + CSS.escape(id + ':hide') + '"]') ?? $('toggle-rooms'));
}

function renderRooms() {
  const visible = layout.order.filter(id => (project === '' || project === id) && !layout.hidden.includes(id));
  const hidden = layout.order.filter(id => (project === '' || project === id) && layout.hidden.includes(id));
  const roomByID = new Map(snapshot.projects.map(room => [room.id, room]));
  const cards = visible.map((id, index) => {
    const room = roomByID.get(id);
    const roster = projectRoster(snapshot, id, observationClock());
    const card = element('article', '', 'room');
    card.dataset.theme = room.theme;

    const tools = element('div', '', 'room-tools');
    for (const [action, label, disabled] of [
      ['earlier', 'Move earlier', index === 0],
      ['later', 'Move later', index === visible.length - 1],
      ['hide', 'Hide', false],
    ]) {
      const control = button('', () => updateRoomLayout(id, action), 'icon-button', id + ':' + action);
      control.dataset.icon = action;
      control.disabled = disabled;
      control.setAttribute('aria-label', label + ' ' + room.title);
      control.title = label + ' ' + room.title;
      tools.append(control);
    }

    const scene = element('div', '', 'scene');
    if (!roster.slots.length) {
      const message = roster.freshness === 'unknown' ? 'Slot status unknown'
        : roster.freshness === 'stale' ? 'No slots in old observation' : 'No occupied slots';
      scene.append(element('p', message, 'empty'));
    }
    for (const slot of roster.slots) {
      const key = 'station:' + identity(slot);
      const state = roster.freshness === 'stale' ? 'Old observation' : slot.state === 'idle' ? 'Idle' : 'Running';
      const station = button('', () => showDetail(slot.desk, key), 'station', key);
      station.dataset.state = roster.freshness === 'stale' ? 'stale' : slot.state;
      const screen = element('span', '', 'screen');
      screen.setAttribute('aria-hidden', 'true');
      station.append(screen, element('span', '#' + slot.number + ' ' + state),
        element('span', ', ' + room.title + ', ' + slot.desk.role, 'sr-only'));
      scene.append(station);
    }

    card.append(
      element('div', '', 'room-head', [element('h3', room.title), tools]),
      scene,
      element('div', '', 'room-foot', [
        element('span', (roster.slots.length + roster.other.length) + ' agents'),
        element('span', roster.freshness === 'unknown' ? 'Queue unknown' : roster.queue.length + ' queued'),
      ]),
    );
    return card;
  });
  $('map').replaceChildren(...cards);
  if (!cards.length) $('map').append(element('p', hidden.length ? 'Restore a room to see its workstations.' : 'No project rooms.', 'empty'));
  $('recovery').hidden = hidden.length === 0;
  $('recovery').replaceChildren(...hidden.map(id => button(
    'Restore ' + title(id), () => updateRoomLayout(id, 'restore'), 'control', id + ':restore',
  )));
}

function slotLabel(slot) {
  if (freshness === 'unknown') return 'Slot unknown';
  if (freshness === 'stale') return slot ? 'Old slot: ' + slot.state : 'Outside old slots';
  if (slot) return 'In slot: ' + slot.state;
  return 'Outside slots';
}

function agentRow(desk, context) {
  const key = context + ':' + identity(desk);
  const node = button('', () => showDetail(desk, key), 'row', key);
  const slot = occupied.get(identity(desk));
  node.append(
    element('span', '', 'row-copy', [
      element('strong', '#' + desk.number + ' · ' + desk.role),
      element('span', desk.task, 'row-task'),
      element('span', '', 'row-meta', [textValue(title(desk.project) + ' · '), time(desk.checkedAt)]),
    ]),
    element('span', '', 'row-state', [
      element('span', labels[desk.status], 'pill ' + desk.status),
      element('span', slotLabel(slot), 'occupancy'),
    ]),
  );
  return node;
}

function pageItems(key, items, render) {
  const last = Math.max(0, Math.ceil(items.length / pageSize) - 1);
  pages[key] = Math.min(last, pages[key]);
  const start = pages[key] * pageSize;
  const container = $(key === 'agents' ? 'agent-pages' : key + '-pages');
  container.replaceChildren();
  if (last !== 0) {
    const controls = element('div');
    for (const [name, step] of [['Previous', -1], ['Next', 1]]) {
      const pageKey = 'page-' + key + '-' + name;
      const control = button(name, () => {
        pages[key] += step;
        render();
        const next = step === 1 ? 'Previous' : 'Next';
        focusKey(pageKey, document.querySelector('[data-key="page-' + key + '-' + next + '"]'));
      }, 'control', pageKey);
      control.disabled = pages[key] + step < 0 || pages[key] + step > last;
      control.setAttribute('aria-label', name + ' ' + (key === 'detail' ? 'agent history' : key) + ' page');
      controls.append(control);
    }
    container.append(element('div', '', 'pager', [
      element('span', (start + 1) + '–' + Math.min(start + pageSize, items.length) + ' of ' + items.length, 'pager-note'),
      controls,
    ]));
  }
  return items.slice(start, start + pageSize);
}

function renderAgents() {
  const all = snapshot.desks.filter(inScope);
  const isOccupied = desk => occupied.has(identity(desk));
  const matching = all.filter(desk => filter === 'all'
    || (filter === 'occupied' ? isOccupied(desk) : desk.status === filter))
    .sort((a, b) => Number(isOccupied(b)) - Number(isOccupied(a)) || a.project.localeCompare(b.project) || a.number - b.number);
  const rows = pageItems('agents', matching, renderAgents).map(desk => agentRow(desk, 'agent'));
  $('agent-list').replaceChildren(...(rows.length ? rows : [element('p', 'No agents match this view.', 'empty')]));
}

function renderDecisions() {
  const items = snapshot.desks.filter(desk => inScope(desk) && desk.status === 'waiting_owner')
    .sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt));
  const rows = pageItems('decision', items, renderDecisions).map(desk => agentRow(desk, 'decision'));
  $('decisions-list').replaceChildren(...(rows.length ? rows : [element('p', 'No tasks are waiting for an answer.', 'empty')]));
}

function renderQueue() {
  const scope = snapshot.dispatch?.queue.filter(inScope) ?? [];
  const items = pageItems('queue', scope, renderQueue);
  const capacity = $('capacity');
  const dispatch = slotFreshness(snapshot, observationClock());
  if (dispatch.kind === 'unknown') {
    capacity.replaceChildren(element('p', 'No slot observation has been reported. Queue is unknown.', 'empty'));
    return;
  }

  const stale = dispatch.kind === 'stale';
  const meter = element('meter');
  meter.max = dispatch.limit;
  meter.value = dispatch.occupied;
  meter.className = stale ? 'stale' : '';
  meter.setAttribute('aria-label', stale ? 'Previously occupied slots across all projects' : 'Occupied slots across all projects');
  const top = element('div', '', 'capacity-top', [
    element('h3', dispatch.occupied + ' / ' + dispatch.limit + (stale ? ' slots in old observation' : ' slots occupied')),
    element('p', '', 'meta', [textValue('All projects · observed '), time(snapshot.dispatch.observedAt)]),
    meter,
  ]);
  if (stale) top.append(element('p', 'This observation is over 15 minutes old.', 'warning-text'));
  capacity.replaceChildren(top);
  if (!items.length) capacity.append(element('p', 'No queued tasks in this view at observation.', 'empty'));
  for (const item of items) {
    capacity.append(element('div', '', 'timeline-item', [
      element('strong', title(item.project) + (item.number ? ' · #' + item.number : '')),
      element('p', item.task),
      element('p', '', 'meta', [
        textValue((item.reason === 'slot' ? 'Awaiting slot' : 'Awaiting dependency') + ' · '), time(item.queuedAt),
      ]),
    ]));
  }
}

function historyItem(event, includeAgent) {
  const label = includeAgent
    ? title(event.project) + ' · #' + event.number + ' · ' + event.role + ' · ' + labels[event.status]
    : labels[event.status];
  const row = element('div', '', 'timeline-item', [element('strong', label), element('p', event.task)]);
  if (event.detail) row.append(element('p', event.detail, 'event-detail'));
  row.append(element('p', '', 'meta', [time(event.checkedAt)]));
  return row;
}

function renderActivity() {
  const events = snapshot.events.filter(inScope).sort((a, b) => Date.parse(b.checkedAt) - Date.parse(a.checkedAt));
  const rows = pageItems('activity', events, renderActivity).map(event => historyItem(event, true));
  $('events').replaceChildren(...(rows.length ? rows : [element('p', 'No confirmed checkpoints in this view.', 'empty')]));
}

function showDetail(desk, key) {
  selected = identity(desk);
  triggerKey = key;
  pages.detail = 0;
  renderDetail();
  $('detail').showModal();
  $('detail').scrollTop = 0;
}

function renderDetail() {
  const desk = snapshot.desks.find(candidate => identity(candidate) === selected);
  if (!desk) {
    if ($('detail').open) $('detail').close();
    return;
  }
  $('detail-title').textContent = '#' + desk.number + ' · ' + desk.role;
  const facts = element('div', '', 'detail-facts', [
    element('div', '', '', [
      element('p', title(desk.project) + ' · ' + slotLabel(occupied.get(selected))),
      element('p', '', 'meta', [textValue('Slot observation '), time(snapshot.dispatch?.observedAt)]),
    ]),
    element('div', '', '', [
      element('h3', 'Last reported task'),
      element('p', desk.task),
      element('p', '', 'meta', [textValue(labels[desk.status] + ' · '), time(desk.checkedAt)]),
    ]),
  ]);
  const history = agentHistory(snapshot, desk.project, desk.number);
  const rows = pageItems('detail', history, renderDetail).map(event => historyItem(event, false));
  $('detail-body').replaceChildren(facts, element('h3', 'Confirmed history', 'detail-title'),
    ...(rows.length ? rows : [element('p', 'No reported checkpoints for this agent.', 'meta')]));
}

function renderDashboard() {
  const focused = document.activeElement?.dataset.key;
  freshness = slotFreshness(snapshot, observationClock()).kind;
  renderOverview();
  renderRooms();
  renderAgents();
  renderQueue();
  renderDecisions();
  renderActivity();
  renderSource();
  if ($('detail').open) renderDetail();
  if (focused) focusKey(focused, $('detail').open ? $('close-detail') : $('refresh'));
}

function configureProjects() {
  if (!titles.has(project)) project = '';
  const options = [new Option('All projects', ''), ...snapshot.projects.map(room => new Option(room.title, room.id))];
  $('project').replaceChildren(...options);
  $('project').value = project;
}

function clearData() {
  snapshot = null;
  lastPayload = '';
  loadedAt = null;
  project = '';
  filter = 'all';
  $('filter').value = 'all';
  titles.clear();
  occupied.clear();
  for (const key of Object.keys(pages)) pages[key] = 0;
  for (const id of [
    'facts', 'map', 'recovery', 'agent-list', 'agent-pages', 'capacity', 'queue-pages',
    'decisions-list', 'decision-pages', 'events', 'activity-pages', 'source',
    'project', 'detail-body', 'detail-pages',
  ]) $(id).replaceChildren();
  $('detail-title').textContent = 'Agent';
  $('dashboard-data').hidden = $('navigation').hidden = $('project-control').hidden = true;
  if ($('detail').open) $('detail').close();
}

async function fetchSnapshot() {
  if (reading || sessionChanging) return;
  const controller = new AbortController();
  reading = controller;
  try {
    const response = await fetch(demoClock ? './snapshot.json' : './api/snapshot',
      {signal: controller.signal, cache: 'no-store'});
    if (!demoClock && (response.status === 401 || response.status === 404)) {
      clearData();
      setMode('recorded');
      const locked = response.status === 401;
      $('login').hidden = !locked;
      $('logout').hidden = locked;
      if (!locked) note('Waiting for the first recorded report.');
      else if ($('notice').dataset.error !== 'true') note();
      return;
    }
    if (!response.ok) throw new Error('Snapshot read failed');
    const payload = await response.text();
    if (controller.signal.aborted) return;
    const changed = payload !== lastPayload;
    if (changed) {
      const first = !snapshot;
      const latest = validateSnapshot(JSON.parse(payload), {now: observationClock()});
      if (demoClock && latest.mode !== 'demo') throw new Error('Unexpected demo report mode');
      snapshot = latest;
      setMode(snapshot.mode);
      titles = new Map(snapshot.projects.map(room => [room.id, room.title]));
      occupied = new Map((snapshot.dispatch?.active ?? []).map(slot => [identity(slot), slot]));
      layout = normalizeLayout(snapshot.projects, first ? loadLayout() : layout);
      configureProjects();
      lastPayload = payload;
    }
    loadedAt = Date.now();
    $('login').hidden = true;
    $('logout').hidden = mode !== 'recorded';
    $('dashboard-data').hidden = $('navigation').hidden = $('project-control').hidden = false;
    if (changed || freshness !== slotFreshness(snapshot, observationClock()).kind) renderDashboard();
    else renderSource();
    note();
  } catch {
    if (!controller.signal.aborted) {
      if (!snapshot && !mode) $('caption').textContent = 'The local dashboard is unavailable.';
      note(snapshot ? 'Refresh failed. The last report is still displayed.' : 'The dashboard could not read the source. Try Refresh.', true);
      if (snapshot && freshness !== slotFreshness(snapshot, observationClock()).kind) renderDashboard();
    }
  } finally {
    if (reading === controller) reading = null;
  }
}

$('project').addEventListener('change', event => {
  project = event.target.value;
  for (const key of ['agents', 'queue', 'decision', 'activity']) pages[key] = 0;
  renderDashboard();
});
$('filter').addEventListener('change', event => {
  filter = event.target.value;
  pages.agents = 0;
  renderAgents();
});
$('refresh').addEventListener('click', fetchSnapshot);
$('toggle-rooms').addEventListener('click', () => {
  const area = $('room-layout');
  area.hidden = !area.hidden;
  $('toggle-rooms').textContent = area.hidden ? 'Show map' : 'Hide map';
  $('toggle-rooms').setAttribute('aria-expanded', String(!area.hidden));
});
$('close-detail').addEventListener('click', () => $('detail').close());
$('detail').addEventListener('close', () => {
  selected = null;
  focusKey(triggerKey, $('refresh'));
  triggerKey = null;
});

$('login').addEventListener('submit', async event => {
  event.preventDefault();
  if (demoClock || sessionChanging) return;
  sessionChanging = true;
  reading?.abort();
  reading = null;
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  const input = $('viewer-token');
  const body = JSON.stringify({token: input.value});
  input.value = '';
  let unlocked = false;
  try {
    const response = await fetch('/api/session', {
      method: 'POST', headers: {'Content-Type': 'application/json'}, body,
    });
    unlocked = response.ok;
    if (!unlocked) {
      note(response.status === 429 ? 'Too many attempts. Wait one minute and try again.' : 'Could not unlock reports with that viewer token.', true);
      input.focus();
    }
  } catch {
    note('Could not reach the local dashboard. Try again.', true);
  } finally {
    sessionChanging = false;
    if (submit) submit.disabled = false;
  }
  if (unlocked) {
    await fetchSnapshot();
    $('refresh').focus();
  }
});

$('logout').addEventListener('click', async () => {
  if (demoClock || sessionChanging) return;
  sessionChanging = true;
  reading?.abort();
  reading = null;
  let signedOut = false;
  try {
    const response = await fetch('/api/session', {method: 'DELETE'});
    signedOut = response.ok;
    if (!signedOut) note('Sign-out failed. Try again.', true);
  } catch {
    note('Could not reach the local dashboard to sign out.', true);
  } finally {
    sessionChanging = false;
  }
  if (signedOut) {
    clearData();
    $('logout').hidden = true;
    $('login').hidden = false;
    note();
    $('viewer-token').focus();
  }
});

fetchSnapshot();
if (!demoClock) {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) fetchSnapshot();
  });
  setInterval(() => {
    if (!document.hidden) fetchSnapshot();
  }, 20000);
}
