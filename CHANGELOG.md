# Changelog

What changed in each version of Twitch Adblocker Enhanced, newest first.

## 68.25.4 (January 1, 2027)

- Fixed the script sometimes trying to block an ad on a stream that had just ended, instead of letting Twitch show the offline page.
- A streamer dropping out during an ad break is now noticed.
- Fixed a performance glitch found while fixing the offline issue: the script could keep sending repeated requests to Twitch after a stream had ended.

## 68.25.3 (January 1, 2027)

- Simpler description in Tampermonkey and on Greasy Fork. No change to how the script works.

## 68.25.2 (January 1, 2027)

- First public release, now licensed under GPL-3.0.
- The check for new versions of Helli24's original script is off by default, so nobody replaces this version by accident.

## 68.25.1 (December 31, 2026)

- The script can update itself from this repository.

## 68.25.0 (December 31, 2026)

Combined with Helli24's latest version (68.24.2), which added:

- More reliable clean backup streams when Twitch puts ads on the signed-in ones. This was a common cause of black screens.
- Ad blocking in replays (VODs).
- Faster recovery from mid-stream ads, with fewer repeated seconds.
- Streams in background tabs no longer stay paused after an ad break.

New in this version:

- Lower CPU usage when no ads are playing.
- A fix for the script sometimes failing to find the player.

## 68.19.16 (December 31, 2026)

- Renamed to Twitch Adblocker Enhanced.

## 68.19.13 (December 31, 2026)

- One empty response from Twitch during an ad break no longer ends the break early or reloads the player.
- A short stream hiccup no longer reloads the page while the video is still playing.
- Quality is restored more reliably after an ad break.
- New optional setting to always use Source quality.

## Earlier versions

Developed privately during 2026. They added stream-end detection, a memory of which backup streams work on each channel, and quality restoration.
