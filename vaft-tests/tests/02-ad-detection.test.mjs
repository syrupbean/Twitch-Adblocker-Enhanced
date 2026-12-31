import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat, adRange, liveRange, sessionRange, T0 } from '../lib/playlists.mjs';

const w = createWorkerScope();
const hasAdTags = w.get('hasAdTags');

test('a clean live playlist has no ad tags', () => {
    assert.equal(hasAdTags(playlist({ segs: repeat('live', 8) })), false);
});

test('Twitch bookkeeping markers are NOT mistaken for ads (false-positive guard)', () => {
    const range = (cls, extra = '') => `#EXT-X-DATERANGE:ID="x",CLASS="${cls}",START-DATE="${new Date(T0).toISOString()}"${extra}`;
    for (const cls of ['twitch-session', 'twitch-stream-source', 'twitch-ad-quartile', 'twitch-assignment']) {
        assert.equal(hasAdTags(playlist({ segs: repeat('live', 4), ranges: [range(cls)] })), false, cls + ' must not count as an ad');
    }
    assert.equal(hasAdTags(playlist({ segs: repeat('live', 4), ranges: [sessionRange(), liveRange()] })), false);
});

test('every known ad marker style is detected', () => {
    const base = (range) => playlist({ segs: repeat('live', 2), ranges: [range] });
    const cases = {
        'stitched-ad daterange': adRange(),
        // These two signifiers are written as 'EXT-X-DATERANGE:CLASS="..."', so they only match with CLASS first.
        'twitch-maf-ad daterange (CLASS first)': `#EXT-X-DATERANGE:CLASS="twitch-maf-ad",ID="m",START-DATE="${new Date(T0).toISOString()}"`,
        'twitch-trigger daterange (CLASS first)': `#EXT-X-DATERANGE:CLASS="twitch-trigger",ID="t",START-DATE="${new Date(T0).toISOString()}"`,
        'SCTE-35 cue-out': '#EXT-X-CUE-OUT:DURATION=30',
        'future twitch-stitched-* class': `#EXT-X-DATERANGE:ID="s",CLASS="twitch-stitched-pod",START-DATE="${new Date(T0).toISOString()}"`,
    };
    for (const [label, range] of Object.entries(cases)) assert.equal(hasAdTags(base(range)), true, label);
});

// DO NOT "fix" the maf-ad / trigger signifiers to match in any attribute order. An earlier version of this file called
// that a gap; it is not. ryanbr/TwitchAdSolutions (v68.5.44 notes) measured 4,664 real playlists: Twitch always writes
// ID first, twitch-trigger is on every playlist, and twitch-maf-ad is on many ad-free ones. Matching them would make
// the script treat every stream as a permanent ad break.
test('twitch-maf-ad / twitch-trigger, written the way Twitch writes them (ID first), are NOT treated as ads', () => {
    for (const cls of ['twitch-maf-ad', 'twitch-trigger']) {
        const line = `#EXT-X-DATERANGE:ID="x",CLASS="${cls}",START-DATE="${new Date(T0).toISOString()}"`;
        assert.equal(hasAdTags(playlist({ segs: repeat('live', 8), ranges: [line] })), false, cls);
    }
});

test('getMatchedAdSignifiers reports which markers matched', () => {
    const matched = w.get('getMatchedAdSignifiers')(playlist({ segs: ['live'], ranges: [adRange()] }));
    assert.ok(matched.includes('stitched-ad') && matched.includes('twitch-stitched'));
});

test('getHeldAdSegmentUrls returns exactly the non-live segment URLs, in order', () => {
    const text = playlist({ segs: ['live', 'ad', 'ad', 'live', 'ad'] });
    assert.deepEqual(Array.from(w.get('getHeldAdSegmentUrls')(text)), [
        'https://ads.example/seg/1001.ts', 'https://ads.example/seg/1002.ts', 'https://ads.example/seg/1004.ts']);
    assert.deepEqual(Array.from(w.get('getHeldAdSegmentUrls')(playlist({ segs: repeat('live', 5) }))), []);
});

test('getLiveResumeMs: the first "live" source marker after the last ad', () => {
    const f = w.get('getLiveResumeMs');
    const ad = adRange({ id: 1, startMs: T0 }), live = liveRange({ id: 1, startMs: T0 + 15000 });
    assert.equal(f(playlist({ segs: ['live'], ranges: [ad, live] })), T0 + 15000);
    assert.equal(f(playlist({ segs: ['live'], ranges: [live] })), 0, 'no ad in the window -> nothing to resume from');
    assert.equal(f(playlist({ segs: ['live'], ranges: [ad] })), 0, 'ad with no return to live yet');
    assert.equal(f(playlist({ segs: ['live'], ranges: [ad, live, adRange({ id: 2, startMs: T0 + 30000 })] })), 0, 'a later ad supersedes the earlier return to live');
    assert.equal(f(undefined), 0);
});

test('getLiveMarkerAdOver: needs the live marker AND enough trailing live segments', () => {
    const f = w.get('getLiveMarkerAdOver');
    const ranges = [adRange({ startMs: T0 }), liveRange({ startMs: T0 + 15000 })];
    const over = (n) => f(playlist({ segs: [...repeat('ad', 4), ...repeat('live', n)], ranges }), 4);
    assert.equal(over(4).over, true);
    assert.equal(over(6).over, true);
    assert.equal(over(3).over, false);
    assert.equal(over(3).trailingLive, 3);
    const noMarker = f(playlist({ segs: [...repeat('ad', 4), ...repeat('live', 6)], ranges: [adRange({ startMs: T0 })] }), 4);
    assert.equal(noMarker.over, false, 'trailing live segments alone do not prove the ad is over');
});

test('parseAttributes reads quoted and bare attributes', () => {
    const a = w.get('parseAttributes')('#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=1280x720,CODECS="avc1.64002A,mp4a.40.2",FRAME-RATE=60.000');
    assert.equal(a['RESOLUTION'], '1280x720');
    assert.equal(a['CODECS'], 'avc1.64002A,mp4a.40.2');
    assert.equal(a['FRAME-RATE'], 60, 'numeric values are converted to numbers (the script compares frame rates with ==)');
    assert.equal(a['BANDWIDTH'], 3000000);
});
