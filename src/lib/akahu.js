// Akahu personal app (read-only). Tokens live in this Thunderbird profile only.
const Akahu = {
  async call(path, s) {
    const r = await fetch('https://api.akahu.io/v1' + path, {
      headers: { Authorization: 'Bearer ' + s.akahuUser.trim(), 'X-Akahu-ID': s.akahuApp.trim(), Accept: 'application/json' },
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.success === false) throw new Error(j.message || `Akahu replied ${r.status}`);
    return j;
  },
  payeeOf(t) {
    if (t.merchant && t.merchant.name) return t.merchant.name;
    return String(t.description || '').replace(/\s+/g, ' ').replace(/\b(\d{2}\/\d{2}|\d{4,})\b.*$/, '').trim() || 'Unknown';
  },
  async sync() {
    const s = await getSettings();
    if (!s.akahuApp || !s.akahuUser) throw new Error('Add your Akahu tokens in Callsheet settings first.');
    const accounts = (await this.call('/accounts', s)).items || [];
    const old = Object.fromEntries((await DB.all('accounts')).map(a => [a.id, a]));
    await DB.putMany('accounts', accounts.map((a, i) => ({
      ...(old[a._id] || { order: 100 + i, onBudget: !/KIWISAVER|INVESTMENT|LOAN|TERMDEPOSIT/i.test(a.type || ''), closed: false }),
      id: a._id, name: (old[a._id] && old[a._id].name) || a.name, number: a.formatted_account || '', bank: (a.connection && a.connection.name) || '',
      type: a.type || '', balance: a.balance ? a.balance.current : null, updated: Date.now(),
    })));
    const from = new Date(s.lastSync ? s.lastSync - 7 * 864e5 : Date.now() - 60 * 864e5).toISOString(), to = new Date().toISOString();
    const items = [];
    let cursor = null;
    do {
      const j = await this.call(`/transactions?start=${encodeURIComponent(from)}&end=${encodeURIComponent(to)}${cursor ? '&cursor=' + encodeURIComponent(cursor) : ''}`, s);
      items.push(...(j.items || []));
      cursor = j.cursor && j.cursor.next;
    } while (cursor && items.length < 10000);
    const have = Object.fromEntries((await DB.all('txns')).map(t => [t.id, t]));
    const rules = Object.fromEntries((await DB.all('rules')).map(r => [r.id, r.catId]));
    let added = 0;
    const rows = items.map(t => {
      const id = 'ak_' + t._id, prev = have[id], payee = this.payeeOf(t), desc = t.description || '';
      if (!prev) added++;
      const guess = rules[payee.toLowerCase()] || rules[desc.toLowerCase()] || null;
      return { ...(prev || { notes: '' }), id, source: 'akahu', accountId: t._account, date: ymd(new Date(t.date)), amount: Math.round(t.amount * 100) / 100,
        payee: prev ? prev.payee : payee, desc: prev ? prev.desc : desc, catId: prev ? prev.catId : guess };
    });
    await DB.putMany('txns', rows);
    await saveSettings({ lastSync: Date.now(), syncNote: `${accounts.length} accounts, ${added} new transactions` });
    Bus.send();
    return { accounts: accounts.length, added };
  },
};
