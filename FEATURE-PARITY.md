# Pole 1.7.0: Reference Feature Parity

Reference: [getsoundcloud.app](https://getsoundcloud.app/) and its feature pages, reviewed on December 13, 2026. This document lists the actual implementation. Full parity with every feature of a third-party service is not claimed, and the UI never presents missing services as working.

## Website

Deployed to [Vercel](https://pole-music.vercel.app/); the web player is available at `/app/`. See [DEPLOYMENT.md](DEPLOYMENT.md) for deployment details.

A standalone `/site/` page with Pole's own visual identity: large typography, animated waveform, interactive mood/lyrics/EQ/theme demos, a synthesized chord preview, feature overview, downloads, free-use notes, FAQ, and release notes. Responsive on mobile, respects reduced motion, and links straight into app sections. No copy or artwork from the reference site was used.

Download buttons fetch real release assets from GitHub Releases. Until a version is published on GitHub, the site offers the latest published release; local builds are not published automatically. iOS/macOS are marked as build-from-source rather than prebuilt verified binaries.

## App Features

| Reference area | Pole implementation | Implementation boundary |
| --- | --- | --- |
| Wave, preferences, mood | Track language filter, freshness, hide likes; history, skips, and super-likes weighting; mood search; genre profile | Rules and metadata only — not neural audio analysis. Language filtering only applies when metadata is present. |
| Moments | Real short preview playback, swipes/arrow keys, like, super-like, jump to full track | Clip position is chosen by duration, not chorus detection. |
| Lyrics & karaoke | LRCLIB, custom text/LRC, multiple timestamps, enhanced LRC word timing, offset, highlighting, click-to-seek | Availability and accuracy depend on LRCLIB; saved lyrics work offline. |
| Equalizer | 10 bands, 11 presets, preamp, auto headroom, GraphicEQ import/export | GraphicEQ is interpolated onto 10 bands; parametric APO filters are not claimed. |
| Effects | Speed, independent pitch, reverb, 8D panning, bass boost, presets, per-track effects | WebAudio/AudioWorklet and native Android DSP use different algorithms; studio-grade time-stretching is not claimed. |
| Video | Attach local MP4/WebM or direct HTTPS video URL, synced playback, loop | No automatic music video catalog. Local files stay on the device; URLs sync. |
| Voice | Browser speech recognition, text input, compound commands (playback, search, timer, volume, effects), system TTS | No offline STT, wake word, LLM chat, custom neural voices, or voice training. Browsers may use cloud speech recognition. |
| Themes | Six built-in themes, live preview with revert, accent color, blurred/dimmed wallpaper, custom CSS | Local themes only; no shared theme store or moderation. |
| Player | Always-on-top Electron mini-window, size restore, hotkeys, real-signal visualizer on web/desktop | Order of five control buttons is customizable via drag or arrows; cover export is a separate button. Native Android spectrum is not implemented. |
| Rooms | Up to 10 participants, invites, public listing on the selected server, queue/voting, synced online track playback | Requires a Pole server reachable by guests. Owner's local files are not redistributed. Not a global network of rooms. |
| Chat | Room and private messages, AES-GCM & ECDH P-256, saved messages, track link sharing | No global accounts, stranger message requests, GIF catalog, or push notifications. Keys are session-scoped without independent identity verification. |
| ListenBrainz & Last.fm | Now playing, scrobble threshold, retry queue, toggle, account setup | Requires your own credentials. Protocols tested with mocked responses; real accounts were not connected during validation. |
| Discord | Real local IPC Rich Presence: track/artist/activity, elapsed time, cover, lyric line, hide when paused, clear status | Requires desktop Discord and your own Application ID; IPC tests use a local mock Discord server. |
| Import | Existing Spotify import, public Yandex Music `users/playlist`, TXT/CSV with quotes and headers, match review before saving | Metadata transfer only, not proprietary audio. Not all Yandex link formats are supported; use text import as fallback. |
| Playlists | Custom cover, duplicate removal, shuffle selected range, save & sync | Data stays in your Pole library. |
| Offline, collection, recap | Local files/downloads, playlists/likes/notes, ZIP backup, sync, listening recap, recognition, radio, crossfade, sleep timer | Preserved and covered by regression tests; availability of external catalogs is not guaranteed. |

Chat requires a WebCrypto secure context: HTTPS, `localhost`, or the native app. The server stores ciphertext and routing metadata; the shared room key is accessible to anyone with the invite. This is not an audited identity-verification system. Room chat lives in server memory until closed or expired; saved messages stay local.

Android scrobbling counts playback in the native foreground service with the screen off. Accumulated scrobbles flush into the app queue on the next activity and submit when connectivity is available. Integration secrets live on the Pole server, never inside native audio settings.

## Out of Scope / Not Ported

- SoundCloud account login with personal subscriptions, comments, and likes. Public SoundCloud search and available streams are already supported.
- STAR, third-party billing, Go+/UQ, and closed server-side features. Access to someone else's subscriptions or infrastructure cannot be granted.
- Proprietary voice models and conversational assistants; global social graph and push notifications.
- Prebuilt signed macOS/iOS releases. An experimental iOS Xcode project is kept in the repo, but version 1.7.0 is not verified on Apple hardware.

## Verification & Reproduction

Commands: `npm run check`, `npm run build`, `npm run test:e2e`, `npm run native:sync`, `node scripts/android-release.mjs`. Detailed results and environment notes are recorded in [VALIDATION.md](VALIDATION.md). New strings were added to all 15 dictionaries; translations are not claimed to be proofread by native speakers.
