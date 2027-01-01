# Twitch Adblocker Enhanced

**Version 68.25.3**

*Formerly "TwitchAdSolutions (vaft) — Enhanced Offline 68.19.13".*

An enhanced community-maintained version of the TwitchAdSolutions `vaft` userscript, built on Helli24's work with additional playback recovery, stream-end detection, quality restoration, and reliability improvements.

## Quick install

1. Install [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. Turn off any other Twitch ad blockers.
3. **[Click here to install Twitch Adblocker Enhanced](https://raw.githubusercontent.com/syrupbean/Twitch-Adblocker-Enhanced/main/vaft-enhanced.user.js)**, then select **Install**.

If the link doesn't open your userscript manager, see [Installation](#installation).

> This is an unofficial community modification. It is not affiliated with, endorsed by, or supported by Twitch Interactive.

---

## Why I made this

I spent about a year looking for a Twitch ad blocker that just worked. Most of the ones I tried had glitches, and some stopped working entirely.

I kept seeing the same pattern. Twitch changes something, problems aren't always fixed as they happen, and eventually people switch to something else or make their own version. That's both good and bad. It's good because new ideas keep coming and no single project has to do it all. It's bad because people end up with lots of versions to choose from, and many of them stop being updated.

So in early 2026 I started my own version, built on the open-source work credited below. Since then I've added my own enhancements, lowered its CPU usage, and fixed the problems I ran into while watching. Instead of only patching what breaks, I try to get ahead of the next problem.

I've spent more than 300 hours testing it across its versions to make sure each one runs as expected. I'll be updating it regularly, so it doesn't end up as another script that gets left behind.

Twitch changes often, and no ad blocker can promise to work every day. If something stops working for you, please [report it](https://github.com/syrupbean/Twitch-Adblocker-Enhanced/issues).

See what's changed in the [changelog](CHANGELOG.md).

---

## Overview

Twitch Adblocker Enhanced builds upon the original vaft implementation with additional functionality intended to improve Twitch playback reliability.

In addition to the underlying ad-handling functionality, this version includes improvements for detecting when streams end, recovering from playback problems, and restoring video quality after player interruptions.

## Features

- **Ad handling:** Retains the underlying vaft ad-detection and playlist-handling functionality.
- **Playback recovery:** Includes additional handling for stalled playback, player errors, and post-ad interruptions.
- **Stream-end detection:** Detects confirmed offline states and helps Twitch transition to its offline screen.
- **Offline recovery:** Includes player and page recovery mechanisms when Twitch does not correctly display the offline state.
- **Quality restoration:** Restores the preferred video quality after relevant player interruptions.
- **Channel memory:** Remembers channel-specific backup-player results.
- **Cross-tab offline detection:** Shares confirmed stream-end information between tabs.
- **Player stability:** Includes additional safeguards for worker interception, fetch handling, and player initialization.
- **End-of-stream handling:** Prevents leftover playlist segments from causing the player to replay the final moments of a stream.

---

## Requirements

Before installing, make sure you have:

- A desktop browser compatible with userscripts.
- [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
- Access to [Twitch](https://www.twitch.tv/).

## Installation

### Step 1 — Install a userscript manager

Choose one of the following:

- [Tampermonkey](https://www.tampermonkey.net/)
- [Violentmonkey](https://violentmonkey.github.io/)

Install the extension for your browser.

### Step 2 — Remove other Twitch ad blockers

Turn off or remove any other Twitch ad-blocking script or extension first, including older copies of this one, TwitchAdSolutions, TTV-AB, and Purple AdBlock. Running two at once can break playback. General ad blockers such as uBlock Origin Lite can stay on.

### Step 3 — Install the script

**[Install Twitch Adblocker Enhanced](https://raw.githubusercontent.com/syrupbean/Twitch-Adblocker-Enhanced/main/vaft-enhanced.user.js)**

Your userscript manager should open and ask you to confirm. Select **Install**.

If it doesn't open:

1. Open [`vaft-enhanced.user.js`](vaft-enhanced.user.js) and copy its entire contents.
2. In your userscript manager, select **Create a new script** and remove the default template.
3. Paste the contents and save.

### Step 4 — Verify installation

1. Open Twitch.
2. Navigate to a live channel.
3. Confirm that the userscript is enabled in your userscript manager.
4. Check the browser developer console for messages beginning with `[AD DEBUG]`.

The script runs at `document-start`, so it should be allowed to execute as early as the userscript manager permits.

---

## Updating

### Automatic updates

From version 68.25.1, Tampermonkey and Violentmonkey can update the script from this repository. To check right away, use the "check for updates" option in your userscript manager.

### Manual updates

When a newer version becomes available:

1. Download the updated `vaft-enhanced.user.js` file.
2. Open it through your userscript manager.
3. Confirm the update if prompted.
4. If necessary, disable or remove the previous duplicate installation.
5. Refresh Twitch.

### Updating with Claude

The repository owner can ask Claude to update the script:

1. Start a Claude chat that has GitHub linked and access to this repository.
2. Describe the change, for example: *"In syrupbean/Twitch-Adblocker-Enhanced, fix this problem: ..."*
3. Claude makes the change, runs the tests, and opens a pull request.
4. Review and merge the pull request.
5. If the repository is public, Tampermonkey updates itself. Otherwise, open [`vaft-enhanced.user.js`](vaft-enhanced.user.js), copy its contents, and paste them over the existing script in Tampermonkey.

Claude's instructions are in [CLAUDE.md](CLAUDE.md), and the tests are in [vaft-tests](vaft-tests).

Avoid running multiple copies of TwitchAdSolutions or other competing vaft modifications simultaneously. Duplicate scripts can interfere with player control.

---

## Configuration

The script includes several optional settings that can be adjusted through Twitch's browser `localStorage`.

To access these settings:

1. Open Twitch.
2. Press `F12` to open Developer Tools.
3. Select the **Console** tab.
4. Enter the desired configuration command.

For example, to turn on offline auto-refresh, which is off by default:

```javascript
localStorage.setItem('twitchAdSolutions_offlineAutoRefresh', 'true');
```

To turn it off again:

```javascript
localStorage.setItem('twitchAdSolutions_offlineAutoRefresh', 'false');
```

Refresh Twitch after changing a setting.

### Available configuration options

| Setting | Default | Purpose |
|---|---|---|
| `twitchAdSolutions_alwaysSource` | `false` | Always use Source quality, whatever quality is saved. |
| `twitchAdSolutions_offlineAutoRefresh` | `false` | Automatic refresh after an offline event. |
| `twitchAdSolutions_streamEndReload` | `true` | Player reload recovery when a stream ends. |
| `twitchAdSolutions_streamEndPageReload` | `true` | Page reload recovery when Twitch fails to show its offline screen. |
| `twitchAdSolutions_updateCheck` | `false` | Daily check for a newer version of Helli24's original script (see the note below). |
| `twitchAdSolutions_errorRecovery` | `true` | Player error recovery. |
| `twitchAdSolutions_hideAdOverlay` | `false` | Hides the script's ad-status overlay. |
| `twitchAdSolutions_disablePostBreakWedge` | `false` | Turns off post-ad video-wedge recovery. |

**Update check:** This looks for new versions of Helli24's original script, not this one. It is off by default, because installing that version would replace this one.

**Important:** These options are optional. The script uses its built-in defaults when no override is configured. Changing settings may affect playback recovery behavior.

---

## Troubleshooting

### The script does not appear to work

- Confirm that Tampermonkey or Violentmonkey is enabled.
- Confirm that the userscript itself is enabled.
- Refresh Twitch.
- Check the browser console for `[AD DEBUG]` messages.
- Make sure another version of vaft is not running simultaneously.

### Playback becomes stuck

- Refresh the Twitch page.
- Check whether another extension is interfering with Twitch playback.
- Review the console for player recovery messages.

### Twitch does not show the offline screen

The script includes additional stream-end detection and recovery mechanisms. If the offline screen still does not appear, check whether the stream has actually ended and review the console output.

### Video quality changes unexpectedly

The script includes preferred-quality restoration logic. Check Twitch's own quality preference and ensure that another extension is not overriding it.

---

## Credits and Acknowledgements

This project builds upon the work of several developers and community projects. Their contributions, research, and implementation ideas helped make this version possible.

| Contributor | Project | Acknowledgement |
|---|---|---|
| [pixeltris](https://github.com/pixeltris) | [TwitchAdSolutions](https://github.com/pixeltris/TwitchAdSolutions) | Original TwitchAdSolutions project, now archived. |
| [Helli24](https://github.com/Helli24) | [TwitchAdSolutions](https://github.com/Helli24/TwitchAdSolutions) | Original vaft foundation and upstream development. |
| [cleanlock](https://github.com/cleanlock) | [VideoAdBlockForTwitch](https://github.com/cleanlock/VideoAdBlockForTwitch) | Original project credits and related contributions. |
| [ryanbr](https://github.com/ryanbr) | [TwitchAdSolutions](https://github.com/ryanbr/TwitchAdSolutions) | Referenced implementations and fixes incorporated into parts of the project. |
| [arthurbolsoni](https://github.com/arthurbolsoni) | [Purple AdBlock](https://github.com/arthurbolsoni/Purple-adblock) | Backup-player probing concepts and related research. |
| [GosuDRM](https://github.com/GosuDRM) | [TTV-AB](https://github.com/GosuDRM/TTV-AB) | Referenced backup-player handling, codec handling, playlist parsing, and playback recovery concepts. |
| [xBandaku](https://github.com/xBandaku) | [TwitchAdSolutions](https://github.com/xBandaku/TwitchAdSolutions) | Idea for falling back to signed-in backup streams. |
| [syrupbean](https://github.com/syrupbean) | [Twitch Adblocker Enhanced](https://github.com/syrupbean/Twitch-Adblocker-Enhanced) | Enhanced Offline modifications, reliability improvements, and integration work for this version. |

Additional thanks to the developers and community members who research, test, report issues, and contribute to the wider Twitch ad-blocking ecosystem.

---

## Copyright and Licensing

**Copyright © 2026-2027 syrupbean**, for the original modifications and enhancements in this project.

This project is licensed under the [GNU General Public License v3.0](LICENSE) (GPL-3.0-only). You can use, change, and share it, as long as shared versions stay under the same license, include the source code, keep the notices, and say what was changed.

If you share this project or a version based on it, keep this credit:

> Based on [Twitch Adblocker Enhanced](https://github.com/syrupbean/Twitch-Adblocker-Enhanced) by syrupbean

The upstream code belongs to its authors. Their notices are in [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md), and attribution details are in [NOTICE.md](NOTICE.md).

---

## Disclaimer

This project is provided for educational and personal use. It is an unofficial community modification and may stop functioning if Twitch changes its website, player, or streaming infrastructure.

There is no guarantee of uninterrupted functionality or compatibility with future Twitch updates.

Use at your own discretion.

---

## Project Information

| Field | Details |
|---|---|
| Project | Twitch Adblocker Enhanced |
| Version | 68.25.3 |
| Script format | JavaScript userscript |
| Namespace | `https://github.com/syrupbean/Twitch-Adblocker-Enhanced` |
| License | GPL-3.0-only |
| Primary platform | Twitch |
| Recommended managers | Tampermonkey / Violentmonkey |
| Enhanced Offline attribution | syrupbean |
