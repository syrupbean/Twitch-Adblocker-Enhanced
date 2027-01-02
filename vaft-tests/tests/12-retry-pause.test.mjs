// 68.25.8: when every backup fails with an error, the script pauses between tries instead of asking all of them every 2s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat, adRange, T0 } from '../lib/playlists.mjs';
import { registerStream, installFakeNetwork, backupLive } from '../lib/fake-twitch.mjs';

const adBreak = (i) => playlist({ seq: 1000 + i, segs: [...repeat('live', 2), ...repeat('ad', 6)], ranges: [adRange({ startMs: T0 + i * 2000 })] });
const noAds = (i) => playlist({ seq: 1000 + i, segs: repeat('live', 8) });
const onlyAds = () => playlist({ seq: 5000, segs: repeat('ad', 8), ranges: [adRange()] });

// One poll every 2 seconds. answer(seconds) -> what every backup playlist returns; usher(seconds) -> HTTP status of the session request
function rig(answer, usher = () => 200) {
    const w = createWorkerScope();
    w.run('globalThis.__now = 1e12; Date.now = () => globalThis.__now;');
    let seconds = 0, i = 0;
    const net = installFakeNetwork(w, () => answer(seconds));
    const realFetch = async (url) => { const r = await net.realFetch(url); return String(url).includes('usher') && usher(seconds) !== 200 ? new Response('', { status: usher(seconds) }) : r; };
    const { si, url } = registerStream(w);
    const polls = [];
    const poll = async (text = adBreak) => {
        const before = net.requests.length, sent = text(i++);
        const out = await w.get('processM3U8')(url, sent, realFetch);
        const blanked = w.get('AdSegmentCache'), lines = out.split('\n');
        const played = lines.filter((l, n) => /^#EXTINF/.test(lines[n - 1] || '') && !lines[n - 1].includes(',live') && !blanked.has(l)).length;
        polls.push({ seconds, requests: net.requests.length - before, clean: /backup-video\.example/.test(out), played });
        seconds += 2; w.run('globalThis.__now += 2000');
        return polls[polls.length - 1];
    };
    const run = async (count, text) => { for (let n = 0; n < count; n++) await poll(text); return polls; };
    return { w, si, net, poll, run, polls };
}
const failing = () => ({ status: 500 });

test('retry pause: a minute of failing backups needs far fewer requests, and no ad plays', async () => {
    for (const r of [rig(failing), rig(() => ({ status: 404 })), rig(() => backupLive(), () => 403)]) {
        const polls = await r.run(30);
        const searches = polls.filter((p) => p.requests > 0).map((p) => p.seconds);
        assert.deepEqual(searches.slice(0, 5), [0, 2, 6, 12, 18], 'searched after (s)');
        assert.ok(searches.length <= 12);
        assert.equal(polls.reduce((sum, p) => sum + p.played, 0), 0);
    }
});

test('retry pause: one failed search is retried on the very next check', async () => {
    const r = rig((s) => s < 2 ? { status: 500 } : backupLive());
    await r.run(2);
    assert.deepEqual(r.polls.map((p) => p.clean), [false, true]);
});

test('retry pause: a clean backup is back at most 6 seconds after Twitch recovers', async () => {
    for (let fixedAt = 2; fixedAt <= 30; fixedAt += 2) {
        const r = rig((s) => s < fixedAt ? { status: 500 } : backupLive());
        const polls = await r.run(20);
        const cleanAt = polls.find((p) => p.clean).seconds;
        assert.ok(cleanAt - fixedAt <= 6, 'recovered at ' + fixedAt + 's, clean at ' + cleanAt + 's');
    }
});

test('retry pause: backups that only have ads are still checked every time', async () => {
    const r = rig(onlyAds);
    assert.ok((await r.run(8)).every((p) => p.requests > 0));
});

test('retry pause: a player reload, a working backup or the end of the break ends it', async () => {
    const reload = rig(failing);
    await reload.run(3); await reload.poll();
    assert.equal((await reload.poll()).requests, 0, 'paused');
    reload.si.LastPlayerReload = reload.w.run('Date.now()');
    assert.ok((await reload.poll()).requests > 0, 'after a reload');

    const works = rig((s) => s < 6 ? { status: 500 } : backupLive());
    await works.run(5);
    assert.equal(works.si.FailedBackupSearches, 0, 'after a working backup');

    const next = rig(failing);
    await next.run(5); await next.run(6, noAds);
    assert.equal(next.si.IsShowingAd, false);
    assert.equal(next.si.FailedBackupSearches, 0, 'after the break');
});
