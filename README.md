# IGNIX Esports

A responsive Free Fire tournament registration website built as a single-page HTML project.

## Files

- `index.html` — website UI, styles, and browser-side demo interactions.
- `netlify.toml` — Netlify static-site deployment configuration.
- `.gitignore` — ignores common local/editor files.

## Deploy on Netlify

1. In Netlify, choose **Add new project → Import an existing project**.
2. Connect/select this GitHub repository.
3. Set the publish directory to `.` (repository root). No build command is required.
4. Deploy. Future commits to the linked branch can trigger automatic deploys.

## Important

The wallet/login behavior in this demo is browser-side only. It is not a real payment system, secure authentication, or server-backed tournament service. Do not use it to collect real payments or sensitive account information.

## Local preview

Open `index.html` in a browser. For a local static server, you can run `python -m http.server 8000` from the repository folder and visit `http://localhost:8000`.
