/* The Auto reply page (#/auto-reply): one form, a phone that shows the chat, and the people it talked to.
 * The logic is in flow.js. The form lives in the Zernio workflow itself, so it follows the account to any device. */
(function () {
  'use strict';
  const F = window.MRFlow;
  const clone = (x) => JSON.parse(JSON.stringify(x));

  window.MRAutoReply = async function (ctx) {
    const { S, el, shell, toast, connect, loadAutomations, isCurrent } = ctx;
    const call = (m, p, b) => S.client.call(m, p, b);
    let flow = null, f = F.defaults(), changed = false, showErrors = false, scene = 'follower', runs = [], others = [], elsewhere = false;
    shell(el('p', { class: 'boot' }, 'Loading…'));

    if (!S.offline) {
      try {
        const mine = ((await call('GET', '/workflows?limit=100')).workflows || []).filter((w) => w.accountId === S.account._id);
        const hit = mine.find((w) => w.name === F.NAME);
        others = mine.filter((w) => w !== hit && w.status === 'active');
        if (hit) {
          const [full, ran] = await Promise.all([call('GET', '/workflows/' + hit.id), call('GET', `/workflows/${hit.id}/executions?limit=50`).catch(() => ({}))]);
          const g = full.workflow || full, form = F.fromGraph(g);
          flow = { id: hit.id, status: hit.status }; runs = F.people(ran.executions);
          if (form) f = form; else elsewhere = true;
        }
      } catch (e) {
        if (!isCurrent()) return;
        return shell(el('div', { class: 'empty' }, el('h2', null, 'Could not load Auto reply'), el('p', null, e.message), el('button', { class: 'btn', type: 'button', onclick: () => window.MRAutoReply(ctx) }, 'Try again')));
      }
      if (!isCurrent()) return;
    }

    // ---- fields that write straight into the form. `path` is the name check() uses for its message.
    const errs = {}, tops = el('div', { 'aria-live': 'polite' }), phone = el('div'), form = el('div'), head = el('div');
    let n = 0;
    const touch = () => { changed = true; refresh(); };
    function field(label, path, get, set, o) {
      o = o || {}; const id = 'ar' + ++n;
      const box = el(o.rows ? 'textarea' : 'input', { id, class: o.rows ? 'textarea' : 'input', rows: o.rows, type: o.type || (o.rows ? null : 'text'), min: o.min, max: o.max, placeholder: o.placeholder, value: String(get() == null ? '' : get()),
        oninput: () => { set(o.type === 'number' ? Number(box.value) : box.value); touch(); } });
      const err = el('div', { class: 'err', id: id + '-e', hidden: true }); (errs[path] = errs[path] || []).push([box, err]);
      const pool = o.pool && F.CHOICES[o.pool];
      return el('div', { class: 'field' }, el('div', { class: 'ar-label' }, el('label', { for: id }, label),
        pool && el('button', { class: 'btn quiet small', type: 'button', onclick: () => { box.value = pool[(pool.indexOf(box.value) + 1) % pool.length]; set(box.value); touch(); } }, 'Try another wording')),
        box, o.hint && el('p', { class: 'hint' }, o.hint), err);
    }
    const tick = (label, small, get, set, body) => {
      const inner = el('div', { hidden: !get() }, body);
      return [el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: get(), onchange: (e) => { set(e.target.checked); inner.hidden = !e.target.checked; touch(); } }), el('span', null, label, small && el('small', null, small))), inner];
    };
    const part = (title, ...kids) => el('fieldset', { class: 'panel section' }, el('legend', null, el('h3', null, title)), ...kids);

    function drawForm() {
      for (const k of Object.keys(errs)) delete errs[k];
      form.replaceChildren(
        part('Start from your kind of business', el('p', { class: 'hint' }, 'This fills in the choices below. Change any of them afterwards.'),
          el('div', { class: 'ar-presets' }, Object.entries(F.PRESETS).map(([, p]) => el('button', { class: 'btn', type: 'button', onclick: () => { f.options = clone(p.options); touch(); drawForm(); } }, p.name)))),
        part('Thank new followers', tick('Thank people for following', 'Instagram does not tell apps the moment someone follows. So a follower gets this the first time they message you, once.', () => f.follow, (v) => { f.follow = v; },
          [field('Thank you message', 'welcome', () => f.welcome, (v) => { f.welcome = v; }, { rows: 3, pool: 'welcome' }), field('Button they tap', 'welcomeTap', () => f.welcomeTap, (v) => { f.welcomeTap = v; })])),
        part('Find out what they want',
          field('Hello', 'hello', () => f.hello, (v) => { f.hello = v; }, { rows: 2, pool: 'hello' }),
          field('Question', 'question', () => f.question, (v) => { f.question = v; }, { rows: 2, pool: 'question', hint: `Your choices go under it as buttons, with “${F.TALK}” and “${F.LOOK}” added for you.` }),
          el('div', { class: 'ar-choices' }, f.options.map((o, i) => el('details', { class: 'ar-choice', open: i === 0 }, el('summary', null, o.label || 'New choice'),
            field('Button', `option${i}.label`, () => o.label, (v) => { o.label = v; }, { hint: 'Up to 20 characters.' }),
            field('Also answer when they type', `option${i}.words`, () => o.words, (v) => { o.words = v; }, { hint: 'Words with commas between them.' }),
            field('Your answer', `option${i}.reply`, () => o.reply, (v) => { o.reply = v; }, { rows: 3 }),
            field('Link to send (optional)', `option${i}.link`, () => o.link, (v) => { o.link = v; }, { type: 'url', placeholder: 'https://' }),
            f.options.length > 1 && el('button', { class: 'btn quiet small danger', type: 'button', onclick: () => { f.options.splice(i, 1); touch(); drawForm(); } }, 'Remove this choice')))),
          f.options.length < F.LIMITS.options && el('button', { class: 'btn small', type: 'button', onclick: () => { f.options.push({ label: '', words: '', reply: '', link: '' }); touch(); drawForm(); const d = form.querySelectorAll('.ar-choice'); d[d.length - 1].open = true; d[d.length - 1].querySelector('input').focus(); } }, 'Add a choice'),
          field('If they are just looking', 'look', () => f.look, (v) => { f.look = v; }, { rows: 2, pool: 'look' })),
        part('Get their details', el('p', { class: 'hint' }, 'Asked one at a time, after your answer. If they stop half way, you still get what they told you.'),
          tick('What they need', null, () => f.asks.need.on, (v) => { f.asks.need.on = v; }, field('Question', 'ask.need', () => f.asks.need.text, (v) => { f.asks.need.text = v; }, { rows: 2, pool: 'need' })),
          tick('When they need it', null, () => f.asks.when.on, (v) => { f.asks.when.on = v; }, [field('Question', 'ask.when', () => f.asks.when.text, (v) => { f.asks.when.text = v; }, { rows: 2, pool: 'when' }), field('Buttons, one on each line', 'ask.whenTaps', () => f.asks.when.taps, (v) => { f.asks.when.taps = v; }, { rows: 3 })]),
          tick('How to reach them', null, () => f.asks.contact.on, (v) => { f.asks.contact.on = v; }, field('Question', 'ask.contact', () => f.asks.contact.text, (v) => { f.asks.contact.text = v; }, { rows: 2, pool: 'contact' })),
          field('Thank you, then the chat is yours', 'thanks', () => f.thanks, (v) => { f.thanks = v; }, { rows: 2, pool: 'thanks' })),
        part('If they go quiet', el('p', { class: 'hint' }, 'Each reminder repeats the question they left. Instagram blocks automatic messages 24 hours after their last one, so everything happens inside that day.'),
          tick('Send a reminder', null, () => f.nudge.on, (v) => { f.nudge.on = v; }, [field('Reminder', 'nudge.text', () => f.nudge.text, (v) => { f.nudge.text = v; }, { rows: 2, pool: 'nudge' }), field('Hours after their last message', 'nudge.hours', () => f.nudge.hours, (v) => { f.nudge.hours = v; }, { type: 'number', min: 1, max: 22 })]),
          tick('Check in once more', null, () => f.last.on, (v) => { f.last.on = v; }, [field('Last check', 'last.text', () => f.last.text, (v) => { f.last.text = v; }, { rows: 2, pool: 'last' }), field('Hours after their last message', 'last.hours', () => f.last.hours, (v) => { f.last.hours = v; }, { type: 'number', min: 1, max: 22 })]),
          field('Days before the same person can start it again', 'cooldownDays', () => f.cooldownDays, (v) => { f.cooldownDays = v; }, { type: 'number', min: 1, max: 30 })));
      refresh();
    }

    function refresh() {
      const bad = F.check(f);
      for (const [path, list] of Object.entries(errs)) for (const [box, err] of list) {
        const show = showErrors && !!bad[path]; err.hidden = !show; err.textContent = show ? bad[path] : '';
        box.setAttribute('aria-invalid', String(show)); if (show) box.setAttribute('aria-describedby', err.id); else box.removeAttribute('aria-describedby');
      }
      form.querySelectorAll('.ar-choice > summary').forEach((s, i) => { s.textContent = f.options[i].label || 'New choice'; });
      const scenes = [['follower', 'New follower'], ['other', 'Anyone else'], ['quiet', 'Goes quiet']].filter(([id]) => f.follow || id !== 'follower');
      if (!scenes.some(([id]) => id === scene)) scene = 'other';
      const handle = S.account.username || 'yourname';
      phone.replaceChildren(el('div', { class: 'tabs ar-tabs', role: 'group', 'aria-label': 'Who is writing' }, scenes.map(([id, name]) => el('button', { class: 'tab', type: 'button', 'aria-selected': String(id === scene), 'aria-pressed': String(id === scene), onclick: () => { scene = id; refresh(); } }, name))),
        el('div', { class: 'phone', role: 'img', 'aria-label': 'Preview of the chat' }, el('div', { class: 'phone-bar' }, el('span', { class: 'avatar' }, handle[0]), handle),
          el('div', { class: 'phone-body ar-chat' }, F.preview(f, scene).map((m) => m.from === 'note' ? el('div', { class: 'rule' }, m.text)
            : [el('div', { class: 'bubble' + (m.from === 'them' ? ' in' : '') }, m.text), (m.link || (m.taps || []).length > 0) && el('div', { class: 'ar-taps' }, m.link ? el('span', null, m.link) : m.taps.map((t) => el('span', null, t)))]))));
      drawHead();
    }

    function drawHead() {
      const live = !!flow && flow.status === 'active';
      head.replaceChildren(...[
        el('div', { class: 'ar-head' }, el('div', null, el('h2', null, 'Auto reply'), el('p', { class: 'hint' }, 'Answers your Instagram DMs, finds out what people want, reminds them, then hands the chat to you. It only says what you write here.')),
          el('div', { class: 'ar-do' }, el('span', { class: 'pill ' + (live ? 'live' : 'paused') }, live ? 'On' : flow ? 'Off' : 'Not set up'),
            flow && el('button', { class: 'btn', type: 'button', onclick: (e) => power(e.target, !live) }, live ? 'Switch off' : 'Switch on'),
            el('button', { class: 'btn primary', type: 'button', disabled: !changed && !!flow, onclick: (e) => save(e.target) }, flow ? (changed ? 'Save changes' : 'Saved') : 'Save'))),
        elsewhere && el('div', { class: 'notice' }, 'This auto reply was changed inside Zernio, so this page cannot show those changes. Saving here replaces it.'),
        others.length > 0 && el('div', { class: 'notice' }, `Zernio also runs “${others[0].name}” on this account. Only one can answer a message, and the older one goes first. Switch one of them off in Zernio.`)].filter(Boolean));
    }

    async function save(btn) {
      if (S.offline) return connect();
      showErrors = true; refresh(); tops.replaceChildren();
      if (Object.keys(F.check(f)).length) {
        tops.replaceChildren(el('div', { class: 'notice error' }, 'Some messages need a change before this can be saved. They are marked below.'));
        const first = form.querySelector('[aria-invalid="true"]');
        if (first) { for (let p = first.parentElement; p; p = p.parentElement) if (p.tagName === 'DETAILS') p.open = true; first.focus(); }
        return;
      }
      btn.disabled = true; btn.textContent = 'Saving…';
      const sent = JSON.stringify(f); let off = false;
      try {
        const words = (await loadAutomations(true)).filter((a) => a.isActive !== false).flatMap((a) => a.keywords || []);
        const g = F.graph(f, words);
        if (!flow) {
          const w = (await call('POST', '/workflows', { profileId: S.account.profileId, accountId: S.account._id, platform: 'instagram', name: F.NAME, description: 'Made with ManyReply. Change it on the Auto reply page.', ...g })).workflow;
          flow = { id: w.id, status: w.status || 'draft' };
        } else {
          const was = flow.status === 'active'; // Zernio only edits a paused one, and a refused edit must not leave it off
          if (was) { await call('POST', `/workflows/${flow.id}/pause`); off = true; }
          try { await call('PATCH', '/workflows/' + flow.id, g); }
          finally { if (was) { await call('POST', `/workflows/${flow.id}/activate`); off = false; } }
        }
        changed = JSON.stringify(f) !== sent; showErrors = false; elsewhere = false; toast(flow.status === 'active' ? 'Saved. New chats use it now.' : 'Saved. Switch it on when you are ready.');
      } catch (e) {
        if (off) flow.status = 'paused';
        tops.replaceChildren(el('div', { class: 'notice error' }, (off ? 'Auto reply is now off, because Zernio did not switch it back on. ' : '') + e.message));
      }
      refresh();
    }
    async function power(btn, on) {
      if (on && changed) { toast('Save your changes first.'); return; }
      btn.disabled = true;
      try { await call('POST', `/workflows/${flow.id}/${on ? 'activate' : 'pause'}`); flow.status = on ? 'active' : 'paused'; toast(on ? 'Auto reply is on.' : 'Auto reply is off. Chats already started will finish.'); }
      catch (e) { tops.replaceChildren(el('div', { class: 'notice error' }, e.message)); }
      drawHead();
    }
    async function breakers(btn) {
      if (S.offline) return connect();
      if (F.check(f).options || f.options.some((o) => !o.label.trim())) { toast('Name every choice first.'); return; }
      btn.disabled = true;
      try { await call('PUT', `/accounts/${encodeURIComponent(S.account._id)}/instagram-ice-breakers`, F.iceBreakers(f)); toast('Done. New chats show your choices.'); }
      catch (e) { toast(e.message); }
      btn.disabled = false;
    }

    const when = (t) => { const d = new Date(t); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
    const told = runs.filter((r) => r.interest || r.need || r.contact);
    const people = el('section', { class: 'panel section' }, el('h3', null, 'People it talked to'),
      !told.length ? el('p', { class: 'hint' }, 'Nobody yet. When someone answers, what they told you shows here.')
        : el('div', { class: 'scroll' }, el('table', { class: 'ar-people' }, el('thead', null, el('tr', null, ['Who', 'Asked about', 'Need', 'When', 'Contact', ''].map((t) => el('th', null, t)))),
          el('tbody', null, told.map((r) => el('tr', null, el('td', null, r.who, el('small', null, when(r.at))), el('td', null, r.interest), el('td', null, r.need), el('td', null, r.when), el('td', null, r.contact), el('td', null, r.state)))))));

    shell(el('div', null, head, tops, flow && people,
      el('div', { class: 'editor' }, el('div', { class: 'editor-main' }, form,
        el('section', { class: 'panel section' }, el('h3', null, 'Get more people to write'), el('p', { class: 'hint' }, 'Instagram can show your first four choices as ready-made questions when someone opens a chat with you. This replaces any questions you have there now.'),
          el('button', { class: 'btn', type: 'button', onclick: (e) => breakers(e.target) }, 'Show my choices in new chats')),
        el('p', { class: 'hint', style: 'margin-top:1rem' }, 'ManyReply is free. Zernio runs the messages: 2,000 automation runs a month are free, then Zernio charges you for more.')),
        el('aside', { class: 'editor-side' }, phone))));
    drawForm();
  };
})();
