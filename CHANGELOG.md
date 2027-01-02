# Changelog

What changed in each version of Twitch Adblocker Enhanced, newest first.

## 7.0 (January 1, 2027)

This is the 7th version of the script, and from now on it has its own version numbers. Before, it followed the numbers of the script it is based on.

- **If you have a version that starts with 68, install this one once by hand.** Your userscript manager thinks 7.0 is older, so it does not update by itself. After that, updates work by themselves again.
- Nothing else has changed since 68.25.11.

## 68.25.11 (January 1, 2027)

Bugs found by reading through the whole script:

- Fixed ads playing when you open a clip link and then go to the streamer's channel. The channel page now reloads once.
- Fixed the script sometimes talking to the wrong player when Twitch has two on the page.
- Fixed a player setting that Twitch had removed coming back until the page was refreshed.
- After a player reload, the stream is unmuted instead of a hidden ad next to it.

## 68.25.10 (January 1, 2027)

Went through the whole script for anything that was started and never finished:

- Fixed a replay not starting when Twitch does not answer a request.
- Other requests that Twitch never finishes are now cancelled too.
- Slightly lower memory use while watching.

## 68.25.9 (January 1, 2027)

- Requests to Twitch that the script gives up on are now cancelled instead of staying open in the background.

## 68.25.8 (January 1, 2027)

- Far fewer requests to Twitch when nothing it offers works during an ad break.

## 68.25.7 (January 1, 2027)

- Faster recovery when Twitch is slow to answer during an ad break, and more often in full quality instead of 360p.

## 68.25.6 (January 1, 2027)

- Fixed the player getting stuck when Twitch does not answer a request. The script now moves on after 4 seconds, both during an ad break and when the player reloads.

## 68.25.5 (January 1, 2027)

Bugs found by testing the whole script with raids, restarts, damaged data and long sessions:

- Fixed the page sometimes reloading on the new channel after a raid or after clicking to another channel.
- Fixed the page reloading while you browse Twitch with the mini player, when the stream in the mini player ends.
- Fixed a stream ending being missed when the channel name or stream title contains the word "offline".
- When a streamer quickly restarts, you now get the new stream instead of the finished one.
- What the script learns about each channel is now kept after a player reload or a channel change, and adapts faster when Twitch changes something.
- Lower memory use when you visit many channels without closing the tab.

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
