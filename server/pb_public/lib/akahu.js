// Bank feed: the Callsheet server talks to Akahu (tokens live in the server's settings, never in the browser).
const Akahu = {
  async sync() {
    const r = await PB.req('POST', '/api/callsheet/akahu-sync');
    DB.invalidate(); Bus.send();
    return r;
  },
};
