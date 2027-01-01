// 68.25.6: a request that Twitch never answers must not keep the player waiting. The limit is shortened here for speed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat, adRange, T0 } from '../lib/playlists.mjs';
import { registerStream, installFakeNetwork, backupLive, masterPlaylist } from '../lib/fake-twitch.mjs';

const LIMIT = 100, STUCK = 3000;
const never = () => new Promise(() => {});
const later = (ms, fn) => new Promise((resolve) => setTimeout(() => resolve(fn()), ms));
const orStuck = (promise) => Promise.race([promise, later(STUCK, () => 'STUCK')]);
const adBreak = (i) => playlist({ seq: 1000 + i, segs: [...repeat('live', 2), ...repeat('ad', 6)], ranges: [adRange({ startMs: T0 + i * 2000 })] });

// delay(kind, count) -> 0 = answer at once, a number = answer after that many ms, Infinity = never answer
function rig(delay, { tokens = true } = {}) {
    const w = createWorkerScope();
    w.set('TwitchAnswerLimitMs', LIMIT);
    if (!tokens) w.ctx.postMessage = () => {};
    const net = tokens ? installFakeNetwork(w, () => backupLive()) : { realFetch: never };
    const count = { usher: 0, media: 0 };
    const realFetch = (url) => {
        const kind = String(url).includes('usher') ? 'usher' : 'media';
        const wait = delay(kind, ++count[kind]);
        return wait === Infinity ? never() : wait ? later(wait, () => net.realFetch(url)) : net.realFetch(url);
    };
    const { url } = registerStream(w);
    return { w, poll: (i = 0) => orStuck(w.get('processM3U8')(url, adBreak(i), realFetch)) };
}
const isCleanBackup = (out) => /backup-video\.example/.test(out) && !/#EXTINF:[^\n]*(?<!,live)\n/.test(out);

test('unanswered: one backup session or stream never answers -> the next backup is used', async () => {
    for (const kind of ['usher', 'media']) {
        const r = rig((k, n) => k === kind && n === 1 ? Infinity : 0);
        assert.ok(isCleanBackup(await r.poll()), kind);
    }
});

test('unanswered: the backup being watched stops answering -> another one takes over', async () => {
    const r = rig((k, n) => k === 'media' && n === 3 ? Infinity : 0);
    for (let i = 0; i < 4; i++) assert.ok(isCleanBackup(await r.poll(i)), 'poll ' + (i + 1));
});

test('unanswered: Twitch answers nothing -> gives up soon, and every ad segment is blanked', async () => {
    for (const tokens of [true, false]) {
        const r = rig(() => Infinity, { tokens });
        const started = Date.now();
        const out = await r.poll();
        assert.notEqual(out, 'STUCK');
        assert.ok(Date.now() - started < LIMIT * 4, 'took ' + (Date.now() - started) + 'ms');
        const ads = adBreak(0).split('\n').filter((l, i, all) => /^#EXTINF/.test(all[i - 1] || '') && !all[i - 1].includes(',live'));
        assert.ok(ads.length > 0);
        assert.deepEqual(ads.filter((u) => out.includes(u) && !r.w.get('AdSegmentCache').has(u)), []);
    }
});

test('unanswered: Twitch recovers -> the next check has a clean backup again', async () => {
    const r = rig((k, n) => k === 'usher' && n <= 2 ? Infinity : 0);
    await r.poll(0);
    assert.ok(isCleanBackup(await r.poll(1)));
});

test('unanswered: a slow answer within the limit is still used', async () => {
    const r = rig(() => LIMIT * 0.6);
    assert.ok(isCleanBackup(await r.poll()));
    assert.ok(!r.w.logs.some((l) => l.includes('no answer from Twitch')));
});

test('unanswered: a player reload gets a fresh session when the old address never answers or never finishes', async () => {
    for (const old of [never, async () => ({ status: 200, text: never })]) {
        const w = createWorkerScope();
        w.set('TwitchAnswerLimitMs', LIMIT);
        Object.assign(w.ctx, { Blob, atob, Uint8Array, Request, Headers });
        w.ctx.URL = class extends URL { static createObjectURL() { return 'blob:x'; } };
        let n = 0;
        w.ctx.fetch = (u) => String(u).includes('/channel/hls/') ? Promise.resolve(new Response(masterPlaylist('https://v.example/s' + (++n) + '.m3u8', 'b1'))) : old();
        w.run('hookWorkerFetch();');
        const open = async () => (await w.ctx.fetch('https://usher.ttvnw.net/api/channel/hls/testchan.m3u8?token=x')).text();
        assert.match(await open(), /s1\.m3u8/);
        assert.match(await orStuck(open()), /s2\.m3u8/);
    }
});
