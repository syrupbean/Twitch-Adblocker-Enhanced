// Runs every tests/*.test.mjs with Node's built-in test runner (works on Node 18+, any OS).
//   node run-tests.mjs                 -> tests the newest *user.js next to this folder
//   VAFT_SCRIPT=/path/to/x.user.js node run-tests.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveScriptPath } from './lib/load-script.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const files = fs.readdirSync(path.join(here, 'tests')).filter(f => f.endsWith('.test.mjs')).sort().map(f => path.join('tests', f));
console.log('Testing: ' + resolveScriptPath() + '\n');
const r = spawnSync(process.execPath, ['--test', ...files], { cwd: here, stdio: 'inherit', env: process.env });
process.exit(r.status ?? 1);
