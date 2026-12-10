(async () => {
  const $ = s => document.querySelector(s);
  const { server } = await browser.storage.local.get('server');
  $('#server').value = server || 'https://dashboard.benjiwallis.xyz';
  $('#f').addEventListener('submit', async ev => {
    ev.preventDefault();
    const v = $('#server').value.trim().replace(/\/+$/, '');
    await browser.storage.local.set({ server: v });
    $('#note').textContent = 'Saved. Time and Budget now open ' + v;
  });
  $('#version').textContent = `Dashboard add-on ${browser.runtime.getManifest().version}. Updates install automatically from github.com/bdubtga/dashboard.benjiwallis.xyz.`;

  // Export whatever is still in the old local (IndexedDB) store, without the Akahu tokens.
  $('#export').addEventListener('click', async () => {
    const data = { app: 'callsheet', version: 2, exported: new Date().toISOString() };
    let n = 0;
    for (const s of DB.STORES) { data[s] = await DB.all(s); n += data[s].length; }
    const st = data.kv.find(k => k.id === 'settings'); if (st) { delete st.akahuApp; delete st.akahuUser; }
    if (!n) { $('#exportNote').textContent = 'Nothing stored locally.'; return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    try { await browser.downloads.download({ url, filename: `dashboard-backup-${ymd(new Date())}.json`, saveAs: true }); $('#exportNote').textContent = `Saved ${data.entries.length} shifts and ${data.txns.length} transactions.`; }
    catch (e) { $('#exportNote').textContent = 'Cancelled.'; }
  });
})();
