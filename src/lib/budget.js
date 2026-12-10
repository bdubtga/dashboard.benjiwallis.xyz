// Envelope budget maths, matching Actual Budget's rules:
// - "Available funds" = income this month + last month's leftover (To budget + held income)
// - income in a category set to "hold" that month is kept for next month
// - an envelope's positive balance rolls over; an overspent envelope resets to 0 and the
//   overspend comes out of next month's To budget (unless that envelope rolls overspending over)
// - uncategorised transactions, off-budget accounts and transfers don't touch the budget.
const Budget = {
  nextM: m => { const [y, n] = m.split('-').map(Number); return n === 12 ? `${y + 1}-01` : `${y}-${String(n + 1).padStart(2, '0')}`; },
  prevM: m => { const [y, n] = m.split('-').map(Number); return n === 1 ? `${y - 1}-12` : `${y}-${String(n - 1).padStart(2, '0')}`; },
  // data: {cats, txns, accounts, budget: {month: {assigned, hold, carry}}, settings: {startMonth, startFunds}}
  // returns {month: {...summary, rows: {catId: {budgeted, spent, balance}}}} for startMonth..lastMonth
  compute(data, lastMonth) {
    const st = data.settings.startMonth, out = {};
    if (!st || lastMonth < st) return out;
    const acct = Object.fromEntries((data.accounts || []).map(a => [a.id, a]));
    const onBudget = id => !id || id === 'manual' || !acct[id] || acct[id].onBudget !== false;
    const cat = Object.fromEntries(data.cats.map(c => [c.id, c]));
    const spentBy = {};
    for (const t of data.txns) {
      if (!onBudget(t.accountId) || !t.catId || !cat[t.catId]) continue;
      const m = t.date.slice(0, 7);
      if (m < st || m > lastMonth) continue;
      const k = m + '|' + t.catId;
      spentBy[k] = (spentBy[k] || 0) + t.amount;
    }
    const expense = data.cats.filter(c => c.kind === 'expense'), income = data.cats.filter(c => c.kind === 'income');
    let leftover = Number(data.settings.startFunds) || 0, heldPrev = 0, overPrev = 0;
    const bal = {};
    for (let m = st, guard = 0; m <= lastMonth && guard < 600; m = this.nextM(m), guard++) {
      const b = data.budget[m] || {}, asg = b.assigned || {}, hold = b.hold || {}, carry = b.carry || {};
      const rows = {};
      let received = 0, held = 0, budgeted = 0, spent = 0, over = 0;
      for (const c of income) {
        const r = spentBy[m + '|' + c.id] || 0, h = hold[c.id] ?? !!c.hold;
        received += r; if (h) held += r;
        rows[c.id] = { received: r, hold: h };
      }
      for (const c of expense) {
        const a = Number(asg[c.id]) || 0, s = spentBy[m + '|' + c.id] || 0, prev = bal[c.id] || 0;
        const rolls = carry[c.id] ?? !!c.carryover;
        const balance = (prev > 0 || rolls ? prev : 0) + a + s;
        rows[c.id] = { budgeted: a, spent: s, balance, carry: rolls };
        budgeted += a; spent += s;
        if (balance < 0 && !rolls) over += balance;
        bal[c.id] = balance;
      }
      const available = received + leftover + heldPrev;
      const toBudget = available + overPrev - budgeted - held;
      out[m] = { month: m, available, overspentPrev: overPrev, budgeted, held, toBudget, received, spent, rows };
      leftover = toBudget; heldPrev = held; overPrev = over;
    }
    return out;
  },
};
if (typeof module !== 'undefined') module.exports = Budget;
