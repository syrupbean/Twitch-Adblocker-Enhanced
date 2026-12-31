// Loads the userscript source and rebuilds the *worker* environment from it, the same way the script does at
// runtime: it pastes declareOptions() plus a list of `${fn.toString()}` functions into a worker blob. Reading that
// list from the script itself means the tests exercise the real shipped code, and a function the worker needs but
// that is missing from the list shows up as a ReferenceError here instead of in a user's browser.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export function resolveScriptPath() {
    if (process.env.VAFT_SCRIPT) return path.resolve(process.env.VAFT_SCRIPT);
    const parent = path.resolve(here, '..', '..');
    const candidates = fs.readdirSync(parent).filter(f => /user\.js$|_user\.js$/.test(f)).sort();
    if (!candidates.length) {
        throw new Error('Set VAFT_SCRIPT=/path/to/script.user.js (no *user.js found next to the vaft-tests folder)');
    }
    return path.join(parent, candidates[candidates.length - 1]);
}

export function readScript() {
    return fs.readFileSync(resolveScriptPath(), 'utf8');
}

// Top-level functions of the script's IIFE are indented exactly 4 spaces and end at the first line that is
// exactly "    }". Returns the source text, or null.
export function extractFunction(src, name) {
    const m = new RegExp('^    (?:async )?function ' + name + '\\(', 'm').exec(src);
    if (!m) return null;
    const rest = src.slice(m.index);
    const end = /^    \}$/m.exec(rest);
    if (!end) return null;
    return rest.slice(0, end.index + end[0].length);
}

// Names listed as ${name.toString()} in the worker blob template, in order.
export function workerFunctionNames(src) {
    const names = [];
    for (const m of src.matchAll(/\$\{(\w+)\.toString\(\)\}/g)) {
        if (!names.includes(m[1])) names.push(m[1]);
    }
    return names;
}

export function createWorkerScope(src = readScript()) {
    const logs = [];
    const posted = [];
    const fetchCalls = [];
    const fmt = (...a) => a.map(String).join(' ');
    const sandbox = {
        console: { log: (...a) => logs.push(fmt(...a)), warn: (...a) => logs.push(fmt(...a)), error: (...a) => logs.push(fmt(...a)) },
        postMessage: (m) => posted.push(m),
        setTimeout, clearTimeout, setInterval, clearInterval, URL, TextEncoder, TextDecoder, Response,
        // the worker's global fetch (hooked in the browser); here it only records what the script asks for
        fetch: async (u) => { fetchCalls.push(String(u)); return new Response('x'); },
    };
    const ctx = vm.createContext(sandbox);
    const run = (code, filename = 'worker-scope') => vm.runInContext(code, ctx, { filename });
    run('var self = globalThis; const pendingFetchRequests = new Map();');
    const names = workerFunctionNames(src);
    const missing = [];
    for (const name of names) {
        const fn = extractFunction(src, name);
        if (!fn) { missing.push(name); continue; }
        run(fn, name);
    }
    run('declareOptions(self);');
    return {
        ctx, logs, posted, fetchCalls, run, names, missing,
        get: (n) => ctx[n],
        set: (n, v) => { ctx[n] = v; },
    };
}
