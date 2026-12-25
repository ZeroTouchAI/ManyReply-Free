// The page's only way to Zernio (inbox.js, extras.js). middleware.js asks for the password first; this adds the key, which never reaches the browser.
const id = '[\\w.:~%-]+';
const ALLOW = {
  GET: ['accounts', 'inbox/conversations', `inbox/conversations/${id}/messages`, `accounts/${id}/posts`, 'comment-automations', 'inbox/comments', `inbox/comments/${id}`],
  POST: [`inbox/conversations/${id}/(messages|read)`, 'comment-automations', `inbox/comments/${id}`], // the last one posts a public reply
  PATCH: [`comment-automations/${id}`], // pause a word or switch it back on
};
const say = (status, error) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });

export async function handle(request) {
  // browsers send the password by themselves, so another site could try to use it: only our page can add this header
  if (request.headers.get('x-manyreply') !== '1') return say(403, 'Open the dashboard to use this.');
  const path = new URL(request.url).searchParams.get('path') || '', bare = path.split('?')[0];
  if (path.includes('..') || path.includes('#') || !(ALLOW[request.method] || []).some((p) => new RegExp(`^/${p}$`).test(bare))) return say(403, 'The dashboard does not use that.');
  if (!process.env.ZERNIO_API_KEY) return say(500, 'ZERNIO_API_KEY is missing in Vercel. Add it, then redeploy.');
  const body = request.method !== 'GET' ? await request.text() : undefined;
  let answer;
  try {
    answer = await fetch('https://zernio.com/api/v1' + path, { method: request.method, body,
      headers: { Authorization: 'Bearer ' + process.env.ZERNIO_API_KEY, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) } });
  } catch { return say(502, 'Could not reach Zernio.'); }
  // our own 401 would make the browser ask for the password again, so Zernio's refusal of the key goes back as a 502
  if (answer.status === 401) return say(502, 'Zernio did not accept the saved key. Put a new ZERNIO_API_KEY in Vercel, then redeploy.');
  return new Response([204, 304].includes(answer.status) ? null : await answer.text(), { status: answer.status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
export { handle as GET, handle as POST, handle as PATCH };
