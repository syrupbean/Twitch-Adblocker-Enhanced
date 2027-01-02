import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { readScript, extractFunction, workerFunctionNames, createWorkerScope } from '../lib/load-script.mjs';
import { stripNoise } from '../lib/js-scan.mjs';

const src = readScript();

test('script parses as JavaScript', () => {
    assert.doesNotThrow(() => new vm.Script(src));
});

test('userscript header is present and the version matches the load log', () => {
    const header = src.slice(0, src.indexOf('==/UserScript=='));
    const version = /@version\s+(\S+)/.exec(header)?.[1];
    assert.ok(version, 'missing @version');
    assert.match(header, /@match\s+\*:\/\/\*\.twitch\.tv\/\*/);
    assert.match(header, /@run-at\s+document-start/);
    assert.match(header, /@grant\s+none/);
    assert.ok(src.includes('Enhanced Offline v' + version), 'load log line should name version ' + version);
});

test('updates come from the owner\'s repository, never from an upstream project', () => {
    const header = src.slice(0, src.indexOf('==/UserScript=='));
    for (const key of ['updateURL', 'downloadURL']) {
        const url = new RegExp('@' + key + '\\s+(\\S+)').exec(header)?.[1];
        assert.equal(url, 'https://raw.githubusercontent.com/syrupbean/Twitch-Adblocker-Enhanced/main/vaft-enhanced.user.js', key);
    }
});

test('every function the worker blob lists exists in the script', () => {
    const names = workerFunctionNames(src);
    assert.ok(names.length > 20, 'expected the worker function list to be found, got ' + names.length);
    const missing = names.filter(n => !extractFunction(src, n));
    assert.deepEqual(missing, [], 'listed in the worker blob but not found (renamed or deleted?)');
});

// The worker only has what the blob gives it. These are names that exist only on the page (main thread) or are
// browser APIs the worker does not have; a worker function touching them would throw inside a user's browser.
const MAIN_THREAD_ONLY = ['window', 'document', 'localStorage', 'sessionStorage', 'playerBufferState', 'getPlayerAndState',
    'doTwitchPlayerTask', 'updateAdblockBanner', 'twitchWorkers', 'monitorPlayerBuffering', 'isStreamOfflineNow'];
test('worker functions never touch main-thread-only globals', () => {
    const offenders = [];
    for (const name of workerFunctionNames(src)) {
        const body = stripNoise(extractFunction(src, name) || '');
        for (const bad of MAIN_THREAD_ONLY) {
            if (new RegExp('(^|[^.\\w$])' + bad + '(?![\\w$])').test(body)) offenders.push(name + ' -> ' + bad);
        }
    }
    assert.deepEqual(offenders, []);
});

test('every function a worker function calls is available inside the worker', () => {
    const w = createWorkerScope(src);
    assert.deepEqual(w.missing, []);
    // Real browser-worker globals that exist in a worker but not in this Node sandbox.
    const BROWSER_WORKER_GLOBALS = new Set(['XMLHttpRequest', 'Request', 'Headers', 'AbortController', 'importScripts', 'Blob', 'FormData']);
    const KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'function', 'return', 'typeof', 'await', 'async', 'new', 'else', 'do', 'of', 'in']);
    const problems = [];
    for (const name of w.names) {
        const body = stripNoise(extractFunction(src, name));
        // names declared inside the function itself (params, const/let/var, nested functions, arrow params)
        const local = new Set();
        for (const m of body.matchAll(/(?:const|let|var|function)\s+([A-Za-z_$][\w$]*)/g)) local.add(m[1]);
        for (const m of body.matchAll(/\(([^()]*)\)\s*=>|([A-Za-z_$][\w$]*)\s*=>/g)) (m[1] ?? m[2]).split(',').forEach(p => local.add(p.trim().replace(/=.*$/, '').trim()));
        for (const m of body.matchAll(/function\s*[\w$]*\s*\(([^)]*)\)/g)) m[1].split(',').forEach(p => local.add(p.trim().replace(/=.*$/, '').trim()));
        for (const m of body.matchAll(/(?:const|let|var)\s*\{([^}]*)\}/g)) m[1].split(',').forEach(p => local.add(p.trim().split(':').pop().trim()));
        for (const m of body.matchAll(/(?:const|let|var)\s*\[([^\]]*)\]/g)) m[1].split(',').forEach(p => local.add(p.trim()));
        for (const m of body.matchAll(/for\s*\(\s*(?:const|let|var)\s+(?:\[([^\]]*)\]|([\w$]+))/g)) (m[1] ?? m[2]).split(',').forEach(p => local.add(p.trim()));
        const sigParams = /function\s+[\w$]+\(([^)]*)\)/.exec(body)?.[1] ?? '';
        sigParams.split(',').forEach(p => local.add(p.trim().replace(/=.*$/, '').trim()));
        for (const m of body.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g)) {
            const id = m[2];
            if (KEYWORDS.has(id) || local.has(id) || BROWSER_WORKER_GLOBALS.has(id)) continue;
            if (typeof w.ctx[id] === 'function' || id in globalThis) continue;
            problems.push(name + ' calls ' + id + '()');
        }
    }
    assert.deepEqual([...new Set(problems)], [], 'called inside the worker but not defined there');
});

test('declareOptions defines the options the tests and the worker rely on', () => {
    const w = createWorkerScope(src);
    const need = ['AdSignifiers', 'KnownNonAdSignifiers', 'AdSegmentURLPatterns', 'BackupPlayerTypes', 'AdSegmentCache', 'StreamInfos',
        'StreamInfosByUrl', 'RecoverySegmentsMaxAgeMs', 'ChannelMemoryByName'];
    for (const n of need) assert.notEqual(w.get(n), undefined, n + ' should be defined');
});

test('the changelog has an entry for this version, at the top (it is published after the merge)', { skip: !!process.env.VAFT_SCRIPT }, () => {
    const version = /^\/\/ @version\s+(\S+)/m.exec(readScript())[1];
    const changelog = fs.readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8');
    assert.equal(/^## (\S+) /m.exec(changelog)?.[1], version);
});
