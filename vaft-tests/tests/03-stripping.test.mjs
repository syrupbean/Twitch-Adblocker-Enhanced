import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat, adRange, T0, urlsOf } from '../lib/playlists.mjs';

function setup() {
    const w = createWorkerScope();
    const si = w.get('createStreamInfo')('testchan', '', '');
    const cache = w.get('AdSegmentCache');
    const strip = (text, all = false) => w.get('stripAdSegments')(text, all, si);
    return { w, si, cache, strip };
}
const isLiveLine = (l) => l.includes(',live');

test('a clean playlist comes back byte-for-byte unchanged and nothing is flagged', () => {
    const { si, cache, strip } = setup();
    const clean = playlist({ segs: repeat('live', 8), prefetch: ['https://video.example/seg/1008.ts'] });
    assert.equal(strip(clean), clean);
    assert.equal(si.IsStrippingAdSegments, false);
    assert.equal(si.NumStrippedAdSegments, 0);
    assert.equal(cache.size, 0);
});

test('ad segments are queued for blanking; live segments are never touched', () => {
    const { si, cache, strip } = setup();
    const text = playlist({ segs: [...repeat('live', 2), ...repeat('ad', 6)], ranges: [adRange()] });
    strip(text);
    const ads = urlsOf(text, l => !isLiveLine(l)), live = urlsOf(text, isLiveLine);
    assert.equal(ads.length, 6);
    for (const u of ads) assert.ok(cache.has(u), 'ad segment should be in the blank-out cache: ' + u);
    for (const u of live) assert.ok(!cache.has(u), 'live segment must never be cached as an ad: ' + u);
    assert.equal(si.NumStrippedAdSegments, 6);
    assert.equal(si.IsStrippingAdSegments, true);
});

test('ad tracking URLs are rewritten so the overlay cannot phone home', () => {
    const { strip } = setup();
    const out = strip(playlist({ segs: ['live', 'ad'], ranges: [adRange()] }));
    assert.ok(out.includes('X-TV-TWITCH-AD-URL="https://twitch.tv"'));
    assert.ok(!out.includes('ads.example/track'));
});

test('low-latency prefetch hints are removed during an ad break but kept otherwise', () => {
    const { strip } = setup();
    const hint = ['https://video.example/seg/1008.ts'];
    assert.ok(!strip(playlist({ segs: [...repeat('live', 2), ...repeat('ad', 4)], ranges: [adRange()], prefetch: hint })).includes('#EXT-X-TWITCH-PREFETCH:'));
    assert.ok(setup().strip(playlist({ segs: repeat('live', 6), prefetch: hint })).includes('#EXT-X-TWITCH-PREFETCH:'));
});

test('segments inside an SCTE-35 CUE-OUT .. CUE-IN window are stripped even when titled live', () => {
    const { cache, strip } = setup();
    strip(['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:6', '#EXT-X-MEDIA-SEQUENCE:1',
        '#EXTINF:2.000,live', 'https://v.example/1.ts',
        '#EXT-X-CUE-OUT:DURATION=10',
        '#EXTINF:2.000,live', 'https://v.example/2.ts',
        '#EXT-X-CUE-IN',
        '#EXTINF:2.000,live', 'https://v.example/3.ts', ''].join('\n'));
    assert.deepEqual([...cache.keys()], ['https://v.example/2.ts']);
});

test('segments on known ad URL paths are flagged even when titled live', () => {
    const { si, cache, strip } = setup();
    strip(playlist({ segs: ['live', { type: 'live', url: 'https://v.example/adsquared/9.ts' }, 'live'] }));
    assert.ok(cache.has('https://v.example/adsquared/9.ts'));
    assert.equal(si.IsStrippingAdSegments, true);
});

test('stripAllSegments (and the allSegmentsAreAdSegments debug switch) blank everything', () => {
    const { cache, strip } = setup();
    const text = playlist({ segs: repeat('live', 4) });
    strip(text, true);
    assert.equal(cache.size, 4);
    const b = setup(); b.w.set('AllSegmentsAreAdSegments', true); b.strip(text);
    assert.equal(b.cache.size, 4);
});

// ---- all-segments-stripped recovery (what keeps the picture from going black) ----------------------------
function breakWithRecovery() {
    const s = setup();
    s.strip(playlist({ seq: 1000, segs: [...repeat('live', 2), ...repeat('ad', 4)], ranges: [adRange()] })); // fills RecoverySegments
    const allAds = playlist({ seq: 1010, segs: repeat('ad', 6), ranges: [adRange()] });
    return { ...s, allAds };
}
const RECOVERY = ['https://video.example/seg/1000.ts', 'https://video.example/seg/1001.ts'];

test('recent live segments are replayed when every segment of a poll is an ad', () => {
    const { si, strip, allAds } = breakWithRecovery();
    assert.equal(si.RecoverySegments.length, 2);
    const out = strip(allAds);
    for (const u of RECOVERY) assert.ok(out.includes(u), 'should replay ' + u);
    assert.ok(out.includes('#EXT-X-MEDIA-SEQUENCE:1000'), 'sequence must be set so the player accepts the replayed segments');
    assert.equal(si.ConsecutiveAllStrippedPolls, 1);
});

test('REGRESSION (field log v110, Error #2000): stale recovery segments are never replayed', () => {
    const { w, si, strip, allAds } = breakWithRecovery();
    si.RecoverySegmentsAt = Date.now() - w.get('RecoverySegmentsMaxAgeMs') - 5000;
    const out = strip(allAds);
    for (const u of RECOVERY) assert.ok(!out.includes(u), 'stale segment replayed: ' + u);
    assert.equal(si.RecoverySegments.length, 0);
});

test('REGRESSION (v120): when every backup carries ads, recovery segments are not looped', () => {
    const { si, strip, allAds } = breakWithRecovery();
    si.AllBackupsAdLaden = true;
    const out = strip(allAds);
    for (const u of RECOVERY) assert.ok(!out.includes(u));
});

test('a fresh clean-playlist snapshot is preferred over the per-segment recovery cache', () => {
    const { si, strip, allAds } = breakWithRecovery();
    const snapshot = playlist({ seq: 990, segs: repeat('live', 8) });
    si.LastCleanNativeM3U8 = snapshot; si.LastCleanNativePlaylistAt = Date.now();
    assert.equal(strip(allAds), snapshot);
});

test('an ad-laden snapshot is never reused', () => {
    const { si, strip, allAds } = breakWithRecovery();
    si.LastCleanNativeM3U8 = playlist({ seq: 990, segs: [...repeat('live', 4), 'ad'], ranges: [adRange()] });
    si.LastCleanNativePlaylistAt = Date.now();
    assert.notEqual(strip(allAds), si.LastCleanNativeM3U8);
});

test('the ad-segment cache stays bounded (evicts the oldest 200 above 1000 entries)', () => {
    const { w, si, cache, strip } = setup();
    const now = Date.now();
    for (let i = 0; i < 1100; i++) cache.set('https://old.example/' + i + '.ts', now);
    si.LastAdCachePruneAt = 0;
    strip(playlist({ segs: repeat('live', 4) }));
    assert.equal(cache.size, 900);
    assert.ok(!cache.has('https://old.example/0.ts') && cache.has('https://old.example/1099.ts'), 'oldest entries go first');
});
