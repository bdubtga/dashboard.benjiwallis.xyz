{
const S = { groups: [], cats: [], txns: [], accounts: [], rules: [], budget: {}, settings: {} };
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
let pendingFocus = null, view = 'budget', acct = 'onbudget', catFilter = null, last = mkey(new Date()), shown = matchMedia('(max-width: 760px)').matches ? 1 : +(ls('budget:months') || 3), q = '', uncatOnly = false, limit = 300, stale = false;

/* ---------- data ---------- */
async function load() {
  for (const s of ['groups', 'cats', 'txns', 'accounts', 'rules']) S[s] = await DB.all(s);
  S.groups.sort((a, b) => (a.kind === 'income') - (b.kind === 'income') || a.order - b.order);
  S.cats.sort((a, b) => a.order - b.order);
  S.accounts.sort((a, b) => (a.onBudget === false) - (b.onBudget === false) || (a.order || 0) - (b.order || 0));
  S.txns.sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)));
  S.rules.sort((a, b) => a.id.localeCompare(b.id));
  S.budget = Object.fromEntries((await DB.all('budget')).map(b => [b.id, b]));
  S.settings = await getSettings();
}
async function refresh() { await load(); render(); Bus.send(); }

/* ---------- helpers ---------- */
const cat = id => S.cats.find(c => c.id === id);
const account = id => S.accounts.find(a => a.id === id);
const onBudget = id => { const a = account(id); return !a || a.onBudget !== false; };
const monthName = (m, o = { month: 'long' }) => parseYmd(m + '-01').toLocaleDateString('en-NZ', o);
const months = () => { const out = [last]; while (out.length < shown) out.unshift(Budget.prevM(out[0])); return out; };
const cls = n => n < -0.004 ? 'neg' : Math.abs(n) < 0.005 ? 'zero' : '';
const acctBal = a => a.balance != null ? a.balance : S.txns.filter(t => t.accountId === a.id).reduce((s, t) => s + t.amount, 0);
const catOptions = sel => S.groups.map(g => `<optgroup label="${esc(g.name)}">${S.cats.filter(c => c.groupId === g.id && (!c.hidden || c.id === sel)).map(c => `<option value="${esc(c.id)}" ${sel === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`).join('');
const parseAmt = v => { const n = Number(String(v).replace(/[$,\s]/g, '').replace('−', '-')); return isFinite(n) ? Math.round(n * 100) / 100 : null; };
const isUncat = t => !t.catId && onBudget(t.accountId);

/* ---------- side pane ---------- */
function side() {
  const on = S.accounts.filter(a => a.onBudget !== false && !a.closed), off = S.accounts.filter(a => a.onBudget === false && !a.closed);
  const sum = list => list.reduce((s, a) => s + acctBal(a), 0);
  const li = (id, label, val, extra = '') => `<li class="${extra} ${view === 'register' && acct === id && !catFilter ? 'on' : ''}" data-act="acct" data-id="${esc(id)}"><span class="grow">${esc(label)}</span><span class="n ${val < 0 ? 'neg' : ''}">${val == null ? '' : num(val)}</span></li>`;
  const unc = S.txns.filter(isUncat).length, s = S.settings;
  $('#side').innerHTML = `
    <div class="side-section"><button class="btn" type="button" data-act="sync" style="width:100%;justify-content:center">${UI.icon.sync} Sync bank</button>
      <div class="small mute" style="margin-top:6px">${s.syncNote && /fail|not set/i.test(s.syncNote) ? esc(s.syncNote) + ' <a href="#" data-act="options">Settings</a>' : s.lastSync ? 'Last synced ' + new Date(s.lastSync).toLocaleString('en-NZ', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : 'Not synced yet'}</div></div>
    <div class="side-section"><ul class="tree">
      <li class="${view === 'budget' ? 'on' : ''}" data-act="go" data-v="budget"><span class="grow">Budget</span></li>
      <li class="${view === 'rules' ? 'on' : ''}" data-act="go" data-v="rules"><span class="grow">Payee rules</span><span class="n mute">${S.rules.length}</span></li>
      ${li('uncat', 'Uncategorised', null).replace('</span></li>', `</span><span class="n mute">${unc || ''}</span></li>`)}
    </ul></div>
    <div class="side-section"><h3>Accounts</h3><ul class="tree">
      ${li('all', 'All accounts', sum([...on, ...off]), 'head')}
      ${li('onbudget', 'On budget', sum(on), 'head')}${on.map(a => li(a.id, a.name, acctBal(a), 'sub')).join('')}
      ${off.length ? li('offbudget', 'Off budget', sum(off), 'head') + off.map(a => li(a.id, a.name, acctBal(a), 'sub')).join('') : ''}
    </ul></div>`;
  $('#syncText').textContent = s.syncNote || '';
}

/* ---------- toolbar ---------- */
function toolbar() {
  let html = '';
  if (view === 'budget') {
    const ms = months();
    html = `<button class="btn" type="button" data-act="thisMonth">This month</button><button class="btn flat icon" type="button" data-act="mnav" data-d="-1" aria-label="Previous month">${UI.icon.left}</button><button class="btn flat icon" type="button" data-act="mnav" data-d="1" aria-label="Next month">${UI.icon.right}</button>
      <span class="title">${ms.length > 1 ? monthName(ms[0], { month: 'long' }) + ' – ' : ''}${monthName(last, { month: 'long', year: 'numeric' })}</span><span class="spacer"></span>
      <span class="mute">Months</span><div class="seg">${[1, 2, 3, 4].map(n => `<button type="button" class="${shown === n ? 'on' : ''}" data-act="shown" data-n="${n}">${n}</button>`).join('')}</div>
      <button class="btn" type="button" data-act="newGroup">${UI.icon.plus} Group</button>`;
  } else if (view === 'register') {
    const title = catFilter ? `${cat(catFilter.cat) ? cat(catFilter.cat).name : 'Category'} · ${monthName(catFilter.m, { month: 'long', year: 'numeric' })}`
      : acct === 'all' ? 'All accounts' : acct === 'onbudget' ? 'On budget' : acct === 'offbudget' ? 'Off budget' : acct === 'uncat' ? 'Uncategorised' : (account(acct) || {}).name || 'Account';
    html = `<span class="title">${esc(title)}</span>${catFilter ? '<button class="btn flat" type="button" data-act="go" data-v="budget">Back to budget</button>' : ''}<span class="spacer"></span>
      <input type="search" id="txSearch" placeholder="Search payee or notes" value="${esc(q)}" aria-label="Search" style="width:220px">
      ${acct !== 'uncat' && !catFilter ? `<label class="chk"><input type="checkbox" data-chg="uncatOnly" ${uncatOnly ? 'checked' : ''}> Uncategorised</label>` : ''}
      <button class="btn" type="button" data-act="newTx">${UI.icon.plus} Transaction</button>`;
  } else html = `<span class="title">Payee rules</span><span class="spacer"></span><span class="mute">Choosing a category for a payee in any account adds or updates its rule.</span>`;
  $('#toolbar').innerHTML = html + `<span class="sep"></span><button class="btn flat icon" type="button" data-act="options" title="Callsheet settings">${UI.icon.gear}</button>`;
}

/* ---------- budget (Actual-style) ---------- */
function budgetView() {
  const ms = months(), data = { cats: S.cats, txns: S.txns, accounts: S.accounts, budget: S.budget, settings: S.settings };
  const res = Budget.compute(data, last), cur = mkey(new Date());
  const st = S.settings.startMonth;
  const head = ms.map(m => {
    const r = res[m];
    if (!r) return `<th colspan="3" class="mstart"><div class="msum"><div class="mname">${monthName(m)}</div><p class="mute small" style="text-align:center">Before your budget starts (${monthName(st, { month: 'short', year: 'numeric' })})</p></div></th>`;
    return `<th colspan="3" class="mstart"><div class="msum ${m === cur ? 'current' : ''}"><div class="mname">${monthName(m)}</div><dl>
      <dt>Available funds</dt><dd>${num(r.available)}</dd><dt>Overspent in ${monthName(Budget.prevM(m), { month: 'short' })}</dt><dd>${num(r.overspentPrev)}</dd>
      <dt>Budgeted</dt><dd>${num(-r.budgeted)}</dd><dt>For next month</dt><dd>${num(-r.held)}</dd></dl>
      <div class="tbb ${r.toBudget < -0.004 ? 'bad' : 'ok'}"><span>${r.toBudget < -0.004 ? 'Overbudgeted' : 'To budget'}</span><b>${num(r.toBudget)}</b></div></div></th>`;
  }).join('');
  const sub = ms.map(() => '<th class="n mstart">Budgeted</th><th class="n">Spent</th><th class="n">Balance</th>').join('');
  const cell = (m, c) => {
    const r = res[m] && res[m].rows[c.id];
    if (!r) return '<td class="mstart"></td><td></td><td></td>';
    return `<td class="n mstart"><input class="bin" type="text" inputmode="decimal" data-chg="assign" data-m="${m}" data-id="${esc(c.id)}" value="${r.budgeted ? num(r.budgeted) : ''}" placeholder="0.00" aria-label="${esc(c.name)} budgeted ${monthName(m)}"></td>
      <td class="n"><span class="link ${cls(r.spent)}" data-act="spent" data-m="${m}" data-id="${esc(c.id)}">${num(r.spent)}</span></td><td class="n ${cls(r.balance)}">${num(r.balance)}${r.carry ? ' ↷' : ''}</td>`;
  };
  const expenseGroups = S.groups.filter(g => g.kind !== 'income'), incomeGroups = S.groups.filter(g => g.kind === 'income');
  const groupRows = g => {
    const cs = S.cats.filter(c => c.groupId === g.id && !c.hidden);
    const tot = (m, k) => cs.reduce((s, c) => s + ((res[m] && res[m].rows[c.id]) ? res[m].rows[c.id][k] : 0), 0);
    return `<tr class="grp"><td class="catc"><button class="catname" type="button" tabindex="-1" data-act="editGroup" data-id="${esc(g.id)}" style="font-weight:600">${esc(g.name)}</button> <button class="btn flat icon" type="button" tabindex="-1" data-act="newCat" data-id="${esc(g.id)}" title="Add category" style="min-height:20px">${UI.icon.plus}</button></td>
      ${ms.map(m => res[m] ? `<td class="n mstart">${num(tot(m, 'budgeted'))}</td><td class="n">${num(tot(m, 'spent'))}</td><td class="n ${cls(tot(m, 'balance'))}">${num(tot(m, 'balance'))}</td>` : '<td class="mstart"></td><td></td><td></td>').join('')}</tr>` +
      cs.map(c => `<tr class="cat"><td class="catc"><button class="catname" type="button" tabindex="-1" data-act="editCat" data-id="${esc(c.id)}">${esc(c.name)}</button></td>${ms.map(m => cell(m, c)).join('')}</tr>`).join('');
  };
  const incomeRows = g => {
    const cs = S.cats.filter(c => c.groupId === g.id && !c.hidden);
    return `<tr class="grp"><td class="catc"><button class="catname" type="button" tabindex="-1" data-act="editGroup" data-id="${esc(g.id)}" style="font-weight:600">${esc(g.name)}</button> <button class="btn flat icon" type="button" tabindex="-1" data-act="newCat" data-id="${esc(g.id)}" title="Add category" style="min-height:20px">${UI.icon.plus}</button></td>
      ${ms.map(m => res[m] ? `<td class="mstart"></td><td></td><td class="n">${num(res[m].received)}</td>` : '<td class="mstart"></td><td></td><td></td>').join('')}</tr>` +
      cs.map(c => `<tr class="cat"><td class="catc"><button class="catname" type="button" tabindex="-1" data-act="editCat" data-id="${esc(c.id)}">${esc(c.name)}</button></td>${ms.map(m => {
        const r = res[m] && res[m].rows[c.id]; if (!r) return '<td class="mstart"></td><td></td><td></td>';
        return `<td class="mstart n"><label class="chk holdlbl" title="Hold this month's ${esc(c.name)} for next month"><input type="checkbox" tabindex="-1" data-chg="hold" data-m="${m}" data-id="${esc(c.id)}" ${r.hold ? 'checked' : ''}> Hold</label></td><td></td>
          <td class="n"><span class="link ${cls(r.received)}" data-act="spent" data-m="${m}" data-id="${esc(c.id)}">${num(r.received)}</span></td>`;
      }).join('')}</tr>`).join('');
  };
  return `<table class="bud"><thead><tr><th class="catc"></th>${head}</tr><tr><th class="catc">Category</th>${sub}</tr></thead>
    <tbody>${expenseGroups.map(groupRows).join('')}</tbody>
    <tbody><tr><td class="catc" style="border:0;height:14px"></td>${ms.map(() => '<td colspan="3" class="mstart" style="border-bottom:0"></td>').join('')}</tr>${incomeGroups.map(incomeRows).join('')}</tbody></table>
    <p class="pad mute small">Click a budgeted amount to change it. Click a spent amount to see its transactions. Hold keeps that month's income for next month. ↷ means the envelope rolls overspending over.</p>`;
}

/* ---------- register ---------- */
function regRows() {
  let list = S.txns;
  if (catFilter) list = list.filter(t => t.catId === catFilter.cat && t.date.slice(0, 7) === catFilter.m && onBudget(t.accountId));
  else if (acct === 'onbudget') list = list.filter(t => onBudget(t.accountId));
  else if (acct === 'offbudget') list = list.filter(t => !onBudget(t.accountId));
  else if (acct === 'uncat') list = list.filter(isUncat);
  else if (acct !== 'all') list = list.filter(t => t.accountId === acct);
  if (uncatOnly && !catFilter) list = list.filter(t => !t.catId);
  if (q) list = list.filter(t => `${t.payee} ${t.desc} ${t.notes}`.toLowerCase().includes(q));
  return list;
}
function registerView() {
  const list = regRows(), single = !!account(acct) && !catFilter;
  let run = {};
  if (single && !q && !uncatOnly) { let b = 0; for (const t of [...S.txns.filter(x => x.accountId === acct)].reverse()) { b += t.amount; run[t.id] = b; } }
  const showRun = single && !q && !uncatOnly;
  const rows = list.slice(0, limit).map(t => `<tr>
    <td style="white-space:nowrap">${dmy(t.date)}</td>${single ? '' : `<td class="mute">${esc((account(t.accountId) || {}).name || '')}</td>`}
    <td><span class="link" data-act="editTx" data-id="${esc(t.id)}">${esc(t.payee)}</span></td>
    <td class="mute" style="max-width:320px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(t.desc)}">${esc(t.notes || (t.desc !== t.payee ? t.desc : ''))}</td>
    <td>${onBudget(t.accountId) ? `<select data-chg="txCat" data-id="${esc(t.id)}" aria-label="Category"><option value="">${t.catId ? '' : 'Uncategorised'}</option>${catOptions(t.catId)}</select>` : '<span class="faint">Off budget</span>'}</td>
    <td class="n">${t.amount < 0 ? num(-t.amount) : ''}</td><td class="n pos">${t.amount > 0 ? num(t.amount) : ''}</td>${showRun ? `<td class="n ${cls(run[t.id])}">${num(run[t.id])}</td>` : ''}</tr>`).join('');
  return list.length ? `<table class="list"><thead><tr><th>Date</th>${single ? '' : '<th>Account</th>'}<th>Payee</th><th>Notes</th><th>Category</th><th class="n">Payment</th><th class="n">Deposit</th>${showRun ? '<th class="n">Balance</th>' : ''}</tr></thead><tbody>${rows}</tbody></table>
    ${list.length > limit ? `<p class="pad"><button class="btn" type="button" data-act="more">Show all ${list.length}</button></p>` : ''}`
    : `<p class="pad mute">${S.txns.length ? 'No transactions here.' : 'No transactions yet. Press Sync bank to pull them from Akahu.'}</p>`;
}

/* ---------- rules ---------- */
function rulesView() {
  return `<div class="pad"><form class="row" data-form="rule" style="display:flex;gap:6px;margin-bottom:10px"><input type="text" name="payee" placeholder="Payee name (exact, any case)" required style="width:280px"><select name="cat" required>${catOptions('')}</select><button class="btn" type="submit">${UI.icon.plus} Add rule</button></form></div>
    ${S.rules.length ? `<table class="list"><thead><tr><th>When the payee is</th><th>Set category to</th><th></th></tr></thead><tbody>${S.rules.map(r => `<tr><td>${esc(r.id)}</td>
      <td><select data-chg="ruleCat" data-id="${esc(r.id)}">${catOptions(r.catId)}</select></td><td class="act"><button class="btn flat" type="button" data-act="delRule" data-id="${esc(r.id)}">Remove</button></td></tr>`).join('')}</tbody></table>` : '<p class="pad mute">No rules yet.</p>'}`;
}

/* ---------- dialogs ---------- */
function catDialog(c, groupId) {
  const g = c ? c.groupId : groupId, kind = (S.groups.find(x => x.id === g) || {}).kind || 'expense';
  UI.dialog(c ? 'Edit category' : 'New category', `<form class="form" id="catForm" data-form="cat" data-id="${c ? esc(c.id) : ''}">
      <label>Name</label><input type="text" name="name" value="${esc(c ? c.name : '')}" required>
      <label>Group</label><select name="group">${S.groups.map(x => `<option value="${esc(x.id)}" ${x.id === g ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      <label></label><div class="row">${kind === 'income' ? `<label class="chk"><input type="checkbox" name="hold" ${c && c.hold ? 'checked' : ''}> Hold for next month by default</label>` : `<label class="chk"><input type="checkbox" name="carryover" ${c && c.carryover ? 'checked' : ''}> Roll overspending over</label>`}
        <label class="chk"><input type="checkbox" name="hidden" ${c && c.hidden ? 'checked' : ''}> Hidden</label></div>
    </form>`, `${c ? `<button class="btn danger" type="button" data-act="delCat" data-id="${esc(c.id)}">Delete</button>` : ''}<span class="spacer"></span><button class="btn" type="button" data-act="close">Cancel</button><button class="btn primary" type="submit" form="catForm">Save</button>`);
}
function groupDialog(g) {
  UI.dialog(g ? 'Edit group' : 'New group', `<form class="form" id="groupForm" data-form="group" data-id="${g ? esc(g.id) : ''}">
      <label>Name</label><input type="text" name="name" value="${esc(g ? g.name : '')}" required>
      ${g ? '' : '<label>Type</label><select name="kind"><option value="expense">Expenses</option><option value="income">Income</option></select>'}
    </form>`, `${g ? `<button class="btn danger" type="button" data-act="delGroup" data-id="${esc(g.id)}">Delete</button>` : ''}<span class="spacer"></span><button class="btn" type="button" data-act="close">Cancel</button><button class="btn primary" type="submit" form="groupForm">Save</button>`);
}
function txDialog(t) {
  const manual = !t || t.source === 'manual', def = account(acct) ? acct : (S.accounts.find(a => a.onBudget !== false) || {}).id || 'manual';
  UI.dialog(t ? 'Transaction' : 'New transaction', `<form class="form" id="txForm" data-form="tx" data-id="${t ? esc(t.id) : ''}">
      <label>Date</label><input type="date" name="date" value="${t ? t.date : ymd(new Date())}" ${manual ? '' : 'disabled'} required>
      <label>Account</label><select name="account" ${manual ? '' : 'disabled'}>${S.accounts.map(a => `<option value="${esc(a.id)}" ${(t ? t.accountId : def) === a.id ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}<option value="manual" ${(t ? t.accountId : def) === 'manual' ? 'selected' : ''}>Cash</option></select>
      <label>Payee</label><input type="text" name="payee" value="${esc(t ? t.payee : '')}" required>
      <label>Notes</label><input type="text" name="notes" value="${esc(t ? t.notes : '')}">
      <label>Category</label><select name="cat"><option value="">Uncategorised</option>${catOptions(t ? t.catId : '')}</select>
      <label>Amount</label><div class="row"><select name="dir" ${manual ? '' : 'disabled'}><option value="out" ${t && t.amount > 0 ? '' : 'selected'}>Payment</option><option value="in" ${t && t.amount > 0 ? 'selected' : ''}>Deposit</option></select><input type="number" name="amount" step="0.01" min="0" value="${t ? Math.abs(t.amount).toFixed(2) : ''}" ${manual ? '' : 'disabled'} required></div>
      ${t && t.desc ? `<label>Bank text</label><span class="mute">${esc(t.desc)}</span>` : ''}
    </form>`, `${t && manual ? `<button class="btn danger" type="button" data-act="delTx" data-id="${esc(t.id)}">Delete</button>` : ''}<span class="spacer"></span><button class="btn" type="button" data-act="close">Cancel</button><button class="btn primary" type="submit" form="txForm">Save</button>`);
}

/* ---------- render ---------- */
function render() {
  const a = document.activeElement;
  const key = pendingFocus || (a && a.classList && a.classList.contains('bin') ? `.bin[data-m="${a.dataset.m}"][data-id="${a.dataset.id}"]` : null);
  pendingFocus = null;
  if (!key && UI.typing() && a.closest('#view, dialog') && a.id !== 'txSearch') { stale = true; return; }
  side(); toolbar();
  const v = $('#view'), keep = v.scrollTop;
  v.innerHTML = view === 'budget' ? budgetView() : view === 'register' ? registerView() : rulesView();
  v.scrollTop = keep; stale = false;
  if (key) { const n = document.querySelector(key); if (n) { n.focus(); n.select(); } }
}

/* ---------- actions ---------- */
const ACT = {
  go: (id, el) => { view = el.dataset.v; catFilter = null; limit = 300; $('#view').scrollTop = 0; render(); },
  acct: id => { view = 'register'; acct = id; catFilter = null; uncatOnly = false; limit = 300; $('#view').scrollTop = 0; render(); },
  spent: (id, el) => { view = 'register'; catFilter = { cat: id, m: el.dataset.m }; limit = 1000; $('#view').scrollTop = 0; render(); },
  thisMonth: () => { last = mkey(new Date()); render(); },
  mnav: (id, el) => { last = +el.dataset.d < 0 ? Budget.prevM(last) : Budget.nextM(last); render(); },
  shown: (id, el) => { shown = +el.dataset.n; ls('budget:months', shown); render(); },
  more: () => { limit = 100000; render(); },
  newGroup: () => groupDialog(null),
  editGroup: id => groupDialog(S.groups.find(g => g.id === id)),
  delGroup: id => {
    if (S.cats.some(c => c.groupId === id)) return UI.status('Move or delete its categories first');
    UI.confirm('Delete this group?', 'Delete', async () => { await DB.del('groups', id); await refresh(); });
  },
  newCat: id => catDialog(null, id),
  editCat: id => catDialog(cat(id)),
  delCat: id => UI.confirm(`Delete ${cat(id).name}? Its transactions become uncategorised.`, 'Delete', async () => {
    await DB.putMany('txns', S.txns.filter(t => t.catId === id).map(t => ({ ...t, catId: null })));
    await DB.del('cats', id); await refresh(); UI.status('Category deleted');
  }),
  newTx: () => txDialog(null),
  editTx: id => txDialog(S.txns.find(t => t.id === id)),
  delTx: id => UI.confirm('Delete this transaction?', 'Delete', async () => { await DB.del('txns', id); await refresh(); }),
  delRule: async id => { await DB.del('rules', id); await refresh(); },
  sync: async (id, el) => {
    el.disabled = true; UI.status('Syncing with Akahu…');
    try { const r = await Akahu.sync(); await refresh(); UI.status(`Synced ${r.accounts} accounts, ${r.added} new transactions`); }
    catch (e) { UI.status('Sync failed: ' + e.message); }
    finally { el.disabled = false; }
  },
  options: (id, el, ev) => { if (ev) ev.preventDefault(); openSettings(); },
};
const CHG = {
  assign: async el => {
    const v = el.value.trim() === '' ? 0 : parseAmt(el.value);
    if (v == null) { UI.status('Not a number'); return; }
    const m = el.dataset.m, b = S.budget[m] || { id: m, assigned: {}, hold: {}, carry: {} };
    await DB.put('budget', { ...b, id: m, assigned: { ...(b.assigned || {}), [el.dataset.id]: v } });
    await refresh();
  },
  hold: async el => {
    const m = el.dataset.m, b = S.budget[m] || { id: m, assigned: {}, hold: {}, carry: {} };
    await DB.put('budget', { ...b, id: m, hold: { ...(b.hold || {}), [el.dataset.id]: el.checked } });
    await refresh();
  },
  txCat: async el => {
    const t = S.txns.find(x => x.id === el.dataset.id); if (!t) return;
    const catId = el.value || null;
    await DB.put('txns', { ...t, catId });
    let more = 0;
    if (catId) {
      const key = String(t.payee).toLowerCase();
      await DB.put('rules', { id: key, catId });
      const same = S.txns.filter(x => x.id !== t.id && !x.catId && String(x.payee).toLowerCase() === key);
      more = same.length;
      if (more) await DB.putMany('txns', same.map(x => ({ ...x, catId })));
    }
    await refresh();
    UI.status(more ? `Filed, plus ${more} more from ${t.payee}` : catId ? `Filed under ${cat(catId).name}` : 'Uncategorised');
  },
  ruleCat: async el => { await DB.put('rules', { id: el.dataset.id, catId: el.value }); await refresh(); },
  uncatOnly: el => { uncatOnly = el.checked; render(); },
};
const FORM = {
  cat: async f => {
    const v = Object.fromEntries(new FormData(f)), old = f.dataset.id ? cat(f.dataset.id) : null, g = S.groups.find(x => x.id === v.group);
    await DB.put('cats', { ...(old || { order: Math.max(0, ...S.cats.map(c => c.order)) + 1 }), id: old ? old.id : 'c_' + uid(), name: v.name.trim(), groupId: v.group, kind: g && g.kind === 'income' ? 'income' : 'expense',
      hold: !!v.hold, carryover: !!v.carryover, hidden: !!v.hidden });
    UI.close(); await refresh(); UI.status('Category saved');
  },
  group: async f => {
    const v = Object.fromEntries(new FormData(f)), old = f.dataset.id ? S.groups.find(g => g.id === f.dataset.id) : null;
    await DB.put('groups', { ...(old || { kind: v.kind || 'expense', order: S.groups.length }), id: old ? old.id : 'g_' + uid(), name: v.name.trim() });
    UI.close(); await refresh();
  },
  tx: async f => {
    const v = Object.fromEntries(new FormData(f)), old = f.dataset.id ? S.txns.find(t => t.id === f.dataset.id) : null;
    const base = old || { id: 'm_' + uid(), source: 'manual', desc: '' };
    const manual = base.source === 'manual';
    const t = { ...base, payee: v.payee.trim(), notes: (v.notes || '').trim(), catId: v.cat || null };
    if (manual) { t.date = v.date; t.accountId = v.account; t.amount = (v.dir === 'in' ? 1 : -1) * Math.abs(parseAmt(v.amount) || 0); }
    await DB.put('txns', t);
    UI.close(); await refresh(); UI.status('Transaction saved');
  },
  rule: async f => {
    const v = Object.fromEntries(new FormData(f));
    await DB.put('rules', { id: v.payee.trim().toLowerCase(), catId: v.cat });
    await refresh(); UI.status('Rule added');
  },
};

/* ---------- start ---------- */
UI.wire(ACT, CHG, FORM);
UI.splitter('budget');
document.addEventListener('input', ev => { if (ev.target.id === 'txSearch') { q = ev.target.value.toLowerCase(); const v = $('#view'); v.innerHTML = registerView(); } });
document.addEventListener('keydown', ev => {
  const t = ev.target; if (!t.classList || !t.classList.contains('bin')) return;
  if (ev.key === 'Escape') { t.value = t.defaultValue; t.blur(); return; }
  if (!['Enter', 'ArrowDown', 'ArrowUp'].includes(ev.key)) return;
  ev.preventDefault();
  const list = [...document.querySelectorAll(`.bin[data-m="${t.dataset.m}"]`)], nx = list[list.indexOf(t) + (ev.key === 'ArrowUp' ? -1 : 1)];
  pendingFocus = nx ? `.bin[data-m="${nx.dataset.m}"][data-id="${nx.dataset.id}"]` : null;
  const sel = pendingFocus; t.blur();
  setTimeout(() => { const n = sel && document.querySelector(sel); if (n && document.activeElement !== n) { n.focus(); n.select(); } }, 0);
});
document.addEventListener('focusout', () => setTimeout(() => { if (stale && !UI.typing() && !$('#dlg').open) render(); }, 60));
$('#dlg').addEventListener('close', () => { if (stale) render(); });
Bus.on(async () => { await load(); render(); });
(async () => {
  try {
    await ensureData(); await load(); render();
  } catch (e) { console.error(e); $('#view').innerHTML = `<p class="pad">Couldn't load: ${esc(e.message)}</p>`; }
})();
}
