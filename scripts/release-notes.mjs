import {readFile} from 'node:fs/promises';

const tag = process.argv[2];
const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
if (tag !== 'v' + manifest.version || !/^\d+\.\d+\.\d+$/.test(manifest.version)) {
  throw new Error('Use the release tag matching the semantic version in package.json.');
}

const text = await readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
const section = text.split(/^## /m).slice(1).find(entry => entry.split(/\r?\n/, 1)[0] === manifest.version);
const notes = section?.split(/\r?\n/).slice(1).join('\n').trim();
if (!notes) throw new Error('The changelog must contain release notes for ' + tag + '.');
console.log(notes);
