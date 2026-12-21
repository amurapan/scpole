# Website Deployment

Production: https://pole-music.vercel.app/

Web player: https://pole-music.vercel.app/app/

Vercel project: `meitantei/pole-music`. Deployed on December 13, 2026.

## Redeploying

```sh
npm ci
npm run build:site
vercel link --project pole-music --scope meitantei --yes
vercel deploy --prebuilt --prod --yes --scope meitantei --project pole-music
```

`build:site` creates a separate build in `.vercel/site-build` and a Build Output API bundle in `.vercel/output`. Only compiled HTML, JS, CSS, fonts, icons, and license files are published. The main `dist` output for Android/Electron stays untouched. Runtime data, signing keys, environment variables, and the backend server are never uploaded.

The landing site is served at `/` and the player at `/app/`; its service worker and installed PWA scope are limited to `/app/`. Download buttons point to the latest published GitHub Release. Deploying the website does not publish a new GitHub Release.

Vercel hosts only the static site and browser UI. The Pole backend (extractors, rooms, and integration secrets) is not deployed there; the web player connects to a server configured by the user. Local file import and playback work directly in the browser.

## Live Verification

Vercel reports `Ready` in `production`. `/`, `/app/`, the manifest, and the service worker return HTTP 200. Desktop and mobile layouts, the mobile menu, site-to-player handoff, WAV import/playback, and offline reload after service worker installation were verified in Chromium.
