/* The comment word maker: which post, the word, the message, followers only, the public reply, and a phone that shows what people get.
 * The same file on every ManyReply dashboard: change one, copy to all. Needs lib.js (window.MR).
 * open(o): el, toast, account, client {create, update}, automations [], existing (a word to edit, or null), posts() -> Promise of the list,
 * postsError(), show(node), close(changed), made(), and taken() -> Set of words that cannot be used again (optional). */
(function () {
  'use strict';
  const MR = window.MR;
  let el = null, uidn = 0;
  const uid = (p) => `${p}-${++uidn}`;
  const safeImg = (u) => (/^(https:\/\/|data:image\/svg\+xml)/i.test(u || '') ? u : '');
  const when = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** What people receive. `view` is 'follower' or 'new' (not following yet). */
  function phoneNode(m, view) {
    const initial = (s) => (s || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 1) || '?';
    const dmBlock = (text, buttons) => [
      el('div', { class: 'bubble' }, text),
      el('div', { class: 'pbtns' }, buttons.map((b) => el('div', { class: 'pbtn' }, b))),
    ];
    const body = [
      el('div', { class: 'cmt' }, el('span', { class: 'avatar alt' }, initial(m.commenter)),
        el('div', null, el('p', null, el('b', null, m.commenter + ' '), m.word))),
      m.reply && el('div', { class: 'cmt', style: 'margin-left:2rem' }, el('span', { class: 'avatar' }, initial(m.handle)),
        el('div', null, el('p', null, el('b', null, m.handle + ' '), m.reply))),
      el('div', { class: 'rule' }, 'Direct message'),
    ];
    if (m.gate && view === 'new') {
      body.push(...dmBlock(m.gate.text, m.gate.buttons));
      body.push(el('div', { class: 'rule' }, 'After they follow and tap the second button'));
    }
    body.push(...dmBlock(m.dm.text, m.dm.buttons));
    return el('div', { class: 'phone', role: 'img', 'aria-label': 'Preview of the comment, the reply and the direct message' },
      el('div', { class: 'phone-bar' }, el('span', { class: 'avatar' }, initial(m.handle)), m.handle),
      el('div', { class: 'phone-body' }, body));
  }
  function previewPanel(getForm, o) {
    let view = 'follower';
    const holder = el('div');
    const tabs = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Who is receiving it' });
    function draw() {
      const f = getForm();
      const m = MR.previewModel(f, o.account);
      if (!m.gate) view = 'follower';
      tabs.hidden = !m.gate;
      tabs.replaceChildren(...[['follower', 'A follower'], ['new', 'Not following yet']].map(([id, label]) =>
        el('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(view === id), onclick: () => { view = id; draw(); } }, label)));
      holder.replaceChildren(phoneNode(m, view));
    }
    draw();
    return { node: el('div', null, tabs, holder), update: draw };
  }

  function open(o) {
    el = o.el;
    const { toast, account, client, existing } = o, autos = o.automations || [];
    let posts = [];
    const form = existing ? MR.fromAutomation(existing, account) : MR.defaults(account);
    let current = MR.buildAutomation(form, account);
    let showErrors = false;
    const errs = {};
    const fieldEls = {};

    // -- builders that keep a form field and its control in step
    const bindText = (node, name) => { node.value = form[name] == null ? '' : form[name]; node.dataset.field = name; fieldEls[name] = node;
      node.addEventListener('input', () => { form[name] = node.value; update(); }); return node; };
    const bindCheck = (node, name) => { node.checked = !!form[name]; node.addEventListener('change', () => { form[name] = node.checked; update(); }); return node; };
    const errFor = (name) => { const s = el('div', { class: 'err', id: 'err-' + name, hidden: true }); errs[name] = s; return s; };
    const fieldBox = (label, control, name, extra) => {
      const cid = uid('f'); control.id = cid;
      return el('div', { class: 'field' }, el('label', { for: cid }, label), control, extra, errFor(name));
    };
    const counters = [];
    const counter = (name, max) => { const c = el('span', { class: 'counter' }); counters.push([c, name, max]); return c; };

    const preview = previewPanel(() => form, o);
    const flow = el('div', { class: 'flow', 'aria-label': 'What happens, in order' });
    const reqPre = el('pre');
    const banner = el('div', { 'aria-live': 'polite' });

    // -- 1. which post
    const scopeLocked = !!existing;
    const postGrid = el('div', { class: 'picker', role: 'group', 'aria-label': 'Your recent posts' });
    const postNote = el('p', { class: 'hint', 'aria-live': 'polite' });
    const urlInput = el('input', { class: 'input', type: 'url', placeholder: 'https://www.instagram.com/p/…', spellcheck: 'false', autocomplete: 'off' });
    const postBox = el('div', null,
      fieldBox('Paste a post link, or pick one below', urlInput, 'post', postNote), postGrid);
    function selectPost(p) {
      form.platformPostId = p.id;
      form.postTitle = MR.clip(p.message || `Post from ${when(p.createdTime)}`, 80);
      for (const b of postGrid.children) b.setAttribute('aria-pressed', String(b.dataset.id === p.id));
      update();
    }
    function drawPosts(posts) {
      const taken = new Map(autos.filter((a) => a.platformPostId && a.isActive !== false && (!existing || a.id !== existing.id))
        .map((a) => [a.platformPostId, (a.keywords || [])[0] || 'word']));
      postGrid.replaceChildren(...posts.map((p) => {
        const word = taken.get(p.id);
        return el('button', { class: 'pick', type: 'button', 'data-id': p.id, disabled: !!word, 'aria-pressed': String(form.platformPostId === p.id),
          title: word ? `This post already has the word ${word}` : (p.message || ''), onclick: () => selectPost(p) },
          safeImg(p.picture) ? el('img', { src: safeImg(p.picture), alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : el('div', { style: 'aspect-ratio:1;background:var(--line)' }),
          word && el('span', { class: 'chip' }, word),
          el('small', null, MR.clip(p.message || 'No caption', 48) + (p.createdTime ? ` · ${when(p.createdTime)}` : '')));
      }));
      if (o.postsError()) postNote.textContent = `Could not load your posts. ${o.postsError()} You can still choose “Any post”.`;
      else if (!posts.length) postNote.textContent = 'No posts found on this account yet. Choose “Any post” to work on every post.';
      else postNote.textContent = 'Showing your 25 most recent posts. For an older post, choose “Any post”.';
    }
    urlInput.addEventListener('input', () => {
      const v = urlInput.value.trim();
      if (!v) { postNote.textContent = 'Showing your 25 most recent posts. For an older post, choose “Any post”.'; return; }
      if (!MR.shortcodeFromUrl(v)) { postNote.textContent = 'That doesn’t look like an Instagram post link.'; return; }
      const hit = MR.findPostByUrl(posts, v);
      if (!hit) { postNote.textContent = 'That post isn’t in your 25 most recent. Pick one from the list, or choose “Any post”.'; return; }
      if ([...postGrid.children].find((b) => b.dataset.id === hit.id && b.disabled)) { postNote.textContent = 'That post already has a word. Edit or delete it first.'; return; }
      selectPost(hit);
      postNote.textContent = 'Found it. Selected below.';
      const b = [...postGrid.children].find((x) => x.dataset.id === hit.id); if (b) b.scrollIntoView({ block: 'nearest' });
    });
    const scope = el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Which post' },
      [['post', 'One of my posts'], ['any', 'Any post']].map(([val, label]) => el('label', null,
        el('input', { type: 'radio', name: 'scope', value: val, checked: form.scope === val, disabled: scopeLocked,
          onchange: () => { form.scope = val; update(); } }), el('span', null, label))));
    const sec1 = el('fieldset', { class: 'panel section' }, el('legend', null, el('h3', null, 'Which post')),
      scopeLocked
        ? el('p', { class: 'hint', style: 'margin-top:0.5rem' }, form.scope === 'post' ? 'This word stays on its post. To move it, create a new word and delete this one.' : 'This word works on any of your posts.')
        : [scope, el('p', { class: 'hint', style: 'margin-top:0.6rem', id: 'scope-hint' })],
      !scopeLocked && postBox);

    // -- 2. the word
    const wordInput = bindText(el('input', { class: 'input keyword-input', placeholder: 'GUIDE', spellcheck: 'false', autocomplete: 'off', autocapitalize: 'characters' }), 'words');
    const matchSel = bindText(el('select', { class: 'select' }, [['', 'Recommended for this choice'], ['word', 'The word anywhere in a comment'], ['exact', 'Only when the comment is just the word']]
      .map(([v, t]) => el('option', { value: v }, t))), 'match');
    const sec2 = el('fieldset', { class: 'panel section' }, el('legend', null, el('h3', null, 'The word')),
      fieldBox('What people comment', wordInput, 'words', el('p', { class: 'hint' }, 'One word. Add alternatives with commas, like GUIDE, GUIA. Spelling slips are caught by themselves in words of 4 letters or more.')),
      fieldBox('When it counts', matchSel, 'match', el('p', { class: 'hint', id: 'match-hint' })),
      el('label', { class: 'check' }, bindCheck(el('input', { type: 'checkbox' }), 'alsoDms'), el('span', null, 'Also send the link when someone DMs me the word')));

    // -- 3. the message
    const dmArea = bindText(el('textarea', { class: 'textarea', rows: 4 }), 'dmMessage');
    const linkUrl = bindText(el('input', { class: 'input', type: 'url', placeholder: 'https://', spellcheck: 'false', autocomplete: 'off' }), 'linkUrl');
    const linkLabel = bindText(el('input', { class: 'input', maxlength: 40 }), 'linkLabel');
    const link2Url = bindText(el('input', { class: 'input', type: 'url', placeholder: 'https://', spellcheck: 'false' }), 'link2Url');
    const link2Label = bindText(el('input', { class: 'input', maxlength: 40 }), 'link2Label');
    const delaySel = el('select', { class: 'select', onchange: (e) => { form.delay = Number(e.target.value); update(); } },
      MR.DELAYS.map(([v, t]) => el('option', { value: String(v), selected: Number(form.delay) === v }, t)));
    const sec3 = el('fieldset', { class: 'panel section' }, el('legend', null, el('h3', null, 'The message')),
      fieldBox('Message', dmArea, 'dmMessage', el('div', { class: 'counter-row' }, el('p', { class: 'hint' }, 'Use {{first_name}} to greet people by name.'), counter('dmMessage', MR.LIMITS.dm))),
      el('div', { class: 'row2' },
        fieldBox('Link people get', linkUrl, 'linkUrl'),
        fieldBox('Button name', linkLabel, 'linkLabel', counter('linkLabel', MR.LIMITS.button))),
      el('details', { class: 'advanced', open: !!(form.link2Url || form.link2Label) }, el('summary', null, 'Add a second button'),
        el('div', { class: 'row2' }, fieldBox('Second link', link2Url, 'link2Url'), fieldBox('Button name', link2Label, 'link2Label', counter('link2Label', MR.LIMITS.button)))),
      fieldBox('When to send it', delaySel, 'delay'));

    // -- 4. followers only
    const gateMsg = bindText(el('textarea', { class: 'textarea', rows: 5 }), 'gateMessage');
    const gateProfile = bindText(el('input', { class: 'input' }), 'gateProfileButton');
    const gateBtn = bindText(el('input', { class: 'input' }), 'gateButton');
    const gateRetry = bindText(el('textarea', { class: 'textarea', rows: 4 }), 'notFollowingMessage');
    const gateBox = el('div', null,
      fieldBox('Follow request', gateMsg, 'gateMessage', counter('gateMessage', MR.LIMITS.gate)),
      el('div', { class: 'row2 even' }, fieldBox('Button that opens your profile', gateProfile, 'gateProfileButton', counter('gateProfileButton', MR.LIMITS.gateButton)),
        fieldBox('Button they tap once following', gateBtn, 'gateButton', counter('gateButton', MR.LIMITS.gateButton))),
      el('details', { class: 'advanced' }, el('summary', null, 'What to say if they tap before following'), fieldBox('Message', gateRetry, 'notFollowingMessage')));
    const sec4 = el('fieldset', { class: 'panel section' }, el('legend', null, el('h3', null, 'Followers only')),
      el('label', { class: 'check' }, bindCheck(el('input', { type: 'checkbox' }), 'gate'),
        el('span', null, 'Ask people to follow before they get the link', el('small', null, 'Followers get the link straight away. Everyone else is asked to follow first, then taps a button to receive it.'))),
      gateBox);

    // -- 5. public reply
    const replyText = bindText(el('input', { class: 'input' }), 'replyText');
    const replyVar = bindText(el('textarea', { class: 'textarea', rows: 3 }), 'replyVariations');
    const replyBox = el('div', null,
      fieldBox('Reply', replyText, 'replyText', el('p', { class: 'hint' }, 'Use {{username}} to mention them.')),
      fieldBox('Other replies to rotate through', replyVar, 'replyVariations', el('p', { class: 'hint' }, 'One per line, up to four. Repeating the same reply can look like spam.')));
    const sec5 = el('fieldset', { class: 'panel section' }, el('legend', null, el('h3', null, 'Public reply')),
      el('label', { class: 'check' }, bindCheck(el('input', { type: 'checkbox' }), 'reply'), el('span', null, 'Reply under the comment', el('small', null, 'Tells people to check their DMs.'))),
      replyBox);

    const sec6 = el('details', { class: 'panel section reqview' }, el('summary', { style: 'cursor:pointer;font-weight:600' }, 'See exactly what will be sent to Zernio'), reqPre);

    const submitBtn = el('button', { class: 'btn primary', type: 'button', onclick: submit }, existing ? 'Save changes' : 'Create word');

    function update() {
      current = MR.buildAutomation(form, account);
      const clash = !existing && o.taken && !current.errors.words && current.body.keywords.find((w) => o.taken().has(w));
      if (clash) current.errors.words = `“${clash}” is already used. Choose another word.`;
      flow.replaceChildren(...MR.flowSteps(form).map((s) => el('div', { class: 'step' + (s.on ? '' : ' off') }, el('b', null, s.title), el('span', null, s.note))));
      preview.update();
      postBox.hidden = form.scope !== 'post';
      const hint = document.getElementById('scope-hint');
      if (hint) hint.textContent = form.scope === 'post' ? 'Only comments on this post count. One word per post.' : 'The word works on every post you make, now and later. Use it for a word you repeat.';
      const mh = document.getElementById('match-hint');
      if (mh) mh.textContent = `Right now: ${MR.matchModeFor(form) === 'exact' ? 'the comment must be only the word' : 'the word can sit inside a longer comment, and spelling slips count too'}.`;
      gateBox.hidden = !form.gate; replyBox.hidden = !form.reply;
      for (const [c, name, max] of counters) { const n = String(form[name] || '').trim().length; c.textContent = `${n}/${max}`; c.classList.toggle('over', n > max); }
      for (const [name, node] of Object.entries(errs)) {
        const msg = current.errors[name];
        const live = name === 'words' && String(form.words).trim() && msg;
        const show = !!msg && (showErrors || live);
        node.textContent = show ? msg : ''; node.hidden = !show;
        const ctl = fieldEls[name]; if (ctl) { ctl.setAttribute('aria-invalid', String(show)); if (show) ctl.setAttribute('aria-describedby', 'err-' + name); else ctl.removeAttribute('aria-describedby'); }
      }
      reqPre.textContent = JSON.stringify(existing ? MR.toPatch(current.body) : current.body, null, 2);
    }

    async function submit() {
      showErrors = true; update(); banner.replaceChildren();
      if (Object.keys(current.errors).length) {
        banner.replaceChildren(el('div', { class: 'notice error' }, 'Fix the highlighted fields, then try again.'));
        const first = document.querySelector('[aria-invalid="true"]') || document.querySelector('.err:not([hidden])');
        if (first) first.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
        if (first && first.focus) first.focus({ preventScroll: true });
        return;
      }
      submitBtn.disabled = true; submitBtn.textContent = existing ? 'Saving…' : 'Creating…';
      try {
        if (existing) {
          await client.update(existing.id, MR.toPatch(current.body));
          o.made(); toast('Saved'); o.close(true);
        } else {
          await client.create(current.body);
          o.made(); autos.push(current.body); // its post is taken now
          showDone(current.body);
        }
      } catch (e) {
        submitBtn.disabled = false; submitBtn.textContent = existing ? 'Save changes' : 'Create word';
        banner.replaceChildren(el('div', { class: 'notice error' }, e.message || String(e)));
        banner.scrollIntoView({ block: 'center' });
      }
    }

    function showDone(body) {
      const word = body.keywords[0];
      const line = `Comment ${word} and I'll send you the link.`;
      o.show(el('div', { class: 'panel done', style: 'max-width:42rem' },
        el('h2', null, `“${word}” is live`),
        el('p', { style: 'color:var(--muted)' }, 'Add this line to your post, then test it: comment the word from another account.'),
        el('div', { class: 'copyline' }, el('code', null, line),
          el('button', { class: 'btn', type: 'button', onclick: async () => {
            try { await navigator.clipboard.writeText(line); toast('Copied'); } catch (e) { toast('Select the line and copy it'); }
          } }, 'Copy line')),
        body.followGate && el('p', { class: 'hint', style: 'margin-top:1rem' }, 'People who don’t follow you yet are asked to follow first.'),
        el('div', { class: 'actions', style: 'margin-top:1.4rem' },
          el('button', { class: 'btn primary', type: 'button', onclick: () => o.close(true) }, 'Back to your words'), el('button', { class: 'btn', type: 'button', onclick: () => open({ ...o, existing: null }) }, 'Add another word'))));
    }

    o.show(el('div', null,
      el('div', { class: 'crumbs' }, el('button', { class: 'btn quiet small', type: 'button', onclick: () => o.close() }, '← Your words')),
      el('h2', null, existing ? `Edit ${(existing.keywords || [])[0] || 'word'}` : 'New word'),
      flow,
      el('div', { class: 'editor' },
        el('form', { class: 'editor-main', onsubmit: (e) => e.preventDefault(), novalidate: true }, sec1, sec2, sec3, sec4, sec5, sec6,
          el('div', { class: 'bar' }, submitBtn, el('button', { class: 'btn quiet', type: 'button', onclick: () => o.close() }, 'Cancel')), banner),
        el('aside', { class: 'editor-side' }, el('h3', { style: 'margin-bottom:0.7rem' }, 'What people see'), preview.node,
          el('p', { class: 'hint', style: 'margin-top:0.8rem;text-align:center' }, 'A sample commenter, Alex. Each person sees their own name.')))));
    update();
    if (!scopeLocked) o.posts().then((list) => { posts = list; if (flow.isConnected) { drawPosts(posts); update(); } });
    wordInput.focus({ preventScroll: true });
  }

  window.MREditor = { open };
})();
