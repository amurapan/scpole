# Third-party components

The MIT license at the repository root applies to original Pole source code, not to third-party dependencies or music.

- React / React DOM, Vite, TypeScript, Electron, Express, Dexie, Zustand, Capacitor, fflate: see the license included in each installed npm package. Package versions are locked in `package-lock.json`.
- Lucide icons: ISC, https://lucide.dev/license.
- hls.js (desktop HLS streaming): Apache-2.0, https://github.com/video-dev/hls.js, license bundled in `public/HLS-LICENSE.txt`.
- Manrope font: SIL Open Font License 1.1, included in `node_modules/@fontsource-variable/manrope/LICENSE` and `public/Manrope-OFL.txt`.
- Android provider wrapper: youtubedl-android 0.18.1, GPL-3.0, https://github.com/yausername/youtubedl-android/tree/0.18.1. Its license is included in `licenses/GPL-3.0.txt`. The combined Android application is distributed under GPL-3.0; original Pole source remains additionally available under MIT. The wrapper bundles Python, yt-dlp and QuickJS; FFmpeg is bundled by its matching ffmpeg module. Source and reproducible native build instructions: https://github.com/yausername/youtubedl-android/blob/0.18.1/BUILD_PYTHON.md and https://github.com/yausername/youtubedl-android/blob/0.18.1/BUILD_FFMPEG.md.
- AndroidX Media3: Apache License 2.0, https://github.com/androidx/media.
- yt-dlp 2026.12.06 (Android zipapp and desktop sidecars): https://github.com/yt-dlp/yt-dlp/tree/2026.12.06. Version and SHA-256 digests are pinned in `scripts/extractor-version.json`. The original source is Unlicense; standalone executable bundles have additional third-party license obligations documented upstream.
- FFmpeg and ffprobe: GPL-enabled builds from https://github.com/yt-dlp/FFmpeg-Builds. Build configuration and source references are available in that repository; FFmpeg source is at https://github.com/FFmpeg/FFmpeg. `scripts/fetch-tools.mjs` preserves upstream checksums and available license files with the sidecars. Any redistribution of GPL binaries requires the distributor to satisfy the corresponding-source and other license requirements for the actual included build and linked components.
- Electron distributions contain Chromium and other components; their license files are retained in the desktop package.

The app icon and CSS illustrations are original. The test audio is a generated 220 Hz sine wave. No commercial audio catalogue, artist artwork, or demo music is redistributed in the application. Remote artwork and audio are fetched only while using the selected source. Optional library synchronization uses the user-selected server.

Music recognition fingerprint generation is adapted from [shazamlite](https://github.com/danielytuk/shazamlite), copyright (c) 2026 Daniel Richard Todd Back, MIT. The license is included at `src/core/recognition/LICENSE-shazamlite`. Pole uses an unofficial Shazam recognition interface; it is not affiliated with or endorsed by Shazam or Apple. Only an audio fingerprint is sent after an explicit recognition action; captured PCM stays in memory and is discarded.

QR generation uses qrcode (MIT); QR decoding uses jsQR (Apache-2.0). Their notices are included with the bundled dependency licenses.

- PT Serif Italic by ParaType, SIL Open Font License 1.1. See `licenses/PT-Serif-OFL.txt`.
