// Run: node --test tests/account.test.mjs   (no network: Google is replaced by a fake)
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const handler = require('../docs/api/account.js'), fakeServices = require('./fake-services.cjs');
let fake;
beforeEach(() => {
  fake = fakeServices(); globalThis.fetch = fake.fetch; console.error = () => {};
  Object.assign(process.env, { GOOGLE_CLIENT_ID: 'client', GOOGLE_CLIENT_SECRET: 'shh' });
});

async function call(method, path = '', { body, cookie, origin = 'https://mr.test' } = {}) {
  const out = { headers: {} };
  const res = { setHeader: (k, v) => { out.headers[k] = v; }, status: (s) => { out.status = s; return res; }, json: (d) => { out.data = d; }, end: () => { out.status = res.statusCode; } };
  await handler({ method, url: '/api/account' + path, body, headers: { host: 'mr.test', origin, cookie } }, res);
  out.cookies = [].concat(out.headers['Set-Cookie'] || []); out.to = out.headers.Location;
  out.cookie = (out.cookies[0] || '').split(';')[0];
  return out;
}
const logOut = (o) => call('POST', '', o);
const who = async (cookie) => (await call('GET', '', { cookie })).data.email;
async function start() { const r = await call('GET', '?login'); return { cookie: r.cookie, url: new URL(r.to) }; }
async function signIn() { const s = await start(); return call('GET', '?code=c1&state=' + s.url.searchParams.get('state'), { cookie: s.cookie }); }

test('sign in with Google, stay signed in, log out', async () => {
  const s = await start(), q = s.url.searchParams;
  assert.equal(s.url.origin + s.url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(q.get('redirect_uri'), 'https://mr.test/api/account'); assert.equal(q.get('scope'), 'openid email');
  const back = await call('GET', '?code=c1&state=' + q.get('state'), { cookie: s.cookie });
  assert.equal(back.to, '/app/');
  assert.match(back.cookies[0], /^__Host-mr_session=[\w-]+\.[\w-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax/);
  assert.equal(crypto.createHash('sha256').update(fake.google.asked.code_verifier).digest('base64url'), q.get('code_challenge'), 'PKCE matches');
  assert.ok(!s.url.href.includes(fake.google.asked.code_verifier), 'the verifier is never in the address');
  assert.equal(await who(back.cookie), 'ann@example.com');
  assert.equal((await call('GET', '?login', { cookie: back.cookie })).to, '/app/', 'already signed in: no trip to Google');
  assert.match((await logOut({ cookie: back.cookie })).cookies[0], /^__Host-mr_session=; .*Max-Age=0$/, 'logging out clears the cookie');
});
test('a login cannot be made up, changed or used after its end date', async (t) => {
  const [text, mark] = (await signIn()).cookie.split('=')[1].split('.');
  const boss = Buffer.from(JSON.stringify({ email: 'boss@example.com', until: Date.now() + 1e9 })).toString('base64url');
  for (const bad of [boss + '.' + mark, text + '.' + mark.slice(1), text + '.' + 'A'.repeat(43), text, '.' + mark, 'junk.junk', '']) assert.equal(await who('__Host-mr_session=' + bad), null, bad);
  const cookie = '__Host-mr_session=' + text + '.' + mark; assert.equal(await who(cookie), 'ann@example.com');
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() + 31 * 864e5 }); assert.equal(await who(cookie), null, 'over after 30 days'); t.mock.timers.reset();
  process.env.GOOGLE_CLIENT_SECRET = 'new'; assert.equal(await who(cookie), null, 'a new secret ends every login');
});
test('a reply this browser did not ask for is refused', async () => {
  const mine = await start(), other = await start();
  for (const [state, cookie] of [[other.url.searchParams.get('state'), mine.cookie], [mine.url.searchParams.get('state'), undefined], ['', mine.cookie]])
    assert.equal((await call('GET', '?code=c1&state=' + state, { cookie })).to, '/?signin=failed');
  assert.equal(fake.google.asked, null);
});
test('a refused, foreign or unverified Google sign-in does not log in', async () => {
  const good = fake.google.claims;
  for (const bad of [{ aud: 'someone-else' }, { email_verified: false }, { email: undefined }]) { fake.google.claims = { ...good, ...bad }; assert.equal((await signIn()).to, '/?signin=failed'); }
  fake.google.fail = true; assert.equal((await signIn()).to, '/?signin=failed');
  const s = await start(); assert.equal((await call('GET', '?error=access_denied&state=' + s.url.searchParams.get('state'), { cookie: s.cookie })).to, '/?signin=cancelled');
});
test('another website cannot log someone out', async () => {
  const me = await signIn();
  for (const origin of ['https://evil.test', '', 'null']) { const r = await logOut({ cookie: me.cookie, origin }); assert.equal(r.status, 403); assert.equal(r.cookies.length, 0); }
});
test('before it is set up, visitors are told so', async () => {
  for (const name of ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']) {
    const was = process.env[name]; delete process.env[name];
    assert.equal((await call('GET', '?login')).to, '/?signin=off'); assert.equal((await call('GET')).status, 503); process.env[name] = was;
  }
});
