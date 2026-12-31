import {copyFile, mkdir, readFile, readdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeDemo} from '../fixtures/demo.mjs';
import {validateSnapshot} from '../src/model.mjs';

const clock = '2026-01-15T14:00:00.000Z';
const files = ['index.html', 'app.js', 'model.js', 'style.css', 'favicon.png', 'snapshot.json'];
const source = name => new URL('../' + name, import.meta.url);

export async function buildDemo(output) {
  await mkdir(output, {recursive: true});
  const contents = await readdir(output, {withFileTypes: true});
  if (contents.some(entry => !entry.isFile() || !files.includes(entry.name))) {
    throw new Error('Demo output directory contains unexpected entries.');
  }

  const html = await readFile(source('public/index.html'), 'utf8');
  const app = await readFile(source('public/app.mjs'), 'utf8');
  const now = Date.parse(clock);
  const snapshot = validateSnapshot(makeDemo(now), {now});
  if (snapshot.mode !== 'demo') throw new Error('The Pages build only accepts the synthetic fixture.');

  const meta = `<meta name="agent-ops-demo-clock" content="${clock}">`;
  const policy = "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
  const csp = `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
  const page = html.replace('<head>', '<head>\n  ' + meta + '\n  ' + csp).replace('./app.mjs', './app.js');

  await Promise.all([
    writeFile(new URL('index.html', output), page),
    writeFile(new URL('app.js', output), app.replace('./model.mjs', './model.js')),
    writeFile(new URL('snapshot.json', output), JSON.stringify(snapshot, null, 2) + '\n'),
    copyFile(source('src/model.mjs'), new URL('model.js', output)),
    copyFile(source('public/style.css'), new URL('style.css', output)),
    copyFile(source('public/favicon.png'), new URL('favicon.png', output)),
  ]);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await buildDemo(source('dist/demo/'));
  console.log('Synthetic demo built in dist/demo.');
}
