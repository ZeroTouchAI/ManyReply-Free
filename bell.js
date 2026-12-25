(() => {  // the message bell and the Inbox card, with who is waiting for a reply right now (site/api/waiting.js). Without its key they keep the saved numbers.
  const bell = document.getElementById("bell"), card = document.getElementById("inbox");
  if (!bell || !card) return;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
  const row = c => {
    const tr = el("tr"), who = el("td"), a = el("a"), day = el("td", "", c.when.slice(0, 10)), flag = el("td");
    a.href = /^https:\/\//.test(c.url) ? c.url : "https://www.instagram.com/direct/inbox/"; a.target = "_blank"; a.rel = "noopener";
    a.append(el("b", "", c.name || "@" + (c.username || "someone"))); who.append(a);
    if (c.username) who.append(" ", el("span", "sub", "@" + c.username));
    if (c.waiting) flag.append(el("span", "pill", "Needs reply"));
    tr.append(who, el("td", "", c.last), day, flag);
    return tr;
  };
  const table = list => {
    const box = el("div", "scroll"), t = el("table"), h = el("tr");
    ["Person", "Last message", "Date", ""].forEach(x => h.append(el("th", "", x)));
    t.append(h, ...list.map(row)); box.append(t);
    return box;
  };
  let last = 0;
  const load = async () => {
    if (Date.now() - last < 3e5) return;  // coming back to the page looks again, at most every five minutes
    last = Date.now();
    const note = card.querySelector(".note");
    try {
      const r = await fetch("/dashboard/api/waiting?handle=" + encodeURIComponent(bell.dataset.handle)), d = await r.json();
      if (!r.ok) throw new Error(d.error);
      const n = d.waiting, list = d.conversations;
      bell.classList.toggle("has", n > 0);
      const i = bell.querySelector("i"); i.hidden = !n; i.textContent = n;
      bell.querySelector(":scope > div > span").textContent = n ? n + " to answer" : "All answered";
      card.querySelector(".head p").textContent = n ? n + " waiting for your reply" : "Nobody is waiting for you right now";
      const body = el("div");
      if (!list.length) body.append(el("div", "empty", "No conversations yet. Messages people send you show up here."));
      else body.append(table(list.slice(0, 8)));
      if (list.length > 8) { const more = el("details", "more"); more.append(el("summary", "", "Show " + (list.length - 8) + " more"), table(list.slice(8))); body.append(more); }
      card.querySelector(".inbox-body").replaceChildren(body);
      note.textContent = "Checked just now. Click a name to reply in Instagram.";
    } catch (e) { if (!note.dataset.saved) note.append(" Live messages are off: " + (e.message || "no answer")); note.dataset.saved = 1; }
  };
  load();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load(); });
})();
