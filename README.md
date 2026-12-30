# Ignix Esports

Installable web app (PWA) for a Free Fire MAX tournament platform.
**This is a demo:** no real money, no SMS, no server.

## Files

- `index.html`: the whole app (landing page, login, screens, styles and logic)
- `manifest.webmanifest`: install name, colours and icons
- `sw.js`: service worker that keeps an offline copy
- `icon-192.png`, `icon-512.png`, `icon-maskable.png`, `apple-touch-icon.png`: app icons
- `netlify.toml`: Netlify static-site settings

No build step and no packages to install.

## How it behaves

- In a browser: a landing page with a **Download App** button.
- Installed on the home screen: opens straight into login or the app.
- Login: any valid Indian mobile number. The code is shown on screen.
- Data is saved in the browser (`localStorage` key `ignix_demo_v1`), separately on each device.
- Admin panel: Profile → Admin panel (demo). It has no password.
- Private tournament code: `IGNIX1`

## Not built yet

Server, shared database, real OTP, payments and secure admin login.
Do not use this to collect real payments or sensitive information.

## For anyone editing (people or AI tools)

- Keep the files in the top level; the app expects them there.
- Pass any user-typed text through `esc()` before showing it.
- Keep the demo labels until there is a real backend.
- If you add or rename a file the app needs offline, update `FILES` and `CACHE` in `sw.js`.
- Test locally with `python -m http.server 8000`, then open `http://localhost:8000`.

## Live copy

https://ignix-esports-app.vercel.app was uploaded to Vercel by hand. It does not update when this repository changes.
