// A fake Twitch for the worker sandbox: answers the GQL access-token request, the usher master playlist and the
// backup media playlists, so a whole ad break can be run through the real processM3U8 without a network.
// SYNTHETIC: shaped from what the script itself requests/parses, not recorded from Twitch.
import { playlist, repeat } from './playlists.mjs';

export const VARIANT = { resolution: '1280x720', frameRate: '60.000', codecs: 'avc1.64002A,mp4a.40.2' };
export const nativeUrl = (channel) => `https://video-edge.example/${channel}/720p60/index.m3u8`;

export function masterPlaylist(urlFor, broadcastId) {
    return ['#EXTM3U',
        ...(broadcastId ? [`#EXT-X-SESSION-DATA:DATA-ID="BROADCAST-ID",VALUE="${broadcastId}"`] : []),
        `#EXT-X-STREAM-INF:BANDWIDTH=3000000,RESOLUTION=${VARIANT.resolution},CODECS="${VARIANT.codecs}",FRAME-RATE=${VARIANT.frameRate}`,
        urlFor, ''].join('\n');
}

// Mirrors what hookWorkerFetch does when the player first loads the master playlist: one StreamInfo per channel
// and every variant URL registered in StreamInfosByUrl.
export function registerStream(w, channel = 'testchan', { broadcastId, session = '' } = {}) {
    const url = nativeUrl(channel) + session;
    const master = masterPlaylist(url, broadcastId);
    const si = w.get('createStreamInfo')(channel, master, '?allow_source=true');
    const attrs = w.get('parseAttributes')(master.split('\n').find(l => l.startsWith('#EXT-X-STREAM-INF'))); // same parser, same value types as the real registration code
    const info = { Resolution: attrs['RESOLUTION'], FrameRate: attrs['FRAME-RATE'], Codecs: attrs['CODECS'] || '', Audio: attrs['AUDIO'] || '', Video: attrs['VIDEO'] || '', Subtitles: attrs['SUBTITLES'] || '', Url: url };
    si.Urls[url] = info;
    si.ResolutionList.push(info);
    w.get('StreamInfos')[channel] = si;
    w.get('StreamInfosByUrl')[url] = si;
    return { si, url, master };
}

const textResponse = (body, status = 200) => new Response(body, { status });

// backups(playerType, platform) -> playlist text | { status } | undefined (undefined = HTTP 404)
export function installFakeNetwork(w, backups) {
    const requests = [];
    const sessions = new Map(); // token -> { playerType, platform }
    let n = 0;
    const respondToGql = (req) => {
        const body = JSON.parse(req.options.body);
        const { playerType, platform } = body.variables;
        const token = 'tok' + (++n);
        sessions.set(token, { playerType, platform });
        requests.push({ kind: 'gql', playerType, platform });
        const pending = w.run('pendingFetchRequests').get(req.id);
        if (!pending) return;
        clearTimeout(pending.timeoutId);
        w.run('pendingFetchRequests').delete(req.id);
        pending.resolve(textResponse(JSON.stringify({ data: { streamPlaybackAccessToken: { value: token, signature: 'sig' } } })));
    };
    const basePost = w.ctx.postMessage;
    w.ctx.postMessage = (m) => {
        basePost(m);
        if (m && m.key === 'FetchRequest') setImmediate(() => respondToGql(m.value));
    };
    const realFetch = async (url) => {
        const u = new URL(url);
        if (u.hostname === 'usher.ttvnw.net') {
            const s = sessions.get(u.searchParams.get('token'));
            requests.push({ kind: 'usher', ...s });
            return textResponse(masterPlaylist(`https://backup.example/${u.searchParams.get('token')}/720p60.m3u8`));
        }
        if (u.hostname === 'backup.example') {
            const token = u.pathname.split('/')[1];
            const s = sessions.get(token);
            requests.push({ kind: 'backup-media', ...s });
            const r = backups(s.playerType, s.platform);
            if (r === undefined) return textResponse('', 404);
            if (typeof r === 'object') return textResponse('', r.status);
            return textResponse(r);
        }
        throw new Error('fake network: unexpected URL ' + url);
    };
    return { realFetch, requests };
}

export const backupLive = (seq = 5000, n = 8) => playlist({ seq, segs: repeat({ type: 'live' }, n).map((s, i) => ({ ...s, url: `https://backup-video.example/seg/${seq + i}.ts` })) });
