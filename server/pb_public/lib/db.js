// Callsheet — data store backed by the Callsheet server (PocketBase).
// Each store is a PocketBase collection "cs_<store>"; a record holds {key, data} where data is the
// object the pages use (data.id === key). Record ids are derived from store+key, so writes are upserts.
const PB = {
  get token() { try { return localStorage.getItem('cs_token') || ''; } catch (e) { return ''; } },
  set token(v) { try { v ? localStorage.setItem('cs_token', v) : localStorage.removeItem('cs_token'); } catch (e) {} },
  async req(method, path, body) {
    const r = await fetch(path, {
      method, headers: { 'Content-Type': 'application/json', ...(PB.token ? { Authorization: PB.token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.status === 401 || (r.status === 403 && !PB.token)) { PB.token = ''; Login.show(); throw new Error('Signed out. Sign in again.'); }
    const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.message || `Server replied ${r.status}`); e.status = r.status; e.data = j; throw e; }
    return j;
  },
};

// Sign-in screen, shown over the page whenever there's no valid session.
const Login = {
  waiting: null,
  show() {
    if (Login.waiting) return Login.waiting.promise;
    let res; const promise = new Promise(r => { res = r; });
    Login.waiting = { promise, res };
    const box = document.createElement('div');
    box.id = 'login';
    box.innerHTML = `<form class="login-box"><h1>Callsheet</h1>
      <label>Email<input type="email" name="email" autocomplete="username" required></label>
      <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
      <button class="btn primary" type="submit">Sign in</button><p class="mute small" id="loginNote"></p></form>`;
    document.body.appendChild(box);
    box.querySelector('input').focus();
    box.querySelector('form').addEventListener('submit', async ev => {
      ev.preventDefault();
      const f = ev.target, note = box.querySelector('#loginNote');
      note.textContent = 'Signing in…';
      try {
        const j = await PB.req('POST', '/api/collections/users/auth-with-password', { identity: f.email.value.trim(), password: f.password.value });
        PB.token = j.token; box.remove(); DB.invalidate(); Login.waiting = null; res(); Bus.poke();
      } catch (e) { note.textContent = e.status === 400 ? 'Wrong email or password.' : e.message; }
    });
    return promise;
  },
  // Make sure we're signed in (and refresh the token so it doesn't expire while in use).
  async ensure() {
    if (!PB.token) return Login.show();
    try { const j = await PB.req('POST', '/api/collections/users/auth-refresh'); PB.token = j.token; }
    catch (e) { if (!PB.token) return Login.show(); }
  },
  signOut() { PB.token = ''; location.reload(); },
};

const DB = (() => {
  const STORES = ['clients', 'projects', 'entries', 'groups', 'cats', 'budget', 'txns', 'accounts', 'rules', 'kv'];
  const coll = s => 'cs_' + s;
  let cache = {}, loading = {};
  const ids = new Map();
  async function rid(s, key) {
    const k = s + ':' + key;
    if (ids.has(k)) return ids.get(k);
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k));
    const hex = [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 15);
    ids.set(k, hex); return hex;
  }
  async function load(s) {
    if (cache[s]) return cache[s];
    if (!loading[s]) loading[s] = (async () => {
      await Login.ensureOnce();
      const m = new Map();
      for (let page = 1; ; page++) {
        const j = await PB.req('GET', `/api/collections/${coll(s)}/records?perPage=1000&page=${page}&skipTotal=1&fields=key,data`);
        for (const r of j.items || []) if (r.data && typeof r.data === 'object') m.set(r.key, r.data);
        if (!j.items || j.items.length < 1000) break;
      }
      cache[s] = m; delete loading[s]; return m;
    })().catch(e => { delete loading[s]; throw e; });
    return loading[s];
  }
  async function batch(requests) {
    for (let i = 0; i < requests.length; i += 100) await PB.req('POST', '/api/batch', { requests: requests.slice(i, i + 100) });
  }
  const clone = v => v === undefined ? undefined : structuredClone(v);
  async function putMany(s, vs) {
    if (!vs.length) return;
    const m = await load(s), reqs = [];
    for (const v of vs) {
      m.set(v.id, clone(v));
      reqs.push({ method: 'PUT', url: `/api/collections/${coll(s)}/records`, body: { id: await rid(s, v.id), key: String(v.id), data: v } });
    }
    await batch(reqs);
  }
  async function del(s, id) {
    const m = await load(s); m.delete(id);
    try { await PB.req('DELETE', `/api/collections/${coll(s)}/records/${await rid(s, id)}`); } catch (e) { if (e.status !== 404) throw e; }
  }
  return {
    STORES,
    all: async s => [...(await load(s)).values()].map(clone),
    get: async (s, id) => clone((await load(s)).get(id)),
    put: (s, v) => putMany(s, [v]),
    putMany,
    del,
    async clear(s) {
      const m = await load(s), reqs = [];
      for (const k of m.keys()) reqs.push({ method: 'DELETE', url: `/api/collections/${coll(s)}/records/${await rid(s, k)}` });
      m.clear(); await batch(reqs);
    },
    invalidate() { cache = {}; },
  };
})();
Login.ensureOnce = (() => { let p = null; return () => p || (p = Login.ensure().catch(e => { p = null; throw e; })); })();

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

// Change notices: other tabs (BroadcastChannel) and this tab (poke, e.g. after coming back to it).
const Bus = (() => {
  let ch = null; const fns = [];
  try { ch = new BroadcastChannel('callsheet'); ch.addEventListener('message', ev => { DB.invalidate(); for (const f of fns) f(ev.data); }); } catch (e) {}
  return {
    send: (what = 'changed') => { try { ch && ch.postMessage(what); } catch (e) {} },
    on: fn => { fns.push(fn); },
    poke: () => { DB.invalidate(); for (const f of fns) f('changed'); },
  };
})();
// Pick up changes made on another device (phone, another tab) when you come back to this one.
(() => {
  let last = Date.now();
  const check = () => { if (document.visibilityState === 'visible' && Date.now() - last > 15000) { last = Date.now(); Bus.poke(); } else if (document.visibilityState === 'visible') last = Date.now(); };
  document.addEventListener('visibilitychange', check);
  window.addEventListener('focus', check);
  setInterval(() => { if (document.visibilityState === 'visible' && !UI_busy()) { last = Date.now(); Bus.poke(); } }, 120000);
})();
function UI_busy() { const d = document.getElementById('dlg'); const a = document.activeElement; return (d && d.open) || (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)); }

const DEFAULTS = { lastSync: 0, syncNote: '', startMonth: mkey(new Date()), startFunds: 0, monthsShown: 3 };
async function getSettings() { return { ...DEFAULTS, ...((await DB.get('kv', 'settings')) || {}), id: 'settings' }; }
async function saveSettings(patch) { const s = await getSettings(); await DB.put('kv', { ...s, ...patch, id: 'settings' }); Bus.send(); }
async function ensureData() { await Login.ensureOnce(); }
const openSettings = () => { location.href = 'options.html'; };
