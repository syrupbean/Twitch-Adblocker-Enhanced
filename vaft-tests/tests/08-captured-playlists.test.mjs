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

if (!files.length) {
    test('captured playlists (none yet - add real ones to fixtures/captured/)', { skip: 'no captured fixtures present' }, () => {});
}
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
