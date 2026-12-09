# Unhooked for LinkedIn

A browser extension that strips the distracting parts out of LinkedIn and keeps it focused on job searching. It's inspired by [Unhook](https://unhook.app/) for YouTube.

> **Beta.** I've only been using it on Firefox, so I have no idea how it works in other browsers. It's built to run in Chrome, Edge and Brave too, but I haven't tried it there.

It's a Manifest V3 extension with no build step, for Firefox (140+) and Chromium browsers.

## Install

Download the latest release from the [Releases page](https://github.com/BadrChoubai/unhooked-linkedin/releases/latest).

- **Firefox:** download the `.xpi` file. Then go to `about:addons` → gear icon → **Install Add-on From File…** and pick it. It's signed by Mozilla, so it stays installed.
- **Chrome / Edge / Brave:** download the `-chrome.zip` file and unzip it. Then go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the unzipped folder.

## Features

Everything is toggled from the toolbar popup. A master switch turns it all off.

**Job search focus**
- Redirect the Home feed (`/feed/`) to Jobs. On by default.
- Redirect My Network to Invitations, which skips "People you may know".
- Focus mode: block every page except an editable allowlist of job-search paths (Jobs, job/people/company search, Messaging, profiles, company pages, invitations, My Items, LinkedIn Learning). Login and settings pages are never blocked.
- Hide promoted job listings.

**Feed**: hide the home feed, promoted/sponsored posts, "Suggested" posts, the "Start a post" box, and reaction/comment counts.

**Sidebars**: hide the feed's right sidebar (news, games, follow suggestions), the feed's left sidebar, and the profile sidebar ("People also viewed").

**Top bar & UI**: hide the Home tab, the Notifications tab, notification badges (and the `(3)` count in the tab title), the messaging pop-up dock, and Premium upsells.

**Daily time limit**: set a number of minutes per day. Only the visible, focused LinkedIn tab counts, so several open tabs aren't double-counted. When you hit the limit, LinkedIn is covered by a full-page block until midnight (local time). Usage is stored only in the browser, for the last 14 days.

## Install for development

**Firefox**
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on…** and pick `manifest.json`.

Temporary add-ons are removed when Firefox restarts. Alternatively, run `npx web-ext run` from this folder to start a Firefox profile with the extension loaded and auto-reloading.

**Chrome / Edge / Brave**
1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this folder.

The extension loads straight from the repo, without a build step. It shows as version 0.0.0 because the real version is stamped in at build time (below).

## Building and releasing

There's one version for the extension, in `package.json`. `npm run build` copies the files that ship into `dist/` and writes `dist/manifest.json` with that version.

- `npm run lint`: builds, then runs Mozilla's `web-ext lint` on `dist/`.
- `npm run pack`: writes an unsigned `artifacts/unhooked-linkedin-<version>-unsigned.zip`. This is the file to upload to the Chrome Web Store or Edge Add-ons.
- `npm run sign`: sends the build to addons.mozilla.org (AMO) for unlisted signing and saves the signed `.xpi` in `artifacts/`. It needs `WEB_EXT_API_KEY` and `WEB_EXT_API_SECRET` set, and a version AMO has never seen, even one that was deleted.

These scripts fetch `web-ext` through `npx` the first time they run. Releases normally go through CI instead.

### CI/CD

`.github/workflows/deploy.yml` runs on GitHub Actions:

- **Every push, on any branch:** syntax-checks the scripts, builds the extension and lints it. The build is uploaded as an artifact of the run and kept for 14 days. This is the way to test a change without signing it:
  - **Firefox:** download the artifact zip from the run's page (or `gh run download`), then `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → pick the zip. It's removed when Firefox restarts.
  - **Chrome:** unzip it, then `chrome://extensions` → Developer mode → **Load unpacked** → pick the folder.
- **Releases:** `npm version patch` bumps `package.json`, commits, and tags `v<version>` (the commit message is set in `.npmrc`). `git push --follow-tags` starts the release. CI checks that the tag matches `package.json`, signs the add-on on AMO as unlisted, and creates a GitHub Release with the signed `.xpi` (a permanent install in Firefox), a zip for Chrome, and an `updates.json`.

Repository settings it needs (Settings → Secrets and variables → Actions):

| Name | Kind | Value |
|---|---|---|
| `WEB_EXT_API_KEY`, `WEB_EXT_API_SECRET` | secrets | AMO API credentials, for signing (AMO Developer Hub → Manage API Keys) |
| `EXTENSION_SELF_UPDATE` | variable | `true` to stamp an `update_url` into signed builds, pointing at `https://github.com/<owner>/<repo>/releases/latest/download/updates.json`. Only set this if the repo is public, because Firefox can't download release assets from a private repo. Without it, the add-on is still signed and released, but you install each new version by hand. |

To install a release in Firefox, open its `.xpi` from the GitHub Release. The `update_url` is fixed in each signed build, so a copy installed before `EXTENSION_SELF_UPDATE` was set won't update itself. Install the first release made with it by hand, and later ones arrive automatically.

The Chrome Web Store isn't automated. Upload the zip from `npm run pack` by hand.

## How it works

| File | Role |
| --- | --- |
| `src/settings.js` | Option list, defaults and storage helpers, shared by the content script and the popup |
| `src/content.js` | Runs on every LinkedIn page: sets `data-ul` / `data-ul-page` on `<html>`, handles redirects, focus mode, the time limit and the blocking overlay, and marks "Promoted"/"Suggested" posts by their label text |
| `src/content.css` | The hiding rules, each gated on a `data-ul` token |
| `popup/` | The toolbar popup |

Settings and daily usage live in `storage.local`, in this browser only. Versions up to 0.1.5 kept settings in `storage.sync`; they're copied over the first time a newer version loads.

LinkedIn is a single-page app, so the content script polls for URL changes every 400 ms rather than relying on page loads.

## When LinkedIn changes its markup

Most hiding is CSS keyed on LinkedIn's class names and `data-*` attributes, which change from time to time. When something stops being hidden:

1. Right-click it on LinkedIn and choose **Inspect**.
2. Find a stable selector for it. Since LinkedIn's 2026 redesign most class names are scrambled (`makjr9 makke0`), so prefer link targets (`a[href*="currentJobId="]`), icon ids (`svg[id^="bell-"]`), `aria-label`s, `componentkey`s and `data-testid`s.
3. Add it to the matching `:is(...)` list in `src/content.css` and reload the extension.
4. Run `npm test`, and add a check for it to `test/run.js` with a trimmed page in `test/pages/`.

To check the rules against a real page, save it from the browser console with `copy(document.documentElement.outerHTML)` into `fixtures/` (git ignores it, since it contains your personal data) and run `npm test -- fixtures/page.html`. It lists which headings and job cards end up hidden.

Promoted and Suggested posts are found by their label text, then hidden via the nearest post container listed in `POST_SEL` in `src/content.js`. Job cards use `JOB_SEL`. The label matching is English-only for now.

The redirects, focus mode and time limit depend only on URLs, so they don't break when the markup changes.
