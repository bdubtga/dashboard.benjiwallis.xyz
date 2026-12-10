/// <reference path="../pb_data/types.d.ts" />
// Callsheet collections: one per store, each record = {key, data}. Only signed-in users can read or write.
// Sign-ups are off: create your user in the admin screen (/_/).
const STORES = ['clients', 'projects', 'entries', 'groups', 'cats', 'budget', 'txns', 'accounts', 'rules', 'kv'];
const RULE = "@request.auth.collectionName = 'users'";

migrate((app) => {
  for (const s of STORES) {
    const name = 'cs_' + s;
    const c = new Collection({
      type: 'base', name,
      listRule: RULE, viewRule: RULE, createRule: RULE, updateRule: RULE, deleteRule: RULE,
      fields: [
        { name: 'key', type: 'text', required: true, max: 300 },
        { name: 'data', type: 'json', maxSize: 5000000 },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [`CREATE UNIQUE INDEX idx_${name}_key ON ${name} (key)`],
    });
    app.save(c);
  }

  const users = app.findCollectionByNameOrId('users');
  users.createRule = null;            // no public sign-ups
  users.authToken.duration = 7776000; // 90 days; the web app refreshes it on every visit
  app.save(users);

  const s = app.settings();
  s.meta.appName = 'Callsheet';
  s.batch.enabled = true;
  s.batch.maxRequests = 200;
  s.batch.timeout = 30;
  s.batch.maxBodySize = 64 * 1024 * 1024;
  app.save(s);
}, (app) => {
  for (const s of STORES) {
    try { app.delete(app.findCollectionByNameOrId('cs_' + s)); } catch (e) {}
  }
});
