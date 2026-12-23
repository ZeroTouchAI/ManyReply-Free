// Run: node --test tests/account.test.mjs   (no network: the database is replaced by a fake)
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const handler = require('../docs/api/account.js'), fakeRedis = require('./fake-redis.cjs');
let db;
beforeEach(() => { db = fakeRedis(); globalThis.fetch = db.fetch; process.env.KV_REST_API_URL = 'https://db.test'; process.env.KV_REST_API_TOKEN = 't'; });

async function call(method, body, { cookie, origin = 'https://mr.test', ip = '1.1.1.1' } = {}) {
  const out = { headers: {} };
  const res = { setHeader: (k, v) => { out.headers[k] = v; }, status: (s) => { out.status = s; return res; }, json: (d) => { out.data = d; } };
  await handler({ method, body, headers: { host: 'mr.test', origin, cookie, 'x-forwarded-for': ip } }, res);
  out.cookie = (out.headers['Set-Cookie'] || '').split(';')[0];
  return out;
}
const ann = { email: ' Ann@Example.com ', password: 'correct horse' };

test('sign up, stay signed in, log out, log back in', async () => {
  const up = await call('POST', { action: 'register', ...ann });
  assert.equal(up.status, 200); assert.equal(up.data.email, 'ann@example.com');
  assert.match(up.headers['Set-Cookie'], /^__Host-mr_session=[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await call('GET', null, { cookie: up.cookie })).data.email, 'ann@example.com');
  await call('POST', { action: 'logout' }, { cookie: up.cookie });
  assert.equal((await call('GET', null, { cookie: up.cookie })).data.email, null, 'the old cookie is dead, not just forgotten');
  assert.equal((await call('POST', { action: 'login', ...ann })).status, 200);
});
test('nothing readable is stored: no password, no session token', async () => {
  const up = await call('POST', { action: 'register', ...ann });
  const all = JSON.stringify([...db.kv, ...db.hash]);
  assert.ok(!all.includes(ann.password)); assert.ok(!all.includes(up.cookie.split('=')[1]));
});
test('bad sign-ups and wrong passwords are refused, and an account cannot be taken over', async () => {
  assert.equal((await call('POST', { action: 'register', email: 'nope', password: 'long enough' })).status, 400);
  assert.equal((await call('POST', { action: 'register', email: 'a@b.co', password: 'short' })).status, 400);
  assert.equal((await call('POST', { action: 'register', email: { a: 1 }, password: ['x'] })).status, 400);
  await call('POST', { action: 'register', ...ann });
  assert.equal((await call('POST', { action: 'register', email: 'ann@example.com', password: 'another one' })).status, 409);
  const wrong = await call('POST', { action: 'login', email: ann.email, password: 'another one' });
  const nobody = await call('POST', { action: 'login', email: 'no@body.co', password: 'another one' });
  assert.equal(wrong.status, 401); assert.deepEqual(wrong.data, nobody.data); assert.equal(wrong.cookie, '');
});
test('another website cannot post here', async () => {
  for (const origin of ['https://evil.test', undefined, 'null']) assert.equal((await call('POST', { action: 'register', ...ann }, { origin: origin ?? '' })).status, 403);
});
test('guessing is slowed down', async () => {
  let last; for (let i = 0; i < 11; i++) last = await call('POST', { action: 'login', email: 'a@b.co', password: 'guess ' + i });
  assert.equal(last.status, 429);
  assert.ok([...db.kv.keys()].filter((k) => k.includes('limit')).every((k) => db.ttl.get(k) !== undefined), 'every counter expires');
});
test('deleting needs the password and signs out every device', async () => {
  const one = await call('POST', { action: 'register', ...ann }), two = await call('POST', { action: 'login', ...ann });
  assert.equal((await call('POST', { action: 'delete', password: 'wrong one' }, { cookie: one.cookie })).status, 401);
  assert.equal((await call('POST', { action: 'delete', password: ann.password })).status, 401);
  assert.equal((await call('POST', { action: 'delete', password: ann.password }, { cookie: one.cookie })).status, 200);
  assert.equal(db.hash.size, 0); assert.equal((await call('GET', null, { cookie: two.cookie })).data.email, null);
  await call('POST', { action: 'register', ...ann });
  assert.equal((await call('GET', null, { cookie: two.cookie })).data.email, null, 'an old login does not open a new account');
});
test('with no database the page is told so', async () => {
  delete process.env.KV_REST_API_URL; delete process.env.UPSTASH_REDIS_REST_URL;
  assert.equal((await call('POST', { action: 'register', ...ann })).status, 503);
});
