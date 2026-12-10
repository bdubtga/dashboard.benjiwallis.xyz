/// <reference path="../pb_data/types.d.ts" />
// Renamed from Callsheet to Dashboard.
migrate((app) => {
  const s = app.settings();
  s.meta.appName = 'Dashboard';
  s.meta.appURL = 'https://dashboard.benjiwallis.xyz';
  app.save(s);
}, (app) => {
  const s = app.settings();
  s.meta.appName = 'Callsheet';
  app.save(s);
});
