# Dashboard (web app + Thunderbird add-on) — dashboard.benjiwallis.xyz

Benji's personal time and budget app (internal code names still say callsheet: the add-on id, `cs_` collections and `/api/callsheet/*`; leave those). Public repo; never commit personal data (no exports, tokens or `src/data/`).

- `server/` is the app: PocketBase (`Dockerfile`), `pb_migrations/` (collections `cs_<store>`, each record `{key, data}`, record id = first 15 hex of sha256(`<store>:<key>`) so writes are upserts), `pb_hooks/` (Akahu sync on the server, tokens from env), `pb_public/` (web app, plain JS, no build step: `time.*`, `budget.*`, `options.*`, `lib/db.js` PocketBase-backed store with the same API the old IndexedDB one had, `lib/budget.js` envelope maths matching Actual Budget, `lib/ui.js`/`ui.css`).
- `src/` is the thin Thunderbird add-on: Spaces buttons that open the server's pages with `?tb=1` (hides the web nav), plus export of pre-2.1 local data.
- Style: match Thunderbird's own UI (flat panes, system font 13px, blue selection, 4px control radius, no decoration). Narrow screens (≤760px) get a Menu button for the side pane. Spaces icons: background.js picks icons/<name>-on-dark.svg or -on-light.svg from matchMedia.
- Data shape changes: add a new migration in `server/pb_migrations/`; never edit an applied one.
- Ship the add-on: bump `version` in `src/manifest.json`, run `./build.sh`, commit and push to `main`. Server changes deploy from `main` through Coolify.
