/* The inbox: read and answer DMs from the dashboard, with saved replies and private contact tags.
 * Messages live in Zernio (its inbox endpoints); saved replies, tags and notes live only in this browser (localStorage). No server of ours.
 * The pure helpers at the top also run in Node (tests/inbox.test.mjs); the page code is in mount(). */
/* The same file on every ManyReply dashboard: change one, copy to all. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MRInbox = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var H = 3600000;

  function ago(t, now) {
    var s = (now - Date.parse(t)) / 1000;
    if (!Number.isFinite(s)) return '';
    s = Math.max(0, s);
    if (s < 60) return 'now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    if (s < 86400 * 30) return Math.floor(s / 86400) + 'd';
    return Math.floor(s / 86400 / 30) + 'mo';
  }
  function sortConvos(list) { return (list || []).slice().sort(function (a, b) { return (Date.parse(b.updatedTime) || 0) - (Date.parse(a.updatedTime) || 0); }); }
  /** Instagram lets you answer freely for 24 hours after the person's last message. */
  function windowOpen(msgs, now) {
    var last = 0;
    (msgs || []).forEach(function (m) { if (m.direction === 'incoming') { var t = Date.parse(m.createdAt); if (t > last) last = t; } });
    return last > 0 && now - last < 24 * H;
  }
  /** 'open' = write anything (24 hours). 'person' = only a reply typed by a person (up to 7 days). 'closed' = Instagram refuses every app. */
  function windowState(msgs, now) {
    if (windowOpen(msgs, now)) return 'open';
    var last = 0;
    (msgs || []).forEach(function (m) { if (m.direction === 'incoming') last = Math.max(last, Date.parse(m.createdAt) || 0); });
    return last && now - last > 7 * 24 * H ? 'closed' : 'person'; // nothing from them in view: let Instagram decide
  }
  /** Their Instagram page, or '' when there is no username (Facebook does not give one). */
  function profileOf(username, platform) { return platform !== 'facebook' && /^[\w.]{1,30}$/.test(username || '') ? 'https://www.instagram.com/' + username + '/' : ''; }
  /** Opens the chat itself on Instagram or Facebook. */
  function chatOf(c) {
    if (c.on === 'facebook') return /^https:\/\//.test(c.url || '') ? c.url : 'https://www.facebook.com/messages/';
    return profileOf(c.participantUsername) ? 'https://ig.me/m/' + c.participantUsername : /^https:\/\//.test(c.url || '') ? c.url : 'https://www.instagram.com/direct/inbox/';
  }
  function normalizeTag(s) { return String(s == null ? '' : s).trim().toLowerCase().replace(/\s+/g, '-').replace(/[^\p{L}\p{N}_-]/gu, '').slice(0, 24); }
  function tagsOf(contacts, id) { return (contacts && contacts[id] && contacts[id].tags) || []; }
  /** Tags in use, most used first. */
  function allTags(contacts) {
    var m = {};
    Object.keys(contacts || {}).forEach(function (id) { tagsOf(contacts, id).forEach(function (t) { m[t] = (m[t] || 0) + 1; }); });
    return Object.keys(m).map(function (t) { return { tag: t, n: m[t] }; }).sort(function (a, b) { return b.n - a.n || (a.tag < b.tag ? -1 : 1); });
  }
  function filterConvos(list, contacts, tag, unreadOnly) {
    return (list || []).filter(function (c) {
      if (unreadOnly && !(c.unreadCount > 0)) return false;
      if (tag && tagsOf(contacts, c.participantId).indexOf(tag) < 0) return false;
      return true;
    });
  }
  /** Is this person waiting for you? Yes when the last message is theirs. With no message to look at, unread ones say so. */
  function needsReply(last, unread) { return last ? last.direction === 'incoming' : unread > 0; }
  /** How many conversations have something in them you have not opened. */
  function unreadOf(list) { return (list || []).filter(function (c) { return c.unreadCount > 0; }).length; }
  /** Put away with the X: stays hidden until the person writes again. gone = conversation id -> when it last changed at that moment. */
  function isGone(c, gone) { return !!gone[c.id] && (gone[c.id] === c.updatedTime || !(c.unreadCount > 0)); }
  function messageText(m) {
    if (m.isDeleted) return '(deleted message)';
    if (m.message) return m.message;
    if (m.storyReply) return 'Replied to your story';
    if (m.isStoryMention) return 'Mentioned you in a story';
    var a = (m.attachments || [])[0];
    return a ? '[' + (a.type || 'attachment') + ']' : '(no text)';
  }

  // ------------------------------------------------------------------ the page part (browser only)
  var K = { replies: 'mrdm.replies', contacts: function (acct) { return 'mrdm.contacts.' + acct; }, gone: function (acct) { return 'mrdm.gone.' + acct; }, seen: function (acct) { return 'mrdm.seen.' + acct; }, comments: function (acct) { return 'mrdm.comments.' + acct; } };
  function read(key, fallback) { try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v == null ? fallback : v; } catch (e) { return fallback; } }
  function write(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); return true; } catch (e) { return false; } }

  /** One row per comment from somebody else, their replies further down a thread included. mine = your answers that came after it. */
  function commentRows(post, acct, comments) {
    var own = function (x) { return !!(x.from && x.from.isOwner); }, rows = [];
    (comments || []).forEach(function (c) {
      var answers = (c.replies || []).filter(own);
      if (!own(c) && !c.isHidden) rows.push({ c: c, to: c.id, post: post, acct: acct, mine: answers });
      (c.replies || []).forEach(function (r) {
        if (own(r) || r.isHidden) return;
        rows.push({ c: r, to: c.id, post: post, acct: acct, mine: answers.filter(function (a) { return Date.parse(a.createdTime) > Date.parse(r.createdTime); }) });
      });
    });
    return rows;
  }
  /** Not read yet: newer than the starting day, not marked as read, and not answered (you cannot answer what you have not read). */
  function isNew(x, marks) { return !x.mine.length && !(marks.hidden || {})[x.c.id] && !marks.ids[x.c.id] && Date.parse(x.c.createdTime) > marks.since; }

  var HID = 'These are the ones you put away with the X. Nothing was deleted on Instagram. Press \u21A9 to put one back.';

  /** The X on a conversation or a comment; inside the Hidden list it puts it back instead. */
  function xButton(el, hidden, what, act) {
    return el('button', { class: 'xbtn', type: 'button', title: hidden ? 'Put back' : 'Hide', 'aria-label': (hidden ? 'Put back ' : 'Hide ') + what, onclick: act }, hidden ? '\u21A9' : '\u00D7');
  }

  /** The Comments card: public comments on your posts. Zernio does not know which ones you read, so this browser remembers. */
  function mountComments(o, acctId, accts, problem) {
    var el = o.el, enc = encodeURIComponent, sec = el('section', { class: 'card', id: 'comments' });
    var st = { list: null, err: null, busy: false, tab: 'all', reply: null, draft: '', sending: false };
    var marks = read(K.comments(acctId), null);
    // the first time, only the last 7 days count as new, so years of old comments do not ring the bell
    if (!marks) { marks = { since: Date.now() - 7 * 864e5, ids: {} }; write(K.comments(acctId), marks); }
    var fresh = function (x) { return isNew(x, marks); };
    var unread = function () { return st.list ? st.list.filter(fresh).length : null; };
    function mark(rows) { rows.forEach(function (x) { marks.ids[x.c.id] = 1; }); write(K.comments(acctId), marks); draw(); o.changed(); }

    if (!marks.hidden) marks.hidden = {};
    var away = function (x) { return !!marks.hidden[x.c.id]; };
    function hide(rows, yes) { rows.forEach(function (x) { if (yes) marks.hidden[x.c.id] = marks.ids[x.c.id] = 1; else delete marks.hidden[x.c.id]; if (st.reply === x) st.reply = null; }); write(K.comments(acctId), marks); draw(); o.changed(); }

    async function load() {
      if (st.busy) return;
      st.busy = true; st.err = null; draw();
      try {
        var posts = [].concat.apply([], await Promise.all(accts.map(async function (a) {
          var r = await o.call('GET', '/inbox/comments?accountId=' + enc(a._id) + '&platform=' + a.platform + '&minComments=1&limit=50');
          // ponytail: the 12 newest posts with comments on each account; walk nextCursor if older threads matter
          return ((r && r.data) || []).sort(function (x, y) { return Date.parse(y.createdTime) - Date.parse(x.createdTime); }).slice(0, 12).map(function (p) { return { p: p, a: a }; });
        }))), rows = [];
        while (posts.length) { // five at a time, so Zernio is not flooded
          rows = rows.concat.apply(rows, await Promise.all(posts.splice(0, 5).map(async function (x) {
            var t = await o.call('GET', '/inbox/comments/' + enc(x.p.id) + '?accountId=' + enc(x.a._id) + '&limit=50');
            return commentRows(x.p, x.a, t && t.comments);
          })));
        }
        st.list = rows.sort(function (a, b) { return Date.parse(b.c.createdTime) - Date.parse(a.c.createdTime); });
      } catch (e) { st.err = e; }
      st.busy = false; draw(); o.changed();
    }
    async function send(x) {
      var text = st.draft.trim(); if (!text || st.sending) return;
      st.sending = true; draw();
      try {
        await o.call('POST', '/inbox/comments/' + enc(x.post.id), { accountId: x.acct._id, commentId: x.to, message: text });
        x.mine.push({ message: text }); st.reply = null; st.draft = ''; o.toast('Reply posted');
      } catch (e) { o.toast((e && e.message) || 'Could not post that.'); }
      st.sending = false; draw(); o.changed();
    }
    function row(x) {
      var who = x.c.from || {}, link = o.safeUrl(x.post.permalink), pic = o.safeUrl(x.post.picture), title = o.clip(x.post.content || 'this post', 60), isnew = fresh(x);
      var shot = pic ? el('img', { src: pic, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('div', { class: 'nopic' });
      return el('li', { class: isnew ? 'new' : null }, link ? el('a', { class: 'cpic', href: link, target: '_blank', rel: 'noopener', 'aria-label': 'Open the post' }, shot) : shot, xButton(el, away(x), 'this comment', function () { hide([x], !away(x)); }),
        el('div', { class: 'cbody' },
          el('p', { class: 'cwho' }, el('b', null, profileOf(who.username, x.acct.platform) ? el('a', { class: 'pname', href: profileOf(who.username, x.acct.platform), target: '_blank', rel: 'noopener', title: 'Open their Instagram profile' }, '@' + who.username) : who.username ? '@' + who.username : who.name || 'Someone'), el('span', null, (x.acct.platform === 'facebook' ? 'Facebook' : 'Instagram') + ', ' + ago(x.c.createdTime, Date.now())), isnew && el('i', { class: 'newtag' }, 'New')),
          el('p', { class: 'ctext' }, x.c.message || '(a picture or sticker)'),
          el('p', { class: 'con' }, 'On ', link ? el('a', { href: link, target: '_blank', rel: 'noopener' }, title) : title),
          x.mine.map(function (r) { return el('p', { class: 'cmine' }, el('b', null, 'You: '), r.message); }),
          st.reply === x ? el('div', { class: 'ibform' }, el('textarea', { class: 'ibcompose', rows: 2, maxlength: 1000, 'aria-label': 'Your public reply', placeholder: 'Your public reply', value: st.draft, oninput: function (e) { st.draft = e.target.value; } }),
            el('div', { class: 'ibrow' }, el('button', { class: 'dashbtn', type: 'button', onclick: function () { st.reply = null; draw(); } }, 'Cancel'),
              el('button', { class: 'dashbtn primary', type: 'button', disabled: st.sending, onclick: function () { send(x); } }, st.sending ? 'Posting…' : 'Post reply')))
            : el('div', { class: 'ibrow' }, isnew && el('button', { class: 'dashbtn', type: 'button', onclick: function () { mark([x]); } }, 'Mark as read'),
              x.c.canReply !== false && el('button', { class: 'dashbtn', type: 'button', onclick: function () { st.reply = x; st.draft = ''; mark([x]); var t = sec.querySelector('textarea'); if (t) t.focus(); } }, 'Reply'))));
    }
    function draw() {
      var body, every = st.list || [], all = every.filter(function (x) { return !away(x); }), put = every.filter(away), n = unread(), shown = [];
      if (st.tab === 'hidden' && !put.length) st.tab = 'all';
      if (st.err) body = problem(st.err, load);
      else if (!st.list) body = el('div', { class: 'skeleton' });
      else {
        shown = st.tab === 'hidden' ? put : st.tab === 'unread' ? all.filter(function (x) { return fresh(x) || st.reply === x; }) : all;
        var tab = function (on, text) { return el('button', { type: 'button', class: 'dashbtn' + (st.tab === on ? ' on' : ''), 'aria-pressed': String(st.tab === on), onclick: function () { st.tab = on; draw(); } }, text); };
        body = el('div', null, el('div', { class: 'ibfilter' }, tab('all', 'All ' + all.length), tab('unread', 'Unread ' + n), put.length > 0 && tab('hidden', 'Hidden ' + put.length)), st.tab === 'hidden' && el('p', { class: 'hint' }, HID),
          !shown.length ? el('div', { class: 'empty' }, st.tab === 'unread' && all.length ? 'Nothing unread. You have read every comment.' : put.length ? 'All clear. New comments show here.' : 'No comments yet. New ones show here with the post they came from.') :
            el('ul', { class: 'comments' }, shown.slice(0, 60).map(row)));
      }
      var was = sec.querySelector('.comments'), top = was ? was.scrollTop : 0;
      o.fill(sec, 'chat', 'Comments', 'What people wrote under your posts, and which post. Your reply is public. New comments can take up to 10 minutes to show.',
        [n > 0 && el('button', { class: 'dashbtn', type: 'button', onclick: function () { mark(all.filter(fresh)); } }, 'Mark all read'), ' ',
          shown.length > 0 && st.tab !== 'hidden' && el('button', { class: 'dashbtn', type: 'button', onclick: function () { hide(shown, true); } }, 'Clear all'), ' ',
          el('button', { class: 'dashbtn', type: 'button', disabled: st.busy, onclick: load }, st.busy ? 'Loading…' : 'Refresh')], body);
      var list = sec.querySelector('.comments'); if (list) list.scrollTop = top;
    }
    draw();
    /** The newest post this person commented on, for the inbox: { link, title }. */
    function postOf(username) {
      var u = String(username || '').toLowerCase(), hit = u && (st.list || []).filter(function (x) { return x.c.from && String(x.c.from.username || '').toLowerCase() === u && o.safeUrl(x.post.permalink); })[0];
      return hit ? { link: o.safeUrl(hit.post.permalink), title: o.clip(hit.post.content || 'the post', 60) } : null;
    }
    return { card: sec, postOf: postOf, load: load, unread: unread, failed: function () { return !!st.err; }, writing: function () { return !!st.draft; }, show: function () { st.tab = 'unread'; draw(); sec.scrollIntoView({ behavior: 'smooth' }); } };
  }

  /** What the bell says: "2 messages, 1 comment". null = one of them is not known yet and the other has nothing, so it cannot say "All read". */
  function bellText(m, c) {
    var n = function (v, w) { return v ? v + ' ' + w + (v === 1 ? '' : 's') : ''; };
    return !m && !c && (m == null || c == null) ? null : [n(m, 'message'), n(c, 'comment')].filter(Boolean).join(', ') || 'All read';
  }

  /** o = { el, call, acct, toast, safeUrl, clip, fill, changed } from the dashboard, plus accts (when there is more than Instagram) and saved (the last
   *  saved list, shown when the live one cannot be read). Returns { inboxCard, commentsCard, repliesCard, load, unread, bellText, showUnread, failed }.
   *  unread and showUnread cover messages and comments together. */
  function mount(o) {
    var el = o.el, acct = o.acct, acctId = acct._id || acct.id, accts = o.accts || [{ _id: acctId, platform: 'instagram' }];
    var many = accts.length > 1, where = many ? 'Instagram and Facebook' : 'Instagram';
    var st = { convos: null, err: null, loading: false, sel: null, msgs: null, msgErr: null, tag: '', unread: false, waiting: false, hidden: false, sending: false, saved: false };
    var seen = read(K.seen(acctId), {}); // conversation -> when it last changed and whether it needed a reply, so only changed ones are looked at again
    var gone = read(K.gone(acctId), {});
    var contacts = read(K.contacts(acctId), {});
    var replies = read(K.replies, []);
    var inboxSec = el('section', { class: 'card', id: 'inbox' });
    var repliesSec = el('section', { class: 'card', id: 'replies' });
    var draft = '';
    var save = function () { if (!write(K.contacts(acctId), contacts)) o.toast('This browser would not save that.'); };
    var now = function () { return Date.now(); };

    function problem(err, again) {
      if (err && (err.status === 402 || err.status === 403)) return el('div', { class: 'empty' }, el('b', null, 'The inbox is not switched on for this Zernio account. '), 'Zernio sells it as an add-on. Once it is on, press Refresh.');
      return el('div', { class: 'empty' }, 'Could not load this: ' + ((err && err.message) || err) + ' ', el('button', { class: 'dashbtn', type: 'button', onclick: again }, 'Try again'));
    }

    var talk = mountComments(o, acctId, accts, problem);
    var checked = 0;
    document.addEventListener('visibilitychange', function () { if (!document.hidden && inboxSec.isConnected && now() - checked > 3e5) auto(); }); // back on the page: look again
    // and every 10 minutes while the page is open, but never while you are writing something
    var clock = setInterval(function () { if (!inboxSec.isConnected) clearInterval(clock); else if (!document.hidden && now() - checked > 6e5) auto(); }, 6e4);
    if (clock.unref) clock.unref();
    function auto() { var a = document.activeElement; if (!draft && !talk.writing() && !(a && /^(TEXTAREA|INPUT|SELECT)$/.test(a.tagName) && (inboxSec.contains(a) || talk.card.contains(a)))) load(); }
    async function load() {
      checked = now(); talk.load();
      st.loading = true; st.err = null; draw();
      try {
        var lists = await Promise.all(accts.map(async function (a) {
          var r = await o.call('GET', '/inbox/conversations?accountId=' + encodeURIComponent(a._id) + '&platform=' + a.platform + '&limit=50');
          return ((r && r.data) || []).map(function (c) { return Object.assign({}, c, { acct: a._id, on: a.platform }); });
        }));
        st.convos = sortConvos([].concat.apply([], lists));
        if (st.sel) { var keep = st.convos.filter(function (c) { return c.id === st.sel.id; })[0]; if (keep) st.sel = keep; }
        st.saved = false;
      } catch (e) {
        if (o.saved && o.saved.length) { st.convos = sortConvos(o.saved); st.saved = true; st.sel = null; st.loading = false; draw(); o.changed(); return; }
        st.err = e;
      }
      if (!st.err) { var looking = look(st.convos); draw(); await looking; }
      st.loading = false; draw(); o.changed();
    }
    // Zernio's list does not say who wrote last, so ask for the last message of each conversation that changed, five at a time.
    async function look(list) {
      var todo = list.filter(function (c) {
        var s = seen[c.id];
        if (s && s.done && (s.at === c.updatedTime || !(c.unreadCount > 0))) { c.waiting = false; return false; } // you cleared it, and they have not written since
        c.waiting = s && s.at === c.updatedTime ? s.waiting : c.unreadCount > 0;
        return !s || s.at !== c.updatedTime;
      });
      var one = async function () {
        for (var c; (c = todo.shift());) {
          try {
            var r = await o.call('GET', '/inbox/conversations/' + encodeURIComponent(c.id) + '/messages?accountId=' + encodeURIComponent(c.acct) + '&sortOrder=desc&limit=1');
            mark(c, needsReply(((r && r.messages) || [])[0], c.unreadCount));
          } catch (e) { /* the unread count stands in */ }
        }
      };
      await Promise.all([one(), one(), one(), one(), one()]);
      var kept = {}; list.forEach(function (c) { if (seen[c.id]) kept[c.id] = seen[c.id]; if (gone[c.id] && !isGone(c, gone)) delete gone[c.id]; }); // they wrote again: it is back
      write(K.gone(acctId), gone);
      seen = kept; write(K.seen(acctId), seen);
    }
    function live() { return st.convos.filter(function (c) { return !isGone(c, gone); }); }
    /** Tell Zernio these were read, five at a time. */
    async function markRead(list) {
      var todo = list.filter(function (c) { return c.unreadCount > 0; }), failed = 0;
      todo.forEach(function (c) { c.unreadCount = 0; });
      var one = async function () { for (var c; (c = todo.shift());) { try { await o.call('POST', '/inbox/conversations/' + encodeURIComponent(c.id) + '/read', { accountId: c.acct }); } catch (e) { failed++; } } };
      await Promise.all([one(), one(), one(), one(), one()]);
      if (failed) o.toast('Zernio did not save ' + failed + ' as read, so they may come back.');
    }
    function hide(c, yes) {
      if (yes) { gone[c.id] = c.updatedTime; if (st.sel === c) st.sel = null; } else delete gone[c.id];
      if (!write(K.gone(acctId), gone)) o.toast('This browser would not save that.');
      if (yes) markRead([c]);
      draw(); o.changed();
    }
    function clearUnread() { markRead(live()); draw(); o.changed(); }
    function clearWaiting() {
      live().forEach(function (c) { if (c.waiting) { c.waiting = false; seen[c.id] = { at: c.updatedTime, waiting: false, done: 1 }; } });
      if (!write(K.seen(acctId), seen)) o.toast('This browser would not save that.');
      draw(); o.changed();
    }
    function mark(c, yes) { c.waiting = yes; seen[c.id] = { at: c.updatedTime, waiting: yes }; }
    function waiting() { return live().filter(function (c) { return c.waiting; }).length; }
    /** For the bell: how many conversations you have not opened yet, or null while that is not known. */
    function unread() { return st.convos ? unreadOf(live()) : null; }
    function total() { var m = unread(), c = talk.unread(); return bellText(m, c) && (m || 0) + (c || 0); }
    function showUnread() { if (!unread() && talk.unread()) return talk.show(); st.unread = unread() > 0; st.waiting = st.hidden = false; st.tag = ''; draw(); inboxSec.scrollIntoView({ behavior: 'smooth' }); }
    async function open(c) {
      st.sel = c; st.msgs = null; st.msgErr = null; draft = ''; draw();
      if (st.saved) return;
      try {
        var r = await o.call('GET', '/inbox/conversations/' + encodeURIComponent(c.id) + '/messages?accountId=' + encodeURIComponent(c.acct) + '&sortOrder=desc&limit=50');
        if (st.sel !== c) return;
        st.msgs = ((r && r.messages) || []).slice().reverse();
        if (st.msgs.length && !(seen[c.id] || {}).done) { mark(c, needsReply(st.msgs[st.msgs.length - 1])); write(K.seen(acctId), seen); }
        if (c.unreadCount > 0) { c.unreadCount = 0; o.changed(); o.call('POST', '/inbox/conversations/' + encodeURIComponent(c.id) + '/read', { accountId: c.acct }).catch(function () { /* not worth a message */ }); }
      } catch (e) { st.msgErr = e; }
      draw();
    }
    async function send(text) {
      var c = st.sel; if (!c || !text.trim() || st.sending) return;
      var body = { accountId: c.acct, message: text.trim() };
      if (!windowOpen(st.msgs, now())) { body.messagingType = 'MESSAGE_TAG'; body.messageTag = 'HUMAN_AGENT'; }
      st.sending = true; draw();
      try {
        await o.call('POST', '/inbox/conversations/' + encodeURIComponent(c.id) + '/messages', body);
        (st.msgs = st.msgs || []).push({ id: 'local-' + now(), direction: 'outgoing', message: text.trim(), createdAt: new Date().toISOString(), sentVia: 'human' });
        c.lastMessage = text.trim(); c.updatedTime = new Date().toISOString(); st.convos = sortConvos(st.convos); draft = '';
        mark(c, false); write(K.seen(acctId), seen); o.changed();
      } catch (e) { o.toast((e && e.message) || 'Could not send that.'); }
      st.sending = false; draw();
    }

    // ---- contacts: tags and a note, kept in this browser
    function contact(id) { return contacts[id] || (contacts[id] = { tags: [], note: '' }); }
    function addTag(id, raw) { var t = normalizeTag(raw); if (!t) return; var c = contact(id); if (c.tags.indexOf(t) < 0) c.tags.push(t); save(); draw(); }
    function dropTag(id, t) { var c = contact(id); c.tags = c.tags.filter(function (x) { return x !== t; }); if (!c.tags.length && !c.note) delete contacts[id]; save(); draw(); }
    function setNote(id, v) { var c = contact(id); c.note = v.slice(0, 500); if (!c.tags.length && !c.note) delete contacts[id]; save(); }

    // ---- drawing
    function who(c) { return c.participantName || c.participantUsername || 'Someone'; }
    function listPane() {
      var tags = allTags(contacts);
      // the one you have open stays in the list, though opening it made it read
      var put = st.convos.filter(function (c) { return isGone(c, gone); });
      if (!put.length) st.hidden = false;
      var shown = filterConvos(st.hidden ? put : live(), contacts, st.tag, false).filter(function (c) { return c === st.sel || ((!st.unread || c.unreadCount > 0) && (!st.waiting || c.waiting)); });
      var chip = function (label, on, pick) { return el('button', { type: 'button', class: 'dashbtn' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: function () { pick(); draw(); } }, label); };
      var chips = el('div', { class: 'ibfilter' },
        chip('All', !st.tag && !st.unread && !st.waiting && !st.hidden, function () { st.tag = ''; st.unread = st.waiting = st.hidden = false; }),
        chip('Unread ' + unread(), st.unread, function () { st.unread = !st.unread; st.waiting = st.hidden = false; }),
        chip('Needs reply ' + waiting(), st.waiting, function () { st.waiting = !st.waiting; st.unread = st.hidden = false; }),
        put.length > 0 && chip('Hidden ' + put.length, st.hidden, function () { st.hidden = !st.hidden; st.unread = st.waiting = false; }),
        tags.map(function (t) { return el('button', { type: 'button', class: 'dashbtn' + (st.tag === t.tag ? ' on' : ''), onclick: function () { st.tag = st.tag === t.tag ? '' : t.tag; draw(); } }, '#' + t.tag + ' ' + t.n); }));
      var list = !shown.length ? el('div', { class: 'empty' }, st.convos.length ? (st.unread && !st.tag ? 'Nothing unread.' : st.waiting && !st.tag ? 'Nobody is waiting for a reply.' : 'No conversation matches that filter.') : 'No conversations yet. Messages people send you will show here.') :
        el('ul', { class: 'convos' }, shown.map(function (c) {
          var page = profileOf(c.participantUsername, c.on);
          return el('li', null, el('div', { class: 'convo' + (st.sel && st.sel.id === c.id ? ' on' : '') + (c.unreadCount > 0 ? ' unread' : '') },
            el('span', { class: 'who' }, el('b', null, page ? el('a', { class: 'pname', href: page, target: '_blank', rel: 'noopener', title: 'Open their Instagram profile' }, who(c)) : who(c)), el('em', null, (!many ? '' : c.on === 'facebook' ? 'Facebook, ' : 'Instagram, ') + ago(c.updatedTime, now()))),
            el('button', { type: 'button', class: 'last', 'aria-label': 'Open the conversation with ' + who(c), onclick: function () { open(c); } }, o.clip(c.lastMessage || '(no text)', 70)),
            tagsOf(contacts, c.participantId).length ? el('span', { class: 'ibtags' }, tagsOf(contacts, c.participantId).map(function (t) { return el('i', null, '#' + t); })) : null),
            !st.saved && xButton(el, st.hidden, 'the conversation with ' + who(c), function () { hide(c, !st.hidden); }));
        }));
      return el('div', { class: 'ibleft' }, chips, st.hidden && el('p', { class: 'hint' }, HID), list);
    }
    /** Where you can go from here: their page, the chat itself, the post they commented on. */
    function doors(c) {
      var page = profileOf(c.participantUsername, c.on), post = talk.postOf(c.participantUsername), go = function (href, text, tip) { return el('a', { class: 'dashbtn', href: href, target: '_blank', rel: 'noopener', title: tip }, text); };
      return el('div', { class: 'ibdoors' }, page && go(page, 'Profile', 'Open @' + c.participantUsername + ' on Instagram'), go(chatOf(c), 'Open chat on ' + (c.on === 'facebook' ? 'Facebook' : 'Instagram'), 'Answer there instead'),
        post && go(post.link, 'Post they commented on', post.title));
    }
    function nameOf(c) { var page = profileOf(c.participantUsername, c.on); return el('b', null, page ? el('a', { class: 'pname', href: page, target: '_blank', rel: 'noopener', title: 'Open their Instagram profile' }, who(c)) : who(c), page && c.participantName && el('span', null, ' @' + c.participantUsername)); }
    function threadPane() {
      var c = st.sel;
      if (!c) return el('div', { class: 'ibright' }, el('div', { class: 'empty' }, 'Pick a conversation to read it and reply.'));
      if (st.saved) return el('div', { class: 'ibright' }, el('div', { class: 'ibhead' }, nameOf(c)),
        el('div', { class: 'ibmsgs' }, el('div', { class: 'ibmsg in' }, el('p', null, c.lastMessage || '(no text)'), el('small', null, 'Last message'))),
        el('div', { class: 'ibrow' }, el('a', { class: 'dashbtn primary', href: chatOf(c), target: '_blank', rel: 'noopener' }, 'Reply on Instagram')));
      var tagInput = el('input', { class: 'ibtag', type: 'text', maxlength: 24, placeholder: 'Add tag', 'aria-label': 'Add a tag', onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); addTag(c.participantId, e.target.value); } } });
      var head = el('div', { class: 'ibhead' }, nameOf(c), doors(c),
        el('div', { class: 'ibtags edit' }, tagsOf(contacts, c.participantId).map(function (t) {
          return el('i', null, '#' + t, el('button', { type: 'button', 'aria-label': 'Remove tag ' + t, onclick: function () { dropTag(c.participantId, t); } }, '×'));
        }), tagInput),
        el('textarea', { class: 'ibnote', rows: 2, maxlength: 500, placeholder: 'Private note about this person (kept in this browser only)', 'aria-label': 'Private note', onblur: function (e) { setNote(c.participantId, e.target.value); }, value: (contacts[c.participantId] || {}).note || '' }));
      var body;
      if (st.msgErr) body = problem(st.msgErr, function () { open(c); });
      else if (!st.msgs) body = el('div', { class: 'skeleton' });
      else body = el('div', { class: 'ibmsgs', role: 'log' }, !st.msgs.length ? el('div', { class: 'empty' }, 'No messages to show.') : st.msgs.map(function (m) {
        var a = (m.attachments || []).filter(function (x) { return o.safeUrl(x.url); })[0];
        return el('div', { class: 'ibmsg ' + (m.direction === 'outgoing' ? 'out' : 'in') },
          el('p', null, messageText(m)), a ? el('a', { href: a.url, target: '_blank', rel: 'noopener' }, 'Open ' + (a.type || 'attachment')) : null,
          el('small', null, new Date(m.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + (m.sentVia && m.sentVia !== 'human' && m.direction === 'outgoing' ? ' · sent by ' + String(m.sentVia).replace(/_/g, ' ') : '')));
      }));
      var may = st.msgs ? windowState(st.msgs, now()) : 'open', place = c.on === 'facebook' ? 'Facebook' : 'Instagram';
      if (may === 'closed') return el('div', { class: 'ibright' }, head, body, el('div', { class: 'ibform' }, el('p', { class: 'hint' }, 'They last wrote more than 7 days ago. ' + place + ' does not let any app answer after that, so answer in the chat itself.'),
        el('div', { class: 'ibrow' }, el('a', { class: 'dashbtn primary', href: chatOf(c), target: '_blank', rel: 'noopener' }, 'Answer on ' + place))));
      var area = el('textarea', { class: 'ibcompose', rows: 3, maxlength: 1000, placeholder: 'Write a reply', 'aria-label': 'Reply', value: draft, oninput: function (e) { draft = e.target.value; } });
      var pick = replies.length ? el('select', { class: 'select', 'aria-label': 'Insert a saved reply', onchange: function (e) {
        var r = replies.filter(function (x) { return x.id === e.target.value; })[0]; if (r) { draft = (draft ? draft + '\n' : '') + r.text; area.value = draft; } e.target.value = '';
      } }, el('option', { value: '' }, 'Saved replies…'), replies.map(function (r) { return el('option', { value: r.id }, r.name); })) : null;
      var form = el('div', { class: 'ibform' }, may === 'open' ? null : el('p', { class: 'hint' }, 'They last wrote over 24 hours ago. You can still answer here for up to 7 days: it goes out as a reply typed by a person. If ' + place + ' refuses it, use “Open chat” above.'),
        area, el('div', { class: 'ibrow' }, pick, el('button', { class: 'dashbtn primary', type: 'button', disabled: st.sending || !st.msgs, onclick: function () { send(area.value); } }, st.sending ? 'Sending…' : 'Send')));
      return el('div', { class: 'ibright' }, head, body, form);
    }
    function draw() {
      var can = st.convos && !st.err && !st.saved, clear = function (text, act) { return [el('button', { class: 'dashbtn', type: 'button', onclick: act }, text), ' ']; };
      var aside = [can && unread() > 0 && clear('Clear all unread', clearUnread), can && waiting() > 0 && clear('Clear all needs reply', clearWaiting),
        el('button', { class: 'dashbtn', type: 'button', disabled: st.loading, onclick: load }, st.loading ? 'Loading…' : 'Refresh')];
      var body;
      if (!st.convos && !st.err) body = el('div', { class: 'skeleton' });
      else if (st.err) body = problem(st.err, load);
      else body = el('div', { class: 'inbox' }, listPane(), threadPane());
      var keepScroll = inboxSec.querySelector('.ibmsgs'); var top = keepScroll ? keepScroll.scrollTop : 0;
      o.fill(inboxSec, 'mail', 'Inbox', st.saved ? 'Last saved messages. Live reading and replying starts once the Zernio key is added in Vercel.' : 'Read and answer your ' + where + ' DMs. Tags and notes stay in this browser only.', aside, body);
      var m = inboxSec.querySelector('.ibmsgs'); if (m) m.scrollTop = st.sending || !keepScroll ? m.scrollHeight : top;
    }

    // ---- saved replies
    function drawReplies() {
      var name = el('input', { type: 'text', maxlength: 40, placeholder: 'Name, e.g. Price list', 'aria-label': 'Name' });
      var text = el('textarea', { rows: 3, maxlength: 1000, placeholder: 'The message', 'aria-label': 'Message' });
      var add = el('button', { class: 'dashbtn primary', type: 'button', onclick: function () {
        if (!name.value.trim() || !text.value.trim()) { o.toast('Add a name and a message.'); return; }
        replies.push({ id: 'r' + now().toString(36), name: name.value.trim(), text: text.value.trim() });
        if (!write(K.replies, replies)) o.toast('This browser would not save that.');
        drawReplies(); draw();
      } }, 'Save reply');
      var list = !replies.length ? el('div', { class: 'empty' }, 'No saved replies yet. Save the messages you send again and again, then insert them from the inbox in one click.') :
        el('ul', { class: 'savedlist' }, replies.map(function (r) {
          return el('li', null, el('div', null, el('b', null, r.name), el('p', null, r.text)),
            el('button', { class: 'dashbtn', type: 'button', onclick: function () { replies = replies.filter(function (x) { return x.id !== r.id; }); write(K.replies, replies); drawReplies(); draw(); } }, 'Delete'));
        }));
      o.fill(repliesSec, 'file', 'Saved replies', 'Messages you use again and again. Kept in this browser only.', null, el('div', null, list, el('div', { class: 'savedform' }, name, text, add)));
    }

    drawReplies(); draw();
    return { inboxCard: function () { return inboxSec; }, commentsCard: function () { return talk.card; }, repliesCard: function () { return repliesSec; }, load: load, unread: total, bellText: function () { return bellText(unread(), talk.unread()); }, failed: function () { return !!st.err || talk.failed(); }, showUnread: showUnread };
  }

  return { ago: ago, sortConvos: sortConvos, windowOpen: windowOpen, windowState: windowState, profileOf: profileOf, chatOf: chatOf, normalizeTag: normalizeTag, allTags: allTags, filterConvos: filterConvos, needsReply: needsReply, unreadOf: unreadOf, isGone: isGone, messageText: messageText, commentRows: commentRows, isNew: isNew, bellText: bellText, mount: mount };
});
