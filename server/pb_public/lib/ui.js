// Shared page helpers: dialogs, status bar, splitter, event wiring.
const $ = (s, r = document) => r.querySelector(s);
const UI = {
  status(msg) { const s = $('#statusText'); if (!s) return; s.textContent = msg; clearTimeout(UI._st); UI._st = setTimeout(() => { s.textContent = ''; }, 7000); },
  dialog(title, body, buttons) {
    const d = $('#dlg');
    d.innerHTML = `<header>${esc(title)}</header><div class="body">${body}</div><footer>${buttons}</footer>`;
    if (!d.open) d.showModal();
    const f = d.querySelector('.body input:not([type=checkbox]):not([type=hidden]), .body select, .body textarea'); if (f) f.focus();
    return d;
  },
  close() { const d = $('#dlg'); if (d.open) d.close(); },
  confirm(text, label, fn) { UI._confirm = fn; UI.dialog('Confirm', `<p style="margin:0">${esc(text)}</p>`, `<span class="spacer"></span><button class="btn" type="button" data-act="close">Cancel</button><button class="btn primary" type="button" data-act="confirmYes">${esc(label)}</button>`); },
  async copy(text) {
    try { await navigator.clipboard.writeText(text); UI.status('Copied to clipboard'); }
    catch (e) { UI.dialog('Copy', `<textarea rows="10" style="width:100%" readonly>${esc(text)}</textarea>`, '<span class="spacer"></span><button class="btn" type="button" data-act="close">Close</button>'); }
  },
  typing() { const a = document.activeElement; return !!a && a !== document.body && /INPUT|TEXTAREA|SELECT/.test(a.tagName); },
  splitter(key) {
    const sp = $('.splitter'), lay = $('.layout'); if (!sp) return;
    try { const w = localStorage.getItem('side:' + key); if (w) lay.style.setProperty('--side', w + 'px'); } catch (e) {}
    sp.addEventListener('pointerdown', ev => {
      sp.setPointerCapture(ev.pointerId);
      const move = e => { const w = Math.max(180, Math.min(440, e.clientX)); lay.style.setProperty('--side', w + 'px'); try { localStorage.setItem('side:' + key, w); } catch (er) {} };
      const up = () => { sp.removeEventListener('pointermove', move); sp.removeEventListener('pointerup', up); };
      sp.addEventListener('pointermove', move); sp.addEventListener('pointerup', up);
    });
  },
  // data-act click / data-chg change / data-form submit dispatch
  wire(ACT, CHG, FORM) {
    const fail = e => { console.error(e); UI.status(e.message || String(e)); };
    ACT.close = () => UI.close();
    ACT.confirmYes = async () => { const fn = UI._confirm; UI._confirm = null; UI.close(); if (fn) await fn(); };
    document.addEventListener('click', async ev => {
      const el = ev.target.closest('[data-act]'); if (!el || !ACT[el.dataset.act]) return;
      if (el.closest('.side')) document.body.classList.remove('showside');
      try { await ACT[el.dataset.act](el.dataset.id, el, ev); } catch (e) { fail(e); }
    });
    document.addEventListener('change', async ev => {
      const el = ev.target.closest('[data-chg]'); if (!el || !CHG[el.dataset.chg]) return;
      try { await CHG[el.dataset.chg](el, ev); } catch (e) { fail(e); }
    });
    document.addEventListener('submit', async ev => {
      const f = ev.target.closest('form[data-form]'); if (!f) return;
      ev.preventDefault();
      try { await FORM[f.dataset.form](f, ev.submitter); } catch (e) { fail(e); }
    });
    return fail;
  },
  icon: {
    left: '<svg viewBox="0 0 16 16"><path d="M10 3L5 8l5 5"/></svg>',
    right: '<svg viewBox="0 0 16 16"><path d="M6 3l5 5-5 5"/></svg>',
    plus: '<svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg>',
    sync: '<svg viewBox="0 0 16 16"><path d="M13 7a5 5 0 0 0-9-2M3 3v2.5h2.5M3 9a5 5 0 0 0 9 2M13 13v-2.5h-2.5"/></svg>',
    gear: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1"/></svg>',
    play: '<svg viewBox="0 0 16 16"><path d="M5 3.5v9l7-4.5z"/></svg>',
    stop: '<svg viewBox="0 0 16 16"><rect x="4" y="4" width="8" height="8" rx="1"/></svg>',
    copy: '<svg viewBox="0 0 16 16"><rect x="5" y="5" width="8" height="8" rx="1"/><path d="M3 10V3h7"/></svg>',
  },
};
