// 68.25.11: bugs found by reading the whole script.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readScript, extractFunction } from '../lib/load-script.mjs';

const src = readScript();
const load = (ctx, ...names) => { for (const n of names) { const code = extractFunction(src, n); if (code) vm.runInContext(code, ctx); } return ctx; };

// ---------- messages to the player's worker ---------------------------------------------------------------------
function workers({ playing, hooked = true }) {
    const mk = () => ({ got: [], postMessage(m) { this.got.push(m.key); } });
    const older = mk(), newest = mk();
    const ctx = vm.createContext({ Set, twitchWorkers: [newest], hookedTwitchWorkers: new WeakSet(hooked ? [older, newest] : [newest]), playerForMonitoringBuffering: playing ? { player: { core: { worker: playing === 'older' ? older : newest } } } : null });
    load(ctx, 'postTwitchWorkerMessage').postTwitchWorkerMessage('TriggeredPlayerReload', {});
    return { older: older.got.length, newest: newest.got.length };
}
test('two players on the page: the one that is playing gets the message, also when it is not the newest', () => {
    assert.deepEqual(workers({ playing: 'older' }), { older: 1, newest: 1 });
});
test('two players on the page: no message is sent twice, and none to a worker the script did not prepare', () => {
    assert.deepEqual(workers({ playing: 'newest' }), { older: 0, newest: 1 });
    assert.deepEqual(workers({ playing: null }), { older: 0, newest: 1 });
    assert.deepEqual(workers({ playing: 'older', hooked: false }), { older: 0, newest: 1 });
});

// ---------- saved player settings ---------------------------------------------------------------------------------
function storage(initial = {}) {
    const data = new Map(Object.entries(initial));
    const proto = { getItem: (k) => data.has(k) ? data.get(k) : null, setItem: (k, v) => { data.set(k, String(v)); }, removeItem: (k) => { data.delete(k); }, clear: () => data.clear() };
    const localStorage = Object.create(proto);
    const ctx = vm.createContext({ console: { log() {} }, Map, String, localStorage, localStorageHookFailed: false, document: { getElementById: () => null, addEventListener() {} } });
    load(ctx, 'maskAsNative', 'onContentLoaded').onContentLoaded();
    return { ls: localStorage, data };
}
test('settings: behave like the browser (text in, text out; removed means gone)', () => {
    const { ls } = storage({ volume: '0.3', 'video-quality': '{"default":"720p60"}', other: 'x' });
    assert.equal(ls.getItem('volume'), '0.3');
    ls.setItem('volume', 0.5);
    assert.equal(ls.getItem('volume'), '0.5');
    ls.removeItem('video-quality');
    assert.equal(ls.getItem('video-quality'), null);
    ls.setItem('video-quality', '{"default":"chunked"}');
    assert.equal(ls.getItem('video-quality'), '{"default":"chunked"}');
    ls.removeItem('other');
    assert.equal(ls.getItem('other'), null);
    ls.clear();
    assert.equal(ls.getItem('volume'), null);
});
test('settings: what another tab saves still does not change this tab', () => {
    const { ls, data } = storage({ volume: '0.3' });
    data.set('volume', '0.9');
    assert.equal(ls.getItem('volume'), '0.3');
});

// ---------- unmute after a player reload -----------------------------------------------------------------------------
test('reload: the stream is unmuted afterwards, not a hidden Twitch ad beside it', () => {
    const video = (ad) => ({ muted: true, dataset: ad ? { tasAdHidden: '1' } : {}, readyState: 1, paused: false, buffered: { length: 0 }, seekable: { length: 0 } });
    const ad = video(true), stream = video(false), timers = [];
    const player = { isPaused: () => false, core: { state: {} }, getHTMLVideoElement: () => stream, play: () => Promise.resolve(), pause() {} };
    const ctx = vm.createContext({
        console: { log() {} }, Date, JSON, Number, Math, localStorage: { getItem: () => null, setItem() {} }, localStorageHookFailed: false, iosSoftReload: false,
        document: { getElementsByTagName: () => [ad, stream], pictureInPictureElement: null, addEventListener() {}, removeEventListener() {} },
        playerBufferState: {}, PostReloadLiveEdgePollMs: 200, setTimeout: (fn, ms) => { timers.push([ms, fn]); return timers.length; }, setInterval: () => 1, clearInterval() {},
        getPlayerAndState: () => ({ player, state: { setSrc() {} } }), getBufferAhead: () => 0, postTwitchWorkerMessage() {}, correctPostReloadDrift: () => false,
    });
    load(ctx, 'isRecoveryReloadKind', 'isFixedQualityPreference', 'getPlayerVideoElement', 'doTwitchPlayerTask').doTwitchPlayerTask(false, true, 'post-ad');
    timers.find(([ms]) => ms === 3000)[1]();
    assert.equal(stream.muted, false, 'the stream is unmuted');
    assert.equal(ad.muted, true, 'the ad stays muted');
});

// ---------- clip pages ------------------------------------------------------------------------------------------------
test('clip page: the script starts itself once the viewer goes on to a channel', () => {
    for (const [path, reloads] of [['/alpha', 1], ['/alpha/', 1], ['/directory', 0], ['/alpha/clip/Other', 0], ['/alpha/videos', 0], ['/', 0], ['/search', 0]]) {
        let tick = null, count = 0;
        const location = { pathname: '/alpha/clip/SomeClip', reload() { count++; } };
        const ctx = vm.createContext({ location, setInterval: (fn) => { tick = fn; return 7; }, clearInterval: () => { tick = null; } });
        const name = 'startAfterClipPage';
        assert.ok(extractFunction(src, name), 'missing ' + name);
        load(ctx, 'getChannelNameFromPath', name)[name]();
        tick(); assert.equal(count, 0, 'on the clip page');
        location.pathname = path;
        for (let i = 0; i < 3; i++) tick?.();
        assert.equal(count, reloads, path);
    }
});

test('log: every "this break" flag is reset when the break ends', () => {
    const flags = [...new Set([...src.matchAll(/\.(\w+ThisBreak) = true/g)].map((m) => m[1]))];
    assert.ok(flags.length > 10);
    assert.deepEqual(flags.filter((f) => !new RegExp('\\.' + f + ' = false').test(src)), []);
});
