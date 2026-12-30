/* "How it works" (the last item in every menu) and the pop-up when a goal date passes. The same file on every ManyReply dashboard.
 * A page adds what is true for it only through cfg: { intro, auto: [[title, text]], you: [[title, text]], say: { 'menu name': text }, goal }. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MRGuide = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // keyed by the name in the menu, so only the sections a dashboard has are explained, in its own order
  var TEXT = {
    'dashboard': 'The strip at the top. The bell counts messages and comments you have not read; click it to go to them. Next to it: your followers and reach, your public pages, when the numbers were last updated (press Update now for fresh ones), and light or dark theme.',
    'goal': 'Type how many followers you want and the date to reach them by. The bar shows how far along you are, how many new followers a week you need and how many you are gaining. The four boxes are a forecast: the day you reach the goal at your pace, how many followers you will have on your date, your last 7 days, and whether you are getting better or slowing down. If the date passes first, a pop-up helps you set a new goal.',
    'analytics': 'The main numbers for the period you pick, from 24 hours to 1 year. The arrow and percentage compare it with the period before. Instagram’s numbers run about two days behind.',
    'schedule': 'What goes out next and when. If a day was missed, it says so in red here.',
    'upcoming posts': 'Everything booked to go out, soonest first. Anything that failed is at the top with the reason.',
    'needs you': 'Questions the system could not answer, upset customers, and people who asked for a person. Check this one every day.',
    'inbox': 'Your direct messages. Open one to read it, type a reply and press Send. Unread means you have not opened it. Needs reply means they wrote last. The X hides a conversation until that person writes again, and Hidden brings it back. Clear all unread and Clear all needs reply empty those two lists; the messages stay under All. Click a name to open that person’s Instagram profile. In an open conversation you can also open the chat on Instagram, open the post they commented on, add tags and write a private note.',
    'saved replies': 'Write a message you send often once, then pick it from the list when you answer someone in the inbox.',
    'comments': 'What people wrote under your posts, and which post. Click the picture or the link to open it. Your reply here is public. Mark as read takes it off the bell. The X hides a comment and Clear all hides everything in the list; Hidden brings them back. Nothing is deleted on Instagram.',
    'growth': 'Followers over time. Click a day to see the posts around it.',
    'what’s working': 'Your posts in groups, such as type, weekday and posting time, best first. Do more of what is at the top.',
    'top posts': 'Your best posts by reach. “x usual” compares a post with your normal one: 2x means twice as many people saw it.',
    'performance by type': 'Pictures, carousels and Reels side by side, so you can see which kind does best.',
    'posting rhythm': 'Weeks grouped by how many posts went out, against the reach they brought in. It shows whether posting more helps.',
    'posts to learn from': 'Your lowest posts. Look for what they share and do less of it.',
    'posted': 'Everything that went out, newest first, with its numbers. Open a post for the details, or use the arrows to sort.',
    'best time to post': 'Average reach by weekday and time of day. Green is best, red is lowest.',
    'hashtags': 'Hashtags you used on at least two posts, best average reach first.',
    'my apps': 'Your own apps. The system makes a post about one of them now and then. Add an app or change its line here.',
    'current styles': 'The looks your carousels take turns using, and which one is next.',
    'up next': 'The posts waiting in line, in order.',
    'search topics': 'What the system searches GitHub for. The higher a topic is, the more it counts.',
    'repositories': 'What the last search found. Click a star to make one a favorite and it goes out sooner.',
    'word funnel': 'For each word: how many people commented it, how many got the DM, and how many clicked the link.',
    'link clicks': 'Clicks for each link you send, added up over every word that sends it.',
    'comment words': 'A comment word is a word people type under a post to get a link by DM. Press New word to make one: pick the word, the message, the link and the post. You can ask people to follow you first. Pause a word or switch it back on here. Spelling slips count: in words of 5 letters or more, one wrong, missing or swapped letter still works.',
    'words nobody used': 'Words on posts more than a week old that nobody has commented. Pause them, or ask for the word more clearly in the next post.',
    'words from older posts': 'Words from posts made before this system that still send a link. Click a star to bring one back as a new post.',
    'word repository': 'Every word used so far, so you never use the same one twice.',
    'auto reply': 'Answers new DMs for you. You write every message, and nothing runs until you press Switch on.',
    'new word': 'Makes a comment word: choose the post, the word, the DM people get and the link in it.'
  };
  var KNOW = [
    ['Colours', 'In every table green is your best numbers, amber the middle and red your lowest. The small arrows sort a column.'],
    ['When messages and comments refresh', 'When you open the page, when you come back to it after 5 minutes, and every 10 minutes while it stays open. It waits while you are typing. Press Refresh for right now. Instagram comments can take up to 10 minutes to arrive.'],
    ['What is saved only in this browser', 'Your goal, saved replies, tags, notes, and what you hid or marked as read. On another phone or computer they start fresh.'],
    ['Answering after 24 hours', 'For 24 hours after someone writes, anything can be sent. From 1 to 7 days only a reply typed by a person is allowed, and the dashboard sends yours that way. After 7 days Instagram blocks every app, so a button opens the chat on Instagram and you answer there.']
  ];
  var plain = function (s) { return String(s).trim().toLowerCase().replace(/'/g, '’'); };
  /** The sections to explain: [[name, text]], in menu order. */
  function sections(nav, say) {
    return nav.map(function (n) { return [n, (say || {})[plain(n)] || TEXT[plain(n)]]; }).filter(function (r) { return r[1]; });
  }

  function dialog(el, title, small) {
    var id = 'dlg' + Math.random().toString(36).slice(2), dlg = el('dialog', { class: 'helpdlg' + (small ? ' small' : ''), 'aria-labelledby': id });
    dlg.append(el('div', { class: 'helphead' }, el('h2', { id: id }, title), el('button', { class: 'dashbtn', type: 'button', onclick: function () { dlg.close(); } }, 'Close')));
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); }); // a click on the dimmed area closes it
    return dlg;
  }
  /** nav: the names in the menu. end: anything to show last. */
  function howto(el, cfg, nav, end) {
    var dlg = dialog(el, 'How it works');
    var part = function (title, rows) { return rows && rows.length ? el('section', null, el('h3', null, title), el('dl', null, rows.map(function (r) { return [el('dt', null, r[0]), el('dd', null, r[1])]; }))) : null; };
    dlg.append(el('p', { class: 'helpintro' }, cfg.intro || ''));
    [part('What runs by itself', cfg.auto), part('What you do', cfg.you), part('Every section, from top to bottom', sections(nav, cfg.say)), part('Good to know', KNOW.concat(cfg.know || []))].forEach(function (p) { if (p) dlg.append(p); });
    if (end) dlg.append(end);
    return dlg;
  }

  /** The date went by, the goal was not reached, and you have not been asked about this one yet. */
  function missed(goal, gp) { return !!(goal && gp && !gp.done && gp.weeksLeft === 0 && !goal.asked); }
  /** What this pace gives in about three months: a number you can reach, never under where you are now. */
  function suggest(cur, pace) { return Math.ceil((cur + Math.max(pace || 0, cur * 0.002, 1) * 13) / 10) * 10; }
  var showing = false;
  /** o: { el, goal, gp (goalProgress), toast, save(goal) }. Asks once per goal. */
  function askAgain(o) {
    if (showing || !missed(o.goal, o.gp)) return;
    showing = true;
    var el = o.el, n = function (v) { return Math.round(v).toLocaleString('en-US'); }, next = suggest(o.gp.cur, o.gp.pace), set = false;
    var day = new Date(Date.now() + 91 * 864e5), iso = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');
    var target = el('input', { type: 'number', min: 1, inputmode: 'numeric', value: next }), by = el('input', { type: 'date', value: iso });
    var dlg = dialog(el, 'You did not reach your goal', true);
    dlg.append(el('p', { class: 'helpintro' }, 'You wanted ' + n(o.goal.target) + ' followers by ' + new Date(o.goal.by + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) + '. You are at ' + n(o.gp.cur) + '.'),
      el('p', { class: 'helpintro' }, 'Do you want to set another goal? ' + (o.gp.pace > 0 ? 'At your pace, about ' + n(next) + ' in three months is realistic.' : 'Here is a small step to start with.')),
      el('form', { class: 'goalform', onsubmit: function (e) {
        e.preventDefault();
        var t = Math.round(Number(target.value));
        if (!(t > 0) || !by.value) return o.toast('Add a number of followers and a date.');
        set = true; o.save({ target: t, by: by.value }); dlg.close(); o.toast('New goal set.');
      } }, el('label', null, 'Follower target', target), el('label', null, 'Target date', by), el('button', { class: 'dashbtn primary', type: 'submit' }, 'Set new goal'),
        el('button', { class: 'dashbtn', type: 'button', onclick: function () { dlg.close(); } }, 'Not now')));
    dlg.addEventListener('close', function () { showing = false; dlg.remove(); if (!set) o.save(Object.assign({}, o.goal, { asked: 1 })); });
    (document.querySelector('.app') || document.body).append(dlg); dlg.showModal();
  }
  /** Where the followers are heading. series: [[date, n]] or [{date, value}], oldest first. Null when there is not a week of history, or nothing left to forecast. */
  function forecast(series, goal, now) {
    var D = 864e5, pts = (series || []).map(function (p) { return Array.isArray(p) ? { t: Date.parse(p[0] + 'T00:00:00'), v: p[1] } : { t: Date.parse(p.date + 'T00:00:00'), v: p.value }; });
    var due = goal && Date.parse(goal.by + 'T23:59:59');
    if (pts.length < 2 || !(goal && goal.target > 0) || !(due > now) || now - pts[0].t < 7 * D) return null;
    var at = function (t) { for (var i = pts.length - 1; i >= 0; i--) if (pts[i].t <= t) return pts[i]; return null; };
    var look = function (t) { // the 30 days up to t, or as many as there are (7 at least)
      var end = at(t), start = at(t - 30 * D) || pts[0]; if (!end || t - start.t < 7 * D) return null;
      var pace = (end.v - start.v) / ((t - start.t) / D);
      return { v: end.v, pace: pace, finish: pace > 0 ? t + Math.max(0, goal.target - end.v) / pace * D : null };
    };
    var a = look(now), b = look(now - 7 * D), w1 = at(now - 7 * D), w2 = at(now - 14 * D);
    if (!a || a.v >= goal.target) return null;
    return { cur: a.v, finish: a.finish, landing: Math.max(0, Math.round(a.v + a.pace * (due - now) / D)), week: w1 ? a.v - w1.v : null, weekBefore: w1 && w2 ? w1.v - w2.v : null,
      paceUp: b ? (a.pace - b.pace) * 7 : null, movedDays: b && a.finish && b.finish && Math.max(a.finish, b.finish) - now < 3650 * D ? Math.round((b.finish - a.finish) / D) : null };
  }
  /** The forecast as four tiles under the goal bar. */
  function forecastTiles(el, series, goal, now) {
    var f = forecast(series, goal, now); if (!f) return null;
    var n = function (v) { return Math.round(v).toLocaleString('en-US'); }, plus = function (v) { return (v > 0 ? '+' : '') + n(v); };
    var day = function (t) { return new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); };
    var span = function (d) { d = Math.round(Math.abs(d)); var u = d < 14 ? [d, 'day'] : d < 60 ? [Math.round(d / 7), 'week'] : d < 730 ? [Math.round(d / 30.4), 'month'] : [Math.round(d / 365), 'year']; return u[0] + ' ' + u[1] + (u[0] === 1 ? '' : 's'); };
    var by = Date.parse(goal.by + 'T12:00:00'), far = f.finish && f.finish - now > 3650 * 864e5, short = goal.target - f.landing;
    var way = f.paceUp == null ? 0 : f.paceUp > 0.05 ? 1 : f.paceUp < -0.05 ? -1 : 0;
    var tile = function (name, big, small, tone) { return el('div', { class: 'gtile' + (tone > 0 ? ' up' : tone < 0 ? ' down' : '') }, el('span', null, name), el('b', null, big), el('small', null, small)); };
    return el('div', { class: 'gfore' }, el('div', { class: 'gtiles' },
      tile('You reach ' + n(goal.target), !f.finish ? 'Not at this pace' : far ? 'In over 10 years' : day(f.finish), !f.finish ? 'You are not gaining right now' : f.finish <= by ? span((by - f.finish) / 864e5) + ' early' : far ? 'At your pace today' : span((f.finish - by) / 864e5) + ' late', f.finish && f.finish <= by ? 1 : -1),
      tile('On ' + day(by) + ' you have', '~' + n(f.landing), short > 0 ? n(short) + ' short of your goal' : 'Goal reached', short > 0 ? -1 : 1),
      f.week != null && tile('New in the last 7 days', plus(f.week), f.weekBefore == null ? 'No earlier week to compare' : plus(f.weekBefore) + ' in the 7 days before', f.weekBefore == null ? 0 : f.week - f.weekBefore),
      f.paceUp != null && tile('Compared with a week ago', way > 0 ? '▲ Getting better' : way < 0 ? '▼ Slowing down' : '= About the same',
        f.movedDays && !far ? 'Your finish date moved ' + span(f.movedDays) + (f.movedDays > 0 ? ' closer' : ' further away') : 'Your pace changed by ' + (f.paceUp > 0 ? '+' : '') + (Math.round(f.paceUp * 10) / 10) + ' a week', way)),
      el('p', { class: 'hint' }, 'A forecast from your last 30 days. It moves every time the numbers update.'));
  }
  return { forecast: forecast, forecastTiles: forecastTiles, sections: sections, howto: howto, missed: missed, suggest: suggest, askAgain: askAgain, TEXT: TEXT };
});
