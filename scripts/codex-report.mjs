import {mkdir, writeFile} from 'node:fs/promises';
import {dirname, resolve} from 'node:path';
import {Readable} from 'node:stream';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {validateSnapshot} from '../src/model.mjs';

const MAX_LINE = 4 * 1024 * 1024;
const MAX_STREAM = 32 * 1024 * 1024;
const OUTCOMES = {
  'turn.completed': {status: 'done', detail: 'Codex reported that the turn completed.'},
  'turn.failed': {status: 'blocked', detail: 'Codex reported that the turn failed.'},
};

async function* readEvents(input) {
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let bytes = 0;
  let pending = '';

  function parseLine(line) {
    if (!line.trim()) return null;
    try {
      const value = JSON.parse(line);
      if (value === null || typeof value !== 'object' || typeof value.type !== 'string') {
        throw new Error();
      }
      return value.type;
    } catch {
      throw new Error('Each input line must be a Codex JSON event.');
    }
  }

  for await (const chunk of input) {
    const buffer = Buffer.from(chunk);
    bytes += buffer.length;
    if (bytes > MAX_STREAM) throw new Error('The input stream exceeds 32 MiB.');
    pending += decoder.decode(buffer, {stream: true});
    let offset = 0;
    let next = pending.indexOf('\n', offset);
    while (next !== -1) {
      if (next - offset > MAX_LINE) throw new Error('An input line exceeds the size limit.');
      yield parseLine(pending.slice(offset, next));
      offset = next + 1;
      next = pending.indexOf('\n', offset);
    }
    pending = pending.slice(offset);
    if (pending.length > MAX_LINE) throw new Error('An input line exceeds the size limit.');
  }

  pending += decoder.decode();
  if (pending.length > MAX_LINE) throw new Error('An input line exceeds the size limit.');
  yield parseLine(pending);
}

export async function codexReport(input, {
  project = 'codex-run',
  task = 'Codex CLI run',
  now = Date.now,
} = {}) {
  if (typeof project !== 'string' || !/^[a-z][a-z0-9-]{0,39}$/.test(project)) {
    throw new Error('Use a lowercase project slug of up to 40 characters.');
  }
  const title = project.split('-').filter(Boolean).map(word =>
    word === 'codex' ? 'Codex' : word[0].toUpperCase() + word.slice(1),
  ).join(' ');
  const desk = {project, number: 1, role: 'Codex CLI', task};
  let seenThread = false;
  let start;
  let finish;
  const time = () => new Date(now()).toISOString();

  for await (const type of readEvents(input)) {
    if (type === 'thread.started') {
      if (seenThread) throw new Error('Import one Codex CLI run at a time.');
      seenThread = true;
    } else if (type === 'turn.started') {
      if (!seenThread || start) throw new Error('Expected a single turn in a Codex CLI run.');
      start = {...desk, status: 'working', checkedAt: time(), detail: 'Codex reported that the turn started.'};
    } else if (type && Object.hasOwn(OUTCOMES, type)) {
      if (!start || finish) throw new Error('The Codex turn events are out of order.');
      finish = {...desk, ...OUTCOMES[type], checkedAt: time()};
    }
  }

  if (!seenThread || !start || !finish) {
    throw new Error('The stream did not include a full Codex run with a confirmed turn outcome.');
  }
  return validateSnapshot({
    schema: 1,
    mode: 'recorded',
    projects: [{id: project, title, theme: 'violet'}],
    desks: [{...desk, status: finish.status, checkedAt: finish.checkedAt}],
    events: [finish, start],
    dispatch: null,
  }, {now: now()});
}

const sampleInput = () => Readable.from([
  '{"type":"thread.started"}\n',
  '{"type":"turn.started"}\n',
  '{"type":"turn.completed"}\n',
]);

async function main() {
  let values;
  try {
    ({values} = parseArgs({
      options: {
        help: {type: 'boolean'},
        sample: {type: 'boolean'},
        out: {type: 'string'},
        project: {type: 'string'},
        task: {type: 'string'},
      },
    }));
  } catch {
    console.error('Invalid options. Run with --help for usage.');
    process.exitCode = 1;
    return;
  }

  if (values.help) {
    console.log('Pipe one codex exec --json run to this command, or pass --sample for a fictional run.');
    console.log('Options: --out FILE   --project SLUG   --task LABEL   --sample');
    return;
  }
  if (values.sample && (values.project !== undefined || values.task !== undefined)) {
    console.error('The synthetic sample uses fixed project and task labels.');
    process.exitCode = 1;
    return;
  }
  if (!values.sample && process.stdin.isTTY) {
    console.error('Pipe a Codex JSONL stream or use --sample.');
    process.exitCode = 1;
    return;
  }

  try {
    const snapshot = await codexReport(values.sample ? sampleInput() : process.stdin, {
      project: values.project ?? (values.sample ? 'synthetic-codex' : 'codex-run'),
      task: values.task ?? (values.sample ? 'Synthetic Codex walkthrough' : 'Codex CLI run'),
    });
    const result = JSON.stringify(snapshot, null, 2) + '\n';
    if (!values.out) {
      process.stdout.write(result);
      return;
    }
    try {
      const path = resolve(values.out);
      await mkdir(dirname(path), {recursive: true, mode: 0o700});
      await writeFile(path, result, {flag: 'wx', mode: 0o600});
    } catch {
      throw new Error('Could not write the report. Choose a new writable output path.');
    }
    console.error('Saved the report with lifecycle checkpoints only.');
  } catch (error) {
    const message = error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA' ? 'Input must be UTF-8 JSON Lines.' : error.message;
    console.error(message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
