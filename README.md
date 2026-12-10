# Callsheet

A Thunderbird add-on (Thunderbird 128+) that adds two spaces to the Spaces toolbar:

- **Time**: a shift calendar (day, week and month views, drag to log or move shifts), a shift list, clients and projects with rates, a clock in/out timer, and copy-and-mark-invoiced for billing.
- **Budget**: an envelope budget that works like Actual Budget (multi-month Budgeted / Spent / Balance, income held for next month, overspending rolls into next month), account registers, payee rules, and a read-only bank feed from an [Akahu](https://www.akahu.nz) personal app.

All data stays in the Thunderbird profile (IndexedDB). Nothing is sent anywhere except read-only requests to `api.akahu.io` when a bank feed is set up.

## Install

Download the newest `.xpi` from [`dist/`](dist), then in Thunderbird open **Tools → Add-ons and Themes**, click the gear and choose **Install Add-on From File**. After that, updates install automatically: Thunderbird reads [`updates.json`](updates.json) once a day, or straight away from **Check for Updates** under the same gear.

## Release a new version

1. Change the code in `src/` and bump `version` in `src/manifest.json`.
2. Run `./build.sh`. It writes `dist/callsheet-<version>.xpi` and adds it (with its SHA-256) to `updates.json`.
3. Commit and push to `main`.

`src/data/` is ignored and never committed: it held a one-time private import.
