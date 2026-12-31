# Ignix Esports

Installable web app (PWA) for free-entry Free Fire MAX tournaments, with real accounts and a shared database on Supabase.

## Files

- `index.html`: the landing page, login screen, app shell and styles (loads `src/app.js`)
- `src/app.js`: the app's script
- `manifest.webmanifest`, `sw.js`, icons: installing and offline start
- `supabase/schema.sql`: tables, security rules and server functions, as applied to the database
- `netlify.toml`: Netlify static-site settings

No build step and no packages.

## How it works

- In a browser: a landing page with a **Download App** button. Installed: opens straight into login or the app.
- Login: email and password (Supabase Auth). No email service is set up, so a database trigger
  (`confirm_email_on_signup`) marks new accounts as confirmed. Email addresses are not verified.
- Organiser: an account listed in the `public.admins` table gets Profile → Admin panel.
- Entry is always free. The app takes no payments. Prizes, if any, are paid by the organiser outside the app.

## For anyone editing (people or AI tools)

- The key in the app is Supabase's **publishable** key and is meant to be public.
  Never add a `service_role` or secret key to this repository.
- Security comes from the database rules. Any new table needs row level security and explicit grants.
- Pass user-typed text through `esc()` before showing it.
- Do not add entry fees, deposits or wagering. Paid-entry prize games are banned in India.
- If you add or rename a file needed offline, update `FILES` and `CACHE` in `sw.js`.

## Not built yet

SMS login, password reset by email, and account self-deletion.


## Free demo wallet

`index.html` includes a free demo coin wallet. The balance is stored only in the browser's `localStorage` under `ignix_demo_coins` (starts at 100; "Claim +10" and reset buttons). Demo coins have no cash value: there is no buying, deposit, entry fee, wagering or withdrawal, in line with the warning above.

Backend note: `localStorage` is per-device and user-editable, so it is not a real wallet. If shared, persistent demo balances are ever needed, a real backend is required - use Supabase (a table with row level security, explicit grants and server-side functions that validate every balance change; never trust a balance sent by the client, and never put a `service_role` key in this repo). Keep coins non-cash and free.
