// Stand-ins for the two services docs/api/account.js talks to: the Upstash database and Google's token address.
module.exports = function fakeServices() {
  const kv = new Map(), hash = new Map(), ttl = new Map();
  const google = { claims: { aud: 'client', sub: '1001', email: 'ann@example.com', email_verified: true }, asked: null, fail: false };
  const run = ([c, k, a, b, n]) => {
    if (c === 'GET') return kv.get(k) ?? null;
    if (c === 'SET') { kv.set(k, String(a)); ttl.set(k, b === 'EX' ? n : undefined); return 'OK'; }
    if (c === 'DEL') return kv.delete(k) ? 1 : 0;
    if (c === 'HGET') return hash.get(a) ?? null;
    if (c === 'HSETNX') { if (hash.has(a)) return 0; hash.set(a, b); return 1; }
    if (c === 'HDEL') return hash.delete(a) ? 1 : 0;
    throw new Error('fake redis has no ' + c);
  };
  return { kv, hash, ttl, google, fetch: async (url, o) => {
    if (String(url) !== 'https://oauth2.googleapis.com/token') return new Response(JSON.stringify({ result: run(JSON.parse(o.body)) }));
    google.asked = Object.fromEntries(o.body);
    if (google.fail) return new Response('{"error":"invalid_grant"}', { status: 400 });
    return new Response(JSON.stringify({ id_token: 'x.' + Buffer.from(JSON.stringify(google.claims)).toString('base64url') + '.x' }));
  } };
};
