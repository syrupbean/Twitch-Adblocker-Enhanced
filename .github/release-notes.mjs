// Prints the changelog entry of the version in the script, for .github/workflows/release.yml.
//   node .github/release-notes.mjs version   -> 68.25.10
//   node .github/release-notes.mjs notes     -> the text of that version's entry in CHANGELOG.md
import fs from 'node:fs';

const read = (name) => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const version = /^\/\/ @version\s+(\d+(?:\.\d+)+)$/m.exec(read('vaft-enhanced.user.js'))?.[1];
if (!version) throw new Error('No @version in vaft-enhanced.user.js');
const entry = read('CHANGELOG.md').split(/^## /m).find((part) => part.startsWith(version + ' '));
const notes = entry ? entry.slice(entry.indexOf('\n')).trim() : '';
if (!notes) throw new Error('CHANGELOG.md has no entry for ' + version);
console.log(process.argv[2] === 'version' ? version : notes);
