/// <reference path="../pb_data/types.d.ts" />
// Callsheet server routes and schedule.

// Sync button in the web app.
routerAdd('POST', '/api/callsheet/akahu-sync', (e) => {
  const ak = require(`${__hooks}/akahu.js`);
  try {
    return e.json(200, ak.sync(e.app));
  } catch (err) {
    const msg = String(err && err.message || err);
    try { ak.note(e.app, { syncNote: 'Sync failed: ' + msg }); } catch (e2) {}
    return e.json(502, { message: msg });
  }
}, $apis.requireAuth('users'));

// Bank feed every three hours (NZ time), Mac on or not.
cronAdd('callsheet_akahu', '23 */3 * * *', () => {
  const ak = require(`${__hooks}/akahu.js`);
  try { ak.sync($app); }
  catch (err) { try { ak.note($app, { syncNote: 'Sync failed: ' + String(err && err.message || err) }); } catch (e2) {} }
});

// For Coolify's health check.
routerAdd('GET', '/api/callsheet/health', (e) => e.json(200, { ok: true }));
