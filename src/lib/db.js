// Callsheet — local data store (IndexedDB in the Thunderbird profile) and shared helpers.
// Nothing leaves this machine except read-only requests to Akahu.
const DB = (() => {
  const NAME = 'callsheet', VER = 2;
  const STORES = ['clients', 'projects', 'entries', 'groups', 'cats', 'budget', 'txns', 'accounts', 'rules', 'kv'];
  let opening;
  function open() {
    if (opening) return opening;
    opening = new Promise((res, rej) => {
      const r = indexedDB.open(NAME, VER);
      r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return opening;
  }
  async function tx(store, mode, fn) {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode);
      let out;
      const r = fn(t.objectStore(store));
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  return {
    STORES,
    all: s => tx(s, 'readonly', st => st.getAll()),
    get: (s, id) => tx(s, 'readonly', st => st.get(id)),
    put: (s, v) => tx(s, 'readwrite', st => st.put(v)),
    putMany: (s, vs) => tx(s, 'readwrite', st => { for (const v of vs) st.put(v); }),
    del: (s, id) => tx(s, 'readwrite', st => st.delete(id)),
    clear: s => tx(s, 'readwrite', st => st.clear()),
  };
})();

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const mkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n, dp = 2) => (n < -0.004 ? '−' : '') + '$' + Math.abs(n || 0).toLocaleString('en-NZ', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const num = (n) => (n < -0.004 ? '−' : '') + Math.abs(n || 0).toLocaleString('en-NZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const dmy = s => { const d = parseYmd(s); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const hm = h => { const m = Math.round(h * 60); return `${Math.floor(m / 60)}h ${pad(m % 60)}m`; };

const Bus = (() => {
  let ch = null;
  try { ch = new BroadcastChannel('callsheet'); } catch (e) {}
  return { send: (what = 'changed') => { try { ch && ch.postMessage(what); } catch (e) {} }, on: fn => { if (ch) ch.addEventListener('message', ev => fn(ev.data)); } };
})();

const DEFAULTS = { akahuApp: '', akahuUser: '', lastSync: 0, syncNote: '', startMonth: mkey(new Date()), startFunds: 0, monthsShown: 3 };
async function getSettings() { return { ...DEFAULTS, ...((await DB.get('kv', 'settings')) || {}), id: 'settings' }; }
async function saveSettings(patch) { const s = await getSettings(); await DB.put('kv', { ...s, ...patch, id: 'settings' }); Bus.send(); }

// One-time import of your Solidtime and Actual Budget data (bundled in data/import.json).
async function ensureData() {
  if (await DB.get('kv', 'import2')) return;
  if (navigator.locks) return navigator.locks.request('callsheet-import', () => importOnce());
  return importOnce();
}
async function importOnce() {
  if (await DB.get('kv', 'import2')) return;
  let d = null;
  try { const r = await fetch(browser.runtime.getURL('data/import.json')); if (r.ok) d = await r.json(); } catch (e) {}
  if (!d) { await DB.put('kv', { id: 'import2', at: Date.now(), source: 'nothing (fresh install; restore a backup in settings)' }); return; }
  const oldEntries = await DB.all('entries'), oldClients = await DB.all('clients');
  for (const s of ['clients', 'projects', 'entries', 'groups', 'cats', 'budget', 'txns', 'accounts', 'rules']) await DB.clear(s);
  await DB.putMany('clients', d.clients);
  await DB.putMany('projects', d.projects);
  // keep anything logged in Callsheet 1.x, matched to the imported client by name
  const byName = Object.fromEntries(d.clients.map(c => [c.name.toLowerCase().replace(/[^a-z]/g, ''), c.id]));
  const alias = { showtecnix: 'showtechnix', rbl: 'rebelbroadcastltd', tbcmotorsport: 'thebroadcastco', bayav: 'bayvenuesltd' };
  const carried = oldEntries.filter(e => e.clientId && !String(e.id).startsWith('st_')).map(e => {
    const oc = oldClients.find(c => c.id === e.clientId), key = oc ? oc.name.toLowerCase().replace(/[^a-z]/g, '') : '';
    const cid = byName[alias[key] || key] || null, proj = d.projects.find(p => p.clientId === cid && !p.archived);
    return { id: e.id, start: e.start, end: e.end, note: e.note || '', clientId: cid, projectId: proj ? proj.id : null, billable: proj ? proj.billable : false, invoiced: e.invoiced || null };
  });
  await DB.putMany('entries', [...d.entries, ...carried]);
  await DB.putMany('groups', d.groups);
  await DB.putMany('cats', d.cats);
  await DB.putMany('budget', d.budget);
  await DB.putMany('txns', d.txns);
  await DB.putMany('accounts', d.accounts);
  await DB.putMany('rules', d.rules);
  const t = await DB.get('kv', 'timer');
  if (t && !t.projectId && !t.clientId) await DB.del('kv', 'timer');
  await saveSettings({ startMonth: d.settings.startMonth, startFunds: d.settings.startFunds });
  await DB.put('kv', { id: 'import2', at: Date.now(), source: d.source });
}
