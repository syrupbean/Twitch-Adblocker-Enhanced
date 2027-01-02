// 68.25.10: the rest of the script, checked for the same problem as in file 13: a request that is never finished or
// cancelled, and old playlists that stay in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import v8 from 'node:v8';
import { readScript, extractFunction, createWorkerScope } from '../lib/load-script.mjs';
import { playlist, repeat, adRange } from '../lib/playlists.mjs';
import { registerStream, installFakeNetwork, backupLive } from '../lib/fake-twitch.mjs';

const src = readScript();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const orStuck = (promise, ms = 3000) => Promise.race([promise, wait(ms).then(() => 'STUCK')]);

// Like the browser's fetch: a request, or the download of its body, stays open until it is done or cancelled.
function tracked(answer) {
    const state = { open: 0 };
    const pending = (signal, value) => new Promise((resolve, reject) => {
        state.open++;
        let over = false;
        const end = (fn, v) => { if (!over) { over = true; state.open--; fn(v); } };
        if (signal?.aborted) return end(reject, new Error('aborted'));
        signal?.addEventListener('abort', () => end(reject, Object.assign(new Error('aborted'), { name: 'AbortError' })));
        if (value !== undefined) Promise.resolve(value).then((v) => end(resolve, v));
    });
    const fetch = async (url, options) => {
        const a = answer(String(url));                       // 'never', 'no body' or the text
        await pending(options?.signal, a === 'never' ? undefined : true);
        const body = () => pending(options?.signal, a === 'no body' ? undefined : a);
        return { status: 200, statusText: '', ok: true, type: 'cors', url: String(url), headers: new Headers(), text: body, json: async () => JSON.parse(await body()), blob: body };
    };
    return { state, fetch };
}
function worker() {
    const w = createWorkerScope();
    w.ctx.AbortController = AbortController;
    for (const name of ['TwitchAnswerLimitMs', 'LiveRecordingRequestTimeoutMs', 'AdDownloadLimitMs']) w.set(name, 100);
    return w;
}

test('page: a token request whose answer never finishes is given up and cancelled', async () => {
    for (const kind of ['never', 'no body']) {
        const net = tracked(() => kind);
        const ctx = vm.createContext({ AbortController, Object, window: { realFetch: net.fetch }, setTimeout: (fn, ms) => setTimeout(fn, ms / 50), clearTimeout });
        vm.runInContext(extractFunction(src, 'handleWorkerFetchRequest'), ctx);
        const r = await orStuck(ctx.handleWorkerFetchRequest({ id: 'x', url: 'https://gql.twitch.tv/gql', options: {} }));
        assert.notEqual(r, 'STUCK', kind);
        assert.match(r.error, /timeout/);
        assert.equal(net.state.open, 0);
    }
});

test('replay: starts even when a plain replay file never answers or never finishes, and nothing stays open', async () => {
    const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,STABLE-VARIANT-ID="720p60"\nhttps://x.playlist.ttvnw.net/v1/vod/abc.m3u8\n';
    for (const kind of ['never', 'no body']) {
        const w = worker(), net = tracked(() => kind);
        w.run('ReplayDvrPlaylists = true; ReplayDvrBases["1"] = "https://d1.cloudfront.net/folder";');
        assert.equal(await orStuck(w.get('swapReplayAdPlaylists')('1', master, net.fetch)), master, kind);
        assert.equal(net.state.open, 0, kind);
    }
});

test('replay: a plain replay file that answers is still used', async () => {
    const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,STABLE-VARIANT-ID="720p60"\nhttps://x.playlist.ttvnw.net/v1/vod/abc.m3u8\n';
    const w = worker(), net = tracked(() => '#EXTM3U\n#EXTINF:10,\n0.ts\n');
    w.run('ReplayDvrPlaylists = true; ReplayDvrBases["1"] = "https://d1.cloudfront.net/folder";');
    assert.match(await w.get('swapReplayAdPlaylists')('1', master, net.fetch), /d1\.cloudfront\.net\/folder\/720p60\/index-dvr\.m3u8/);
    assert.equal(net.state.open, 0);
});

test('preroll: a background download that never ends is cancelled', async () => {
    for (const kind of ['never', 'no body']) {
        const w = worker(), net = tracked(() => kind);
        w.ctx.fetch = net.fetch;
        const fake = installFakeNetwork(w, () => backupLive());
        const { url } = registerStream(w);
        await w.get('processM3U8')(url, playlist({ segs: [...repeat('live', 2), ...repeat('ad', 6)], ranges: [adRange()] }).replace(/MIDROLL/g, 'PREROLL'), fake.realFetch);
        await wait(5);
        assert.equal(net.state.open, 1, 'the download was started');
        await wait(200);
        assert.equal(net.state.open, 0, kind);
    }
});

test('live recording and warm backup (both off by default): nothing stays open either', async () => {
    for (const kind of ['never', 'no body']) {
        const w = worker(), net = tracked(() => kind);
        const { si, url } = registerStream(w);
        assert.notEqual(await orStuck(w.get('readLiveRecording')(si, 'https://v.example/rec.m3u8', net.fetch)), 'STUCK', kind);
        assert.equal(net.state.open, 0, 'recording, ' + kind);
        w.run('WarmBackup = true;');
        si.BackupEncodingsM3U8Cache.autoplay = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=640x360,CODECS="avc1.4D401F",FRAME-RATE=30\nhttps://v.example/360.m3u8\n';
        assert.notEqual(await orStuck(w.get('warmBackupSession')(si, url, net.fetch)), 'STUCK', kind);
        assert.equal(net.state.open, 0, 'warm backup, ' + kind);
    }
});

test('memory: remembering segment addresses does not keep the playlists they came from', () => {
    v8.setFlagsFromString('--expose-gc');
    const gc = vm.runInNewContext('gc');
    const w = worker();
    const heap = () => { for (let i = 0; i < 3; i++) gc(); return process.memoryUsage().heapUsed; };
    const before = heap();
    for (let i = 0; i < 600; i++) {
        // about 25 KB per playlist, as one flat string like the browser's response.text()
        const text = playlist({ seq: 1000 + i, segs: Array.from({ length: 15 }, (_, k) => ({ type: 'live', url: 'https://v.example/' + (i + k) + '/' + 'x'.repeat(1500) + '.ts' })) });
        w.get('noteServedSegments')(Buffer.from(text).toString('latin1'));
    }
    assert.equal(w.run('ServedSegmentPdts.size'), 400);
    const grown = (heap() - before) / 1e6;
    assert.ok(grown < 3, 'kept ' + grown.toFixed(1) + ' MB');
});
