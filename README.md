# Ignix Esports

Installable web app (PWA) for free-entry Free Fire MAX tournaments, with real accounts and a shared database on Supabase.

## Files

- `index.html`: the built app that is served (landing page, styles and script)
- `src/app.js`: readable copy of the app's script (the same code, inside `index.html`)
- `manifest.webmanifest`, `sw.js`, icons: installing and offline start
- `supabase/schema.sql`: tables, security rules and server functions, as applied to the database
- `netlify.toml`: Netlify static-site settings

No build step and no packages. If you edit the script, edit it inside `index.html` and keep `src/app.js` the same.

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
