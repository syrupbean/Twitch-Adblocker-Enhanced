// 68.25.9: a request the script gives up on is cancelled instead of staying open in the background.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat, adRange, T0 } from '../lib/playlists.mjs';
import { registerStream, installFakeNetwork, backupLive, masterPlaylist } from '../lib/fake-twitch.mjs';

const LIMIT = 300, SECOND = 80;
const adBreak = (i) => playlist({ seq: 1000 + i, segs: [...repeat('live', 2), ...repeat('ad', 6)], ranges: [adRange({ startMs: T0 + i * 2000 })] });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// A fetch that behaves like the browser's: it stays open until it is answered or cancelled.
function trackedFetch(answer, state) {
    return (url, options) => new Promise((resolve, reject) => {
        state.open++; state.most = Math.max(state.most, state.open);
        let over = false;
        const end = (fn, value) => { if (!over) { over = true; state.open--; fn(value); } };
        options?.signal?.addEventListener('abort', () => { state.cancelled++; end(reject, new Error('aborted')); });
        const result = answer(String(url));
        if (result) Promise.resolve(result).then((value) => end(resolve, value), (err) => end(reject, err));
    });
}
function rig(never) {
    const w = createWorkerScope(); w.ctx.AbortController = AbortController;
    w.set('TwitchAnswerLimitMs', LIMIT); w.set('SecondBackupAfterMs', SECOND);
    const net = installFakeNetwork(w, () => backupLive());
    const state = { open: 0, most: 0, cancelled: 0 };
    let n = 0;
    const realFetch = trackedFetch((url) => never(++n) ? null : net.realFetch(url), state);
    const { url } = registerStream(w);
    return { state, poll: (i) => w.get('processM3U8')(url, adBreak(i), realFetch) };
}

test('cancel: when Twitch answers nothing, no request stays open, however often it is tried', async () => {
    const r = rig(() => true);
    for (let i = 0; i < 4; i++) { await r.poll(i); await wait(5); assert.equal(r.state.open, 0, 'after check ' + (i + 1)); }
    assert.ok(r.state.most <= 2);
});

test('cancel: the slow backup is cancelled as soon as the second one is used', async () => {
    const r = rig((n) => n === 1);
    assert.match(await r.poll(0), /backup-video\.example/);
    await wait(5);
    assert.equal(r.state.open, 0);
});

test('cancel: nothing is cancelled early when Twitch answers', async () => {
    const r = rig(() => false);
    for (let i = 0; i < 4; i++) assert.match(await r.poll(i), /backup-video\.example/);
    assert.equal(r.state.open, 0);
});

test('cancel: the check of the old session after a player reload is cancelled too', async () => {
    const w = createWorkerScope(); w.set('TwitchAnswerLimitMs', LIMIT);
    Object.assign(w.ctx, { Blob, atob, Uint8Array, Request, Headers, AbortController });
    w.ctx.URL = class extends URL { static createObjectURL() { return 'blob:x'; } };
    const state = { open: 0, most: 0, cancelled: 0 };
    w.ctx.fetch = trackedFetch((u) => u.includes('/channel/hls/') ? new Response(masterPlaylist('https://v.example/a.m3u8', 'b1')) : null, state);
    w.run('hookWorkerFetch();');
    for (let i = 0; i < 2; i++) await (await w.ctx.fetch('https://usher.ttvnw.net/api/channel/hls/testchan.m3u8?token=x')).text();
    await wait(5);
    assert.equal(state.open, 0);
});
