// Whole simulated ad breaks through the real processM3U8 + backup search, against a fake Twitch.
// These are CHARACTERIZATION tests: they pin down what the script does today so an edit cannot silently change it.
// They show behaviour is *unchanged*, not that it is *right*; only real ad breaks can show that.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat, adRange, T0, urlsOf } from '../lib/playlists.mjs';
import { registerStream, installFakeNetwork, backupLive } from '../lib/fake-twitch.mjs';

const adBreak = (seq = 1000) => playlist({ seq, segs: [...repeat('live', 2), ...repeat('ad', 6)], ranges: [adRange({ startMs: T0 })] });
const clean = (seq) => playlist({ seq, segs: repeat('live', 8) });
const adLadenBackup = () => playlist({ seq: 5000, segs: repeat('ad', 8).map((t, i) => ({ type: t, url: `https://ads.example/b/${i}.ts` })), ranges: [adRange({ startMs: T0 })] });
const banner = (w) => w.posted.filter(p => p.key === 'UpdateAdBlockBanner').pop();
const withTimeout = (p) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timed out - the script waited on something the fake network did not answer')), 8000))]);

function setup(backups) {
    const w = createWorkerScope();
    const { si, url } = registerStream(w);
    const net = installFakeNetwork(w, backups);
    return { w, si, url, net, poll: (t) => withTimeout(w.get('processM3U8')(url, t, net.realFetch)) };
}

test('ad break with a clean backup: the player is handed the backup, never an ad', async () => {
    const { w, si, net, poll } = setup(() => backupLive());
    const out = await poll(adBreak());
    assert.equal(w.get('hasAdTags')(out), false, 'returned playlist must carry no ad markers');
    assert.ok(out.includes('backup-video.example'), 'returned playlist should be the backup stream');
    assert.ok(!out.includes('ads.example/seg'), 'no ad segment may reach the player');
    assert.equal(si.IsShowingAd, true);
    assert.ok(si.ActiveBackupPlayerType, 'a backup type should be committed');
    assert.equal(banner(w).hasAds, true);
    assert.ok(net.requests.some(r => r.kind === 'gql'), 'a backup access token should have been requested');
});

test('ad break where EVERY backup also has ads: every ad segment in the answer is queued for blanking', async () => {
    const { w, si, net, poll } = setup(adLadenBackup);
    const out = await poll(adBreak());
    const cache = w.get('AdSegmentCache');
    const notBlanked = urlsOf(out, l => !l.includes(',live')).filter(u => !cache.has(u));
    assert.deepEqual(notBlanked, [], 'an ad segment would reach the player un-blanked');
    assert.equal(si.IsStrippingAdSegments, true);
    assert.equal(si.AllBackupsAdLaden, true);
    assert.equal(banner(w).allBackupsAdLaden, true);
    const types = new Set(net.requests.filter(r => r.kind === 'gql').map(r => r.playerType));
    for (const t of ['site', 'autoplay', 'embed', 'popout']) assert.ok(types.has(t), 'should have probed player type ' + t);
});

test('backup access-token failures do not break the break: ads are still blanked', async () => {
    const { w, poll } = setup(() => ({ status: 500 }));
    const out = await poll(adBreak());
    const cache = w.get('AdSegmentCache');
    assert.deepEqual(urlsOf(out, l => !l.includes(',live')).filter(u => !cache.has(u)), []);
});

test('the break ends after three consecutive clean polls, then the banner clears (current behaviour)', async () => {
    const { w, si, poll } = setup(() => backupLive());
    await poll(adBreak());
    const states = [];
    for (let i = 1; i <= 4; i++) {
        w.posted.length = 0;
        await poll(clean(1010 + i));
        states.push(si.IsShowingAd);
    }
    assert.deepEqual(states, [true, true, false, false]);
    assert.equal(banner(w).hasAds, false);
});

test('a single clean poll mid-break does not end it (ads often resume)', async () => {
    const { si, poll } = setup(() => backupLive());
    await poll(adBreak());
    await poll(clean(1011));
    assert.equal(si.IsShowingAd, true);
    await poll(adBreak(1012));
    assert.equal(si.IsShowingAd, true);
});

test('a playlist for an unregistered stream URL passes through untouched (documented blind spot)', async () => {
    const { w, net } = setup(() => backupLive());
    const text = adBreak();
    assert.equal(await withTimeout(w.get('processM3U8')('https://unknown.example/other.m3u8', text, net.realFetch)), text);
});
