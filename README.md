# Dashboard

Benji's personal time tracking and envelope budget at https://dashboard.benjiwallis.xyz, a web app that runs on his own server and opens from Thunderbird's Spaces toolbar, any browser, or a phone home screen.

- **Time**: a shift calendar (day, week and month views, drag to log or move shifts), a shift list, clients and projects with rates, a clock in/out timer, and copy-and-mark-invoiced for billing.
- **Budget**: an envelope budget that works like Actual Budget (multi-month Budgeted / Spent / Balance, income held for next month, overspending rolls into next month), account registers, payee rules, and a read-only bank feed from an [Akahu](https://www.akahu.nz) personal app, synced by the server every three hours.

## Layout

- `server/`: the server, [PocketBase](https://pocketbase.io) plus:
  - `pb_migrations/`: the collections (`cs_<store>`, each record `{key, data}`), no public sign-ups, batch API on.
  - `pb_hooks/`: the Akahu sync (cron and `POST /api/callsheet/akahu-sync`) and `GET /api/callsheet/health`.
  - `pb_public/`: the web app (plain HTML/JS/CSS, no build step).
  - `Dockerfile`: what Coolify builds. Data lives in `/pb/pb_data` (persistent volume).
- `src/`: the Thunderbird add-on. It only adds the Time and Budget space buttons pointing at the server (address set in its options) and can export data left over from the pre-2.1 local version.

## Run the server

Deploy `server/` with its Dockerfile (Coolify: build pack Dockerfile, base directory `/server`, port 8090) with:

- a persistent volume at `/pb/pb_data`
- `AKAHU_APP_TOKEN` and `AKAHU_USER_TOKEN` environment variables (from my.akahu.nz → Developers)

Then open `/_/` once to create the admin (superuser) account. The first-run link is printed in the container log. In **Collections → users**, add your own user, which is the one you sign in to the dashboard with. Turn on scheduled backups under **Settings → Backups**.

## Add-on

Download the newest `.xpi` from [`dist/`](dist), then in Thunderbird open **Tools → Add-ons and Themes**, click the gear and choose **Install Add-on From File**. Updates install automatically from [`updates.json`](updates.json).

To release: change `src/`, bump `version` in `src/manifest.json`, run `./build.sh`, commit and push to `main`.

Never commit personal data (exports, tokens, `src/data/`).
