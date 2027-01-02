# vaft-tests

Regression tests for the TwitchAdSolutions **vaft Enhanced Offline** userscript. Zero dependencies, Node 18+.

You do not need this to *use* the script. It exists so the script can be changed safely: run it before and after an
edit and any behaviour change shows up as a failing test.

## Run

    node run-tests.mjs                                   # tests the newest *user.js sitting NEXT TO this folder
    VAFT_SCRIPT=/path/to/script.user.js node run-tests.mjs   # or name the file explicitly (Windows: set VAFT_SCRIPT=...)

Layout expected by default:

    some-folder/
      vaft-enhanced.user.js
      vaft-tests/            <- this folder

## What it does

The tests load the real script text, rebuild the **worker** environment from it (the same function list the script
pastes into its worker blob), and run the real functions in a Node `vm` sandbox against fake Twitch responses.
Nothing is copied out of the script, so the tests cannot drift from the code.

| File | Covers |
|---|---|
| 01-script-integrity | parses; header/version; every worker function exists; worker functions only use things the worker has |
| 02-ad-detection | ad marker detection, false-positive guards, live-resume logic |
| 03-stripping | ad segment blanking, tracking-URL rewrite, CUE-OUT, recovery-segment rules (incl. two field-bug regressions) |
| 04-sequence-alignment | backup/native media-sequence alignment |
| 05-offline-detection | end-of-stream detection through the real `processM3U8` |
| 06-ad-break-scenarios | whole simulated breaks: clean backup, all-backups-ad-laden, break end, token failures |
| 07-main-thread | `forceHighestQuality`, offline flag expiry, quality-preference parsing |
| 08-captured-playlists | 14 real recorded ad breaks, and **your own playlists**, picked up automatically (see below) |
| 09-stream-end-and-memory | raids and mini player after a stream end, restarted streams, channel memory, memory use |
| 10-unanswered-requests | requests that Twitch never answers, or answers slowly |
| 11-second-backup | asking a second backup while the first is slow |
| 12-retry-pause | pausing between tries when every backup fails |
| 13-cancel-requests | requests the script gives up on are cancelled |
| 14-nothing-left-open | the rest of the script: requests that never end, old playlists kept in memory |
| 15-code-review | two players on a page, saved settings, unmuting after a reload, clip pages |

## Versions

Updated for the 68.19.11+ design, where a confirmed stream end makes `processM3U8` return `null` (the fetch hook then
answers with a real HTTP 404) instead of a fake empty playlist. Files 02, 03, 04 and 06 (the ad blocking itself) are
unchanged from the first version of this suite and pass on 68.19.3, 68.19.12 and 68.19.13 alike.

## Limits (read before trusting a green run)

* **Most playlists are synthetic.** They are built from the HLS tag formats and from what the script itself parses.
  Only file 08 uses ad breaks recorded from Twitch (November and December 2026), so it does not know about anything
  Twitch changed later. Add newer captures to `fixtures/captured/`.
* **Characterization, not proof.** Tests like "the break ends after three clean polls" pin down today's behaviour so a
  change cannot slip in unnoticed. They do not prove that behaviour is what Twitch needs.
* **The fake Twitch is a guess** at the token / usher / backup-playlist exchange. If Twitch changes it, the tests will
  keep passing while the real script breaks.
* **Not covered:** the page-side player lookup (React internals), the DOM/overlay code, Tampermonkey itself, and anything
  that needs a real browser. Those need a manual check on a live stream.
* `twitch-maf-ad` and `twitch-trigger` are deliberately not detected as Twitch writes them: both also appear during normal,
  ad-free streaming. A test guards this.

## Adding real playlists

DevTools (F12) -> Network -> filter `m3u8` -> click the playlist request -> Response -> copy all. Save it in
`fixtures/captured/` as `ad-<name>.m3u8` (during a break), `clean-<name>.m3u8` or `ended-<name>.m3u8`. Remove anything
account-specific from URLs first.

## When you fix a bug

Write the failing test first (build the playlist in `lib/playlists.mjs` terms or drop in a capture), watch it fail,
fix the script, watch it pass, run everything.
