// A tiny in-memory stand-in for the Upstash REST API: only the commands docs/api/account.js uses.
module.exports = function fakeRedis() {
  const kv = new Map(), hash = new Map(), ttl = new Map();
  const run = ([c, k, a, b, ...rest]) => {
    if (c === 'GET') return kv.get(k) ?? null;
    if (c === 'SET') { if (rest.includes('NX') && kv.has(k)) return null; kv.set(k, String(a)); ttl.set(k, rest[0]); return 'OK'; }
    if (c === 'INCR') { kv.set(k, String(Number(kv.get(k) || 0) + 1)); return Number(kv.get(k)); }
    if (c === 'DEL') return kv.delete(k) ? 1 : 0;
    if (c === 'HGET') return hash.get(a) ?? null;
    if (c === 'HSETNX') { if (hash.has(a)) return 0; hash.set(a, b); return 1; }
    if (c === 'HDEL') return hash.delete(a) ? 1 : 0;
    throw new Error('fake redis has no ' + c);
  };
  return { kv, hash, ttl, fetch: async (url, o) => new Response(JSON.stringify({ result: run(JSON.parse(o.body)) })) };
};
