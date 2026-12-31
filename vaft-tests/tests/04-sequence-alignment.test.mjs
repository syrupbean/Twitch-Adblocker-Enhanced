import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat } from '../lib/playlists.mjs';

const w = createWorkerScope();
const offsetOf = (native, backup) => w.get('getBackupSequenceOffset')(native, backup).offset;
const renumber = (text, seq) => text.replace(/#EXT-X-MEDIA-SEQUENCE:\d+/, '#EXT-X-MEDIA-SEQUENCE:' + seq).replace(/#EXT-X-TWITCH-LIVE-SEQUENCE:\d+/, '#EXT-X-TWITCH-LIVE-SEQUENCE:' + seq);

test('backups that already share the native numbering need no shift', () => {
    const p = playlist({ seq: 100, segs: repeat('live', 5) });
    assert.equal(offsetOf(p, p), 0);
});

test('a backup numbered below native is shifted up onto the native numbers', () => {
    const native = playlist({ seq: 100, segs: repeat('live', 5) });                 // 100..104, newest PDT = T
    const backup = renumber(playlist({ seq: 100, segs: repeat('live', 5) }), 90);    // same moment, numbered 90..94
    assert.equal(offsetOf(native, backup), 10);
    const shifted = w.get('shiftMediaSequence')(backup, 10);
    assert.ok(shifted.includes('#EXT-X-MEDIA-SEQUENCE:100'));
    assert.ok(shifted.includes('#EXT-X-TWITCH-LIVE-SEQUENCE:100'));
});

test('a missing sequence or program-date-time gives offset 0 instead of garbage', () => {
    const p = playlist({ seq: 100, segs: repeat('live', 5) });
    assert.equal(offsetOf(p, p.replace(/#EXT-X-PROGRAM-DATE-TIME:[^\n]+\n/g, '')), 0);
    assert.equal(offsetOf(p, p.replace(/#EXT-X-MEDIA-SEQUENCE:\d+\n/, '')), 0);
});

test('shifting by 0 returns the playlist untouched', () => {
    const p = playlist({ seq: 100, segs: repeat('live', 5) });
    assert.equal(w.get('shiftMediaSequence')(p, 0), p);
});

test('sequence numbers never go negative: the oldest segments are dropped instead (preroll case from the field)', () => {
    // field note in the script: backup numbered 13..26 vs native 0..2 -> offset -24
    const backup = playlist({ seq: 13, segs: repeat('live', 14), extra: ['#EXT-X-DISCONTINUITY'] });
    const out = w.get('shiftMediaSequence')(backup, -24);
    assert.ok(out.includes('#EXT-X-MEDIA-SEQUENCE:0'));
    assert.equal((out.match(/#EXTINF/g) || []).length, 3, 'only the segments that line up with native 0..2 remain');
    assert.ok(out.includes('#EXT-X-DISCONTINUITY-SEQUENCE:1'), 'a dropped discontinuity must be counted, as HLS requires');
    assert.ok(!/MEDIA-SEQUENCE:-/.test(out));
});

test('at least one segment is always kept', () => {
    const out = w.get('shiftMediaSequence')(playlist({ seq: 5, segs: repeat('live', 3) }), -500);
    assert.equal((out.match(/#EXTINF/g) || []).length, 1);
    assert.ok(out.includes('#EXT-X-MEDIA-SEQUENCE:0'));
});
