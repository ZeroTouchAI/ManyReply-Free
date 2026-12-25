// Goal, Posting rhythm and Comment words for the pages that manyreply.py and moolokai.py build. bell.js mounts them.
// Needs lib.js (window.MR) for the word rules. The numbers come from the growth chart and window.GROWTH_POSTS.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MRExtras = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const DAY = 864e5, noon = (d) => Date.parse(d + 'T12:00:00');

  /** series: [[date, followers], ...] oldest first. goal: {target, by}. */
  function goalProgress(series, goal, now) {
    if (!goal || !(goal.target > 0) || !series.length) return null;
    const last = series[series.length - 1], cur = last[1], due = Date.parse(goal.by + 'T23:59:59');
    const start = series.filter((p) => noon(p[0]) <= now - 30 * DAY).pop() || series[0];
    const span = Math.min(30, Math.max(1, (now - noon(start[0])) / DAY));
    const pace = series.length > 1 ? (cur - start[1]) / span * 7 : null;
    const weeksLeft = Number.isFinite(due) ? Math.max(0, (due - now) / (7 * DAY)) : 0;
    const need = weeksLeft ? Math.max(0, goal.target - cur) / weeksLeft : null;
    return { cur, target: goal.target, pct: Math.max(0, Math.min(100, cur / goal.target * 100)), pace, need, weeksLeft, done: cur >= goal.target };
  }

  /** posts: [{date, reach, url}]. Weeks grouped by how many posts went out. Stories last a day, so they do not count as posts. */
  function rhythm(posts, now, weeks) {
    const W = 7 * DAY, feed = posts.filter((p) => !/\/stories\//.test(p.url || '')).map((p) => ({ t: noon(p.date), reach: p.reach || 0 })), byWeek = [];
    for (let i = 0; i < weeks; i++) { const w = feed.filter((p) => p.t > now - (i + 1) * W && p.t <= now - i * W); byWeek.push({ posts: w.length, reach: w.reduce((s, p) => s + p.reach, 0) }); }
    // today's post is stamped noon, so before noon it would sit in the future and be missed
    feed.filter((p) => p.t > now && p.t < now + DAY).forEach((p) => { byWeek[0].posts++; byWeek[0].reach += p.reach; });
    const buckets = [['No posts', 0, 0], ['1 post', 1, 1], ['2 to 3 posts', 2, 3], ['4 to 6 posts', 4, 6], ['7 or more', 7, Infinity]].map(([label, lo, hi]) => {
      const e = byWeek.filter((w) => w.posts >= lo && w.posts <= hi);
      return { label, weeks: e.length, avgReach: e.length ? e.reduce((s, w) => s + w.reach, 0) / e.length : 0 };
    }).filter((b) => b.weeks);
    return { buckets, perWeek: byWeek.reduce((s, w) => s + w.posts, 0) / weeks };
  }

  /** Live words on a post more than a week old that nobody has commented. A post too old to be in the list goes by the day its word was made. */
  function unusedWords(autos, posts, now) {
    const when = new Map(posts.map((p) => [p.id, p.createdTime]));
    return autos.filter((a) => a.isActive !== false && a.platformPostId && !((a.stats || {}).triggered > 0) && Date.parse(when.get(a.platformPostId) || a.createdAt) <= now - 7 * DAY);
  }

  const n0 = (v) => Math.round(v).toLocaleString('en-US'), n1 = (v) => (Math.round(v * 10) / 10).toLocaleString('en-US');

  /** o: {el, fill, toast}. Draws Goal and Posting rhythm into their cards. */
  function numbers(o) {
    const el = o.el, chart = document.getElementById('fchart') || document.querySelector('[data-points]');
    let series = [];
    try { series = JSON.parse(chart.dataset.points); } catch (e) { /* no history yet */ }
    const goalSec = document.getElementById('goal'), rhythmSec = document.getElementById('rhythm');
    const read = () => { try { return JSON.parse(localStorage.getItem('manyreply-goal')); } catch (e) { return null; } };
    const write = (g) => { try { g ? localStorage.setItem('manyreply-goal', JSON.stringify(g)) : localStorage.removeItem('manyreply-goal'); } catch (e) { o.toast('This browser would not save the goal.'); } };
    function drawGoal() {
      const goal = read(), gp = goalProgress(series, goal, Date.now());
      const target = el('input', { type: 'number', min: 1, inputmode: 'numeric', placeholder: 'e.g. 5000', value: goal ? goal.target : '' });
      const by = el('input', { type: 'date', value: goal ? goal.by : '' });
      const form = el('form', { class: 'goalform', onsubmit: (e) => {
        e.preventDefault();
        const t = Math.round(Number(target.value));
        if (!(t > 0) || !by.value) return o.toast('Add a follower target (a number) and a target date.');
        write({ target: t, by: by.value }); drawGoal();
      } }, el('label', null, 'Follower target', target), el('label', null, 'Target date', by),
        el('button', { class: 'dashbtn primary', type: 'submit' }, goal ? 'Update goal' : 'Set goal'),
        goal && el('button', { class: 'dashbtn', type: 'button', onclick: () => { write(null); drawGoal(); } }, 'Clear'));
      let top;
      if (!gp) top = el('div', { class: 'empty' }, series.length ? 'No goal yet. Enter how many followers you want and the date to reach them by.' : 'Follower history has not loaded yet, so there is nothing to measure a goal against.');
      else {
        const pct = Math.round(gp.pct), day = new Date(goal.by + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        const say = gp.done ? 'Goal reached. Set a new one when you are ready.' : !gp.weeksLeft ? 'The date has passed. Update the goal to keep going.' :
          'You need about ' + n1(gp.need) + ' new followers a week. Over the last 30 days you ' + (gp.pace == null ? 'do not have enough history yet.' :
            (gp.pace < 0 ? 'lost ' : 'gained ') + n1(Math.abs(gp.pace)) + ' a week, so you are ' + (gp.pace >= gp.need ? 'on track.' : 'behind.'));
        top = el('div', null, el('p', { class: 'hint' }, el('b', null, n0(gp.cur)), ' of ' + n0(gp.target) + ' followers by ' + day + ' (' + pct + '%)'),
          el('div', { class: 'meter', role: 'img', 'aria-label': pct + ' percent of the way' }, el('i', { style: 'width:' + pct + '%' })), el('p', { class: 'hint' }, say));
      }
      o.fill(goalSec, 'star', 'Goal', 'How many followers you want, and by when. Saved in this browser only.', null, el('div', null, top, form));
    }
    if (goalSec) drawGoal();
    if (rhythmSec) {
      const r = rhythm(window.GROWTH_POSTS || [], Date.now(), 12);
      o.fill(rhythmSec, 'trend', 'Posting rhythm', 'The last 12 weeks, grouped by how many posts went out that week, against the reach those posts brought in. Stories are left out.', null,
        el('div', null, el('p', { class: 'hint' }, 'You averaged ', el('b', null, n1(r.perWeek)), ' posts a week.'),
          el('div', { class: 'scroll' }, el('table', { class: 'rank' }, el('tr', null, el('th', null, 'Posts in the week'), el('th', { class: 'n' }, 'Weeks'), el('th', { class: 'n' }, 'Avg reach for the week')),
            r.buckets.map((b) => el('tr', null, el('td', null, b.label), el('td', { class: 'n' }, n0(b.weeks)), el('td', { class: 'n' }, n0(b.avgReach))))))));
    }
  }

  /** o: {el, fill, toast, call, account:{_id, profileId, username}, error}. The Comment words card: make a word, and see or pause the ones that are on. */
  function words(o) {
    const el = o.el, MR = window.MR, sec = document.getElementById('comment-words');
    if (!sec) return;
    const SUB = 'Make a word and connect it to a link: people who comment it get the link by DM. The words on your posts are here too, to pause or switch back on.';
    const none = document.getElementById('unused'), NONE = 'Live words on posts over a week old that nobody has commented. Pause them, or ask for the word more clearly in the next post.';
    if (o.error && none) o.fill(none, 'chat', 'Words nobody used', NONE, null, el('div', { class: 'empty' }, 'Your live words could not be loaded. ' + o.error.message));
    if (o.error) return o.fill(sec, 'chat', 'Comment words', SUB, null, el('div', { class: 'empty' }, 'Your live words could not be loaded. ' + o.error.message));
    let autos = [], posts = [], open = false, all = false, allUnused = false, busy = false;
    const form = MR.defaults(o.account);
    form.scope = 'any'; form.words = '';
    const taken = () => new Set([...document.querySelectorAll('#words .word')].map((n) => n.textContent.trim().toUpperCase()).concat(autos.flatMap((a) => (a.keywords || []).map((k) => k.toUpperCase()))));
    async function load() {
      const [a, p] = await Promise.all([o.call('GET', '/comment-automations?profileId=' + encodeURIComponent(o.account.profileId)), o.call('GET', '/accounts/' + encodeURIComponent(o.account._id) + '/posts').catch(() => ({}))]);
      autos = (a.automations || []).filter((x) => x.platform === 'instagram' && (!x.accountId || x.accountId === o.account._id));
      posts = p.posts || [];
    }
    async function create(e) {
      e.preventDefault();
      if (busy) return;
      const { errors, body } = MR.buildAutomation(form, o.account), clash = body.keywords.find((w) => taken().has(w));
      const bad = clash ? clash + ' is already used. Choose another word.' : Object.values(errors)[0];
      if (bad) return o.toast(bad);
      busy = true; draw();
      try {
        await o.call('POST', '/comment-automations', body);
        o.toast(body.keywords[0] + ' is live. Try it: comment it from another account.');
        Object.assign(form, MR.defaults(o.account), { scope: 'any', words: '' }); open = false;
        await load();
      } catch (err) { o.toast(err.message); }
      busy = false; draw();
    }
    const field = (label, name, attrs, tag) => { const i = el(tag || 'input', { ...attrs, value: form[name], oninput: (e) => { form[name] = e.target.value; } }); return el('label', null, label, i); };
    const tick = (label, name) => { const i = el('input', { type: 'checkbox', onchange: (e) => { form[name] = e.target.checked; } }); i.checked = form[name]; return el('label', { class: 'tick' }, i, label); };
    function maker() {
      const has = new Set(autos.filter((a) => a.platformPostId && a.isActive !== false).map((a) => a.platformPostId));
      const pick = el('select', { onchange: (e) => { const p = posts.find((x) => x.id === e.target.value); form.scope = p ? 'post' : 'any'; form.platformPostId = p ? p.id : ''; form.postTitle = p ? MR.clip(p.message || 'Post', 80) : ''; } },
        el('option', { value: '' }, 'Any post'), posts.filter((p) => !has.has(p.id)).map((p) => el('option', { value: p.id }, String(p.createdTime || '').slice(0, 10) + '  ' + MR.clip(p.message || 'No caption', 50))));
      pick.value = form.platformPostId;
      return el('form', { class: 'goalform wordform', onsubmit: create }, field('Word people comment', 'words', { type: 'text', placeholder: 'GUIDE', maxlength: 24, autocapitalize: 'characters', autocomplete: 'off' }),
        field('Link they get', 'linkUrl', { type: 'url', placeholder: 'https://' }), field('Button name', 'linkLabel', { type: 'text', maxlength: 20 }), el('label', null, 'Which post', pick),
        el('div', { class: 'wide' }, field('Message in the DM', 'dmMessage', { rows: 3, maxlength: 640 }, 'textarea')),
        tick('Ask them to follow first', 'gate'), tick('Reply under the comment', 'reply'),
        el('div', { class: 'wide' }, el('button', { class: 'dashbtn primary', type: 'submit', disabled: busy }, busy ? 'Creating…' : 'Create word'), ' ', el('button', { class: 'dashbtn', type: 'button', onclick: () => { open = false; draw(); } }, 'Cancel')));
    }
    function row(a) {
      const s = MR.statsOf(a), on = a.isActive !== false;
      const flip = el('button', { class: 'dashbtn', type: 'button', onclick: async () => {
        flip.disabled = true;
        try { await o.call('PATCH', '/comment-automations/' + encodeURIComponent(a.id), { isActive: !on }); a.isActive = !on; o.toast((a.keywords || [])[0] + (on ? ' is paused.' : ' is live again.')); } catch (e) { o.toast(e.message); }
        draw();
      } }, on ? 'Pause' : 'Switch on');
      return el('tr', null, el('td', null, (a.keywords && a.keywords.length ? a.keywords : ['(any comment)']).map((k) => el('span', { class: 'word' }, k))),
        el('td', null, a.platformPostId || a.postId ? MR.clip(a.postTitle || 'One post', 40) : 'Any post'), [s.comments, s.dms, s.clicks].map((v) => el('td', { class: 'n' }, n0(v))),
        el('td', null, el('span', { class: 'pill ' + (on ? 'live' : 'waiting') }, on ? 'live' : 'paused')), el('td', { class: 'n' }, flip));
    }
    function drawUnused() {
      if (!none) return;
      const u = unusedWords(autos, posts, Date.now());
      o.fill(none, 'chat', 'Words nobody used', NONE, null, !u.length ? el('div', { class: 'empty' }, 'Every live word has been used at least once. Nice.') :
        el('div', null, el('div', { class: 'scroll' }, el('table', null, el('tr', null, ['Word', 'Works on'].map((t) => el('th', null, t)), ['Comments', 'DMs', 'Clicks'].map((t) => el('th', { class: 'n' }, t)), el('th', null, 'Status'), el('th', null, '')), (allUnused ? u : u.slice(0, 5)).map(row))),
          u.length > 5 && el('button', { class: 'dashbtn morewords', type: 'button', onclick: () => { allUnused = !allUnused; drawUnused(); } }, allUnused ? 'Show fewer' : 'Show ' + (u.length - 5) + ' more')));
    }
    function draw() {
      drawUnused();
      const shown = all ? autos : autos.slice(0, 5);
      const list = !autos.length ? el('div', { class: 'empty' }, 'No words yet. Press New word to make the first one.') :
        el('div', null, el('div', { class: 'scroll' }, el('table', null, el('tr', null, ['Word', 'Works on'].map((t) => el('th', null, t)), ['Comments', 'DMs', 'Clicks'].map((t) => el('th', { class: 'n' }, t)), el('th', null, 'Status'), el('th', null, '')), shown.map(row))),
          autos.length > 5 && el('button', { class: 'dashbtn morewords', type: 'button', onclick: () => { all = !all; draw(); } }, all ? 'Show fewer' : 'Show ' + (autos.length - 5) + ' more'));
      o.fill(sec, 'chat', 'Comment words', SUB, !open && el('button', { class: 'dashbtn primary', type: 'button', onclick: () => { open = true; draw(); sec.querySelector('input').focus(); } }, 'New word'), el('div', null, open && maker(), list));
    }
    load().then(draw, (e) => { o.error = e; words(o); });
  }

  return { goalProgress, rhythm, unusedWords, numbers, words };
});
