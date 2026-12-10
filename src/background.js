// Callsheet background: imports your data once, adds the Time and Budget buttons to the
// Spaces toolbar, keeps the clock badge current and syncs Akahu every few hours.
(async () => {
  try { await ensureData(); } catch (e) { console.error('Callsheet import failed', e); }
  Bus.send();
  const make = async (name, url, title, icon) => {
    // One SVG that switches colour itself with Thunderbird's light/dark theme (prefers-color-scheme inside the SVG).
    const props = { title, defaultIcons: `icons/${icon}.svg`, badgeBackgroundColor: '#e22850' };
    try { return (await browser.spaces.create(name, url, props)).id; } catch (e) { console.warn(name, e); }
    try { const f = await browser.spaces.query({ name }); return f[0] ? f[0].id : null; } catch (e) { return null; }
  };
  const timeId = await make('callsheet_time', 'time.html', 'Time', 'time');
  await make('callsheet_budget', 'budget.html', 'Budget', 'budget');

  async function badge() {
    if (timeId == null) return;
    const t = await DB.get('kv', 'timer');
    let text = '';
    if (t) { const m = Math.floor((Date.now() - t.start) / 60000); text = `${Math.floor(m / 60)}:${pad(m % 60)}`; }
    try { await browser.spaces.update(timeId, 'time.html', { badgeText: text }); }
    catch (e) { try { await browser.spaces.update(timeId, { badgeText: text }); } catch (e2) {} }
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
