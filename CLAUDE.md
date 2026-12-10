# Callsheet (Thunderbird add-on)

Benji's personal time and budget add-on. Public repo; never commit personal data (no exports, tokens or `src/data/`).

- Source in `src/` (Manifest V2 MailExtension, no build step, plain JS). `time.*` = Time space, `budget.*` = Budget space, `options.*` = settings page, `lib/` shared (`db.js` IndexedDB store, `budget.js` envelope maths matching Actual Budget, `akahu.js` bank feed, `ui.js`/`ui.css` Thunderbird-style UI).
- Style: match Thunderbird's own UI (flat panes, system font 13px, blue selection, 4px control radius, no decoration). Spaces icons must stay visible in light and dark themes: Thunderbird ignores prefers-color-scheme inside SVG icons and its themeIcons choice was unreliable, so background.js picks icons/<name>-on-dark.svg or -on-light.svg from matchMedia and swaps them on change.
- Ship an update: bump `version` in `src/manifest.json`, run `./build.sh`, commit and push to `main`. Installed copies update themselves from `updates.json`.
- Data shape changes must keep existing IndexedDB data loading (bump `VER` in `lib/db.js` and only add stores).
