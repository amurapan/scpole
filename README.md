<div align="center">

<a href="https://pole-music.vercel.app/">
  <img src="docs/images/banner.png" alt="Pole — music, set free." width="100%" />
</a>

<br />
<br />

**A personal music player for Android, Linux, Windows, and the Web.**<br />
Local files, YouTube and SoundCloud streaming, synced lyrics, a 10-band equalizer, themes, and listening rooms —<br />
with no subscriptions, ads, or third-party cloud lock-in.

<br />

[![Version](https://img.shields.io/badge/version-1.7.2-ff653a?style=flat-square&labelColor=1b1e21)](https://github.com/amurapan/scpole/releases/latest)
[![Check](https://img.shields.io/github/actions/workflow/status/amurapan/scpole/check.yml?branch=main&style=flat-square&label=CI&labelColor=1b1e21)](https://github.com/amurapan/scpole/actions/workflows/check.yml)
[![Platforms](https://img.shields.io/badge/platforms-Android%20%7C%20Linux%20%7C%20Windows%20%7C%20Web-2c3136?style=flat-square&labelColor=1b1e21)](#downloads)
[![Languages](https://img.shields.io/badge/languages-15-2c3136?style=flat-square&labelColor=1b1e21)](#features)
[![License](https://img.shields.io/badge/license-MIT-2c3136?style=flat-square&labelColor=1b1e21)](LICENSE)

<br />

[**Website**](https://pole-music.vercel.app/) ·
[**Web Player**](https://pole-music.vercel.app/app/) ·
[**Download**](https://github.com/amurapan/scpole/releases/latest) ·
[Screenshots](#screenshots) ·
[Features](#features) ·
[Quick Start](#quick-start) ·
[Architecture](#project-structure)

</div>

---

## Screenshots

<p align="center">
  <img src="docs/images/home-desktop.webp" alt="Pole Home screen on desktop" width="100%" />
  <br />
  <sub><b>Home</b> — calm surfaces, streamlined sidebar, demo collection, and floating mini-player</sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/player-desktop.webp" alt="Pole expanded player with waveform" />
      <br />
      <sub><b>Expanded Player</b> — track waveform, A–B segment loop, and ambient cover glow</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/lyrics-desktop.webp" alt="Synchronized lyrics and visualizer" />
      <br />
      <sub><b>Lyrics &amp; Sing-Along</b> — LRCLIB auto-match, word highlighting, timing offset, and visualizer</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/search-desktop.webp" alt="Multi-source search and genres" />
      <br />
      <sub><b>Search &amp; Sources</b> — local library, YouTube, SoundCloud, and genre starters</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/studio-desktop.webp" alt="Pole Studio with personal wave and sound profile" />
      <br />
      <sub><b>Studio</b> — personal wave, sound profile, 30-second Moments, and voice commands</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/images/themes-desktop.webp" alt="Six built-in themes in Pole" width="100%" />
  <br />
  <sub><b>Themes &amp; Appearance</b> — 6 built-in themes, live preview with revert, accent colors, wallpapers, and custom CSS</sub>
</p>

<br />

<table>
  <tr>
    <td width="205" align="center" valign="middle">
      <img src="docs/images/home-mobile.webp" alt="Pole Home screen on mobile" width="185" />
    </td>
    <td width="205" align="center" valign="middle">
      <img src="docs/images/player-mobile.webp" alt="Pole expanded player on mobile" width="185" />
    </td>
    <td width="205" align="center" valign="middle">
      <img src="docs/images/lyrics-mobile.webp" alt="Pole lyrics view on mobile" width="185" />
    </td>
    <td valign="middle">
      <h3>Native Android</h3>
      <p>
        The same React/TypeScript interface runs inside <b>Capacitor</b> powered by native
        <b>Media3 ExoPlayer</b> and <b>MediaSessionService</b>:
      </p>
      <ul>
        <li>True background playback, native queue outside WebView, media notification, and audio focus.</li>
        <li>Bundled source extractor (<code>yt-dlp</code> &amp; FFmpeg) — works with no server, API key, or running PC.</li>
        <li>10-band equalizer with named profiles and automatic headphone pairing.</li>
        <li>Quick Settings tile for <i>Recognize Music</i> (Android 10+ supports internal audio capture).</li>
        <li>System bar safe areas, theme-matched status bar icons, and Material You colors (Android 12+).</li>
      </ul>
    </td>
  </tr>
</table>

---

## Features

| Area | What's Included |
| --- | --- |
| **Player &amp; Queue** | Reorderable queue, track/queue/**A–B segment** repeat, waveform scrubbing for demo and local files, shuffle, playback speed, sleep timer with fade-out, keyboard shortcuts, and a dedicated Electron mini-player window. |
| **Personal Library** | Import MP3, FLAC, M4A, OGG, WAV, and other system-supported formats with tags and cover art; SHA-256 deduplication, custom tags, playlist folders, notes, timestamp bookmarks, and last 30 queue snapshots. |
| **Search &amp; Sources** | Search **YouTube** and **SoundCloud** with cross-source grouping, direct AAC/HLS streaming, next-track prewarming, track radio, auto-continue queue, and explicit offline saving. |
| **Sound Studio** | 10-band EQ, 11 presets, **GraphicEQ** import/export, preamp, RMS loudness normalization, 0–12 s crossfade, independent pitch shift, reverb, 8D panning, and bass boost. Effects can be saved per track. |
| **Lyrics &amp; Video** | Automatic **LRCLIB** matching (preferring synced lyrics), custom LRC &amp; enhanced LRC, line/word highlighting, timing offset, click-to-seek lines, and offline storage. Attach local MP4/WebM or direct HTTPS video synced to music. |
| **Music Recognition** | Identify 12-second snippets via microphone or app audio capture (Android 10+). Fingerprints are computed locally — raw audio is never saved or uploaded. |
| **Your Space** | Rule-based *My Wave* with preferences, mood search, genre profile, super-likes, 30-second *Moments*, listening recap with PNG share card, and a large-control Drive mode. |
| **Rooms &amp; Chat** | Listen together with up to 10 participants: link or QR invites, guest song requests &amp; voting, synced online playback for the host's track, and encrypted room/DM chat (AES-GCM / ECDH P-256). |
| **Import &amp; Integrations** | Import playlists from **Spotify** (URL or `playlists.json`), public **Yandex Music** playlists, and TXT/CSV lists with match preview. **ListenBrainz**, **Last.fm**, and local **Discord Rich Presence** (off by default). |
| **Themes &amp; Languages** | 6 themes, live preview with revert, custom accent, wallpaper, custom CSS, **15 built-in languages** (including RTL Arabic), browser voice/text commands, and an offline PWA shell. |

> [!NOTE]
> Pole is built for a single owner and their personal devices. Proprietary services, third-party subscriptions, Spotify/SoundCloud account sync, and offline speech models are intentionally not included. See [FEATURE-PARITY.md](FEATURE-PARITY.md) for exact scope and limits.

---

## Downloads

Published binaries are available on [GitHub Releases](https://github.com/amurapan/scpole/releases/latest) (the latest published release may lag behind source version `1.7.2`). Local release artifacts are written to `release/`.

| Platform | File | Notes |
| --- | --- | --- |
| **Android** | `Pole-1.7.2-android.apk` | Signed non-debug release APK (~202 MB, bundled `yt-dlp` &amp; FFmpeg) |
| **Linux x64** | `Pole-1.7.2-linux-x64.tar.gz` | Extract and run `./pole-music` (~316 MB). For NixOS, see [below](#nixos) |
| **Windows x64** | `Pole-1.7.2-windows-x64.zip` | Portable ZIP: extract the **entire** archive and run `Pole/Pole.exe` (~339 MB) |
| **Web / PWA** | [`pole-music.vercel.app/app/`](https://pole-music.vercel.app/app/) | Run directly in the browser (`Pole-1.7.2-web.zip` for self-hosting) |
| **Source** | `Pole-1.7.2-source.zip` | Clean source archive without dependencies, tools, or signing keys (~15 MB) |

> [!TIP]
> **Listen right away:** install the app, open **Search**, and look up any track or artist. YouTube and SoundCloud playback requires no server URL, API key, account, or running PC. Use *Save offline* for listening without a connection.

> [!WARNING]
> **Upgrading from APK 1.0.0:** version `1.0.0` was signed with a debug key. Releases `1.1.0+` use a persistent release keystore in `.signing/`. Export a ZIP backup with audio or sync your library before removing `1.0.0`. Updates within `1.1.0–1.7.2` install in place and preserve data.

---

## Quick Start

Requires **Node.js 22.21+** and **npm**. Dependencies are locked in `package-lock.json`.

```bash
npm ci
npm run build
npm run tools:fetch -- linux  # or: win
npm run desktop
```

The desktop app automatically starts a local server on `127.0.0.1:47832` (localhost only) and keeps its generated access token in Electron's user data directory. Do not change this port for an existing installation — IndexedDB is origin-scoped.

```bash
# UI development server (http://localhost:5198)
npm run dev

# Serve production build with API backend (http://127.0.0.1:47832)
npm run build
npm run server
```

In a regular browser, enter the server URL and the token from `.data/access-token` in Settings. Local audio import and playback also work without a server.

### NixOS

The standard Linux tarball targets glibc distributions. On NixOS, run from source with nixpkgs Electron and tools:

```bash
nix shell nixpkgs#electron nixpkgs#yt-dlp nixpkgs#ffmpeg --command \
  sh -c 'YTDLP_BIN="$(command -v yt-dlp)" FFMPEG_BIN="$(command -v ffmpeg)" electron .'
```

### Wi-Fi Sync &amp; Handoff

1. On your computer, open **Settings → Phone over Wi-Fi → Allow phone connection**.
2. Connect your Android phone to the same home network.
3. Scan the personal QR code under **Continue on another device** (or enter the URL and token manually).
4. Open **Configure library sync → Save &amp; test**.

Wi-Fi access is disabled by default and lasts for the current app session. For access over the internet, deploy an HTTPS server below.

<details>
<summary><b>Docker &amp; Self-Hosted Sync Server</b></summary>

<br />

```bash
docker compose up -d --build
docker compose exec pole cat /data/access-token
```

The server listens on `127.0.0.1:47832` and persists data in the `pole-data` Docker volume. For public HTTPS via Caddy:

1. Point your domain's DNS to your VPS and open ports `80` and `443`.
2. Copy `.env.example` to `.env`, set `POLE_DOMAIN` and `POLE_ORIGINS`.
3. Run `docker compose --profile public up -d --build`.
4. Enter `https://your-domain` and the shared access token in each app's Settings.

Without Docker:

```bash
npm ci
npm run build
HOST=0.0.0.0 POLE_ORIGINS=https://music.example.com npm run server
```

| Variable | Default | Description |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Server bind interface |
| `PORT` | `47832` | Listen port |
| `POLE_DATA_DIR` | `.data` | Library database, token, and audio storage |
| `POLE_TOKEN` | generated | Access token (minimum 24 characters) |
| `POLE_ORIGINS` | empty | Comma-separated allowed CORS web origins |
| `POLE_CACHE_GB` | `10` | Soft cap for cached external audio |
| `YTDLP_BIN` | `yt-dlp` | Path to `yt-dlp` executable |
| `FFMPEG_BIN` | `ffmpeg` | Path to `ffmpeg` (`ffprobe` expected alongside) |
| `YTDLP_COOKIES` | unset | Optional local `yt-dlp` cookies file |

Auto-sync runs 10 seconds after launch and every 2 minutes while visible and online. Conflicts resolve by `updatedAt` with `If-Match` revision checks, and deletions propagate as tombstones. Cookies are never uploaded from the app or included in backups.

</details>

---

## Project Structure

```mermaid
flowchart LR
  UI["React / TypeScript UI"] --> Web["Web / PWA<br/>(IndexedDB + WebAudio)"]
  UI --> Desk["Electron Desktop<br/>(IPC + mini-window + Discord RPC)"]
  UI --> Mob["Capacitor Android<br/>(ExoPlayer + MediaSessionService)"]
  Desk --> Srv["Local / Self-Hosted Server<br/>(Express + yt-dlp + FFmpeg)"]
  Web -. "optional" .-> Srv
  Mob -. "Wi-Fi / HTTPS" .-> Srv
  Mob --> Ext["YouTube · SoundCloud · LRCLIB · Shazam"]
  Srv --> Ext
```

| Directory | Purpose |
| --- | --- |
| `src/core/` | Data schema, IndexedDB, import/export, sync engine, API client, and audio engine |
| `src/components/` | Player, Studio, lyrics, library, rooms, settings, and accessible dialogs |
| `src/locales/` | Offline translation catalogs for 15 languages |
| `site/` | Standalone landing site with interactive demos (deployed to Vercel) |
| `server/` | Authenticated API, atomic library storage, signed stream URLs, `yt-dlp`, and rooms |
| `electron/` | Sandboxed desktop main process, local server bootstrap, preload bridge, and Discord IPC |
| `android/` | Android project with native `PlaybackService` and `PoleAudioPlugin` |
| `ios/` | Experimental Xcode project (AVPlayer module; not part of verified releases) |
| `tests/` | Unit, server, browser (Playwright), and native Android tests |
| `scripts/` | Site builder, icons, offline shell, verified `yt-dlp`/FFmpeg fetcher, release tooling |

---

## Build &amp; Checks

```bash
npm run check           # TypeScript, unit/server tests, and all 15 locale catalogs
npm run build           # Production build + bundled licenses + service worker
npm run build:site      # Standalone website output in .vercel/site-build
npx playwright install chromium
npm run test:e2e        # End-to-end tests (uses ports 5198, 5200, and 47839)
```

<details>
<summary><b>Packaging Linux, Windows &amp; Android Releases</b></summary>

<br />

```bash
# Desktop packages
npm run dist:linux
npm run dist:win

# Android debug APK (JDK 21+, Android SDK 36, Build Tools 36.0.0)
npm run native:sync
cd android && ./gradlew assembleDebug

# Signed Android release APK (creates/uses keystore in .signing/)
npm run android:release
```

`.signing/` is excluded from Git, Docker, and source archives — keep a private backup of it so future APK updates can install over existing installations. To use your own keystore, set `POLE_SIGNING_PROPERTIES`.

GitHub Actions [`Build applications`](.github/workflows/build.yml) builds Linux, Windows, and Android packages (including emulator smoke/layout checks), while [`Check`](.github/workflows/check.yml) runs type checks, tests, and Playwright on every push and PR.

</details>

<details>
<summary><b>Localization &amp; Source Extractors</b></summary>

<br />

Pole ships with 15 offline languages: Russian, English, Spanish, French, Japanese, Chinese (Simplified), Portuguese, German, Italian, Korean, Arabic (RTL), Hindi, Turkish, Indonesian, and Ukrainian. Language switching works without interrupting playback. Translations are machine-assisted with key navigation terms reviewed; full native proofreading is not claimed.

`npm run tools:fetch` and `npm run native:sync` download pinned `yt-dlp`, FFmpeg, and ffprobe binaries and verify their SHA-256 checksums (see `scripts/extractor-version.json`). Binaries are not stored in Git.

</details>

<details>
<summary><b>Limitations &amp; Scope</b></summary>

<br />

- Direct playback of **Spotify**'s licensed catalog without login/Premium is not supported — playlist import transfers metadata and matches tracks on YouTube/SoundCloud.
- YouTube and SoundCloud use unofficial extractors; upstream changes, IP blocks, region locks, or login walls may break playback. DRM and paywalls are never bypassed.
- Limits: external streams up to 250 MB / 6 hours; local imports up to 250 MB per file; ZIP audio export up to 512 MB.
- *My Wave*, mood search, and radio use local rules, metadata, and history — not audio-analysis neural networks.
- Voice commands rely on browser speech recognition; offline STT and LLM assistants are not bundled.
- ListenBrainz, Last.fm, and Discord integrations require your own accounts/Application ID and are disabled by default.
- Encrypted room chat requires a WebCrypto secure context (HTTPS, `localhost`, or native app).

See [FEATURE-PARITY.md](FEATURE-PARITY.md) and [VALIDATION.md](VALIDATION.md) for full details.

</details>

<details>
<summary><b>Changelog (1.7.2 – 1.3.0)</b></summary>

<br />

### 1.7.2

- Refreshed UI across the app: calmer surfaces, hairline borders, simplified sidebar, Home page, mini-player, and expanded player. A–B segment loop and Listen Together controls moved into the expanded player's *More* menu.
- Automatic LRCLIB lyrics lookup when opening the lyrics sheet, prioritizing synced lyrics, stripping noisy title/artist suffixes, adding a fallback text query, and smoothing active-line scrolling.
- Fixed Home heading overlap, mobile source-tab horizontal overflow, transparent mobile bottom navigation, and mobile lyrics sheet alignment.

### 1.7.1

- Interactive landing site with six demo instrumental tracks, click-to-seek lyrics, loop toggle, effect comparison, and compound demo commands.
- *Open player* keeps playback alive across the same-tab transition; demo tracks stay out of personal history and never replace your saved queue.
- Refreshed Home, Studio, Search, Library, and player styling with generated artwork for tracks missing covers.
- A–B segment repeat and waveform rendering for demo and local files (up to 24 MB, under 1000 s).

### 1.7.0

- Dedicated responsive `/site/` landing page with interactive demos and GitHub Releases downloads.
- *Your Space*: preference-driven wave, mood search, genre profile, super-likes, and 30-second *Moments*.
- LRCLIB and custom LRC/enhanced LRC lyrics with word-level highlighting, offset, and offline storage.
- Expanded audio engine: 11 EQ presets, GraphicEQ, preamp, speed, independent pitch, reverb, 8D pan, bass boost, and per-track effects.
- Six themes, live preview, accent colors, wallpapers, custom CSS, voice/text commands, synced MP4/WebM/HTTPS video, spectrum visualizer, Electron mini-window, and keyboard shortcuts.
- Listening rooms (up to 10 people) with encrypted chat and shared queue; ListenBrainz, Last.fm, and Discord RPC; Yandex Music &amp; TXT/CSV playlist import; playlist covers and duplicate removal.

### 1.6.1

- Android safe-area handling and theme-matched system bar icon colors.
- Compact library header, scrollbar-free filter tabs, and fixed layout breakpoint between 701–760 px.
- Two-column landscape player, fullscreen mobile queue, and proper Android Back button handling.

### 1.6.0

- Three top-level sections (**Home**, **Search**, **My Music**), calmer Material 3 styling, smooth player transitions, and swipe-down dismiss gesture.
- Virtualized long lists, preserved scroll position, and lazy-loaded secondary tools.
- Audio prewarming (shared 192 MiB Android streaming cache), direct SoundCloud AAC/HLS path, and Android YouTube HLS fast path.

### 1.5.0

- *Recognize Music* (on-device Shazam-compatible fingerprint, mic + Android 10+ app capture + Quick Settings tile).
- Track radio, auto-continue queue, and cross-source version grouping.
- *My Collection* (notes, tags, folders, bookmarks, last 30 queues, natural local search), Drive mode, *Listen Together* LAN rooms, and QR device handoff.
- Android 10-band EQ with headphone profiles, RMS normalization, and 0–12 s crossfade.

### 1.4.0

- 15 built-in offline languages (including RTL Arabic), direct YouTube/SoundCloud search with 5-minute caching, and genre/mood starter catalog.
- Automatic refresh of expired Android stream URLs and updated `yt-dlp`.

### 1.3.0

- Progressive YouTube/SoundCloud streaming without waiting for full downloads; YouTube/SoundCloud/Spotify (`playlists.json`) playlist import.
- Material Design 3 with Material You on Android 12+ and *My Pole* listening recap with PNG share card.

</details>

---

## Documentation &amp; Licenses

- [FEATURE-PARITY.md](FEATURE-PARITY.md) — feature scope and honest limitations
- [VALIDATION.md](VALIDATION.md) — automated and device verification results
- [DEPLOYMENT.md](DEPLOYMENT.md) — Vercel static site deployment guide
- [THIRD-PARTY.md](THIRD-PARTY.md) — dependency and bundled tool licenses

Original Pole source code is licensed under the [MIT License](LICENSE). **Manrope** and **PT Serif** fonts are distributed under the SIL Open Font License.

<br />

<div align="center">
  <img src="public/icon.svg" alt="Pole icon" width="40" />
  <br />
  <sub>Built for calm, personal listening.</sub>
</div>
