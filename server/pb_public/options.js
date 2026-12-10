{
async function fill() {
  const s = await getSettings();
  const f2 = document.querySelector('form[data-form=budget]');
  f2.startMonth.value = s.startMonth; f2.startFunds.value = s.startFunds;
  $('#syncNote').textContent = s.lastSync ? `Last synced ${new Date(s.lastSync).toLocaleString('en-NZ')}${s.syncNote ? ' · ' + s.syncNote : ''}` : (s.syncNote || '');
  const counts = {}; for (const k of ['clients', 'projects', 'entries', 'txns', 'cats', 'rules']) counts[k] = (await DB.all(k)).length;
  $('#counts').textContent = `Holding ${counts.clients} clients, ${counts.projects} projects, ${counts.entries} shifts, ${counts.cats} categories, ${counts.txns} transactions and ${counts.rules} payee rules.`;
}
const ACT = {
  sync: async (id, el) => {
    el.disabled = true; UI.status('Syncing…');
    try { const r = await Akahu.sync(); UI.status(`Synced ${r.accounts} accounts, ${r.added} new transactions`); } catch (e) { UI.status('Sync failed: ' + e.message); }
    finally { el.disabled = false; fill(); }
  },
  export: async () => {
    const data = { app: 'callsheet', version: 2, exported: new Date().toISOString() };
    for (const s of DB.STORES) data[s] = await DB.all(s);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = `callsheet-backup-${ymd(new Date())}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
    UI.status('Backup downloaded');
  },
  pickImport: () => $('#importFile').click(),
  signOut: () => Login.signOut(),
};
const CHG = {
  import: el => {
    const f = el.files[0]; if (!f) return;
    UI.confirm(`Replace all Callsheet data with ${f.name}?`, 'Replace', async () => {
      const data = JSON.parse(await f.text());
      if (data.app !== 'callsheet' || data.version !== 2) throw new Error('Not a Callsheet 2 backup');
      UI.status('Restoring…');
      const keep = await getSettings();
      for (const s of DB.STORES) if (Array.isArray(data[s])) {
        await DB.clear(s);
        await DB.putMany(s, data[s].filter(v => !(s === 'kv' && v.id === 'import2')).map(v => {
          if (s !== 'kv' || v.id !== 'settings') return v;
          const { akahuApp, akahuUser, ...rest } = v; return { ...rest, lastSync: keep.lastSync || rest.lastSync || 0 };
        }));
      }
      DB.invalidate(); Bus.send(); await fill(); UI.status('Backup restored');
    });
  },
};
const FORM = {
  budget: async f => { await saveSettings({ startMonth: f.startMonth.value, startFunds: Math.round((+f.startFunds.value || 0) * 100) / 100 }); UI.status('Saved'); },
};
UI.wire(ACT, CHG, FORM);
Bus.on(() => fill());
(async () => { await ensureData(); fill(); })();
}
