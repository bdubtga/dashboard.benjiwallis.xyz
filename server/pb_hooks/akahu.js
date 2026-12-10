// Akahu bank feed, run on the server (cron and the Sync button). Read-only: it only GETs from Akahu.
// Tokens come from the AKAHU_APP_TOKEN and AKAHU_USER_TOKEN environment variables.
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const rid = (store, key) => $security.sha256(store + ':' + key).slice(0, 15);

function readAll(app, store) {
  return app.findAllRecords('cs_' + store).map(r => JSON.parse(r.getString('data') || 'null')).filter(Boolean);
}
function put(app, store, obj) {
  const id = rid(store, obj.id);
  let rec;
  try { rec = app.findRecordById('cs_' + store, id); }
  catch (e) { rec = new Record(app.findCollectionByNameOrId('cs_' + store)); rec.set('id', id); rec.set('key', String(obj.id)); }
  rec.set('data', obj);
  app.save(rec);
}
function getSettings(app) {
  try { return JSON.parse(app.findRecordById('cs_kv', rid('kv', 'settings')).getString('data')) || { id: 'settings' }; }
  catch (e) { return { id: 'settings' }; }
}
function note(app, patch) { put(app, 'kv', Object.assign(getSettings(app), patch, { id: 'settings' })); }

function call(path) {
  const app = ($os.getenv('AKAHU_APP_TOKEN') || '').trim(), user = ($os.getenv('AKAHU_USER_TOKEN') || '').trim();
  if (!app || !user) throw new Error('Akahu tokens not set on the server (AKAHU_APP_TOKEN, AKAHU_USER_TOKEN).');
  const res = $http.send({
    url: 'https://api.akahu.io/v1' + path, method: 'GET', timeout: 60,
    headers: { Authorization: 'Bearer ' + user, 'X-Akahu-ID': app, Accept: 'application/json' },
  });
  const j = res.json || {};
  if (res.statusCode >= 300 || j.success === false) throw new Error(j.message || `Akahu replied ${res.statusCode}`);
  return j;
}
function payeeOf(t) {
  if (t.merchant && t.merchant.name) return t.merchant.name;
  return String(t.description || '').replace(/\s+/g, ' ').replace(/\b(\d{2}\/\d{2}|\d{4,})\b.*$/, '').trim() || 'Unknown';
}

function sync(app) {
  const s = getSettings(app);
  const accounts = call('/accounts').items || [];
  const from = new Date(s.lastSync ? s.lastSync - 7 * 864e5 : Date.now() - 60 * 864e5).toISOString(), to = new Date().toISOString();
  const items = [];
  let cursor = null;
  do {
    const j = call(`/transactions?start=${encodeURIComponent(from)}&end=${encodeURIComponent(to)}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`);
    items.push(...(j.items || []));
    cursor = j.cursor && j.cursor.next;
  } while (cursor && items.length < 10000);

  let added = 0;
  app.runInTransaction(tx => {
    const old = {}; for (const a of readAll(tx, 'accounts')) old[a.id] = a;
    accounts.forEach((a, i) => put(tx, 'accounts', Object.assign(
      {}, old[a._id] || { order: 100 + i, onBudget: !/KIWISAVER|INVESTMENT|LOAN|TERMDEPOSIT/i.test(a.type || ''), closed: false },
      { id: a._id, name: (old[a._id] && old[a._id].name) || a.name, number: a.formatted_account || '', bank: (a.connection && a.connection.name) || '',
        type: a.type || '', balance: a.balance ? a.balance.current : null, updated: Date.now() })));
    const have = {}; for (const t of readAll(tx, 'txns')) have[t.id] = t;
    const rules = {}; for (const r of readAll(tx, 'rules')) rules[r.id] = r.catId;
    for (const t of items) {
      const id = 'ak_' + t._id, prev = have[id], payee = payeeOf(t), desc = t.description || '';
      const row = Object.assign({}, prev || { notes: '' }, {
        id, source: 'akahu', accountId: t._account, date: ymd(new Date(t.date)), amount: Math.round(t.amount * 100) / 100,
        payee: prev ? prev.payee : payee, desc: prev ? prev.desc : desc,
        catId: prev ? prev.catId : (rules[payee.toLowerCase()] || rules[desc.toLowerCase()] || null),
      });
      if (!prev) added++;
      if (!prev || JSON.stringify(prev) !== JSON.stringify(row)) put(tx, 'txns', row);
    }
    note(tx, { lastSync: Date.now(), syncNote: `${accounts.length} accounts, ${added} new transactions` });
  });
  return { accounts: accounts.length, added };
}

module.exports = { sync, note, put, readAll, rid };
