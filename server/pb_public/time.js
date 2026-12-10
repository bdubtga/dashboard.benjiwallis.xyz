{
const DAY = 864e5, MIN = 6e4;
const S = { clients: [], projects: [], entries: [], timer: null };
const ls = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
const narrow = matchMedia('(max-width: 760px)').matches;
let view = narrow ? (sessionStorage.getItem('time:view') || 'day') : (ls('time:view') || 'week'), cursor = new Date(), hidden = new Set(JSON.parse(ls('time:hidden') || '[]'));
let listF = { client: '', period: 'month', unbilled: false }, showArchived = false, scrollTop = null, stale = false;

/* ---------- data ---------- */
async function load() {
  S.clients = (await DB.all('clients')).sort((a, b) => a.name.localeCompare(b.name));
  S.projects = (await DB.all('projects')).sort((a, b) => a.name.localeCompare(b.name));
  S.entries = (await DB.all('entries')).sort((a, b) => a.start - b.start);
  S.timer = (await DB.get('kv', 'timer')) || null;
}
async function refresh() { await load(); render(); Bus.send(); }

/* ---------- helpers ---------- */
const hhmm = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dayStart = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const weekStart = d => addDays(dayStart(d), -((d.getDay() + 6) % 7));
const sameDay = (a, b) => ymd(a) === ymd(b);
const proj = id => S.projects.find(p => p.id === id) || null;
const client = id => S.clients.find(c => c.id === id) || null;
const clientIdOf = e => { const p = proj(e.projectId); return p ? p.clientId : (e.clientId || null); };
const colorOf = e => { const p = proj(e.projectId); if (p && p.color) return p.color; const c = client(clientIdOf(e)); return (c && c.color) || '#9e9e9e'; };
const labelOf = e => { const p = proj(e.projectId), c = client(clientIdOf(e)); return c ? c.name + (p ? ' · ' + p.name : '') : p ? p.name : 'No project'; };
const hrs = e => ((e.end || Date.now()) - e.start) / 36e5;
const sumH = list => list.reduce((s, e) => s + hrs(e), 0);
const value = e => { const p = proj(e.projectId); return p && p.rate && e.billable ? hrs(e) * p.rate : 0; };
const sumV = list => list.reduce((s, e) => s + value(e), 0);
const ink = hex => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '#fff'; const n = parseInt(m[1], 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) > 165 ? '#15141a' : '#ffffff'; };
const visible = e => !hidden.has(clientIdOf(e) || 'none');
const withLive = () => S.timer ? [...S.entries, { ...S.timer, id: 'live', end: null, billable: true }] : S.entries;
const inRange = (a, b) => withLive().filter(e => e.start < b && (e.end || Date.now()) > a);
const startedIn = (a, b) => withLive().filter(e => e.start >= a && e.start < b);
const unbilled = list => list.filter(e => e.end && e.billable && !e.invoiced);
const snap = m => Math.round(m / 15) * 15;
const fmtDate = (d, o) => d.toLocaleDateString('en-NZ', o);

function projectOptions(sel) {
  const groups = [...S.clients.filter(c => !c.archived || S.projects.some(p => p.id === sel && p.clientId === c.id)).map(c => [c.name, S.projects.filter(p => p.clientId === c.id && (!p.archived || p.id === sel))]),
    ['No client', S.projects.filter(p => !p.clientId && (!p.archived || p.id === sel))]].filter(g => g[1].length);
  return `<option value="">No project</option>` + groups.map(([g, ps]) => `<optgroup label="${esc(g)}">${ps.map(p => `<option value="${esc(p.id)}" ${p.id === sel ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('');
}

/* ---------- side pane ---------- */
function side() {
  const now = new Date(), ws = weekStart(now).getTime(), lw = addDays(weekStart(now), -7).getTime();
  const ms = new Date(now.getFullYear(), now.getMonth(), 1).getTime(), me = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const thisW = startedIn(ws, ws + 7 * DAY), lastW = startedIn(lw, ws), month = startedIn(ms, me), fort = [...lastW, ...thisW];
  const t = S.timer, lastP = ls('time:lastProject') || '';
  const rows = [...S.clients.filter(c => !c.archived), { id: 'none', name: 'No client', color: '#9e9e9e' }].map(c => {
    const h = sumH(fort.filter(e => (clientIdOf(e) || 'none') === c.id));
    if (c.id === 'none' && !h && !S.entries.some(e => !clientIdOf(e))) return '';
    return `<li><input type="checkbox" data-chg="showClient" data-id="${esc(c.id)}" ${hidden.has(c.id) ? '' : 'checked'} aria-label="Show ${esc(c.name)}"><span class="swatch" style="--c:${esc(c.color)}"></span><span class="grow" data-act="clientList" data-id="${esc(c.id)}">${esc(c.name)}</span><span class="mute hrs">${h ? hm(h) : ''}</span></li>`;
  }).join('');
  $('#side').innerHTML = `
    <div class="side-section"><button class="btn primary" type="button" data-act="newShift" style="width:100%;justify-content:center">${UI.icon.plus} Log shift</button></div>
    <div class="side-section clock"><h3>Clock</h3>
      <div class="el"><span class="dot ${t ? 'live' : ''}"></span><span id="elapsed">${t ? clockStr(Date.now() - t.start) : 'Not clocked in'}</span></div>
      <select id="tProj" data-chg="tproj" aria-label="Project">${projectOptions(t ? t.projectId : lastP)}</select>
      <input type="text" id="tNote" data-chg="tnote" placeholder="Note" value="${esc(t ? t.note : '')}" aria-label="Note">
      <button class="btn ${t ? '' : 'primary'}" type="button" data-act="${t ? 'clockOut' : 'clockIn'}">${t ? UI.icon.stop + ' Clock out' : UI.icon.play + ' Clock in'}</button>
    </div>
    <div class="side-section mini">${mini()}</div>
    <div class="side-section"><h3>Hours</h3><dl class="kv">
      <dt>This week</dt><dd>${hm(sumH(thisW))}</dd><dt>Last week</dt><dd>${hm(sumH(lastW))}</dd>
      <dt>Fortnight</dt><dd>${hm(sumH(fort))}</dd><dt>${fmtDate(now, { month: 'long' })}</dt><dd>${hm(sumH(month))}</dd>
      <dt>Not invoiced</dt><dd>${money(sumV(unbilled(S.entries)))}</dd></dl></div>
    <div class="side-section"><h3>Clients <span class="faint" style="font-weight:normal">· fortnight</span><span class="spacer"></span><button class="btn flat icon" type="button" data-act="setView" data-v="clients" title="Manage clients and projects">${UI.icon.gear}</button></h3><ul class="tree">${rows}</ul></div>`;
}
function mini() {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1), start = weekStart(first), today = new Date();
  const ws = weekStart(cursor), we = addDays(ws, 7), has = new Set(S.entries.map(e => ymd(new Date(e.start))));
  let rows = '';
  for (let w = 0; w < 6; w++) {
    rows += '<tr>';
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, w * 7 + i);
      const cls = [d.getMonth() !== first.getMonth() && 'out', sameDay(d, today) && 'today', (view === 'week' && d >= ws && d < we || view === 'day' && sameDay(d, cursor)) && 'wk', has.has(ymd(d)) && 'has'].filter(Boolean).join(' ');
      rows += `<td class="${cls}" data-act="gotoDay" data-day="${ymd(d)}"><span>${d.getDate()}</span></td>`;
    }
    rows += '</tr>';
  }
  return `<div class="mhead"><button class="btn flat icon" type="button" data-act="miniNav" data-d="-1" aria-label="Previous month">${UI.icon.left}</button><b>${fmtDate(first, { month: 'long', year: 'numeric' })}</b><button class="btn flat icon" type="button" data-act="miniNav" data-d="1" aria-label="Next month">${UI.icon.right}</button></div>
    <table><thead><tr>${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
}
const clockStr = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s % 3600 / 60))}:${pad(s % 60)}`; };

/* ---------- toolbar ---------- */
function toolbar() {
  const ws = weekStart(cursor), we = addDays(ws, 6);
  const title = view === 'day' ? fmtDate(cursor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : view === 'week' ? `${fmtDate(ws, { day: 'numeric', month: ws.getMonth() === we.getMonth() ? undefined : 'short' })} – ${fmtDate(we, { day: 'numeric', month: 'short', year: 'numeric' })}`
    : view === 'month' ? fmtDate(cursor, { month: 'long', year: 'numeric' }) : view === 'list' ? 'Shifts' : 'Clients and projects';
  const nav = ['day', 'week', 'month'].includes(view);
  $('#toolbar').innerHTML = `
    ${nav ? `<button class="btn" type="button" data-act="today">Today</button><button class="btn flat icon" type="button" data-act="nav" data-d="-1" aria-label="Previous">${UI.icon.left}</button><button class="btn flat icon" type="button" data-act="nav" data-d="1" aria-label="Next">${UI.icon.right}</button>` : ''}
    <span class="title">${esc(title)}</span><span class="spacer"></span>
    <div class="seg" role="tablist">${[['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['list', 'Shifts'], ['clients', 'Clients']].map(([v, l]) => `<button type="button" class="${view === v ? 'on' : ''}" data-act="setView" data-v="${v}">${l}</button>`).join('')}</div>
    <span class="sep"></span><button class="btn flat icon" type="button" data-act="options" title="Callsheet settings">${UI.icon.gear}</button>`;
}

/* ---------- day / week grid ---------- */
let gridDays = [];
function gridView() {
  gridDays = view === 'day' ? [dayStart(cursor)] : [...Array(7)].map((_, i) => addDays(weekStart(cursor), i));
  const today = new Date();
  const head = gridDays.map(d => {
    const tot = sumH(inRange(d.getTime(), addDays(d, 1).getTime()).filter(visible).map(e => clip(e, d)));
    return `<div class="dh ${sameDay(d, today) ? 'today' : ''}" data-act="gotoDay" data-day="${ymd(d)}"><b>${fmtDate(d, { weekday: 'short' })} ${d.getDate()}</b> <span class="mute">${tot ? hm(tot) : ''}</span></div>`;
  }).join('');
  const hours = [...Array(23)].map((_, i) => `<div style="top:calc(var(--hour) * ${i + 1})">${pad(i + 1)}:00</div>`).join('');
  const cols = gridDays.map(d => `<div class="col ${sameDay(d, today) ? 'today' : ''} ${[0, 6].includes(d.getDay()) ? 'off' : ''}" data-day="${ymd(d)}"></div>`).join('');
  return `<div class="cal" style="--days:${gridDays.length}"><div class="cal-head"><div></div>${head}</div>
    <div class="cal-body" id="calBody"><div class="cal-grid"><div class="hours">${hours}</div>${cols}</div></div></div>`;
}
const clip = (e, d) => ({ ...e, start: Math.max(e.start, d.getTime()), end: Math.min(e.end || Date.now(), addDays(d, 1).getTime()) });
function layoutSegs(segs) {
  segs.sort((a, b) => a.s - b.s || b.en - a.en);
  const out = []; let cluster = [], end = -Infinity;
  const flush = () => { const cols = []; for (const g of cluster) { let i = cols.findIndex(x => x <= g.s); if (i < 0) { i = cols.length; cols.push(0); } cols[i] = g.en; g.col = i; } cluster.forEach(g => { g.n = cols.length; }); out.push(...cluster); cluster = []; };
  for (const g of segs) { if (cluster.length && g.s >= end) { flush(); end = -Infinity; } cluster.push(g); end = Math.max(end, g.en); }
  if (cluster.length) flush();
  return out;
}
function paintEvents(override) {
  const hour = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hour')) || 48;
  const list = withLive().map(e => override && e.id === override.id ? override : e).filter(visible);
  for (const col of document.querySelectorAll('.col')) {
    const d = parseYmd(col.dataset.day), a = d.getTime(), b = addDays(d, 1).getTime();
    const segs = list.filter(e => e.start < b && (e.end || Date.now()) > a).map(e => ({ e, s: Math.max(e.start, a), en: Math.min(e.end || Date.now(), b) }));
    let html = layoutSegs(segs).map(g => {
      const top = (g.s - a) / 36e5 * hour, h = Math.max(16, (g.en - g.s) / 36e5 * hour - 1), c = colorOf(g.e), live = g.e.id === 'live';
      return `<div class="ev ${live ? 'running' : ''} ${override && g.e.id === override.id ? 'dragging' : ''}" data-eid="${esc(g.e.id)}" style="top:${top}px;height:${h}px;left:calc(${g.col / g.n * 100}% + 2px);width:calc(${100 / g.n}% - 4px);--c:${esc(c)};--ink:${ink(c)}" title="${esc(labelOf(g.e))}&#10;${hhmm(g.e.start)}–${g.e.end ? hhmm(g.e.end) : 'now'} (${hm(hrs(g.e))})${g.e.note ? '&#10;' + esc(g.e.note) : ''}">
        ${live ? '' : '<div class="grip top"></div>'}<b>${esc(labelOf(g.e))}</b><span class="t">${hhmm(g.e.start)}–${g.e.end ? hhmm(g.e.end) : 'now'} · ${hm(hrs(g.e))}</span>${g.e.note ? `<span class="note">${esc(g.e.note)}</span>` : ''}${live ? '' : '<div class="grip bot"></div>'}</div>`;
    }).join('');
    if (sameDay(d, new Date())) { const n = new Date(); html += `<div class="now" style="top:${(n - a) / 36e5 * hour}px"></div>`; }
    col.innerHTML = html;
  }
}
function wireGrid() {
  const body = $('#calBody'); if (!body) return;
  const hour = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hour')) || 48;
  const sbw = body.offsetWidth - body.clientWidth; $('.cal-head').style.setProperty('--sbw', sbw + 'px');
  if (scrollTop == null) {
    const dayEntries = S.entries.filter(e => gridDays.some(d => sameDay(new Date(e.start), d)));
    const firstH = dayEntries.length ? Math.min(...dayEntries.map(e => new Date(e.start).getHours())) : 7;
    body.scrollTop = Math.max(0, Math.min(firstH, 8) - 0.5) * hour();
  } else body.scrollTop = scrollTop;
  body.addEventListener('scroll', () => { scrollTop = body.scrollTop; });
  paintEvents();
  const minAt = (col, y) => { const r = col.getBoundingClientRect(); return Math.max(0, Math.min(1440, (y - r.top) / hour() * 60)); };
  const colAt = x => [...document.querySelectorAll('.col')].find(c => { const r = c.getBoundingClientRect(); return x >= r.left && x < r.right; });
  let drag = null;
  body.addEventListener('pointerdown', ev => {
    if (ev.button !== 0) return;
    const col = ev.target.closest('.col'); if (!col) return;
    const evEl = ev.target.closest('.ev');
    if (evEl) {
      if (evEl.dataset.eid === 'live') return;
      const e = S.entries.find(x => x.id === evEl.dataset.eid); if (!e) return;
      const g = ev.target.closest('.grip');
      drag = { kind: 'ev', mode: g ? (g.classList.contains('top') ? 'top' : 'bot') : 'move', e, x0: ev.clientX, y0: ev.clientY, day0: col.dataset.day, moved: false };
    } else {
      const m = snap(minAt(col, ev.clientY));
      drag = { kind: 'new', col, day: col.dataset.day, m0: m, a: m, b: m + 15, x0: ev.clientX, y0: ev.clientY, moved: false };
    }
    body.setPointerCapture(ev.pointerId);
    ev.preventDefault();
  });
  body.addEventListener('pointermove', ev => {
    if (!drag) return;
    if (!drag.moved && Math.hypot(ev.clientX - drag.x0, ev.clientY - drag.y0) < 4) return;
    drag.moved = true;
    if (drag.kind === 'new') {
      const m = snap(minAt(drag.col, ev.clientY));
      drag.a = Math.min(drag.m0, m); drag.b = Math.max(drag.m0 + 15, m);
      let g = drag.col.querySelector('.ghost');
      if (!g) { g = document.createElement('div'); g.className = 'ghost'; drag.col.appendChild(g); }
      g.style.top = drag.a / 60 * hour() + 'px'; g.style.height = (drag.b - drag.a) / 60 * hour() + 'px';
      g.textContent = `${Pad(drag.a)}–${Pad(drag.b)} · ${hm((drag.b - drag.a) / 60)}`;
      return;
    }
    const dy = snap((ev.clientY - drag.y0) / hour() * 60) * MIN;
    let s = drag.e.start, en = drag.e.end;
    if (drag.mode === 'move') {
      const c = colAt(ev.clientX), shift = c ? Math.round((parseYmd(c.dataset.day) - parseYmd(drag.day0)) / DAY) : 0;
      s = addDays(new Date(s), shift).getTime() + dy; en = addDays(new Date(en), shift).getTime() + dy;
    } else if (drag.mode === 'top') s = Math.min(s + dy, en - 15 * MIN);
    else en = Math.max(en + dy, s + 15 * MIN);
    drag.tmp = { ...drag.e, start: s, end: en };
    paintEvents(drag.tmp);
    UI.status(`${hhmm(s)}–${hhmm(en)} · ${hm((en - s) / 36e5)}`);
  });
  const end = async () => {
    const d = drag; drag = null; if (!d) return;
    if (d.kind === 'new') {
      const g = d.col.querySelector('.ghost'); if (g) g.remove();
      if (d.moved) shiftDialog(null, { date: d.day, a: d.a, b: d.b });
      return;
    }
    if (!d.moved) return shiftDialog(d.e);
    if (d.tmp && (d.tmp.start !== d.e.start || d.tmp.end !== d.e.end)) {
      await DB.put('entries', { ...d.e, start: d.tmp.start, end: d.tmp.end });
      await refresh(); UI.status(`${labelOf(d.e)}: ${fmtDate(new Date(d.tmp.start), { weekday: 'short', day: 'numeric', month: 'short' })} ${hhmm(d.tmp.start)}–${hhmm(d.tmp.end)}`);
    } else paintEvents();
  };
  body.addEventListener('pointerup', end);
  body.addEventListener('pointercancel', () => { drag = null; paintEvents(); });
  body.addEventListener('dblclick', ev => {
    if (ev.target.closest('.ev')) return;
    const col = ev.target.closest('.col'); if (!col) return;
    const m = Math.floor(minAt(col, ev.clientY) / 30) * 30;
    shiftDialog(null, { date: col.dataset.day, a: m, b: Math.min(1440, m + 60) });
  });
}
const Pad = m => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

/* ---------- month ---------- */
function monthView() {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1), start = weekStart(first);
  const weeks = Math.ceil((((first.getDay() + 6) % 7) + new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate()) / 7);
  const today = new Date();
  let html = '';
  for (let w = 0; w < weeks; w++) {
    html += '<div class="wr">';
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, w * 7 + i), list = startedIn(d.getTime(), addDays(d, 1).getTime()).filter(visible);
      html += `<div class="cell ${d.getMonth() !== first.getMonth() ? 'out' : ''} ${sameDay(d, today) ? 'today' : ''}" data-act="gotoDay" data-day="${ymd(d)}">
        <div class="top"><span class="dn">${d.getDate()}</span><span class="mute">${list.length ? hm(sumH(list)) : ''}</span></div>
        ${list.slice(0, 4).map(e => `<div class="chip" style="--c:${esc(colorOf(e))}"><span class="swatch"></span>${esc(labelOf(e))} <span class="mute">${hhmm(e.start)}</span></div>`).join('')}
        ${list.length > 4 ? `<div class="mute small">+${list.length - 4} more</div>` : ''}</div>`;
    }
    html += '</div>';
  }
  return `<div class="month" style="--weeks:${weeks}"><div class="mh">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => `<div>${x}</div>`).join('')}</div>${html}</div>`;
}

/* ---------- shifts list ---------- */
function periodRange(p) {
  const now = new Date(), ws = weekStart(now);
  switch (p) {
    case 'week': return [ws, addDays(ws, 7)];
    case 'lastweek': return [addDays(ws, -7), ws];
    case 'fortnight': return [addDays(ws, -7), addDays(ws, 7)];
    case 'month': return [new Date(now.getFullYear(), now.getMonth(), 1), new Date(now.getFullYear(), now.getMonth() + 1, 1)];
    case 'lastmonth': return [new Date(now.getFullYear(), now.getMonth() - 1, 1), new Date(now.getFullYear(), now.getMonth(), 1)];
    case 'year': return [new Date(now.getFullYear(), 0, 1), new Date(now.getFullYear() + 1, 0, 1)];
    default: return [new Date(2000, 0, 1), new Date(2100, 0, 1)];
  }
}
function listRows() {
  const [a, b] = periodRange(listF.period);
  return S.entries.filter(e => e.start >= a.getTime() && e.start < b.getTime() && (!listF.client || (clientIdOf(e) || 'none') === listF.client) && (!listF.unbilled || (e.billable && !e.invoiced)))
    .sort((x, y) => y.start - x.start);
}
function listView() {
  const rows = listRows(), byDay = [];
  for (const e of rows) { const k = ymd(new Date(e.start)); if (!byDay.length || byDay[byDay.length - 1].k !== k) byDay.push({ k, list: [] }); byDay[byDay.length - 1].list.push(e); }
  const P = [['week', 'This week'], ['lastweek', 'Last week'], ['fortnight', 'Fortnight'], ['month', 'This month'], ['lastmonth', 'Last month'], ['year', 'This year'], ['all', 'All time']];
  return `<div class="toolbar" style="position:sticky;top:0;z-index:2">
      <select data-chg="lf" data-k="period" aria-label="Period">${P.map(([k, l]) => `<option value="${k}" ${listF.period === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <select data-chg="lf" data-k="client" aria-label="Client"><option value="">All clients</option>${S.clients.map(c => `<option value="${esc(c.id)}" ${listF.client === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="none" ${listF.client === 'none' ? 'selected' : ''}>No client</option></select>
      <label class="chk"><input type="checkbox" data-chg="lf" data-k="unbilled" ${listF.unbilled ? 'checked' : ''}> Not invoiced only</label>
      <span class="spacer"></span><span class="mute">${rows.length} shifts · ${hm(sumH(rows))} · ${money(sumV(rows))}</span>
      <button class="btn" type="button" data-act="copyList">${UI.icon.copy} Copy</button>
      ${unbilled(rows).length ? `<button class="btn" type="button" data-act="markList">Mark invoiced</button>` : ''}
    </div>
    ${rows.length ? `<table class="list"><thead><tr><th>Client · project</th><th>Note</th><th class="n">Start</th><th class="n">Finish</th><th class="n">Hours</th><th class="n">Value</th><th>Invoiced</th></tr></thead><tbody>
    ${byDay.map(g => `<tr class="grp"><td colspan="4">${fmtDate(parseYmd(g.k), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</td><td class="n">${hm(sumH(g.list))}</td><td class="n">${sumV(g.list) ? money(sumV(g.list)) : ''}</td><td></td></tr>` +
      g.list.map(e => `<tr data-act="editShift" data-id="${esc(e.id)}"><td><span class="swatch" style="--c:${esc(colorOf(e))};display:inline-block;margin-right:6px"></span>${esc(labelOf(e))}</td><td>${esc(e.note)}</td><td class="n">${hhmm(e.start)}</td><td class="n">${hhmm(e.end)}</td><td class="n">${hm(hrs(e))}</td><td class="n">${value(e) ? money(value(e)) : ''}</td><td>${!e.billable ? '<span class="faint">Not billable</span>' : e.invoiced ? (e.invoiced === 'imported' ? '<span class="faint">Before Callsheet</span>' : dmy(e.invoiced)) : '<span class="neg">No</span>'}</td></tr>`).join('')).join('')}
    </tbody></table>` : '<p class="pad mute">No shifts in this period.</p>'}`;
}

/* ---------- clients & projects ---------- */
function clientsView() {
  const now = new Date(), ms = new Date(now.getFullYear(), now.getMonth(), 1).getTime(), me = new Date(now.getFullYear(), now.getMonth() + 1, 1).getTime();
  const groups = [...S.clients.filter(c => showArchived || !c.archived).map(c => ({ c, ps: S.projects.filter(p => p.clientId === c.id && (showArchived || !p.archived)) })),
    { c: null, ps: S.projects.filter(p => !p.clientId && (showArchived || !p.archived)) }].filter(g => g.c || g.ps.length);
  const prow = p => {
    const es = S.entries.filter(e => e.projectId === p.id), m = es.filter(e => e.start >= ms && e.start < me), u = unbilled(es);
    return `<tr><td style="padding-left:28px"><span class="swatch" style="--c:${esc(p.color)};display:inline-block;margin-right:6px"></span>${esc(p.name)}${p.archived ? ' <span class="faint">(archived)</span>' : ''}</td>
      <td class="n">${p.rate ? money(p.rate) : '<span class="faint">–</span>'}</td><td>${p.billable ? 'Yes' : '<span class="faint">No</span>'}</td>
      <td class="n">${m.length ? hm(sumH(m)) : ''}</td><td class="n">${u.length ? hm(sumH(u)) : ''}</td><td class="n">${u.length && p.rate ? money(sumV(u)) : ''}</td>
      <td class="act">${u.length ? `<button class="btn" type="button" data-act="copyProj" data-id="${esc(p.id)}">${UI.icon.copy} Lines</button> <button class="btn" type="button" data-act="markProj" data-id="${esc(p.id)}">Mark invoiced</button> ` : ''}<button class="btn" type="button" data-act="editProject" data-id="${esc(p.id)}">Edit</button></td></tr>`;
  };
  return `<div class="toolbar" style="position:sticky;top:0;z-index:2"><button class="btn primary" type="button" data-act="editClient">${UI.icon.plus} New client</button><button class="btn" type="button" data-act="editProject">${UI.icon.plus} New project</button>
      <span class="spacer"></span><label class="chk"><input type="checkbox" data-chg="arch" ${showArchived ? 'checked' : ''}> Show archived</label></div>
    <table class="list"><thead><tr><th>Client / project</th><th class="n">Rate /h</th><th>Billable</th><th class="n">${fmtDate(now, { month: 'long' })}</th><th class="n">Not invoiced</th><th class="n">Value</th><th></th></tr></thead><tbody>
    ${groups.map(g => `<tr class="grp"><td colspan="6">${g.c ? `<span class="swatch" style="--c:${esc(g.c.color)};display:inline-block;margin-right:6px"></span>${esc(g.c.name)}${g.c.archived ? ' <span class="faint">(archived)</span>' : ''}` : 'No client'}</td>
      <td class="act">${g.c ? `<button class="btn flat" type="button" data-act="editProject" data-client="${esc(g.c.id)}">${UI.icon.plus} Project</button><button class="btn flat" type="button" data-act="editClient" data-id="${esc(g.c.id)}">Edit</button>` : ''}</td></tr>${g.ps.map(prow).join('')}`).join('')}
    </tbody></table>
    <p class="pad mute small">Shifts imported from Solidtime are marked as invoiced before Callsheet. Value = hours × the project's rate, for billable shifts.</p>`;
}

/* ---------- dialogs ---------- */
function shiftDialog(e, pre) {
  const isNew = !e, d = e ? new Date(e.start) : parseYmd(pre ? pre.date : ymd(new Date()));
  const pid = e ? e.projectId : (ls('time:lastProject') || '');
  const st = e ? hhmm(e.start) : pre ? Pad(pre.a) : '', en = e ? hhmm(e.end) : pre ? Pad(pre.b) : '';
  const p = proj(pid), bill = e ? e.billable : p ? p.billable : true;
  UI.dialog(isNew ? 'Log shift' : 'Edit shift', `<form class="form" id="shiftForm" data-form="shift" data-id="${e ? esc(e.id) : ''}" data-new="${isNew ? 1 : ''}">
      <label>Date</label><div class="row"><input type="date" name="date" value="${ymd(d)}" required><button class="btn" type="button" data-act="setDay" data-d="0">Today</button><button class="btn" type="button" data-act="setDay" data-d="-1">Yesterday</button></div>
      <label>Time</label><div class="row"><input type="time" name="start" value="${st}" required> – <input type="time" name="end" value="${en}" required><span class="dur" id="dur"></span></div>
      <label>Project</label><select name="project" data-chg="shiftProj">${projectOptions(pid)}</select>
      <label>Notes</label><textarea name="note" rows="2" placeholder="Venue, role, what you did…">${esc(e ? e.note : '')}</textarea>
      <label></label><div class="row"><label class="chk"><input type="checkbox" name="billable" ${bill ? 'checked' : ''}> Billable</label>${isNew ? '' : `<label class="chk"><input type="checkbox" name="invoiced" ${e.invoiced ? 'checked' : ''}> Invoiced</label>`}</div>
    </form>`,
    `${isNew ? '' : `<button class="btn danger" type="button" data-act="delShift" data-id="${esc(e.id)}">Delete</button><button class="btn" type="button" data-act="dupShift" data-id="${esc(e.id)}">Duplicate</button>`}<span class="spacer"></span>
     <button class="btn" type="button" data-act="close">Cancel</button><button class="btn primary" type="submit" form="shiftForm">Save</button>`);
  updateDur();
  $('#shiftForm').addEventListener('input', updateDur);
}
function updateDur() {
  const f = $('#shiftForm'), el = $('#dur'); if (!f || !el) return;
  const [a, b] = [f.start.value, f.end.value].map(v => v ? v.split(':').reduce((h, m) => +h * 60 + +m) : null);
  if (a == null || b == null) { el.textContent = ''; return; }
  const m = (b - a + 1440) % 1440 || 1440;
  el.textContent = hm(m / 60) + (b <= a ? ' (finishes next day)' : '');
}
function clientDialog(c) {
  UI.dialog(c ? 'Edit client' : 'New client', `<form class="form" id="clientForm" data-form="client" data-id="${c ? esc(c.id) : ''}">
      <label>Name</label><input type="text" name="name" value="${esc(c ? c.name : '')}" required>
      <label>Colour</label><input type="color" name="color" value="${esc(c ? c.color : '#42a5f5')}">
      <label></label><label class="chk"><input type="checkbox" name="archived" ${c && c.archived ? 'checked' : ''}> Archived</label>
      ${c ? '' : `<label>First project</label><input type="text" name="project" placeholder="e.g. Casual, Contract (optional)">`}
    </form>`, `<span class="spacer"></span><button class="btn" type="button" data-act="close">Cancel</button><button class="btn primary" type="submit" form="clientForm">Save</button>`);
}
function projectDialog(p, clientId) {
  const cid = p ? p.clientId : clientId || '';
  UI.dialog(p ? 'Edit project' : 'New project', `<form class="form" id="projectForm" data-form="project" data-id="${p ? esc(p.id) : ''}">
      <label>Name</label><input type="text" name="name" value="${esc(p ? p.name : '')}" required>
      <label>Client</label><select name="client"><option value="">No client</option>${S.clients.map(c => `<option value="${esc(c.id)}" ${cid === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>
      <label>Rate (NZD/h)</label><input type="number" name="rate" step="0.01" min="0" value="${p && p.rate != null ? p.rate : ''}" placeholder="None">
      <label>Colour</label><input type="color" name="color" value="${esc(p ? p.color : '#42a5f5')}">
      <label></label><div class="row"><label class="chk"><input type="checkbox" name="billable" ${!p || p.billable ? 'checked' : ''}> Billable</label><label class="chk"><input type="checkbox" name="archived" ${p && p.archived ? 'checked' : ''}> Archived</label></div>
    </form>`, `<span class="spacer"></span><button class="btn" type="button" data-act="close">Cancel</button><button class="btn primary" type="submit" form="projectForm">Save</button>`);
}
const linesFor = list => {
  const rows = [...list].sort((a, b) => a.start - b.start);
  const t = rows.map(e => `${dmy(ymd(new Date(e.start)))}\t${hhmm(e.start)}–${hhmm(e.end)}\t${hrs(e).toFixed(2)} h\t${labelOf(e)}\t${e.note || ''}${value(e) ? '\t' + money(value(e)) : ''}`);
  return t.join('\n') + `\nTotal\t\t${sumH(rows).toFixed(2)} h${sumV(rows) ? '\t\t\t' + money(sumV(rows)) : ''}`;
};
const markInvoiced = list => UI.confirm(`Mark ${list.length} shift${list.length === 1 ? '' : 's'} (${hm(sumH(list))}, ${money(sumV(list))}) as invoiced?`, 'Mark invoiced', async () => {
  await DB.putMany('entries', list.map(e => ({ ...e, invoiced: ymd(new Date()) }))); await refresh(); UI.status(`${list.length} shifts marked invoiced`);
});

/* ---------- render ---------- */
function render() {
  if (UI.typing() && document.activeElement.closest('#side, dialog')) { stale = true; return; }
  side(); toolbar();
  const v = $('#view');
  if (view === 'day' || view === 'week') { v.innerHTML = gridView(); wireGrid(); }
  else if (view === 'month') v.innerHTML = monthView();
  else if (view === 'list') v.innerHTML = listView();
  else v.innerHTML = clientsView();
  v.style.overflow = view === 'day' || view === 'week' || view === 'month' ? 'hidden' : 'auto';
  clockStatus(); stale = false;
}
function clockStatus() {
  const t = S.timer;
  $('#clockDot').className = 'dot' + (t ? ' live' : '');
  $('#clockText').textContent = t ? `Clocked in: ${labelOf(t)} · ${clockStr(Date.now() - t.start)}` : 'Not clocked in';
}

/* ---------- actions ---------- */
const ACT = {
  setView: (id, el) => { view = el.dataset.v; ls('time:view', view); scrollTop = null; render(); },
  today: () => { cursor = new Date(); scrollTop = null; render(); },
  nav: (id, el) => { const d = +el.dataset.d; cursor = view === 'day' ? addDays(cursor, d) : view === 'week' ? addDays(cursor, 7 * d) : new Date(cursor.getFullYear(), cursor.getMonth() + d, 1); scrollTop = null; render(); },
  miniNav: (id, el) => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() + +el.dataset.d, 1); render(); },
  gotoDay: (id, el) => { cursor = parseYmd(el.dataset.day); if (view === 'month' && el.classList.contains('cell')) view = 'day'; if (!['day', 'week'].includes(view)) view = 'week'; ls('time:view', view); scrollTop = null; render(); },
  clientList: id => { listF.client = id; view = 'list'; ls('time:view', view); render(); },
  newShift: () => shiftDialog(null, view === 'day' ? { date: ymd(cursor), a: 9 * 60, b: 17 * 60 } : null),
  editShift: id => { const e = S.entries.find(x => x.id === id); if (e) shiftDialog(e); },
  setDay: (id, el) => { $('#shiftForm').date.value = ymd(addDays(new Date(), +el.dataset.d)); },
  delShift: id => UI.confirm('Delete this shift?', 'Delete', async () => { await DB.del('entries', id); await refresh(); UI.status('Shift deleted'); }),
  dupShift: async id => { const e = S.entries.find(x => x.id === id); if (!e) return; UI.close(); shiftDialog(null, { date: ymd(addDays(new Date(e.start), 1)), a: new Date(e.start).getHours() * 60 + new Date(e.start).getMinutes(), b: new Date(e.end).getHours() * 60 + new Date(e.end).getMinutes() }); const f = $('#shiftForm'); f.project.value = e.projectId || ''; f.note.value = e.note || ''; f.billable.checked = e.billable; },
  editClient: id => clientDialog(id ? client(id) : null),
  editProject: (id, el) => projectDialog(id ? proj(id) : null, el.dataset.client),
  copyProj: id => UI.copy(linesFor(unbilled(S.entries.filter(e => e.projectId === id)))),
  markProj: id => markInvoiced(unbilled(S.entries.filter(e => e.projectId === id))),
  copyList: () => UI.copy(linesFor(listRows())),
  markList: () => markInvoiced(unbilled(listRows())),
  clockIn: async () => {
    const pid = $('#tProj').value, p = proj(pid);
    await DB.put('kv', { id: 'timer', projectId: pid || null, clientId: p ? p.clientId : null, note: $('#tNote').value.trim(), start: Date.now() });
    ls('time:lastProject', pid); await refresh(); UI.status(`Clocked in${p ? ': ' + labelOf({ projectId: pid }) : ''}`);
  },
  clockOut: async () => {
    const t = S.timer; if (!t) return;
    const end = Date.now(), note = $('#tNote') ? $('#tNote').value.trim() : t.note, p = proj(t.projectId);
    if (end - t.start >= MIN) await DB.put('entries', { id: uid(), projectId: t.projectId || null, clientId: t.clientId || null, start: t.start, end, note, billable: p ? p.billable : false, invoiced: null });
    await DB.del('kv', 'timer'); await refresh();
    UI.status(end - t.start >= MIN ? `Logged ${hm((end - t.start) / 36e5)}` : 'Under a minute, nothing logged');
  },
  options: () => openSettings(),
};
const CHG = {
  showClient: el => { if (el.checked) hidden.delete(el.dataset.id); else hidden.add(el.dataset.id); ls('time:hidden', JSON.stringify([...hidden])); render(); },
  lf: el => { listF[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value; render(); },
  arch: el => { showArchived = el.checked; render(); },
  shiftProj: el => { const f = $('#shiftForm'); if (f.dataset.new) { const p = proj(el.value); f.billable.checked = p ? p.billable : true; } },
  tproj: async el => { ls('time:lastProject', el.value); if (S.timer) { const p = proj(el.value); await DB.put('kv', { ...S.timer, projectId: el.value || null, clientId: p ? p.clientId : null }); await refresh(); } },
  tnote: async el => { if (S.timer) { await DB.put('kv', { ...S.timer, note: el.value.trim() }); S.timer.note = el.value.trim(); Bus.send(); } },
};
const FORM = {
  shift: async f => {
    const v = Object.fromEntries(new FormData(f)), d = parseYmd(v.date);
    const [sh, sm] = v.start.split(':').map(Number), [eh, em] = v.end.split(':').map(Number);
    const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), sh, sm).getTime();
    let end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), eh, em).getTime();
    if (end <= start) end = addDays(new Date(end), 1).getTime();
    const old = f.dataset.id ? S.entries.find(e => e.id === f.dataset.id) : null, p = proj(v.project);
    await DB.put('entries', { ...(old || {}), id: old ? old.id : uid(), projectId: v.project || null, clientId: p ? p.clientId : null, start, end, note: (v.note || '').trim(),
      billable: !!v.billable, invoiced: old ? (v.invoiced ? (old.invoiced || ymd(new Date())) : null) : null });
    ls('time:lastProject', v.project);
    UI.close(); if (!['day', 'week', 'month'].includes(view) || true) cursor = new Date(start);
    await refresh(); UI.status(`${old ? 'Saved' : 'Logged'} ${hm((end - start) / 36e5)}${p ? ' for ' + labelOf({ projectId: p.id }) : ''}`);
  },
  client: async f => {
    const v = Object.fromEntries(new FormData(f)), old = f.dataset.id ? client(f.dataset.id) : null, id = old ? old.id : 'cl_' + uid();
    await DB.put('clients', { ...(old || {}), id, name: v.name.trim(), color: v.color, archived: !!v.archived });
    if (!old && v.project && v.project.trim()) await DB.put('projects', { id: 'pr_' + uid(), clientId: id, name: v.project.trim(), rate: null, billable: true, color: v.color, archived: false });
    UI.close(); await refresh(); UI.status('Client saved');
  },
  project: async f => {
    const v = Object.fromEntries(new FormData(f)), old = f.dataset.id ? proj(f.dataset.id) : null;
    await DB.put('projects', { ...(old || {}), id: old ? old.id : 'pr_' + uid(), clientId: v.client || null, name: v.name.trim(), rate: v.rate === '' ? null : Math.round(+v.rate * 100) / 100, color: v.color, billable: !!v.billable, archived: !!v.archived });
    UI.close(); await refresh(); UI.status('Project saved');
  },
};

/* ---------- start ---------- */
UI.wire(ACT, CHG, FORM);
UI.splitter('time');
document.addEventListener('keydown', ev => {
  if (UI.typing() || $('#dlg').open || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  if (ev.key === 'ArrowLeft' && ['day', 'week', 'month'].includes(view)) ACT.nav(null, { dataset: { d: -1 } });
  else if (ev.key === 'ArrowRight' && ['day', 'week', 'month'].includes(view)) ACT.nav(null, { dataset: { d: 1 } });
  else if (ev.key === 't') ACT.today();
  else if (ev.key === 'n') ACT.newShift();
});
document.addEventListener('focusout', () => setTimeout(() => { if (stale && !UI.typing() && !$('#dlg').open) render(); }, 60));
$('#dlg').addEventListener('close', () => { if (stale) render(); });
Bus.on(async () => { await load(); render(); });
setInterval(() => {
  if (!S.timer) return;
  const el = $('#elapsed'); if (el) el.textContent = clockStr(Date.now() - S.timer.start);
  clockStatus();
}, 1000);
setInterval(() => { if ((view === 'day' || view === 'week') && !document.querySelector('.ev.dragging')) paintEvents(); }, 60000);
(async () => {
  try {
    await ensureData(); await load(); render();
  } catch (e) { console.error(e); $('#view').innerHTML = `<p class="pad">Couldn't load: ${esc(e.message)}</p>`; }
})();
}
