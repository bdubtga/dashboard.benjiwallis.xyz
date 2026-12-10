{
async function fill() {
  const s = await getSettings(), imp = await DB.get('kv', 'import2');
  const f1 = document.querySelector('form[data-form=akahu]'), f2 = document.querySelector('form[data-form=budget]');
  f1.akahuApp.value = s.akahuApp; f1.akahuUser.value = s.akahuUser;
  f2.startMonth.value = s.startMonth; f2.startFunds.value = s.startFunds;
  $('#syncNote').textContent = s.lastSync ? `Last synced ${new Date(s.lastSync).toLocaleString('en-NZ')}${s.syncNote ? ' · ' + s.syncNote : ''}` : '';
  const counts = {}; for (const k of ['clients', 'projects', 'entries', 'txns', 'cats', 'rules']) counts[k] = (await DB.all(k)).length;
  $('#version').textContent = `Callsheet ${browser.runtime.getManifest().version}. Updates install automatically from github.com/bdubtga/callsheet (Thunderbird checks daily, or use Check for Updates in Add-ons).`;
  $('#importInfo').textContent = imp ? `Imported ${new Date(imp.at).toLocaleString('en-NZ')} from ${imp.source}. Holding ${counts.clients} clients, ${counts.projects} projects, ${counts.entries} shifts, ${counts.cats} categories, ${counts.txns} transactions and ${counts.rules} payee rules.` : 'Not imported yet.';
}
const saveAkahu = async () => { const f = document.querySelector('form[data-form=akahu]'); await saveSettings({ akahuApp: f.akahuApp.value.trim(), akahuUser: f.akahuUser.value.trim() }); };
const ACT = {
  sync: async (id, el) => {
    await saveAkahu(); el.disabled = true; UI.status('Syncing…');
    try { const r = await Akahu.sync(); UI.status(`Synced ${r.accounts} accounts, ${r.added} new transactions`); } catch (e) { UI.status('Sync failed: ' + e.message); }
    finally { el.disabled = false; fill(); }
  },
  export: async () => {
    const data = { app: 'callsheet', version: 2, exported: new Date().toISOString() };
    for (const s of DB.STORES) data[s] = await DB.all(s);
    const st = data.kv.find(k => k.id === 'settings'); if (st) { st.akahuApp = ''; st.akahuUser = ''; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    try { await browser.downloads.download({ url, filename: `callsheet-backup-${ymd(new Date())}.json`, saveAs: true }); UI.status('Backup saved'); } catch (e) { UI.status('Export cancelled'); }
  },
  pickImport: () => $('#importFile').click(),
};
const CHG = {
  import: el => {
    const f = el.files[0]; if (!f) return;
    UI.confirm(`Replace all Callsheet data with ${f.name}?`, 'Replace', async () => {
      const data = JSON.parse(await f.text());
      if (data.app !== 'callsheet' || data.version !== 2) throw new Error('Not a Callsheet 2 backup');
      const keep = await getSettings();
      for (const s of DB.STORES) if (Array.isArray(data[s])) { await DB.clear(s); await DB.putMany(s, data[s]); }
      const imp = await getSettings();
      await DB.put('kv', { ...imp, akahuApp: keep.akahuApp, akahuUser: keep.akahuUser, id: 'settings' });
      if (!(await DB.get('kv', 'import2'))) await DB.put('kv', { id: 'import2', at: Date.now(), source: 'a backup' });
      Bus.send(); await fill(); UI.status('Backup restored');
    });
  },
};
const FORM = {
  akahu: async () => { await saveAkahu(); UI.status('Saved'); fill(); },
  budget: async f => { await saveSettings({ startMonth: f.startMonth.value, startFunds: Math.round((+f.startFunds.value || 0) * 100) / 100 }); UI.status('Saved'); },
};
UI.wire(ACT, CHG, FORM);
(async () => { await ensureData(); fill(); })();
}
