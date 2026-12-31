// Builders for HLS media playlists shaped like Twitch's. These are SYNTHETIC: written from the documented tag
// formats and from what the script itself parses, not recorded from Twitch. Real captures go in fixtures/captured/.
export const T0 = Date.parse('2026-12-13T00:00:00.000Z');
const iso = (ms) => new Date(ms).toISOString();

export const adRange = ({ id = 1, startMs = T0, durationSec = 15 } = {}) =>
    `#EXT-X-DATERANGE:ID="stitched-ad-${id}",CLASS="twitch-stitched-ad",START-DATE="${iso(startMs)}",DURATION=${durationSec.toFixed(3)},X-TV-TWITCH-AD-URL="https://ads.example/track/${id}",X-TV-TWITCH-AD-COMMERCIAL-ID="c${id}"`;
export const liveRange = ({ id = 1, startMs = T0 } = {}) =>
    `#EXT-X-DATERANGE:ID="source-${id}",CLASS="twitch-stream-source",START-DATE="${iso(startMs)}",END-ON-NEXT=YES,X-TV-TWITCH-STREAM-SOURCE="live"`;
export const sessionRange = ({ startMs = T0 } = {}) =>
    `#EXT-X-DATERANGE:ID="session-1",CLASS="twitch-session",START-DATE="${iso(startMs)}",X-TV-TWITCH-SESSION-ID="s1"`;

// segs: array of 'live' | 'ad' | { type, url, title }
export function playlist({ seq = 1000, segs = [], ranges = [], endlist = false, vod = false, extra = [], prefetch = [], segSec = 2 } = {}) {
    const out = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:6', '#EXT-X-MEDIA-SEQUENCE:' + seq, '#EXT-X-TWITCH-LIVE-SEQUENCE:' + seq];
    if (vod) out.push('#EXT-X-PLAYLIST-TYPE:VOD');
    out.push(...ranges, ...extra);
    segs.forEach((s, i) => {
        const o = typeof s === 'string' ? { type: s } : s;
        const n = seq + i;
        const isAd = o.type === 'ad';
        out.push('#EXT-X-PROGRAM-DATE-TIME:' + iso(T0 + n * segSec * 1000));
        out.push('#EXTINF:' + segSec.toFixed(3) + ',' + (o.title ?? (isAd ? 'Amazon' : 'live')));
        out.push(o.url ?? (isAd ? `https://ads.example/seg/${n}.ts` : `https://video.example/seg/${n}.ts`));
    });
    out.push(...prefetch.map(u => '#EXT-X-TWITCH-PREFETCH:' + u));
    if (endlist) out.push('#EXT-X-ENDLIST');
    return out.join('\n') + '\n';
}
export const repeat = (type, n) => Array.from({ length: n }, () => type);
export const urlsOf = (text, pred = () => true) => {
    const lines = text.split('\n'); const urls = [];
    for (let i = 0; i < lines.length - 1; i++) if (lines[i].startsWith('#EXTINF') && pred(lines[i])) urls.push(lines[i + 1]);
    return urls;
};
