// Dashboard add-on: adds Time and Budget buttons to Thunderbird's Spaces toolbar. Each opens the
// dashboard web app (hosted on your server) in a Thunderbird tab. All data lives on the server.
const DEFAULT_SERVER = 'https://dashboard.benjiwallis.xyz';
const serverUrl = async () => ((await browser.storage.local.get('server')).server || DEFAULT_SERVER).replace(/\/+$/, '');

(async () => {
  // Pick the icon colour ourselves from Thunderbird's light/dark mode (Thunderbird ignores colour
  // switching inside SVGs and its theme-icon choice proved unreliable), and swap it when the mode changes.
  const mq = (() => { try { return matchMedia('(prefers-color-scheme: dark)'); } catch (e) { return null; } })();
  const iconFor = icon => `icons/${icon}${mq ? (mq.matches ? '-on-dark' : '-on-light') : ''}.svg`;
  const spaces = {};
  const pages = { callsheet_time: ['time.html', 'Time', 'time'], callsheet_budget: ['budget.html', 'Budget', 'budget'] };

  async function setup() {
    const base = await serverUrl();
    for (const [name, [page, title, icon]] of Object.entries(pages)) {
      const url = `${base}/${page}?tb=1`, props = { title, defaultIcons: iconFor(icon) };
      if (spaces[name] != null) {
        try { await browser.spaces.update(spaces[name], url, props); } catch (e) { console.warn(name, e); }
        continue;
      }
      let id = null;
      try { id = (await browser.spaces.create(name, url, props)).id; } catch (e) { console.warn(name, e); }
      if (id == null) {
        try { const f = await browser.spaces.query({ name }); id = f[0] ? f[0].id : null; if (id != null) await browser.spaces.update(id, url, props); } catch (e) {}
      }
      spaces[name] = id;
    }
  }
  await setup();
  if (mq) mq.addEventListener('change', setup);
  browser.storage.onChanged.addListener(ch => { if (ch.server) setup(); });
})();
