// Callsheet background: imports your data once, adds the Time and Budget buttons to the
// Spaces toolbar, keeps the clock badge current and syncs Akahu every few hours.
(async () => {
  try { await ensureData(); } catch (e) { console.error('Callsheet import failed', e); }
  Bus.send();
  // Pick the icon colour ourselves from Thunderbird's light/dark mode (Thunderbird ignores colour
  // switching inside SVGs and its theme-icon choice proved unreliable), and swap it when the mode changes.
  const mq = (() => { try { return matchMedia('(prefers-color-scheme: dark)'); } catch (e) { return null; } })();
  const iconFor = icon => `icons/${icon}${mq ? (mq.matches ? '-on-dark' : '-on-light') : ''}.svg`;
  const spaces = {};
  const make = async (name, url, title, icon) => {
    const props = { title, defaultIcons: iconFor(icon), badgeBackgroundColor: '#e22850' };
    let id = null;
    try { id = (await browser.spaces.create(name, url, props)).id; } catch (e) { console.warn(name, e); }
    if (id == null) { try { const f = await browser.spaces.query({ name }); id = f[0] ? f[0].id : null; } catch (e) {} }
    if (id != null) spaces[name] = { id, url, icon };
    return id;
  };
  const setButton = async (name, extra) => {
    const sp = spaces[name]; if (!sp) return;
    const props = { defaultIcons: iconFor(sp.icon), ...extra };
    try { await browser.spaces.update(sp.id, sp.url, props); } catch (e) { try { await browser.spaces.update(sp.id, props); } catch (e2) {} }
  };
  const timeId = await make('callsheet_time', 'time.html', 'Time', 'time');
  await make('callsheet_budget', 'budget.html', 'Budget', 'budget');
  if (mq) mq.addEventListener('change', () => { setButton('callsheet_time'); setButton('callsheet_budget'); });

  async function badge() {
    if (timeId == null) return;
    const t = await DB.get('kv', 'timer');
    let text = '';
    if (t) { const m = Math.floor((Date.now() - t.start) / 60000); text = `${Math.floor(m / 60)}:${pad(m % 60)}`; }
    await setButton('callsheet_time', { badgeText: text });
  }
  async function quietSync() {
    const s = await getSettings();
    if (!s.akahuApp || !s.akahuUser || Date.now() - (s.lastSync || 0) < 3.5 * 3600e3) return;
    try { await Akahu.sync(); } catch (e) { await saveSettings({ syncNote: 'Sync failed: ' + e.message }); }
  }
  browser.alarms.create('tick', { periodInMinutes: 1 });
  browser.alarms.create('akahu', { periodInMinutes: 60 });
  browser.alarms.onAlarm.addListener(a => { if (a.name === 'tick') badge(); if (a.name === 'akahu') quietSync(); });
  Bus.on(() => badge());
  badge();
  setTimeout(quietSync, 20000);
})();
