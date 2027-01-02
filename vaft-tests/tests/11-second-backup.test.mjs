// 68.25.7: a slow backup gets company from a second one; the first clean answer is used. Times are shortened for speed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat, adRange, T0 } from '../lib/playlists.mjs';
import { registerStream, installFakeNetwork, backupLive } from '../lib/fake-twitch.mjs';

const LIMIT = 800, SECOND = 200, FAST = 5;
const adBreak = (i) => playlist({ seq: 1000 + i, segs: [...repeat('live', 2), ...repeat('ad', 6)], ranges: [adRange({ startMs: T0 + i * 2000 })] });
const onlyAds = () => playlist({ seq: 5000, segs: repeat('ad', 8), ranges: [adRange()] });
const later = (ms, fn) => new Promise((resolve) => setTimeout(() => resolve(fn()), ms));

// delay(isFirst, kind, count) in ms, Infinity = never; hasAds(isFirst, type). "first" is the backup that is asked first.
function rig({ delay = () => FAST, hasAds = () => false, second = SECOND } = {}) {
    const w = createWorkerScope();
    w.set('TwitchAnswerLimitMs', LIMIT); w.set('SecondBackupAfterMs', second);
    let first = null; const count = {};
    const nameOf = (type, platform) => type + '/' + platform;
    const net = installFakeNetwork(w, (type, platform) => hasAds(nameOf(type, platform) === first, type) ? onlyAds() : backupLive());
    const realFetch = (url) => {
        const answer = net.realFetch(url), asked = net.requests[net.requests.length - 1], name = nameOf(asked.playerType, asked.platform);
        first ??= name;
        const n = count[asked.kind + name] = (count[asked.kind + name] || 0) + 1;
        const ms = delay(name === first, asked.kind, n);
        return ms === Infinity ? new Promise(() => {}) : later(ms, () => answer);
    };
    const { si, url } = registerStream(w);
    const poll = async (i = 0) => { const at = Date.now(); const out = await w.get('processM3U8')(url, adBreak(i), realFetch); return { out, ms: Date.now() - at, used: si.ActiveBackupPlayerType }; };
    return { w, net, poll, si, asked: () => net.requests.map((r) => r.kind + ' ' + nameOf(r.playerType, r.platform)) };
}
const isClean = (out) => /backup-video\.example/.test(out);
const isLowQuality = (type) => /^(autoplay|picture-by-picture)/.test(type);

test('second backup: the first never answers, or is very slow -> a full-quality one is used well before the limit', async () => {
    for (const slow of [Infinity, LIMIT * 0.75]) {
        const r = rig({ delay: (isFirst) => isFirst ? slow : FAST });
        const { out, ms, used } = await r.poll();
        assert.ok(isClean(out));
        assert.ok(ms < LIMIT * 0.7, 'took ' + ms + 'ms');
        assert.equal(isLowQuality(used), false, used);
    }
});

test('second backup: when Twitch answers in time, exactly the same requests are made as without it', async () => {
    for (const hasAds of [() => false, () => true, (isFirst) => isFirst]) {
        const on = rig({ hasAds }), off = rig({ hasAds, second: 0 });
        for (let i = 0; i < 2; i++) { await on.poll(i); await off.poll(i); }
        assert.deepEqual(on.asked(), off.asked());
    }
});

test('second backup: a slow full-quality backup is not given up for a 360p one', async () => {
    const r = rig({ delay: (isFirst, kind) => isFirst && kind === 'usher' ? LIMIT * 0.75 : FAST, hasAds: (isFirst, type) => !isFirst && !isLowQuality(type) });
    const { out, used } = await r.poll();
    assert.ok(isClean(out));
    assert.equal(isLowQuality(used), false, used);
});

test('second backup: the backup that is already playing keeps playing through a short slowdown', async () => {
    const r = rig({ delay: (isFirst, kind, n) => kind === 'backup-media' && n === 2 ? LIMIT * 0.7 : FAST });
    const before = await r.poll(0);
    const requests = r.net.requests.length;
    const during = await r.poll(1);
    assert.equal(during.used, before.used);
    assert.equal(r.net.requests.length, requests + 1);
});

test('second backup: at most two are asked at the same time', async () => {
    const asked = [];
    const r = rig({ delay: (isFirst, kind) => { if (kind === 'usher') asked.push(Date.now()); return Infinity; } });
    await r.poll();
    // none of them answers, so each one is being asked for exactly LIMIT ms (10 ms for timer rounding)
    const atOnce = asked.map((at) => asked.filter((other) => other <= at && at < other + LIMIT - 10).length);
    assert.equal(Math.max(...atOnce), 2, 'asked after (ms): ' + asked.map((at) => at - asked[0]).join(', '));
    assert.ok(asked[1] - asked[0] >= SECOND - 10, 'the second one only after the first was slow');
});

test('second backup: an answer that comes too late changes nothing', async () => {
    const r = rig({ delay: (isFirst) => isFirst ? LIMIT * 0.6 : FAST });
    const { used } = await r.poll();
    const requests = r.net.requests.length, logs = r.w.logs.length, failed = r.si.FailedBackupPlayerTypes.size;
    await later(LIMIT * 1.5, () => {});
    assert.equal(r.si.ActiveBackupPlayerType, used);
    assert.deepEqual([r.net.requests.length, r.w.logs.length, r.si.FailedBackupPlayerTypes.size], [requests, logs, failed]);
});

test('second backup: nothing answers -> every ad segment is still blanked', async () => {
    const r = rig({ delay: () => Infinity });
    const { out } = await r.poll();
    const ads = adBreak(0).split('\n').filter((l, i, all) => /^#EXTINF/.test(all[i - 1] || '') && !all[i - 1].includes(',live'));
    assert.ok(ads.length > 0);
    assert.deepEqual(ads.filter((u) => out.includes(u) && !r.w.get('AdSegmentCache').has(u)), []);
});
