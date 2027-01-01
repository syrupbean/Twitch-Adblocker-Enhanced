// Drop REAL playlists into fixtures/captured/ and they are checked automatically. Name by what they are:
//   ad-*.m3u8     a playlist taken during an ad break
//   clean-*.m3u8  a normal live playlist
//   ended-*.m3u8  the last playlist of a broadcast (contains #EXT-X-ENDLIST)
// How to capture one: DevTools -> Network -> filter "m3u8" -> click the playlist request -> Response -> copy all.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkerScope } from '../lib/load-script.mjs';
import { registerStream, installFakeNetwork, backupLive } from '../lib/fake-twitch.mjs';
import { urlsOf } from '../lib/playlists.mjs';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'captured');
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.m3u8')).sort() : [];

for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    if (f.startsWith('ad-')) {
        test(f + ': detected as an ad break and every ad segment is blanked', () => {
            const w = createWorkerScope(); const si = w.get('createStreamInfo')('c', '', '');
            assert.equal(w.get('hasAdTags')(text), true, 'ad markers not recognised: ' + w.get('getMatchedAdSignifiers')(text));
            const out = w.get('stripAdSegments')(text, false, si);
            const cache = w.get('AdSegmentCache');
            assert.deepEqual(urlsOf(out, l => !l.includes(',live')).filter(u => !cache.has(u)), [], 'un-blanked ad segment');
        });
    } else if (f.startsWith('clean-')) {
        test(f + ': not mistaken for an ad and passed through unchanged', () => {
            const w = createWorkerScope(); const si = w.get('createStreamInfo')('c', '', '');
            assert.equal(w.get('hasAdTags')(text), false);
            assert.equal(w.get('stripAdSegments')(text, false, si), text);
        });
    } else if (f.startsWith('ended-')) {
        test(f + ': recognised as the end of the broadcast', async () => {
            const w = createWorkerScope(); const { url } = registerStream(w); const net = installFakeNetwork(w, () => backupLive());
            assert.equal(await w.get('processM3U8')(url, text, net.realFetch), w.get('OfflineTerminalM3U8'));
        });
    } else {
        test(f + ': unknown prefix (use ad-, clean- or ended-)', { skip: 'rename the file' }, () => {});
    }
}

// ---------- recorded ad breaks (fixtures/recorded, from ryanbr/TwitchAdSolutions) ------------------------------------
// Each file is a whole ad break as Twitch sent it. It is played through the script poll by poll, at the recorded time.
const recordedDir = path.join(dir, '..', 'recorded');
const recordings = fs.readdirSync(recordedDir).filter(f => f.endsWith('.json')).sort();
const segments = (text) => {
    const lines = text.split(/\r?\n/), found = [];
    let time = 0;
    lines.forEach((line, i) => {
        if (line.startsWith('#EXT-X-PROGRAM-DATE-TIME:')) time = Date.parse(line.slice(25));
        if (!line.startsWith('#EXTINF')) return;
        let j = i + 1;
        while (lines[j] && lines[j][0] === '#') j++;
        found.push({ live: line.includes(',live'), url: lines[j], time });
    });
    return found;
};
async function play(file, backups, prepare = () => {}) {
    const recording = JSON.parse(fs.readFileSync(path.join(recordedDir, file), 'utf8'));
    const w = createWorkerScope(); const { url } = registerStream(w); const net = installFakeNetwork(w, backups);
    w.run('globalThis.__now = 0; { const real = Date.now; Date.now = () => globalThis.__now || real(); }');
    prepare(w);
    const result = { adPolls: 0, adsPlayed: 0, falseEndings: 0 };
    for (const poll of recording.mediaPolls) {
        const text = typeof poll === 'string' ? poll : (poll.raw || poll.text || poll.body || poll.m3u8);
        const sent = segments(text);
        if (!sent.length) continue;
        if (sent.some(s => !s.live)) result.adPolls++;
        w.run('globalThis.__now = ' + (sent[sent.length - 1].time + 3000));
        const out = await w.get('processM3U8')(url, text, net.realFetch);
        if (out === null) { result.falseEndings++; continue; }
        const blanked = w.get('AdSegmentCache');
        result.adsPlayed += segments(out).filter(s => !s.live && !blanked.has(s.url)).length;
    }
    return result;
}
test('recorded ad breaks: the recordings are there', () => assert.ok(recordings.length >= 14));
for (const f of recordings) {
    test(f + ': no ad plays, with working backups or without any', async () => {
        for (const backups of [() => backupLive(), () => ({ status: 500 })]) {
            const r = await play(f, backups);
            assert.ok(r.adPolls > 0, 'the recording contains ads');
            assert.deepEqual([r.adsPlayed, r.falseEndings], [0, 0], '[ad segments played, false stream endings]');
        }
    });
}
test('recorded ad breaks: this check does notice ads when detection is switched off', async () => {
    const r = await play(recordings[0], () => backupLive(), (w) => w.set('AdSignifiers', []));
    assert.ok(r.adsPlayed > 0);
});
