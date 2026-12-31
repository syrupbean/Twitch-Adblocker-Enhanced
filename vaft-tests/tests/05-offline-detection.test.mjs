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

test('a stalled edge is not reported while an ad break is being handled (numbering is rewritten then)', async () => {
    const { at, poll, ended } = setup();
    at(1000000); await poll(adBreak());
    at(1030000); await poll(adBreak());
    assert.equal(ended().length, 0);
});
