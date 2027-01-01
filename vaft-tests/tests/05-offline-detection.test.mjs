// End-to-end through the real processM3U8: end-of-stream detection (68.19.11+ design: a confirmed ending makes
// processM3U8 return null, which the fetch hook turns into a real HTTP 404, and the main thread is told 'StreamEnded').
import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat, adRange, T0 } from '../lib/playlists.mjs';
import { registerStream, installFakeNetwork, backupLive } from '../lib/fake-twitch.mjs';

function setup() {
    const w = createWorkerScope();
    const { si, url } = registerStream(w);
    const net = installFakeNetwork(w, () => backupLive());
    w.run('globalThis.__t = 1000000; Date.now = () => globalThis.__t;');
    const at = (ms) => w.run('globalThis.__t = ' + ms);
    const poll = (text) => w.get('processM3U8')(url, text, net.realFetch);
    const ended = () => w.posted.filter(p => p.key === 'StreamEnded');
    return { w, si, url, net, at, poll, ended };
}
const live = (seq = 1000) => playlist({ seq, segs: repeat('live', 8) });
const adBreak = (seq = 1000) => playlist({ seq, segs: [...repeat('live', 2), ...repeat('ad', 6)], ranges: [adRange({ startMs: T0 })] });

test('a normal live playlist passes through unchanged and never reports an ending', async () => {
    const { poll, ended } = setup();
    const p = live();
    assert.equal(await poll(p), p);
    assert.equal(ended().length, 0);
});

test('ENDLIST ends the stream on the FIRST poll whatever the segment count: null (-> real 404) + one StreamEnded', async () => {
    for (const n of [0, 1, 2, 3, 8, 12]) {
        const { poll, ended } = setup();
        assert.equal(await poll(playlist({ segs: repeat('live', n), endlist: true })), null, n + ' segments + ENDLIST');
        assert.equal(ended().length, 1);
        assert.equal(ended()[0].kind, 'endlist');
    }
});

test('a confirmed ending is announced once, not once per poll', async () => {
    const { poll, ended } = setup();
    const e = playlist({ segs: repeat('live', 8), endlist: true });
    await poll(e); await poll(e); await poll(e);
    assert.equal(ended().length, 1);
});

test('an ending clears ad state and the cached backups', async () => {
    const { si, poll } = setup();
    await poll(adBreak());
    assert.equal(si.IsShowingAd, true, 'precondition');
    assert.equal(await poll(playlist({ seq: 1010, segs: repeat('live', 4), endlist: true })), null);
    assert.equal(si.IsShowingAd, false);
    assert.equal(si.IsStrippingAdSegments, false);
    assert.equal(si.ActiveBackupPlayerType, null);
});

test('an empty body needs TWO polls in a row; the first is handed back untouched', async () => {
    const { poll, ended } = setup();
    assert.equal(await poll(''), '');
    assert.equal(ended().length, 0);
    assert.equal(await poll(''), null);
    assert.equal(ended().length, 1);
    assert.equal(ended()[0].kind, 'empty-playlist');
});

test('a short but REAL playlist (segments present) is never mistaken for an error body', async () => {
    const { poll, ended } = setup();
    const tiny = '#EXTM3U\n#EXTINF:2.000,live\nhttps://v.example/1.ts\n';
    assert.ok(tiny.length < 80);
    for (let i = 0; i < 4; i++) assert.equal(await poll(tiny), tiny);
    assert.equal(ended().length, 0);
});

test('non-consecutive empty bodies never add up to an ending', async () => {
    const { si, poll, ended } = setup();
    await poll(''); assert.equal(await poll(live()), live()); await poll('');
    assert.equal(await poll(live(1010)), live(1010));
    assert.equal(ended().length, 0);
    assert.equal(si.ConsecutiveOfflinePolls, 0);
});

test('a live playlist after an ending clears the flag, so a later ending is announced again', async () => {
    const { poll, ended } = setup();
    assert.equal(await poll(playlist({ segs: repeat('live', 8), endlist: true })), null);
    assert.equal(await poll(live(2000)), live(2000));
    assert.equal(await poll(playlist({ seq: 3000, segs: repeat('live', 8), endlist: true })), null);
    assert.equal(ended().length, 2);
});

test('REGRESSION (68.19.13): ONE empty body in the middle of an ad break must not end the break or reload the player', async () => {
    // 68.19.12 let the empty body fall through into the ad logic: "backup has no live segments", break ended, ReloadPlayer.
    const { w, si, poll } = setup();
    await poll(adBreak());
    assert.equal(si.IsShowingAd, true, 'precondition: a real break is in progress');
    w.posted.length = 0;
    assert.equal(await poll(''), '', 'handed back untouched');
    assert.equal(si.IsShowingAd, true);
    assert.equal(si.ActiveBackupPlayerType !== null, true);
    assert.equal(w.posted.filter(p => p.key === 'ReloadPlayer').length, 0);
    assert.equal(w.posted.filter(p => p.key === 'UpdateAdBlockBanner' && p.hasAds === false).length, 0);
});

test('the break still ends normally afterwards (the guard did not freeze the ad state)', async () => {
    const { si, poll } = setup();
    await poll(adBreak()); await poll('');
    const states = [];
    for (let i = 1; i <= 4; i++) { await poll(live(1010 + i)); states.push(si.IsShowingAd); }
    assert.equal(states[states.length - 1], false);
});

test('stalled live edge: reported once after 20s without advancing, re-armed when it moves again', async () => {
    const { at, poll, ended } = setup();
    const p = live(1000);
    at(1000000); await poll(p);
    at(1015000); await poll(p); assert.equal(ended().length, 0, 'only 15s');
    at(1021000); await poll(p); assert.equal(ended().length, 1);
    assert.equal(ended()[0].kind, 'stalled');
    at(1030000); await poll(p); assert.equal(ended().length, 1, 'reported once per stall');
    at(1031000); await poll(live(1002));
    at(1060000); await poll(live(1002)); assert.equal(ended().length, 2, 'a new stall is reported again');
});

// In 14 recorded ad breaks (ryanbr's project) the live edge never stood still for more than 10s during an ad.
test('REGRESSION (68.25.4): a streamer dropping during an ad break is noticed, but only after 30s', async () => {
    const { at, poll, ended } = setup();
    at(1000000); await poll(adBreak());
    at(1025000); await poll(adBreak()); assert.equal(ended().length, 0, '25s: could still be a slow ad');
    at(1031000); await poll(adBreak()); assert.equal(ended().length, 1);
    assert.equal(ended()[0].kind, 'stalled');
});

test('an ad break whose playlist keeps moving is never reported as stalled', async () => {
    const { at, poll, ended } = setup();
    for (let i = 0; i < 40; i++) { at(1000000 + i * 2000); await poll(adBreak(1000 + i)); }
    assert.equal(ended().length, 0);
});

// Field report 2027-01-01: after a stream ended, the script reloaded the player, Twitch opened the new session with a
// preroll, and the script probed site-PS4 and stripped ads on a stream that was over instead of showing the offline page.
function endThenNewSession({ firstId, secondId, gapMs = 4000, newText }) {
    const w = createWorkerScope();
    w.run('globalThis.__t = 1000000; Date.now = () => globalThis.__t;');
    const net = installFakeNetwork(w, () => backupLive());
    const run = (url, text) => w.get('processM3U8')(url, text, net.realFetch);
    const one = registerStream(w, 'testchan', { broadcastId: firstId });
    return (async () => {
        assert.equal(await run(one.url, playlist({ seq: 1000, segs: repeat('live', 8), endlist: true })), null, 'precondition: the stream ended');
        w.run('globalThis.__t += ' + gapMs);
        const two = registerStream(w, 'testchan', { broadcastId: secondId, session: '?s=2' });
        w.posted.length = 0; net.requests.length = 0;
        const out = await run(two.url, newText);
        return { w, out, two, requests: net.requests, ended: w.posted.filter(p => p.key === 'StreamEnded') };
    })();
}
const preroll = (seq = 990) => playlist({ seq, segs: repeat('ad', 8), ranges: [adRange({ startMs: T0 })] });

test('REGRESSION (68.25.4): an ad on a stream that just ended gets a 404, not a backup search', async () => {
    const r = await endThenNewSession({ firstId: 'b1', secondId: 'b1', newText: preroll() });
    assert.equal(r.out, null);
    assert.equal(r.requests.length, 0, 'no backup (site-PS4 or other) may be requested');
    assert.equal(r.two.si.IsShowingAd, false);
    assert.equal(r.ended.length, 1);
    assert.equal(r.ended[0].kind, 'ended-stream-ad');
});

test('the streamer starting a NEW broadcast right away gets normal ad blocking', async () => {
    const r = await endThenNewSession({ firstId: 'b1', secondId: 'b2', newText: preroll() });
    assert.notEqual(r.out, null);
    assert.ok(r.requests.length > 0, 'backups are searched as usual');
    assert.equal(r.two.si.IsShowingAd, true);
    assert.equal(r.ended.length, 0);
});

test('live video newer than the ending proves the stream is back, even under the same broadcast ID', async () => {
    const back = playlist({ seq: 1050, segs: [...repeat('live', 4), ...repeat('ad', 4)], ranges: [adRange({ startMs: T0 })] });
    const r = await endThenNewSession({ firstId: 'b1', secondId: 'b1', newText: back });
    assert.notEqual(r.out, null);
    assert.equal(r.two.si.IsShowingAd, true);
});

test('the ending is forgotten: after 3 minutes with an ID, after 1 minute without one', async () => {
    assert.equal((await endThenNewSession({ firstId: 'b1', secondId: 'b1', gapMs: 170000, newText: preroll() })).out, null);
    assert.notEqual((await endThenNewSession({ firstId: 'b1', secondId: 'b1', gapMs: 181000, newText: preroll() })).out, null);
    assert.equal((await endThenNewSession({ gapMs: 50000, newText: preroll() })).out, null);
    assert.notEqual((await endThenNewSession({ gapMs: 61000, newText: preroll() })).out, null);
});

test('only a real ENDLIST marks a broadcast as ended: empty bodies and other channels do not', async () => {
    const w = createWorkerScope(); const net = installFakeNetwork(w, () => backupLive());
    const a = registerStream(w, 'testchan', { broadcastId: 'b1' });
    await w.get('processM3U8')(a.url, '', net.realFetch); assert.equal(await w.get('processM3U8')(a.url, '', net.realFetch), null);
    const b = registerStream(w, 'testchan', { broadcastId: 'b1', session: '?s=2' });
    assert.notEqual(await w.get('processM3U8')(b.url, preroll(), net.realFetch), null);
    await w.get('processM3U8')(b.url, playlist({ seq: 1000, segs: repeat('live', 8), endlist: true }), net.realFetch);
    const other = registerStream(w, 'otherchan', { broadcastId: 'b9' });
    assert.notEqual(await w.get('processM3U8')(other.url, preroll(), net.realFetch), null);
});

test('the ending reaches a replaced worker: the report carries what the next worker needs', async () => {
    const w = createWorkerScope(); const net = installFakeNetwork(w, () => backupLive());
    const a = registerStream(w, 'testchan', { broadcastId: 'b1' });
    await w.get('processM3U8')(a.url, playlist({ seq: 1000, segs: repeat('live', 8), endlist: true }), net.realFetch);
    const info = w.posted.find(p => p.key === 'StreamEnded').ended;
    assert.equal(info.channel, 'testchan'); assert.equal(info.broadcastId, 'b1');
    const w2 = createWorkerScope(); const net2 = installFakeNetwork(w2, () => backupLive());
    w2.run('EndedStreams = ' + JSON.stringify({ testchan: info }) + ';');
    const b = registerStream(w2, 'testchan', { broadcastId: 'b1' });
    assert.equal(await w2.get('processM3U8')(b.url, preroll(), net2.realFetch), null);
});

test('the broadcast ID is read from both master playlist formats', () => {
    const f = createWorkerScope().get('getBroadcastIdFromM3u8');
    assert.equal(f('#EXTM3U\n#EXT-X-SESSION-DATA:DATA-ID="BROADCAST-ID",VALUE="322511834073"\n'), '322511834073');
    assert.equal(f('#EXTM3U\n#EXT-X-TWITCH-INFO:NODE="x",BROADCAST-ID="319322750566",STREAM-TIME="7558.3"\n'), '319322750566');
    assert.equal(f('#EXTM3U\n'), ''); assert.equal(f(null), '');
});
