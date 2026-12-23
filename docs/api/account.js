// ManyReply login: sign in with Google, log out. Runs as a Vercel function; no packages and no database.
//   GET  /api/account?login   sends the visitor to Google (or straight to the dashboard if already signed in)
//   GET  /api/account?code=…  Google sends them back here, and they get a login cookie
//   GET  /api/account         { email } of whoever is signed in, or null
//   POST /api/account         logs out
// Nothing is stored here: the cookie itself holds the email and an end date, signed so nobody can make or change one.
// Changing GOOGLE_CLIENT_SECRET logs everyone out. The Zernio key never comes here.
// Needs GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.
const crypto = require('node:crypto');

const DAYS30 = 30 * 24 * 60 * 60;
const COOKIE = '__Host-mr_session', STATE = '__Host-mr_state';

class Problem extends Error { constructor(status, message) { super(message); this.status = status; } }
const OFF = 'Accounts are not switched on for this site yet.';

const sha = (s, as = 'hex') => crypto.createHash('sha256').update(s).digest(as);
const secret = () => crypto.randomBytes(32).toString('base64url');
const cookie = (name, value, age) => `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
const readCookie = (req, name) => (new RegExp('(?:^|;\\s*)' + name + '=([\\w.-]+)(?:;|$)').exec(req.headers.cookie || '') || [])[1];

const sign = (text) => crypto.createHmac('sha256', 'manyreply login ' + google().key).update(text).digest('base64url');
function makeSession(email) {
  const text = Buffer.from(JSON.stringify({ email, until: Date.now() + DAYS30 * 1000 })).toString('base64url');
  return text + '.' + sign(text);
}
function signedIn(req) { // the email, or null
  const [text, mark] = (readCookie(req, COOKIE) || '').split('.');
  if (!text || !mark) return null;
  const a = Buffer.from(mark), b = Buffer.from(sign(text));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const { email, until } = JSON.parse(Buffer.from(text, 'base64url').toString());
  return until > Date.now() ? email : null;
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

function toGoogle(req, res) {
  const { id } = google();
  if (signedIn(req)) return redirect(res, '/app/');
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
  if (who.aud !== id || !who.email || who.email_verified !== true) throw new Error('google: that sign-in cannot be used');
  redirect(res, '/app/', [cookie(COOKIE, makeSession(who.email), DAYS30), cookie(STATE, '', 0)]);
}

function sameSite(req) { // another website must not be able to log someone out
  try { return new URL(req.headers.origin).host === req.headers.host; } catch (e) { return false; }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const query = new URL(req.url, 'http://x').searchParams;
  const visiting = req.method === 'GET' && ['login', 'code', 'error'].some((k) => query.has(k)); // a person on the way through, not the page asking
  try {
    google(); // not set up yet: say so before anyone leaves for Google
    if (visiting) return await (query.has('login') ? toGoogle(req, res) : fromGoogle(req, res, query));
    if (req.method === 'GET') return res.status(200).json({ email: signedIn(req) });
    if (req.method !== 'POST') throw new Problem(405, 'Use GET or POST.');
    if (!sameSite(req)) throw new Problem(403, 'That request came from another website.');
    res.setHeader('Set-Cookie', cookie(COOKIE, '', 0));
    return res.status(200).json({ email: null });
  } catch (e) {
    if (!(e instanceof Problem)) console.error('account:', e.message);
    if (visiting) return redirect(res, e.status === 503 ? '/?signin=off' : '/?signin=failed');
    return res.status(e.status || 500).json({ error: e instanceof Problem ? e.message : 'Something went wrong on our side. Try again in a moment.' });
  }
};
