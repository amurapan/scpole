#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if [[ ! -d node_modules ]]; then npm ci; fi
if [[ ! -f dist/index.html ]]; then npm run build; fi
if [[ -n "${POLE_ELECTRON_BIN:-}" ]]; then exec "$POLE_ELECTRON_BIN" .; fi
if command -v electron >/dev/null 2>&1; then exec electron .; fi
if [[ -f /etc/NIXOS ]]; then
  exec nix shell nixpkgs#electron nixpkgs#yt-dlp nixpkgs#ffmpeg --command sh -c 'YTDLP_BIN="$(command -v yt-dlp)" FFMPEG_BIN="$(command -v ffmpeg)" electron .'
fi
exec npm run desktop
