// ManyReply accounts: sign up, log in, log out, delete. Runs as a Vercel function; no packages needed.
// It stores an email, a scrambled (scrypt) password and the sign-up date. The Zernio key never comes here.
// Storage is a Redis database with the Upstash REST API (Vercel > Storage > Upstash). Connecting it to the project
// sets the two environment variables below by itself.
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);

const USERS = 'manyreply:users'; // one hash: email -> { salt, hash, created }. Open this key in Upstash to see who signed up
const DAYS30 = 30 * 24 * 60 * 60, QUARTER = 15 * 60;
const COOKIE = '__Host-mr_session';
const DUMMY = { salt: 'none', hash: Buffer.alloc(64).toString('base64') };

class Problem extends Error { constructor(status, message) { super(message); this.status = status; } }

async function redis(...command) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw new Problem(503, 'Accounts are not switched on for this site yet.');
  const res = await fetch(url, { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: JSON.stringify(command) });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error('storage: ' + (data.error || res.status));
  return data.result;
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const scramble = async (password, salt) => (await scrypt(password, salt, 64, { N: 65536, r: 8, p: 2, maxmem: 160 * 1024 * 1024 })).toString('base64');

async function limit(name, max) {
  const key = 'manyreply:limit:' + sha(name);
  // SET NX first, so the counter can never exist without its expiry
  await redis('SET', key, 0, 'EX', QUARTER, 'NX');
  if (await redis('INCR', key) > max) throw new Problem(429, 'Too many tries. Wait 15 minutes, then try again.');
}

async function correct(email, password) {
  const saved = JSON.parse(await redis('HGET', USERS, email) || 'null');
  const user = saved || DUMMY; // an unknown email takes as long as a wrong password
  const given = Buffer.from(await scramble(password, user.salt), 'base64');
  return crypto.timingSafeEqual(given, Buffer.from(user.hash, 'base64')) && !!saved;
}

const sessionKey = (req) => {
  const m = new RegExp('(?:^|;\\s*)' + COOKIE + '=([\\w-]{43})(?:;|$)').exec(req.headers.cookie || '');
  return m && 'manyreply:session:' + sha(m[1]);
};
const setCookie = (res, value, age) => res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`);

async function signedInAs(req) {
  const key = sessionKey(req), session = JSON.parse((key && await redis('GET', key)) || 'null');
  const user = session && JSON.parse(await redis('HGET', USERS, session.email) || 'null');
  return user && user.salt === session.salt ? session.email : null; // deleting an account ends every login it had
}
async function startSession(res, email) {
  const { salt } = JSON.parse(await redis('HGET', USERS, email));
  const token = crypto.randomBytes(32).toString('base64url');
  await redis('SET', 'manyreply:session:' + sha(token), JSON.stringify({ email, salt }), 'EX', DAYS30);
  setCookie(res, token, DAYS30);
}

function sameSite(req) { // another website must not be able to post here with someone's cookie
  try { return new URL(req.headers.origin).host === req.headers.host; } catch (e) { return false; }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') return res.status(200).json({ email: await signedInAs(req) });
    if (req.method !== 'POST') throw new Problem(405, 'Use GET or POST.');
    if (!sameSite(req)) throw new Problem(403, 'That request came from another website.');
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const ip = String(req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim(); // Vercel sets this itself

    if (body.action === 'logout') {
      const key = sessionKey(req);
      if (key) await redis('DEL', key);
      setCookie(res, '', 0);
      return res.status(200).json({ email: null });
    }
    if (body.action === 'register') {
      if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Problem(400, 'That email address does not look right.');
      if (password.length < 8 || password.length > 200) throw new Problem(400, 'Use a password of 8 to 200 characters.');
      await limit('register:' + ip, 5);
      const salt = crypto.randomBytes(16).toString('base64');
      const user = JSON.stringify({ salt, hash: await scramble(password, salt), created: new Date().toISOString() });
      if (!await redis('HSETNX', USERS, email, user)) throw new Problem(409, 'That email already has an account. Log in instead.');
      await startSession(res, email);
      return res.status(200).json({ email });
    }
    if (body.action === 'login' || body.action === 'delete') {
      const who = body.action === 'delete' ? await signedInAs(req) : email;
      if (!who) throw new Problem(401, body.action === 'delete' ? 'Log in first.' : 'Type your email address.');
      if (password.length > 200) throw new Problem(401, 'That password is not right.');
      await limit('login-ip:' + ip, 30);
      await limit('login:' + who + ':' + ip, 10);
      await limit('login-email:' + who, 60);
      if (!await correct(who, password)) throw new Problem(401, body.action === 'delete' ? 'That password is not right.' : 'That email and password do not match.');
      if (body.action === 'delete') {
        await redis('HDEL', USERS, who);
        await redis('DEL', sessionKey(req));
        setCookie(res, '', 0);
        return res.status(200).json({ email: null });
      }
      await startSession(res, who);
      return res.status(200).json({ email: who });
    }
    throw new Problem(400, 'Unknown request.');
  } catch (e) {
    if (!(e instanceof Problem)) console.error('account:', e.message);
    return res.status(e.status || 500).json({ error: e instanceof Problem ? e.message : 'Something went wrong on our side. Try again in a moment.' });
  }
};
