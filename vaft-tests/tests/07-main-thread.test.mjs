// Page-side (main thread) functions, run in a small sandbox with stubs.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readScript, extractFunction } from '../lib/load-script.mjs';

const src = readScript();
function sandbox(stubs = {}, fns = []) {
    const ctx = vm.createContext({ console: { log() {} }, JSON, Array, String, Number, Object, Set, Map, ...stubs });
    for (const f of fns) { const code = extractFunction(src, f); assert.ok(code, 'missing function ' + f); vm.runInContext(code, ctx); }
    return ctx;
}
const streamEndFns = ['leftEndedStream', 'canReloadForStreamEnd', 'streamEndedRecently'];
const lsOf = (init = {}) => {
    const store = new Map(Object.entries(init));
    return { store, api: { getItem: (k) => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)) } };
};

// ---------- restorePreferredQuality ---------------------------------------------------------------------------
function qualityRig({ saved = null, alwaysSource = false, group = 'auto', inAdBreak = false, endedAgoMs = Infinity, qualities } = {}) {
    const init = {};
    if (saved !== null) init['video-quality'] = saved;
    if (alwaysSource) init['twitchAdSolutions_alwaysSource'] = 'true';
    const { store, api } = lsOf(init);
    const calls = [];
    const offered = qualities ?? [{ group: 'auto' }, { group: '720p60' }, { group: 'chunked' }];
    const player = { core: { state: { quality: { group } } }, getQualities: () => offered, setQuality: (q) => calls.push(q.group) };
    const ctx = sandbox({
        localStorage: api, window: {}, Date: { now: () => 10_000_000 },
        playerBufferState: { inAdBreak }, streamEndState: { lastEndedAt: endedAgoMs === Infinity ? 0 : 10_000_000 - endedAgoMs },
        getPlayerAndState: () => ({ player }), getChannelNameFromPath: () => 'somechannel',
    }, [...streamEndFns, 'restorePreferredQuality']);
    return { ctx, store, calls, player };
}
const parsed = (store) => JSON.parse(store.get('video-quality'));

test('quality: nothing saved -> Source is saved and pushed to the live player', () => {
    const r = qualityRig({ group: 'auto' });
    r.ctx.restorePreferredQuality();
    assert.equal(parsed(r.store).default, 'chunked');
    assert.deepEqual(r.calls, ['chunked']);
});

test('quality: a fixed choice the viewer made is respected and restored after an ad break', () => {
    const r = qualityRig({ saved: '{"default":"720p60"}', group: '360p30' , qualities: [{ group: '360p30' }, { group: '720p60' }, { group: 'chunked' }] });
    r.ctx.restorePreferredQuality();
    assert.equal(parsed(r.store).default, '720p60', 'saved choice untouched');
    assert.deepEqual(r.calls, ['720p60']);
});

test('quality: Auto is left completely alone', () => {
    const r = qualityRig({ saved: '{"default":"auto"}', group: 'auto' });
    r.ctx.restorePreferredQuality();
    assert.deepEqual(r.calls, []);
    assert.equal(parsed(r.store).default, 'auto');
});

test('quality: alwaysSource=true forces Source over a saved fixed choice AND over Auto (your original preference)', () => {
    for (const saved of ['{"default":"720p60"}', '{"default":"auto"}']) {
        const r = qualityRig({ saved, alwaysSource: true, group: '720p60' });
        r.ctx.restorePreferredQuality();
        assert.equal(parsed(r.store).default, 'chunked', saved);
        assert.deepEqual(r.calls, ['chunked'], saved);
    }
});

test('quality: no push while an ad break is running (the 360p backup is supposed to be playing)', () => {
    const r = qualityRig({ saved: '{"default":"chunked"}', group: '360p30', inAdBreak: true });
    r.ctx.restorePreferredQuality();
    assert.deepEqual(r.calls, []);
});

test('quality: no push right after a stream ended', () => {
    const r = qualityRig({ saved: '{"default":"chunked"}', group: '360p30', endedAgoMs: 30000 });
    r.ctx.restorePreferredQuality();
    assert.deepEqual(r.calls, []);
});

test('quality: a player already on the wanted quality, or not offering it, is left alone', () => {
    const a = qualityRig({ saved: '{"default":"chunked"}', group: 'chunked' }); a.ctx.restorePreferredQuality(); assert.deepEqual(a.calls, []);
    const b = qualityRig({ saved: '{"default":"1080p60"}', group: 'auto' }); b.ctx.restorePreferredQuality(); assert.deepEqual(b.calls, []);
});

test('quality: a player without the quality API, or no player at all, never throws', () => {
    const { api } = lsOf();
    for (const found of [{ player: { core: { state: { quality: { group: 'auto' } } } } }, {}, null]) {
        const ctx = sandbox({ localStorage: api, window: {}, Date, playerBufferState: { inAdBreak: false }, streamEndState: { lastEndedAt: 0 }, getPlayerAndState: () => found, getChannelNameFromPath: () => 'somechannel' }, [...streamEndFns, 'restorePreferredQuality']);
        assert.doesNotThrow(() => ctx.restorePreferredQuality());
    }
});

// ---------- handleStalledPlaylist -----------------------------------------------------------------------------
function stalledRig({ video, streamTimer = null } = {}) {
    const clock = { t: 5_000_000 };
    let tick = null; const cleared = [];
    const ended = [];
    const ctx = sandbox({
        Date: { now: () => clock.t },
        setInterval: (fn) => { tick = fn; return 77; }, clearInterval: (id) => { cleared.push(id); tick = null; },
        stalledWatch: { timer: null, startedAt: 0, lastTime: -1, lastMoveAt: 0 },
        streamEndState: { timer: streamTimer },
        getPlayerVideoElement: () => video,
        handleStreamEnded: (kind) => ended.push(kind), getChannelNameFromPath: () => 'somechannel',
    }, [...streamEndFns, 'handleStalledPlaylist']);
    const advance = (ms, n = 1) => { for (let i = 0; i < n; i++) { clock.t += ms; if (tick) tick(); } };
    return { ctx, clock, advance, ended, isWatching: () => tick !== null };
}

test('stalled: a picture that is still moving never triggers stream-end handling', () => {
    const video = { currentTime: 0, paused: false, ended: false };
    const r = stalledRig({ video });
    r.ctx.handleStalledPlaylist();
    for (let i = 0; i < 30; i++) { video.currentTime += 1; r.advance(1000); }
    assert.deepEqual(r.ended, []);
    assert.equal(r.isWatching(), false, 'gives up quietly after 25s');
});

test('stalled: once the picture has really frozen, stream-end handling starts (as stalled-frozen)', () => {
    const video = { currentTime: 0, paused: false, ended: false };
    const r = stalledRig({ video });
    r.ctx.handleStalledPlaylist();
    for (let i = 0; i < 5; i++) { video.currentTime += 1; r.advance(1000); } // buffer still playing out
    assert.deepEqual(r.ended, []);
    r.advance(1000, 4);                                                       // then it stops
    assert.deepEqual(r.ended, ['stalled-frozen']);
    assert.equal(r.isWatching(), false);
});

test('stalled: a viewer-paused video is not treated as frozen', () => {
    const video = { currentTime: 10, paused: true, ended: false };
    const r = stalledRig({ video });
    r.ctx.handleStalledPlaylist();
    r.advance(1000, 30);
    assert.deepEqual(r.ended, []);
});

test('stalled: no video element -> the watch stops; a second report while watching is ignored', () => {
    const none = stalledRig({ video: null }); none.ctx.handleStalledPlaylist(); none.advance(1000); assert.equal(none.isWatching(), false);
    const video = { currentTime: 0, paused: false, ended: false };
    const r = stalledRig({ video });
    r.ctx.handleStalledPlaylist(); r.ctx.handleStalledPlaylist();
    r.advance(1000, 10);
    assert.deepEqual(r.ended, ['stalled-frozen'], 'exactly one');
});

test('stalled: ignored while a stream-end watch is already running', () => {
    const r = stalledRig({ video: { currentTime: 0, paused: false, ended: false }, streamTimer: 5 });
    r.ctx.handleStalledPlaylist();
    assert.equal(r.isWatching(), false);
});

// ---------- cross-tab broadcast ----------------------------------------------------------------------------
function endRig() {
    const { store, api } = lsOf();
    const ctx = sandbox({
        localStorage: api, Date, document: { hidden: false, addEventListener() {} },
        playerBufferState: {}, streamEndState: { timer: null, reloads: [] }, isActivelyStrippingAds: false,
        updateAdblockBanner() {}, getChannelNameFromPath: () => 'somechannel', isTwitchOfflineUiVisible: () => true,
    }, [...streamEndFns, 'handleStreamEnded']);
    return { ctx, store };
}
test('cross-tab: a real ending is broadcast to other tabs on the channel', () => {
    for (const kind of ['endlist', 'empty-playlist', 'http-404']) {
        const { ctx, store } = endRig(); ctx.handleStreamEnded(kind);
        assert.ok(store.get('twitchAdSolutions_offlineSignal'), kind);
    }
});
test('cross-tab: a stalled/frozen report is NOT broadcast (a short streamer drop must not reload every open tab)', () => {
    for (const kind of ['stalled', 'stalled-frozen']) {
        const { ctx, store } = endRig(); ctx.handleStreamEnded(kind);
        assert.equal(store.has('twitchAdSolutions_offlineSignal'), false, kind);
    }
});
test('cross-tab: a signal received from another tab is not re-broadcast', () => {
    const { ctx, store } = endRig(); ctx.handleStreamEnded('endlist', true);
    assert.equal(store.has('twitchAdSolutions_offlineSignal'), false);
});

// ---------- 68.25.4: an ad on a stream that just ended ---------------------------------------------------------
function endedRig(stored) {
    const ss = new Map(stored ? [['twitchAdSolutions_endedStream', typeof stored === 'string' ? stored : JSON.stringify(stored)]] : []);
    const reloads = [];
    const { store, api } = lsOf();
    const ctx = sandbox({
        localStorage: api, Date: { now: () => 1_000_000 }, document: { hidden: false, addEventListener() {} },
        sessionStorage: { getItem: (k) => ss.has(k) ? ss.get(k) : null, setItem: (k, v) => ss.set(k, String(v)) },
        ENDED_STREAM_KEY: 'twitchAdSolutions_endedStream', setInterval: () => 1, setTimeout: () => 1,
        playerBufferState: {}, streamEndState: { timer: null, reloads: [] }, isActivelyStrippingAds: false,
        updateAdblockBanner() {}, getChannelNameFromPath: () => 'somechannel', isTwitchOfflineUiVisible: () => false,
        checkStreamEndPlayback() {}, doTwitchPlayerTask: (...a) => reloads.push(a[2]),
    }, ['rememberEndedStream', 'getEndedStreamsForWorker', ...streamEndFns, 'handleStreamEnded']);
    return { ctx, store, reloads };
}
test('ended stream: the ending reloads the player once; an ad on the finished stream does not reload it again', () => {
    const r = endedRig();
    r.ctx.handleStreamEnded('endlist');
    assert.deepEqual(r.reloads, ['stream-ended']);
    r.ctx.handleStreamEnded('ended-stream-ad');
    assert.deepEqual(r.reloads, ['stream-ended']);
    const fresh = endedRig(); // after a page reload nothing is being watched yet
    fresh.ctx.handleStreamEnded('ended-stream-ad');
    assert.deepEqual(fresh.reloads, []);
    assert.equal(fresh.store.has('twitchAdSolutions_offlineSignal'), false, 'and other tabs are left alone');
});
test('ended stream: remembered for the next worker for 3 minutes, and bad data is ignored', () => {
    const info = { channel: 'somechannel', broadcastId: 'b1', livePdt: 5, at: 1_000_000 };
    const r = endedRig(); r.ctx.rememberEndedStream(info); r.ctx.rememberEndedStream(null); r.ctx.rememberEndedStream(undefined);
    assert.equal(JSON.stringify(r.ctx.getEndedStreamsForWorker()), JSON.stringify({ somechannel: info }));
    assert.equal(JSON.stringify(endedRig({ ...info, at: 1_000_000 - 180_001 }).ctx.getEndedStreamsForWorker()), '{}');
    for (const bad of ['not json', { channel: '`;alert(1)//', at: 1_000_000 }, {}]) assert.equal(JSON.stringify(endedRig(bad).ctx.getEndedStreamsForWorker()), '{}');
});
