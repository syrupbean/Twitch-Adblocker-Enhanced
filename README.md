# TwitchAdSolutions (vaft) — Enhanced Offline

**Version:** `68.19.13`  
**Script file:** `TwitchAdSolutions-vaft-Enhanced-68_19_13_user.js`

A community-derived Twitch userscript based on the **vaft** approach from Helli24's TwitchAdSolutions project. This enhanced build combines ad-handling logic with additional playback-recovery and stream-offline handling.

> **Important:** This is an unofficial, community-maintained userscript. It is not affiliated with, endorsed by, or supported by Twitch. Twitch changes its player and delivery systems frequently, so the script may stop working or behave differently without notice. Ad-blocking results are not guaranteed.

## Features

The current build includes logic intended to:

- Detect and handle several Twitch ad markers in HLS playlists.
- Try alternate Twitch player/playlist types during detected ad breaks.
- Recover playback when the player becomes stuck or stops advancing.
- Restore the player's preferred quality after certain player reloads.
- Improve detection of streams that have ended or gone offline.
- Avoid replaying the final few seconds of a stream after an offline transition.
- Optionally refresh a channel page after an offline transition.
- Remember which backup player types have worked for individual channels.
- Avoid injecting into unrelated nested frames and Twitch clip-editor pages.

Some recovery paths may reload or briefly interrupt the player. During an ad break, a fallback stream may use a lower resolution. Behaviour depends on Twitch's current implementation, the browser, and other extensions.

## Requirements

- A desktop browser that supports userscripts, such as Chrome, Edge, Firefox, or a compatible Chromium-based browser.
- A userscript manager:
  - [Tampermonkey](https://www.tampermonkey.net/)
  - [Violentmonkey](https://violentmonkey.github.io/)
- Access to [Twitch](https://www.twitch.tv/).

The script's metadata targets Twitch pages and runs at `document-start`. It does not declare any special userscript-manager permissions (`@grant none`).

## Installation

### Method 1 — Install from the local JavaScript file

1. Install **Tampermonkey** or **Violentmonkey** in your browser using the official link above.
2. Download or save `TwitchAdSolutions-vaft-Enhanced-68_19_13_user.js` somewhere on your computer.
3. Open your userscript manager's dashboard:
   - **Tampermonkey:** open the extension menu and choose **Dashboard**, then click the **＋** tab to create a new script.
   - **Violentmonkey:** open the extension menu, choose **Open Dashboard**, and create a new script.
4. Open the downloaded `.js` file in a text editor.
5. Select and copy the entire file contents.
6. In the userscript editor, select the example/template code and replace it with the copied script.
7. Save the script (`Ctrl + S` in most browsers/editors).
8. Make sure the script is enabled in the userscript manager.
9. Open or refresh a Twitch channel page.

### Method 2 — Drag and drop (if supported)

Some userscript managers and browsers allow you to drag the downloaded `.user.js` file into the browser. If an installation prompt appears, review the script name and source, then choose **Install**. If no prompt appears, use Method 1.

## Updating

This copy is a manually installed build. To update it:

1. Obtain the newer JavaScript file from the maintainer or project source you trust.
2. Open the existing script in your userscript manager.
3. Replace its contents with the complete newer version.
4. Save and refresh Twitch.

Do not install multiple copies of this script alongside another vaft/Twitch ad-blocking fork unless you understand the possible conflicts. This script contains a version guard, but that is not a substitute for removing duplicate or competing scripts.

## Troubleshooting

### The script does not appear to run

- Confirm that the userscript manager is installed and enabled.
- Confirm that this script is enabled in the manager.
- Refresh the Twitch page after saving.
- Check the browser console for messages beginning with `[AD DEBUG]`.

### The player freezes, reloads, or has playback problems

- Temporarily disable other Twitch ad-blocking userscripts or extensions to check for conflicts.
- Refresh the page and test again.
- If the issue continues, record the browser, browser version, userscript-manager version, Twitch page type, and relevant `[AD DEBUG]` messages before reporting it.
- Avoid posting account tokens, authorization headers, cookies, or other private session information in bug reports.

### Twitch changes break ad handling

Twitch frequently changes its player, playlist, and ad-delivery behaviour. A script update may be required. Do not assume that every ad can be blocked or that every playback issue is caused by this script.

## Configuration notes

The script includes defaults in its `declareOptions()` function and reads selected overrides from Twitch's site `localStorage`. These settings are intended for advanced users. Changing them incorrectly can cause playback problems.

Examples of override keys explicitly documented in the source include:

| Setting key | Effect when set as shown |
|---|---|
| `twitchAdSolutions_offlineAutoRefresh` = `true` | Enables the optional channel-page refresh after an offline transition. |
| `twitchAdSolutions_hideAdOverlay` = `true` | Hides the script's ad-block status overlay. |
| `twitchAdSolutions_updateCheck` = `false` | Disables the upstream version check. |
| `twitchAdSolutions_lowQualityFirst` = `false` | Disables the low-quality-first backup probe. |
| `twitchAdSolutions_backupSwapFirst` = `false` | Disables the early backup-player swap. |
| `twitchAdSolutions_androidBackups` = `false` | Disables Android-style backup player probes. |
| `twitchAdSolutions_liveMarkerBreakEnd` = `false` | Disables the live-marker-based ad-break-end check. |

These are examples, not a complete configuration reference. The script reads these values from the `localStorage` for `www.twitch.tv`; setting a key on an unrelated website will not configure Twitch. To change a value, use your browser's developer tools while on Twitch, or use a trusted local-storage editor. Be careful when editing site storage.

## Credits and acknowledgements

This build contains or adapts ideas and code from several community projects. Credit is given here based on the references present in the source comments and userscript metadata.

- **Helli24 — [TwitchAdSolutions](https://github.com/Helli24/TwitchAdSolutions)**  
  The vaft base and upstream project structure. The userscript metadata identifies this build as based on Helli24's vaft `68.19.2` line.

- **cleanlock — [VideoAdBlockForTwitch](https://github.com/cleanlock/VideoAdBlockForTwitch#credits)**  
  The source metadata points to this project's credits page. Please consult that page for its full contributor and attribution list.

- **ryanbr**  
  Specific upstream changes and ideas are acknowledged in the source comments, including backup-player behaviour and the live-marker ad-break-end logic.

- **arthurbolsoni — [Purple-adblock](https://github.com/arthurbolsoni/Purple-adblock)**  
  The source comments credit Purple AdBlock for the idea and measurement behind the Android-style backup-player approach.

- **TTV-AB contributors**  
  The source comments refer to TTV-AB for playback recovery, player/codec handling, playlist parsing, and related implementation patterns. The exact contributor identities are not fully enumerated in this script; see the upstream project and its own credits for attribution.

- **GosuDRM contributors**  
  Referenced in the source comments for post-ad video-wedge recovery concepts and codec-related issue context.

- **Enhanced Offline maintainers**  
  The additional offline detection, stalled-playlist handling, quality restoration, reload safeguards, and other enhancements in this particular build are identified in the script description and comments as offline reliability enhancements. The uploaded source does not provide a separate maintainer name or a complete per-change author list, so no individual is assigned sole authorship here.

This acknowledgement list is not a replacement for the original projects' license notices or full contributor lists. If you redistribute this script, retain applicable copyright and license notices from the upstream projects and verify each project's license and redistribution requirements.

## Disclaimer

This project is provided as-is, without warranty. Use it at your own discretion. The script modifies Twitch page behaviour and intercepts parts of the browser's player/worker and network-request flow. Disable or remove it if it causes problems. Always review userscripts before installing them, and only install code from sources you trust.
