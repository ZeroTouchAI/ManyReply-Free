(() => {  // puts the inbox (inbox.js) in its card and the unread count on the bell. Live through site/api/zernio.mjs; without its key, the last saved messages.
  const bell = document.getElementById("bell"), slot = document.getElementById("inbox");
  if (!bell || !slot) return;
  const el = (tag, attrs, ...kids) => {
    const n = document.createElement(tag); let value;
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v;
      else if (k === "value") value = v;
      else if (k === "disabled") n.disabled = !!v;
      else if (k.startsWith("on") && typeof v === "function") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) n.append(kid instanceof Node ? kid : String(kid));
    if (value !== undefined) n.value = value;
    return n;
  };
  const PATHS = { mail: "M3 6h18v12H3zM3 7l9 7 9-7", file: "M6 3h9l4 4v14H6zM9 12h7M9 16h7", star: "M12 3l2.7 5.6 6.3.9-4.5 4.4 1 6.1L12 17l-5.5 3 1-6.1L3 9.5l6.3-.9z", trend: "M3 17l6-6 4 4 8-8M15 7h6v6", chat: "M4 5h16v11H9l-5 4z" };
  const icon = name => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    s.setAttribute("class", "i"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", PATHS[name]); s.append(p);
    return s;
  };
  const fill = (sec, ic, title, sub, aside, body) => sec.replaceChildren(el("div", { class: "head" }, icon(ic), el("div", null, el("h2", null, title), el("p", null, sub)), aside && el("div", { class: "aside" }, aside)), body);
  const toast = text => { const t = el("div", { class: "ibtoast", role: "status" }, text); document.body.append(t); setTimeout(() => t.remove(), 4000); };
  const call = async (method, path, body) => {
    const r = await fetch("/api/zernio?path=" + encodeURIComponent(path), { method, credentials: "same-origin", headers: { "X-ManyReply": "1", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body && JSON.stringify(body) });
    const d = await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error((d && (d.error || d.message)) || "Zernio did not answer (" + r.status + ")."), { status: r.status });
    return d;
  };
  if (window.MRExtras) window.MRExtras.numbers({ el, fill, toast });
  const saved = (window.INBOX_SAVED || []).map((c, i) => ({ id: "saved" + i, participantId: c.username || "saved" + i, participantName: c.name, participantUsername: c.username, lastMessage: c.last, updatedTime: c.when, unreadCount: c.unread, waiting: c.waiting, url: c.url }));
  const handle = bell.dataset.handle.toLowerCase(), pid = v => (v && typeof v === "object" ? String(v._id || v.id || "") : v);
  let box = null;
  const ring = () => {
    const n = box ? box.unread() : null, i = bell.querySelector("i");
    bell.classList.toggle("has", n > 0); i.hidden = !n; i.textContent = n || "";
    bell.querySelector(":scope > div > span").textContent = n == null ? (box && box.failed() ? "Inbox not available" : "Checking…") : box.bellText();
  };
  bell.addEventListener("click", e => { if (box) { e.preventDefault(); box.showUnread(); } });
  (async () => {
    let accts, first = null, ig = null;
    try {
      const all = ((await call("GET", "/accounts")).accounts || []).map(a => ({ _id: a._id || a.id, platform: a.platform, username: String(a.username || "").toLowerCase(), profile: pid(a.profileId) }));
      ig = all.find(a => a.platform === "instagram" && a.username === handle);
      if (!ig) throw new Error("@" + handle + " is not on this Zernio key.");
      // its Facebook page comes along only when no other Instagram account shares the profile, so two brands never mix
      const alone = ig.profile && all.filter(a => a.platform === "instagram" && a.profile === ig.profile).length === 1;
      accts = [ig, ...(alone ? all.filter(a => a.platform === "facebook" && a.profile === ig.profile) : [])];
    } catch (e) { first = e; accts = [{ _id: "none", platform: "instagram" }]; }
    // with no account there is nothing to ask for: every call gives the same answer, and the saved messages show
    box = window.MRInbox.mount({ el, fill, toast, saved, accts, acct: accts[0], call: first ? async () => { throw first; } : call, changed: () => ring(),
      safeUrl: u => (/^https:\/\//i.test(u || "") ? u : ""), clip: (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s) });
    slot.replaceWith(box.inboxCard()); box.inboxCard().after(box.commentsCard(), box.repliesCard());
    box.load();
    if (window.MRExtras) window.MRExtras.words({ el, fill, toast, call, error: first, account: ig && { _id: ig._id, profileId: ig.profile, username: ig.username } });
  })();
})();
