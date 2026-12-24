/* Auto reply: the logic, with no page in it. It turns one form into a Zernio workflow: welcome, ask what they want, answer,
 * capture the details, remind them while Instagram still allows it, then hand the chat to a person. No AI.
 * Runs in the browser (window.MRFlow) and in Node (tests/flow.test.mjs).
 * The form is never stored anywhere else: fromGraph() reads it back out of the workflow on Zernio.
 * Rules: https://docs.zernio.com/workflows/create-workflow */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MRFlow = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NAME = 'ManyReply auto reply';
  // Instagram only lets an automatic message out within 24 hours of the person's last message. 23 leaves room.
  const LIMITS = { text: 640, tap: 20, options: 6, lastHour: 22, window: 23 };
  const TALK = '💬 Talk to a person', LOOK = '👀 Just looking';
  const ICE = 'flow:'; // marks a tapped ice breaker, so it is not mistaken for a comment-word button
  const QUESTIONS = ['need', 'when', 'contact'];
  const SAVED = { need: 'need', when: 'when', contact: 'reach' }; // `contact` is already Zernio's own name for the person

  // Wordings to pick from. The first of each is what a new flow starts with.
  const CHOICES = {
    welcome: ['Hey there! Thanks for following 🤗 Would it be okay if I asked you a quick question? ✨', 'Thanks so much for the follow! 💛 Can I ask what brought you here?', 'Welcome, and thank you for following! 👋 Got ten seconds for a quick question?'],
    hello: ['Hey 👋 thanks for the message!', 'Hi there, great to hear from you 😊', 'Hello, and thanks for reaching out!'],
    question: ['What can I help you with today? Tap one, or just type it 👇', 'What are you looking for? Pick one, or tell me in your own words 👇', 'How can we help? Choose below, or write us a line 👇'],
    need: ['Tell me a little about what you need. A line or two is plenty.', 'What are you hoping to get done? The more you tell me, the better we can help.', 'What would you like to know?'],
    when: ['When do you need it?', 'How soon are you looking to start?', 'Is this for now, or are you planning ahead?'],
    contact: ['Last one: what is your name, and the best email or phone number for you?', 'Who am I speaking with, and how should we reach you?', 'What name and email should I put on this?'],
    thanks: ['Got it, thank you! 🙌 A real person will read this and reply to you right here.', 'Perfect, that is all I need. We will get back to you here soon.', 'Thank you! I have passed this on and someone will message you shortly.'],
    look: ['No problem at all 👀 Have a look around, and message me any time.', 'Take your time! I am here if a question comes up.'],
    nudge: ['Still here if you want it 🙂', 'No rush, just checking you saw this 👇', 'Hey, did you get a chance to look at this?'],
    last: ['Hey 👋 I do not want to leave you hanging. Can I still help with this?', 'Last little check from me today: is there anything I can help you with?', 'Just checking in before the day is over. Want me to pass you to a person?'],
  };

  // A starting point for each kind of business: only the choices differ.
  const PRESETS = {
    shop: { name: 'I sell products', options: [
      { label: '🛍 See products', words: 'product, buy, shop, order, price', reply: 'Lovely! Everything we have is here 👇', link: '' },
      { label: '📦 My order', words: 'delivery, shipping, tracking, where is', reply: 'Happy to check on that for you.', link: '' },
      { label: '🎁 Gift ideas', words: 'gift, present, birthday', reply: 'We love helping with gifts 🎁', link: '' }] },
    service: { name: 'I offer a service', options: [
      { label: '💰 Get a price', words: 'price, cost, quote, how much', reply: 'Of course. A few quick questions and we can give you a proper price.', link: '' },
      { label: '🛠 What you do', words: 'service, offer, do you, help', reply: 'Here is what we do 👇', link: '' },
      { label: '📅 Book a call', words: 'book, call, appointment, meet', reply: 'Great, let us find a time 📅', link: '' }] },
    bookings: { name: 'I take bookings', options: [
      { label: '📅 Book a time', words: 'book, appointment, reserve, table, available', reply: 'Lovely, let us get you booked in 📅', link: '' },
      { label: '💰 Prices', words: 'price, cost, how much, menu', reply: 'Here are our prices 👇', link: '' },
      { label: '🕒 Hours and place', words: 'hours, open, address, where, location', reply: 'Here is when and where to find us 👇', link: '' }] },
    creator: { name: 'I make content', options: [
      { label: '🔗 Your links', words: 'link, guide, free, download', reply: 'Here you go 👇', link: '' },
      { label: '🤝 Work together', words: 'collab, brand, sponsor, work, partner', reply: 'I would love to hear about it 🤝', link: '' },
      { label: '❓ Ask something', words: 'question, ask, how', reply: 'Ask away!', link: '' }] },
  };

  function defaults(preset) {
    const pick = (k) => CHOICES[k][0];
    return {
      follow: true, welcome: pick('welcome'), welcomeTap: 'Sure, go ahead ⭐',
      hello: pick('hello'), question: pick('question'),
      options: (PRESETS[preset] || PRESETS.service).options.map((o) => ({ ...o })),
      look: pick('look'),
      asks: { need: { on: true, text: pick('need') }, when: { on: true, text: pick('when'), taps: 'As soon as I can\nThis month\nJust planning' }, contact: { on: true, text: pick('contact') } },
      thanks: pick('thanks'),
      nudge: { on: true, hours: 3, text: pick('nudge') }, last: { on: true, hours: 20, text: pick('last') },
      cooldownDays: 3,
    };
  }

  const clean = (s) => String(s == null ? '' : s).trim();
  const list = (s, by) => clean(s).split(by).map(clean).filter(Boolean);
  const isHttps = (u) => { try { return new URL(u).protocol === 'https:'; } catch (e) { return false; } };
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** "🛍 See products" -> "See products": a word never has to include the picture. */
  const plain = (label) => clean(label).replace(/^[^\p{L}\p{N}]+/u, '') || clean(label);
  const slug = (label) => plain(label).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'other';
  const wordsOf = (o) => [plain(o.label), ...list(o.words, ',')];
  /** Whole words, so "buy" does not fire on "buyer beware" and "do" not on "dog". */
  const anyOf = (words) => '(^|[^a-z0-9])(' + words.map(esc).join('|') + ')($|[^a-z0-9])';
  const TALK_WORDS = ['talk', 'person', 'human', 'someone', 'speak', 'agent', 'call me'];
  const LOOK_WORDS = ['just looking', 'browsing', 'nothing', 'no thanks', 'not now'];

  /** { field: message } for everything Zernio or Instagram would refuse. Empty when the form is fine. */
  function check(f) {
    const e = {};
    const text = (key, v, max) => { const n = clean(v).length; if (!n) e[key] = 'Write this message.'; else if (n > (max || LIMITS.text)) e[key] = `That is ${n} characters. The most is ${max || LIMITS.text}.`; };
    const tap = (key, v) => { const n = clean(v).length; if (!n) e[key] = 'Give this button a name.'; else if (n > LIMITS.tap) e[key] = `That is ${n} characters. Instagram allows ${LIMITS.tap} on a button.`; };
    // A reminder is sent above the message it repeats, so the two together must fit.
    const extra = Math.max(f.nudge.on ? clean(f.nudge.text).length + 2 : 0, f.last.on ? clean(f.last.text).length + 2 : 0);
    const room = LIMITS.text - extra;
    if (f.follow) { text('welcome', f.welcome, room); tap('welcomeTap', f.welcomeTap); }
    text('hello', f.hello); text('question', f.question, room);
    if (!e.hello && !e.question && clean(f.hello).length + clean(f.question).length + 2 > LIMITS.text) e.hello = 'The hello and the question go out together. Shorten one of them.';
    if (!f.options.length) e.options = 'Add at least one choice.';
    if (f.options.length > LIMITS.options) e.options = `The most is ${LIMITS.options} choices.`;
    const seen = new Set();
    f.options.forEach((o, i) => {
      tap(`option${i}.label`, o.label); text(`option${i}.reply`, o.reply);
      if (clean(o.link) && !isHttps(clean(o.link))) e[`option${i}.link`] = 'Use a full link that starts with https://';
      const k = slug(o.label); if (clean(o.label) && seen.has(k)) e[`option${i}.label`] = 'Two choices have the same name.'; seen.add(k);
    });
    text('look', f.look); text('thanks', f.thanks);
    QUESTIONS.forEach((q) => { if (f.asks[q].on) text('ask.' + q, f.asks[q].text, room); });
    if (f.asks.when.on) { const t = list(f.asks.when.taps, '\n'); if (t.length > 6) e['ask.whenTaps'] = 'The most is 6 answers.'; else if (t.some((x) => x.length > LIMITS.tap)) e['ask.whenTaps'] = `Each answer can be ${LIMITS.tap} characters.`; }
    const hour = (v) => Number.isFinite(Number(v)) && Number(v) >= 1 && Number(v) <= LIMITS.lastHour;
    if (f.nudge.on) { if (!hour(f.nudge.hours)) e['nudge.hours'] = `Choose 1 to ${LIMITS.lastHour} hours.`; text('nudge.text', f.nudge.text, 300); }
    if (f.last.on) {
      if (!hour(f.last.hours)) e['last.hours'] = `Choose 1 to ${LIMITS.lastHour} hours. Instagram blocks automatic messages after 24.`;
      else if (f.nudge.on && Number(f.last.hours) <= Number(f.nudge.hours)) e['last.hours'] = 'The last check has to come after the reminder.';
      text('last.text', f.last.text, 300);
    }
    if (!(Number(f.cooldownDays) >= 1 && Number(f.cooldownDays) <= 30)) e.cooldownDays = 'Choose 1 to 30 days.';
    return e;
  }

  /** The Zernio graph for a form that passed check(). `keywords`: the comment words, which must keep getting their link instead. */
  function graph(f, keywords) {
    const nodes = [], edges = [];
    const node = (id, type, config) => { nodes.push({ id, type, config: config || {} }); return id; };
    const edge = (source, target, sourceHandle) => edges.push({ id: 'e' + edges.length, source, target, ...(sourceHandle ? { sourceHandle } : {}) });
    const rule = (id, variable, operator, value) => ({ id, variable, operator, ...(value === undefined ? {} : { value }) });
    const say = (id, text, taps) => node(id, 'send_message', { messageType: 'text', text: clean(text), ...(taps && taps.length ? { quickReplies: taps.map((t) => ({ title: t, payload: t })) } : {}) });
    const nudgeH = Number(f.nudge.hours), lastH = Number(f.last.hours);

    /** Waits for the answer to a message already sent. Silence gets the reminder, then the last check, then `quiet`. */
    function answer(id, saveAs, text, taps, onReply, quiet) {
      const steps = [...(f.nudge.on ? [['nudge', nudgeH, f.nudge.text]] : []), ...(f.last.on ? [['last', lastH, f.last.text]] : [])];
      let at = 0, wait = id + '_wait';
      const waitFor = (name, until) => { node(name, 'wait_for_reply', { saveAs, timeoutMinutes: Math.round((until - at) * 60) }); edge(name, onReply, 'reply'); at = until; };
      waitFor(wait, steps.length ? steps[0][1] : LIMITS.window);
      steps.forEach(([name, , words], i) => {
        const send = say(`${id}_${name}`, clean(words) + '\n\n' + clean(text), taps);
        edge(wait, send, 'timeout');
        wait = `${id}_${name}_wait`;
        waitFor(wait, steps[i + 1] ? steps[i + 1][1] : LIMITS.window);
        edge(send, wait);
      });
      edge(wait, quiet, 'timeout');
      return id + '_wait';
    }

    node('start', 'trigger', { triggerType: 'inbound_message', keywords: [], matchType: 'any', onlyFirstMessage: false, cooldownHours: Number(f.cooldownDays) * 24 });
    // Left alone: button taps, shared posts, live comment words, and any other single word (most likely a comment word added later).
    const talkable = ['hi', 'hey', 'hello', 'yo', 'hola', 'info', 'help', 'price', 'prices', 'cost', 'quote', 'booking', 'hours', 'menu', 'question', ...f.options.flatMap(wordsOf)]
      .filter((w) => !/\s/.test(w)).map((w) => esc(w.toLowerCase()));
    const mine = (keywords || []).map(clean).filter(Boolean);
    node('mine', 'condition', { default: 'default', rules: [
      rule('ours', 'postback.payload', 'starts_with', ICE), rule('tap', 'postback.payload', 'exists'), rule('share', 'lastMessage', 'not_exists'),
      ...(mine.length ? [rule('keyword', 'lastMessage', 'matches', '^\\s*(' + mine.map(esc).join('|') + ')\\s*[.!]*\\s*$')] : []),
      rule('word', 'lastMessage', 'matches', '^\\s*(?!(' + [...new Set(talkable)].join('|') + ')[?!.]*\\s*$)\\S+\\s*$')] });
    node('end', 'end');
    edge('start', 'mine'); ['tap', 'share', ...(mine.length ? ['keyword'] : []), 'word'].forEach((h) => edge('mine', 'end', h));

    const taps = [...f.options.map((o) => clean(o.label)), TALK, LOOK];
    // The first message is already one of the choices (an ice breaker tap arrives as plain text): answer it, skip the menu.
    node('first', 'condition', { default: 'default', rules: f.options.map((o, i) => rule('o' + i, 'lastMessage', 'matches', '^\\s*(' + [...new Set([clean(o.label), plain(o.label)])].map(esc).join('|') + ')\\s*[?!.]*\\s*$')) });
    edge('mine', 'first', 'ours'); edge('mine', 'first', 'default');

    // Instagram never says when someone follows, so the thank you goes to a follower the first time they write in, once.
    say('hello', clean(f.hello) + '\n\n' + clean(f.question), taps);
    if (f.follow) {
      node('who', 'condition', { default: 'default', rules: [rule('seen', 'contact.tags', 'has_tag', 'welcomed'), rule('follower', 'contact.isFollower', 'is_true')] });
      edge('first', 'who', 'default'); edge('who', 'hello', 'seen'); edge('who', 'hello', 'default');
      say('welcome', f.welcome, [clean(f.welcomeTap)]); edge('who', 'welcome', 'follower');
      node('welcomed', 'add_tag', { tag: 'welcomed' }); edge('welcome', 'welcomed');
      say('question', f.question, taps);
      edge('welcomed', answer('welcome', 'ok', f.welcome, [clean(f.welcomeTap)], 'question', 'end'));
    } else edge('first', 'hello', 'default');
    const menuWait = answer('menu', 'pick', f.question, taps, 'route', 'end');
    edge('hello', menuWait); if (f.follow) edge('question', menuWait);

    node('route', 'condition', { default: 'default', rules: [
      ...f.options.map((o, i) => rule('t' + i, 'pick', 'equals', clean(o.label))), rule('talk0', 'pick', 'equals', TALK), rule('look0', 'pick', 'equals', LOOK),
      rule('look', 'pick', 'matches', anyOf(LOOK_WORDS)), ...f.options.map((o, i) => rule('o' + i, 'pick', 'matches', anyOf(wordsOf(o)))), rule('talk', 'pick', 'matches', anyOf(TALK_WORDS))] });

    // The questions, then the thank you and the handoff.
    const asked = QUESTIONS.filter((q) => f.asks[q].on);
    const enter = (i) => (i < asked.length ? 'ask_' + asked[i] : 'thanks');
    asked.forEach((q, i) => {
      const a = f.asks[q], t = q === 'when' ? list(a.taps, '\n') : [];
      say('ask_' + q, a.text, t);
      edge('ask_' + q, answer('ask_' + q, SAVED[q], a.text, t, 'save_' + q, 'quiet'));
      node('save_' + q, 'set_field', { field: SAVED[q], value: `{{${SAVED[q]}}}` });
      edge('save_' + q, enter(i + 1));
    });
    if (asked.length) node('quiet', 'add_tag', { tag: 'went-quiet' }); // they started and stopped: a person can still write for 7 days
    say('thanks', f.thanks); node('lead', 'add_tag', { tag: 'lead' });
    node('person', 'handoff', { note: 'Asked about: {{interest}}. Need: {{need}}. When: {{when}}. Contact: {{reach}}' });
    edge('thanks', 'lead'); edge('lead', 'person'); if (asked.length) edge('quiet', 'person');

    f.options.forEach((o, i) => {
      const link = clean(o.link);
      node('want' + i, 'set_variable', { assignments: [{ name: 'interest', value: plain(o.label) }] });
      node('tag' + i, 'add_tag', { tag: 'interest:' + slug(o.label) });
      node('reply' + i, 'send_message', { messageType: 'text', text: clean(o.reply), ...(link ? { buttons: [{ type: 'url', title: 'Open the link', url: link }] } : {}) });
      ['first', 'route'].forEach((from) => edge(from, 'want' + i, 'o' + i)); edge('route', 'want' + i, 't' + i);
      edge('want' + i, 'tag' + i); edge('tag' + i, 'reply' + i); edge('reply' + i, enter(0));
    });
    node('talk', 'set_variable', { assignments: [{ name: 'interest', value: 'Talk to a person' }] });
    edge('route', 'talk', 'talk'); edge('route', 'talk', 'talk0'); edge('talk', enter(0));
    // They typed something of their own: that is the need, so it is kept and never asked for again.
    node('typed', 'set_variable', { assignments: [{ name: 'interest', value: 'Their own words' }, { name: 'need', value: '{{pick}}' }] });
    edge('route', 'typed', 'default');
    node('typed_save', 'set_field', { field: 'need', value: '{{pick}}' }); edge('typed', 'typed_save'); edge('typed_save', enter(asked[0] === 'need' ? 1 : 0));
    say('look', f.look); edge('route', 'look', 'look'); edge('route', 'look', 'look0');
    if (f.last.on) { // one more hello later the same day; whatever they write back goes to a person
      node('look_wait', 'wait_for_reply', { saveAs: 'need', timeoutMinutes: lastH * 60 }); edge('look', 'look_wait'); edge('look_wait', 'lead', 'reply');
      say('back', f.last.text); edge('look_wait', 'back', 'timeout');
      node('back_wait', 'wait_for_reply', { saveAs: 'need', timeoutMinutes: (LIMITS.window - lastH) * 60 }); edge('back', 'back_wait');
      edge('back_wait', 'lead', 'reply'); edge('back_wait', 'end', 'timeout');
    } else edge('look', 'end');
    return { nodes, edges };
  }

  /** The form behind a workflow this file made, or null when it was made or changed elsewhere. */
  function fromGraph(g) {
    try {
      const by = Object.fromEntries((g.nodes || []).map((n) => [n.id, n.config || {}])), f = defaults();
      const hours = (id) => by[id].timeoutMinutes / 60;
      const steps = (id, text) => { // what a reminder adds above the message it repeats
        const add = (k) => by[`${id}_${k}`] && by[`${id}_${k}`].text.slice(0, -(text.length + 2));
        return { nudge: add('nudge'), last: add('last') };
      };
      f.follow = !!by.who;
      if (by.welcome) { f.welcome = by.welcome.text; f.welcomeTap = by.welcome.quickReplies[0].title; }
      f.question = by.question ? by.question.text : null;
      const cut = by.hello.text.lastIndexOf('\n\n');
      if (f.question == null) f.question = by.hello.text.slice(cut + 2);
      f.hello = by.hello.text.slice(0, -(f.question.length + 2));
      const s = steps('menu', f.question);
      f.nudge.on = s.nudge !== undefined; f.last.on = s.last !== undefined;
      if (f.nudge.on) { f.nudge.text = s.nudge; f.nudge.hours = hours('menu_wait'); }
      if (f.last.on) { f.last.text = s.last; f.last.hours = f.nudge.on ? f.nudge.hours + hours('menu_nudge_wait') : hours('menu_wait'); }
      f.options = [];
      const labels = by.hello.quickReplies.map((q) => q.title);
      const rules = by.route.rules;
      for (let i = 0; by['reply' + i]; i++) {
        const m = rules.find((r) => r.id === 'o' + i).value.match(/^\(\^\|\[\^a-z0-9\]\)\((.*)\)\(\$\|\[\^a-z0-9\]\)$/)[1];
        const r = by['reply' + i];
        f.options.push({ label: labels[i], words: m.split(/(?<!\\)\|/).slice(1).map((w) => w.replace(/\\(.)/g, '$1')).join(', '), reply: r.text, link: r.buttons ? r.buttons[0].url : '' });
      }
      QUESTIONS.forEach((q) => { const a = by['ask_' + q]; f.asks[q].on = !!a; if (a) { f.asks[q].text = a.text; if (q === 'when') f.asks[q].taps = (a.quickReplies || []).map((x) => x.title).join('\n'); } });
      f.look = by.look.text; f.thanks = by.thanks.text; f.cooldownDays = by.start.cooldownHours / 24;
      return Object.keys(check(f)).length ? null : f;
    } catch (e) { return null; }
  }

  /** The chat as one person would see it, for the phone preview: [{ from: 'us' | 'them' | 'note', text, taps, link }]. */
  function preview(f, scene) {
    const o = f.options[0] || { label: '', reply: '' }, taps = [...f.options.map((x) => x.label), TALK, LOOK], out = [];
    const us = (text, t, link) => out.push({ from: 'us', text, taps: t || [], link: link || '' }), them = (text) => out.push({ from: 'them', text }), note = (text) => out.push({ from: 'note', text });
    them('Hi!');
    if (scene === 'follower' && f.follow) { us(f.welcome, [f.welcomeTap]); them(f.welcomeTap); us(f.question, taps); } else us(clean(f.hello) + '\n\n' + clean(f.question), taps);
    if (scene === 'quiet') {
      if (f.nudge.on) { note(`${f.nudge.hours} hours, no answer`); us(clean(f.nudge.text) + '\n\n' + clean(f.question), taps); }
      if (f.last.on) { note(`${f.last.hours} hours, still no answer`); us(clean(f.last.text) + '\n\n' + clean(f.question), taps); }
      note(f.nudge.on || f.last.on ? 'Then it stops, and starts fresh if they write again' : 'No reminders are switched on');
      return out;
    }
    them(o.label); us(o.reply, [], o.link ? 'Open the link' : '');
    const said = { need: 'Something for next month, and I am not sure where to start', when: list(f.asks.when.taps, '\n')[0] || 'Soon', contact: 'Alex, alex@example.com' };
    QUESTIONS.filter((q) => f.asks[q].on).forEach((q) => { us(f.asks[q].text, q === 'when' ? list(f.asks.when.taps, '\n') : []); them(said[q]); });
    us(f.thanks); note('Handed to you, with their answers');
    return out;
  }

  /** The people a flow talked to, from Zernio's list of runs. */
  function people(runs) {
    const v = (x) => (typeof x === 'string' ? x.trim() : '');
    return (runs || []).map((r) => {
      const a = r.variables || {}, c = a.contact || {};
      return { id: r.id, who: v(a['contact.name']) || v(c.name) || v(a['contact.handle']) || v(c.handle) || 'Someone on Instagram', at: r.createdAt,
        interest: v(a.interest), need: v(a.need), when: v(a.when), contact: v(a.reach),
        state: r.status === 'exited' ? 'Yours now' : r.status === 'waiting' || r.status === 'running' ? 'Chatting' : r.status === 'failed' ? 'Stopped' : 'Ended' };
    });
  }

  /** Up to four questions Instagram shows someone who opens a chat for the first time. */
  const iceBreakers = (f) => ({ ice_breakers: f.options.slice(0, 4).map((o) => ({ question: clean(o.label).slice(0, 80), payload: ICE + slug(o.label) })) });

  return { NAME, LIMITS, CHOICES, PRESETS, QUESTIONS, TALK, LOOK, defaults, check, graph, fromGraph, preview, people, iceBreakers };
});
