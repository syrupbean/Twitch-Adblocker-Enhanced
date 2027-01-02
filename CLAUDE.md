# Updating this script with Claude

`vaft-enhanced.user.js` is a Twitch ad-blocking userscript that the owner installs in Tampermonkey. It is based on
Helli24's TwitchAdSolutions. Explain changes and next steps in plain
language.

## Rules

- The current version is considered stable. Change only what was asked for. No refactoring, reformatting or clean-up.
- Never remove or weaken ad blocking. If a request needs a change to ad detection or stripping (`processM3U8`,
  `stripAdSegments`, `hasAdTags`, the `AdSignifiers` list and similar), say so first.
- Do not make the `twitch-maf-ad` or `twitch-trigger` markers match in any attribute order. Both appear on ad-free streams,
  so the script would treat every stream as a permanent ad break.
- Before adding or changing an ad marker, compare with the current Helli24 and ryanbr versions of TwitchAdSolutions.
- Since 68.25.0 the script is Helli24's vaft 68.24.2 plus the owner's additions. To bring in newer fixes, do a three-way merge
  with Helli24's 68.24.2 as the common base. Never copy in their `@updateURL`, `@downloadURL`, `@name` or `@namespace` lines.
- The owner prefers Source quality.
- Keep the file name `vaft-enhanced.user.js`. Tampermonkey needs the `.user.js` ending.
- The script uses Windows line endings (CRLF). Keep them, or the diff shows every line as changed.
- Functions listed as `${name.toString()}` in the worker template run inside a web worker. They can only use what the
  worker has, and any new helper they call must be added to that list.
- The project is GPL-3.0-only, because part of it comes from cleanlock's GPL-3.0 project. Keep that license, and do not edit the
  text in `LICENSE`. Only bring in code whose license allows it, and add its notice to `THIRD-PARTY-LICENSES.md`.
- Keep all copyright and credit notices in `NOTICE.md`, `THIRD-PARTY-LICENSES.md`, `README.md` and the script header.

## Making an update

1. Run the tests before changing anything: `node vaft-tests/run-tests.mjs` (needs Node 18+, no install step).
   There should be 0 failures. GitHub also runs them on every pull request.
2. Make the change. For a bug, add a test that fails first.
3. Raise the version number in every place it appears. Since 7.0 the script has the owner's own numbers (7.1 for a fix or small
   addition, 8.0 for a big version); 68.x is older. Never go lower again: Tampermonkey would stop updating.
   - script: `@version`, the comment beside `ourTwitchAdSolutionsVersion`, and the "loading" console message
   - `README.md` (the top line and the Project Information table) and `NOTICE.md` (two places)
   - Not in `@name`: the title stays `Twitch Adblocker Enhanced`, with no version number. Tampermonkey can treat a new
     name as a separate script.
   - Leave version numbers in the script's other comments alone. They record when something was changed.
   - Add an entry at the top of `CHANGELOG.md`, in plain language. It is published after the merge, so write it for users.
4. Run the tests again, and check that `git diff --stat` shows only the lines you meant to change.
5. Open a pull request against `main` that says what changed and what was not tested. Do not push to `main` or merge
   it; the owner approves it.

The tests use simulated Twitch responses. Passing them does not prove that something works on live Twitch, so say that.

## After the owner merges

The owner wants the changelog published after every merge. `.github/workflows/release.yml` does this: when the version went up,
it publishes that version's `CHANGELOG.md` entry as a GitHub release. Check that it ran, and show the owner the changelog.

The script header has `@updateURL` and `@downloadURL` lines pointing at `vaft-enhanced.user.js` on this repository's `main`
branch. They only work while the repository is public. Check whether it is:

- Public: Tampermonkey installs the new version by itself, so merging publishes it. It only does so when `@version` went up.
- Private: the owner opens `vaft-enhanced.user.js` on GitHub, copies it, and pastes it over the script in Tampermonkey.

Keep both lines pointing at the owner's repository, and never change `@name` or `@namespace`. If the repository or file is
renamed, update the lines. Do not make the repository public unless the owner asks.
