// Who is waiting for a reply, right now: the message bell and the Inbox card on the dashboard ask for this when the page opens.
// A person is waiting when the last message in their conversation is theirs. Needs ZERNIO_API_KEY in the Vercel project's
// environment variables; without it the dashboard keeps the last saved numbers. The password check happens in middleware.js before this runs.
const known = new Map(); // conversation -> what we saw last, so a warm function only looks at the ones that changed

function lastFromThem(messages, unread) {
  const m = (messages || [])[0];
  return m ? m.direction === 'incoming' : unread > 0;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Use GET.' });
  if (!process.env.ZERNIO_API_KEY) return res.status(503).json({ error: 'ZERNIO_API_KEY is not set in Vercel.' });
  const get = async (path) => {
    const r = await fetch('https://zernio.com/api/v1' + path, { headers: { Authorization: 'Bearer ' + process.env.ZERNIO_API_KEY, Accept: 'application/json' } });
    if (!r.ok) throw new Error(`Zernio said ${r.status}.`);
    return r.json();
  };
  try {
    const handle = String(req.query.handle || '').toLowerCase();
    const acct = ((await get('/accounts')).accounts || []).find((a) => a.platform === 'instagram' && String(a.username || '').toLowerCase() === handle);
    if (!acct) return res.status(404).json({ error: 'That Instagram account is not on this Zernio key.' });
    const id = encodeURIComponent(acct._id);
    const list = (await get(`/inbox/conversations?accountId=${id}&platform=instagram&limit=50`)).data || [];
    const out = [];
    for (let i = 0; i < list.length; i += 8) { // eight at a time, gently
      out.push(...await Promise.all(list.slice(i, i + 8).map(async (c) => {
        const at = c.updatedTime || c.updatedAt || '', unread = Number(c.unreadCount) || 0, seen = known.get(c.id);
        let waiting = seen && seen.at === at ? seen.waiting : null;
        if (waiting === null) {
          try {
            waiting = lastFromThem((await get(`/inbox/conversations/${encodeURIComponent(c.id)}/messages?accountId=${id}&sortOrder=desc&limit=1`)).messages, unread);
            known.set(c.id, { at, waiting });
          } catch { waiting = unread > 0; }
        }
        return { name: String(c.participantName || '').slice(0, 60), username: String(c.participantUsername || '').slice(0, 40),
          last: String(c.lastMessage || '').replace(/\s+/g, ' ').slice(0, 140), when: at, waiting, url: c.url || '' };
      })));
    }
    out.sort((a, b) => b.waiting - a.waiting || (a.when < b.when ? 1 : -1));
    return res.json({ updated: new Date().toISOString(), waiting: out.filter((c) => c.waiting).length, conversations: out });
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
};
module.exports.lastFromThem = lastFromThem;
