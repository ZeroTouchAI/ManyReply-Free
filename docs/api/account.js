// ManyReply accounts: sign in with Google, log out, delete. Runs as a Vercel function; no packages needed.
//   GET  /api/account?login   sends the visitor to Google (or straight to the dashboard if already signed in)
//   GET  /api/account?code=…  Google sends them back here; the account is made on the first visit
//   GET  /api/account         { email } of whoever is signed in, or null
//   POST /api/account         { action: 'logout' | 'delete' }
// It stores a Google account id, an email and the sign-up date. The Zernio key never comes here.
// Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, and an Upstash Redis database connected in Vercel > Storage.
const crypto = require('node:crypto');

const USERS = 'manyreply:users'; // one hash: Google id -> { email, created }. Open this key in Upstash to see who signed up
const DAYS30 = 30 * 24 * 60 * 60;
const COOKIE = '__Host-mr_session', STATE = '__Host-mr_state';

class Problem extends Error { constructor(status, message) { super(message); this.status = status; } }
const OFF = 'Accounts are not switched on for this site yet.';

function database() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Problem(503, OFF);
  return { url, token };
}
async function redis(...command) {
  const { url, token } = database();
  const res = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(command) });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error('storage: ' + (data.error || res.status));
  return data.result;
}

const sha = (s, as = 'hex') => crypto.createHash('sha256').update(s).digest(as);
const secret = () => crypto.randomBytes(32).toString('base64url');
const cookie = (name, value, age) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const readCookie = (req, name) => (new RegExp('(?:^|;\\s*)' + name + '=([\\w-]{43})(?:;|$)').exec(req.headers.cookie || '') || [])[1];
const sessionKey = (req) => { const t = readCookie(req, COOKIE); return t && 'manyreply:session:' + sha(t); };

async function signedIn(req) {
  const key = sessionKey(req), session = JSON.parse((key && await redis('GET', key)) || 'null');
  const user = session && JSON.parse(await redis('HGET', USERS, session.id) || 'null');
  return user && user.created === session.created ? { id: session.id, ...user } : null; // deleting an account ends every login it had
}

function google() {
  const id = process.env.GOOGLE_CLIENT_ID, key = process.env.GOOGLE_CLIENT_SECRET;
  if (!id || !key) throw new Problem(503, OFF);
  return { id, key };
}
// Google only accepts addresses registered with it, so a forged Host header gets nowhere
const backHere = (req) => (/^localhost(:\d+)?$/.test(req.headers.host) ? 'http://' : 'https://') + req.headers.host + '/api/account';
function redirect(res, to, cookies) {
  if (cookies) res.setHeader('Set-Cookie', cookies);
  res.setHeader('Location', to);
  res.statusCode = 302;
  res.end();
}

async function toGoogle(req, res) {
  const { id } = google();
  if (await signedIn(req)) return redirect(res, '/app/');
  const state = secret(); // one secret does both jobs: its hash ties the reply to this browser and is the PKCE challenge
  redirect(res, 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: id, redirect_uri: backHere(req), response_type: 'code', scope: 'openid email', prompt: 'select_account',
    state: sha('state' + state), code_challenge: sha(state, 'base64url'), code_challenge_method: 'S256',
  }), cookie(STATE, state, 600));
}

async function fromGoogle(req, res, query) {
  const { id, key } = google(), state = readCookie(req, STATE);
  if (!state || query.get('state') !== sha('state' + state)) throw new Error('google: the reply does not belong to this browser');
  if (query.get('error')) return redirect(res, '/?signin=cancelled', cookie(STATE, '', 0));
  const answer = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({
    client_id: id, client_secret: key, code: query.get('code'), code_verifier: state, redirect_uri: backHere(req), grant_type: 'authorization_code' }) });
  const data = await answer.json();
  if (!answer.ok || !data.id_token) throw new Error('google: ' + (data.error || answer.status));
  // Read straight from Google over https, so the signature needs no second check (OpenID Connect Core 3.1.3.7)
  const who = JSON.parse(Buffer.from(data.id_token.split('.')[1], 'base64url').toString());
  if (who.aud !== id || !who.sub || !who.email || who.email_verified !== true) throw new Error('google: that sign-in cannot be used');
  await redis('HSETNX', USERS, who.sub, JSON.stringify({ email: who.email, created: new Date().toISOString() }));
  const { created } = JSON.parse(await redis('HGET', USERS, who.sub));
  const token = secret();
  await redis('SET', 'manyreply:session:' + sha(token), JSON.stringify({ id: who.sub, created }), 'EX', DAYS30);
  redirect(res, '/app/', [cookie(COOKIE, token, DAYS30), cookie(STATE, '', 0)]);
}

function sameSite(req) { // another website must not be able to post here with someone's cookie
  try { return new URL(req.headers.origin).host === req.headers.host; } catch (e) { return false; }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const query = new URL(req.url, 'http://x').searchParams;
  const visiting = req.method === 'GET' && ['login', 'code', 'error'].some((k) => query.has(k)); // a person on the way through, not the page asking
  try {
    database(); // not set up yet: say so before anyone leaves for Google
    if (visiting) return await (query.has('login') ? toGoogle(req, res) : fromGoogle(req, res, query));
    if (req.method === 'GET') return res.status(200).json({ email: ((await signedIn(req)) || { email: null }).email });
    if (req.method !== 'POST') throw new Problem(405, 'Use GET or POST.');
    if (!sameSite(req)) throw new Problem(403, 'That request came from another website.');
    const action = req.body && req.body.action, key = sessionKey(req);
    if (action !== 'logout' && action !== 'delete') throw new Problem(400, 'Unknown request.');
    if (action === 'delete') {
      const user = await signedIn(req);
      if (!user) throw new Problem(401, 'Log in first.');
      await redis('HDEL', USERS, user.id);
    }
    if (key) await redis('DEL', key);
    res.setHeader('Set-Cookie', cookie(COOKIE, '', 0));
    return res.status(200).json({ email: null });
  } catch (e) {
    if (!(e instanceof Problem)) console.error('account:', e.message);
    if (visiting) return redirect(res, e.status === 503 ? '/?signin=off' : '/?signin=failed');
    return res.status(e.status || 500).json({ error: e instanceof Problem ? e.message : 'Something went wrong on our side. Try again in a moment.' });
  }
};
