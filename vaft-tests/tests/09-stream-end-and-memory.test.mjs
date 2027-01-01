// 68.25.5: bugs found in a bug hunt - a stream end acting on the wrong page or channel, a restarted streamer, channel
// memory lost with every new worker, and old channels kept in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readScript, extractFunction, createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat } from '../lib/playlists.mjs';
import { installFakeNetwork, registerStream, backupLive } from '../lib/fake-twitch.mjs';
import { adRange } from '../lib/playlists.mjs';

const src = readScript();
const PAGE_FNS = ['getChannelNameFromPath', 'leftEndedStream', 'canReloadForStreamEnd', 'streamEndedRecently', 'isOfflineLabel', 'isTwitchOfflineUiVisible',
    'stopStreamEndWatch', 'handleStalledPlaylist', 'handleStreamEnded', 'checkStreamEndPlayback'];

// ---------- the page after a stream end -------------------------------------------------------------------------
function page(pathname, { hostname = 'www.twitch.tv', info = null } = {}) {
    const ls = new Map(), ss = new Map(), timers = new Map();
    let id = 0;
    const r = { now: 1e9, pageReloads: 0, playerReloads: 0, video: { currentTime: 1, paused: false, ended: false }, ls };
    const store = (m) => ({ getItem: (k) => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)) });
    const location = { pathname, hostname, reload: () => { r.pageReloads++; } };
    const ctx = vm.createContext({
        console: { log() {} }, location, localStorage: store(ls), sessionStorage: store(ss), Date: { now: () => r.now },
        setInterval: (fn) => { timers.set(++id, fn); return id; }, clearInterval: (i) => timers.delete(i), setTimeout: () => 0,
        document: { hidden: false, addEventListener() {}, querySelector: (s) => (info && s.includes('.channel-root__info')) ? info : null },
        playerBufferState: {}, isActivelyStrippingAds: false, updateAdblockBanner() {}, getPlayerVideoElement: () => r.video,
        doTwitchPlayerTask: () => { r.playerReloads++; },
    });
    for (const name of ['streamEndState', 'stalledWatch']) vm.runInContext(new RegExp('^    const ' + name + ' = .*$', 'm').exec(src)[0].replace('const', 'var'), ctx);
    for (const f of PAGE_FNS) { const code = extractFunction(src, f); if (code) vm.runInContext(code, ctx); }
    r.ctx = ctx;
    r.goTo = (p) => { location.pathname = p; };
    r.wait = (s, moving = false) => { for (let i = 0; i < s; i++) { r.now += 1000; if (moving) r.video.currentTime++; for (const fn of [...timers.values()]) fn(); } };
    return r;
}

test('stream end: still on the channel and the picture is frozen -> the page reloads once', () => {
    const p = page('/alpha');
    p.ctx.handleStreamEnded('endlist', false, 'alpha');
    p.wait(30);
    assert.deepEqual([p.playerReloads, p.pageReloads], [1, 1]);
});

test('stream end: after a raid or a click to another channel, the new page is never reloaded', () => {
    const p = page('/alpha');
    p.ctx.handleStreamEnded('endlist', false, 'alpha');
    p.wait(2, true);
    p.goTo('/bravo');
    p.wait(30);
    assert.equal(p.pageReloads, 0);
});

test('stream end: browsing with the mini player -> the player is reloaded, the page is not', () => {
    for (const path of ['/directory', '/', '/alpha/videos', '/alpha/about']) {
        const p = page(path);
        p.ctx.handleStreamEnded('endlist', false, 'alpha');
        p.wait(30);
        assert.deepEqual([p.playerReloads, p.pageReloads], [1, 0], path);
    }
});

test('stream end: pop-out, moderator and embedded players still get their page reload', () => {
    for (const [path, hostname] of [['/popout/alpha', 'www.twitch.tv'], ['/moderator/alpha', 'www.twitch.tv'], ['/', 'player.twitch.tv'], ['/alpha/', 'www.twitch.tv']]) {
        const p = page(path, { hostname });
        p.ctx.handleStreamEnded('endlist', false, 'alpha');
        p.wait(30);
        assert.equal(p.pageReloads, 1, hostname + path);
    }
});

test('stream end: a late report about the previous channel does nothing on the new one', () => {
    const p = page('/bravo');
    p.ctx.handleStreamEnded('http-404', false, 'alpha');
    p.wait(30);
    assert.deepEqual([p.playerReloads, p.pageReloads, p.ls.size], [0, 0, 0]);
});

test('stream end: a stalled stream on the previous channel does not end the new one', () => {
    const p = page('/alpha');
    p.ctx.handleStalledPlaylist('alpha');
    p.wait(1);
    p.goTo('/bravo');
    p.wait(30);
    assert.deepEqual([p.playerReloads, p.pageReloads], [0, 0]);
});

test('stream end: error recovery and quality restore are only held back on the channel that ended', () => {
    const p = page('/alpha');
    p.ctx.handleStreamEnded('endlist', false, 'alpha');
    assert.equal(p.ctx.streamEndedRecently(120000), true);
    p.goTo('/bravo');
    assert.equal(p.ctx.streamEndedRecently(120000), false);
    p.goTo('/alpha');
    p.now += 120000;
    assert.equal(p.ctx.streamEndedRecently(120000), false);
});

const el = (text, children = [], title = false) => ({ childNodes: text ? [{ nodeType: 3, textContent: text }] : [], textContent: text + children.map((c) => c.textContent).join(''), querySelectorAll: () => children, closest: () => title ? {} : null });
test('offline page: "offline" in a channel name or stream title is not the offline page, the real label is', () => {
    const visible = (...kids) => page('/alpha', { info: el('', kids) }).ctx.isTwitchOfflineUiVisible();
    assert.equal(visible(el('OfflineTV'), el('offline games night', [], true)), false);
    assert.equal(visible(el('Going offline soon, thanks for watching')), false);
    assert.equal(visible(el('Offline', [], true)), false, 'a stream titled "Offline"');
    for (const label of ['Offline', ' OFFLINE ', 'alpha is offline', 'alpha is offline.', 'Stream is offline', 'alpha went offline']) assert.equal(visible(el('alpha'), el(label)), true, label);
});

// ---------- a restarted streamer ---------------------------------------------------------------------------------
const MASTER = (id, file = id) => '#EXTM3U\n#EXT-X-TWITCH-INFO:BROADCAST-ID="' + id + '",SERVER-TIME="1.0"\n'
    + '#EXT-X-STREAM-INF:BANDWIDTH=6000000,RESOLUTION=1920x1080,CODECS="avc1.64002A,mp4a.40.2",VIDEO="chunked",FRAME-RATE=60.000\nhttps://v.example/' + file + '/src.m3u8\n'
    + '#EXT-X-STREAM-INF:BANDWIDTH=160000,CODECS="mp4a.40.2",VIDEO="audio_only"\nhttps://v.example/' + file + '/audio.m3u8\n';
function hooked(master, media) {
    const w = createWorkerScope();
    Object.assign(w.ctx, { Blob, atob, Uint8Array, Request, Headers });
    w.ctx.URL = class extends URL { static createObjectURL() { return 'blob:x'; } };
    w.ctx.fetch = async (u) => String(u).includes('/channel/hls/') ? new Response(master(String(u))) : media(String(u));
    w.run('hookWorkerFetch();');
    return { w, open: async (ch) => (await w.ctx.fetch('https://usher.ttvnw.net/api/channel/hls/' + ch + '.m3u8?token=x')).text() };
}
const live = () => playlist({ segs: repeat('live', 8) });

test('restart: once the old broadcast is finished, the player is given the new one', async () => {
    let id = 'one';
    const over = () => new Response(playlist({ segs: repeat('live', 8), endlist: true }));
    const h = hooked(() => MASTER(id), (u) => u.includes('/one/') && id !== 'one' ? over() : new Response(live()));
    await h.open('alpha');
    id = 'two';
    assert.match(await h.open('alpha'), /v\.example\/two\//);
});

test('restart: a new broadcast ID is enough, even while the old playlist still looks live', async () => {
    let id = 'one';
    const h = hooked(() => MASTER(id), () => new Response(live()));
    await h.open('alpha');
    id = 'two';
    assert.match(await h.open('alpha'), /v\.example\/two\//);
});

test('restart: the same live broadcast keeps its session (a new one would start with a new ad)', async () => {
    let n = 0;
    const h = hooked(() => MASTER('one', 'session' + (++n)), () => new Response(live()));
    await h.open('alpha');
    assert.match(await h.open('alpha'), /v\.example\/session1\//);
});

test('worker: every stream-end report says which channel it is about', async () => {
    const h = hooked(() => MASTER('one'), () => new Response('', { status: 404 }));
    await h.open('alpha');
    await h.w.ctx.fetch('https://v.example/one/src.m3u8');
    assert.equal(h.w.posted.find((m) => m.key === 'StreamEnded')?.channel, 'alpha');
});

test('worker: a channel named like a built-in word gets normal ad blocking', async () => {
    const w = createWorkerScope();
    const net = installFakeNetwork(w, () => backupLive());
    const line = /^\s*EndedStreams = .*;$/m.exec(src)[0].replace('${JSON.stringify(getEndedStreamsForWorker())}', '{}');
    w.run(line);
    const { url } = registerStream(w, 'constructor');
    const out = await w.get('processM3U8')(url, playlist({ segs: [...repeat('live', 2), ...repeat('ad', 6)], ranges: [adRange()] }), net.realFetch);
    assert.equal(typeof out, 'string');
});

test('memory: channels left long ago are dropped completely, audio-only address included', async () => {
    const h = hooked((u) => MASTER(/hls\/(\w+)/.exec(u)[1]), () => new Response(live()));
    h.w.run('globalThis.__t = 1e12; Date.now = () => globalThis.__t;');
    for (let i = 0; i < 20; i++) { await h.open('chan' + i); h.w.run('globalThis.__t += 600000; pruneStreamInfos();'); }
    assert.ok(h.w.run('Object.keys(StreamInfosByUrl).length') <= 8, 'addresses kept: ' + h.w.run('Object.keys(StreamInfosByUrl).length'));
});

// ---------- channel memory -----------------------------------------------------------------------------------------
function memoryRig(saved) {
    const store = new Map(saved ? [['m', typeof saved === 'string' ? saved : JSON.stringify(saved)]] : []);
    const ctx = vm.createContext({
        console: { log() {} }, CHANNEL_MEMORY_KEY: 'm', SOURCE_TIER: new Set(['site', 'popout', 'mobile_web', 'embed', 'site-PS4', 'site-android']),
        localStorage: { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) },
        postTwitchWorkerMessage() {}, getChannelNameFromPath: () => 'alpha',
    });
    for (const f of ['loadChannelMemoryStore', 'saveChannelMemoryStore', 'pushChannelMemoryToWorker', 'recordChannelBackupResult', 'getChannelMemoryForWorker']) { const code = extractFunction(src, f); if (code) vm.runInContext(code, ctx); }
    return { ctx, win: (type) => ctx.recordChannelBackupResult({ channel: 'alpha', backupType: type, allAdLaden: false }), first: () => JSON.parse(store.get('m')).alpha.preferred[0] };
}

test('channel memory: adapts within a few ad breaks when something else starts working', () => {
    const r = memoryRig({ alpha: { preferred: ['site'], allAdLadenStreak: 0, wins: { site: 50 } } });
    for (let i = 0; i < 4; i++) r.win('popout');
    assert.equal(r.first(), 'popout');
});

test('channel memory: one odd result does not replace what usually works', () => {
    const r = memoryRig();
    for (let i = 0; i < 6; i++) r.win('site');
    r.win('popout');
    assert.equal(r.first(), 'site');
});

test('channel memory: a new worker starts with it, and bad saved data is ignored', () => {
    assert.match(src, /ChannelMemoryByName = Object\.assign\(Object\.create\(null\), \$\{JSON\.stringify\(getChannelMemoryForWorker\(\)\)\}\);/, 'handed over when the worker is created');
    const good = { preferred: ['popout', 'nonsense', 5], allAdLadenStreak: 2, wins: { popout: 3 } };
    const r = memoryRig({ alpha: good, '`;alert(1)//': good, bravo: null, charlie: { preferred: 'popout' }, delta: { preferred: [] } });
    assert.equal(JSON.stringify(r.ctx.getChannelMemoryForWorker()), JSON.stringify({ alpha: { preferred: ['popout'], allAdLadenStreak: 2 } }));
    for (const bad of ['not json', 'null', '5', '[]']) assert.equal(JSON.stringify(memoryRig(bad).ctx.getChannelMemoryForWorker()), '{}', bad);
});
