// Run: node --test tests/account.test.mjs   (no network: the database and Google are replaced by fakes)
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const handler = require('../docs/api/account.js'), fakeServices = require('./fake-services.cjs');
let fake;
beforeEach(() => {
  fake = fakeServices(); globalThis.fetch = fake.fetch; console.error = () => {};
  Object.assign(process.env, { KV_REST_API_URL: 'https://db.test', KV_REST_API_TOKEN: 't', GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'shh' });
});

async function call(method, path = '', { body, cookie, origin = 'https://mr.test' } = {}) {
  const out = { headers: {} };
  const res = { setHeader: (k, v) => { out.headers[k] = v; }, status: (s) => { out.status = s; return res; }, json: (d) => { out.data = d; }, end: () => { out.status = res.statusCode; } };
  await handler({ method, url: '/api/account' + path, body, headers: { host: 'mr.test', origin, cookie } }, res);
  out.cookies = [].concat(out.headers['Set-Cookie'] || []); out.to = out.headers.Location;
  out.cookie = (out.cookies[0] || '').split(';')[0];
  return out;
}
const post = (action, o) => call('POST', '', { body: { action }, ...o });
const who = async (cookie) => (await call('GET', '', { cookie })).data.email;
async function start() { const r = await call('GET', '?login'); return { cookie: r.cookie, url: new URL(r.to) }; }
async function signIn() { const s = await start(); return call('GET', '?code=c1&state=' + s.url.searchParams.get('state'), { cookie: s.cookie }); }

test('sign in with Google, stay signed in, log out', async () => {
  const s = await start(), q = s.url.searchParams;
  assert.equal(s.url.origin + s.url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(q.get('redirect_uri'), 'https://mr.test/api/account'); assert.equal(q.get('scope'), 'openid email');
  const back = await call('GET', '?code=c1&state=' + q.get('state'), { cookie: s.cookie });
  assert.equal(back.to, '/app/');
  assert.match(back.cookies[0], /^__Host-mr_session=[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
  assert.equal(crypto.createHash('sha256').update(fake.google.asked.code_verifier).digest('base64url'), q.get('code_challenge'), 'PKCE matches');
  assert.ok(!s.url.href.includes(fake.google.asked.code_verifier), 'the verifier is never in the address');
  assert.equal(await who(back.cookie), 'ann@example.com');
  assert.equal((await call('GET', '?login', { cookie: back.cookie })).to, '/app/', 'already signed in: no trip to Google');
  await post('logout', { cookie: back.cookie });
  assert.equal(await who(back.cookie), null, 'the old cookie is dead, not just forgotten');
});
test('the same person gets the same account, and no session token is readable in the database', async () => {
  const one = await signIn(), before = fake.hash.get('1001'); await signIn();
  assert.equal(fake.hash.size, 1); assert.equal(fake.hash.get('1001'), before);
  assert.ok(!JSON.stringify([...fake.kv]).includes(one.cookie.split('=')[1]));
  assert.ok([...fake.kv.keys()].every((k) => fake.ttl.get(k) > 0), 'every session expires');
});
test('a reply this browser did not ask for is refused', async () => {
  const mine = await start(), other = await start();
  for (const [state, cookie] of [[other.url.searchParams.get('state'), mine.cookie], [mine.url.searchParams.get('state'), undefined], ['', mine.cookie]])
    assert.equal((await call('GET', '?code=c1&state=' + state, { cookie })).to, '/?signin=failed');
  assert.equal(fake.google.asked, null); assert.equal(fake.kv.size, 0);
});
test('a refused, foreign or unverified Google sign-in makes no account', async () => {
  const good = fake.google.claims;
  for (const bad of [{ aud: 'someone-else' }, { email_verified: false }, { email: undefined }]) { fake.google.claims = { ...good, ...bad }; assert.equal((await signIn()).to, '/?signin=failed'); }
  fake.google.fail = true; assert.equal((await signIn()).to, '/?signin=failed');
  const s = await start(); assert.equal((await call('GET', '?error=access_denied&state=' + s.url.searchParams.get('state'), { cookie: s.cookie })).to, '/?signin=cancelled');
  assert.equal(fake.hash.size, 0);
});
test('another website cannot log someone out or delete them', async () => {
  const me = await signIn();
  for (const origin of ['https://evil.test', '', 'null']) for (const a of ['logout', 'delete']) assert.equal((await post(a, { cookie: me.cookie, origin })).status, 403);
  assert.equal(await who(me.cookie), 'ann@example.com');
});
test('deleting removes the account and signs out every device', async () => {
  const one = await signIn(), two = await signIn();
  assert.equal((await post('delete')).status, 401);
  assert.equal((await post('delete', { cookie: one.cookie })).status, 200);
  assert.equal(fake.hash.size, 0); assert.equal(await who(two.cookie), null);
  await new Promise((r) => setTimeout(r, 5)); await signIn();
  assert.equal(await who(two.cookie), null, 'an old login does not open a new account');
});
test('before it is set up, visitors are told so', async () => {
  delete process.env.GOOGLE_CLIENT_ID; assert.equal((await call('GET', '?login')).to, '/?signin=off');
  process.env.GOOGLE_CLIENT_ID = 'client'; delete process.env.KV_REST_API_URL; delete process.env.UPSTASH_REDIS_REST_URL;
  assert.equal((await call('GET', '?login')).to, '/?signin=off'); assert.equal((await call('GET')).status, 503);
});
