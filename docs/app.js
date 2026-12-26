/* ManyReply DM: the page. Everything is built with textContent-safe DOM calls, because post captions and names come from Instagram. */
(function () {
  'use strict';
  const MR = window.MR;
  const ACC = window.MRAccount;
  const ZERNIO_HOME = 'https://zernio.com';
  const ZERNIO_KEYS = 'https://zernio.com/dashboard/api-keys';
  const root = document.getElementById('app');

  const S = { client: null, accounts: [], account: null, automations: null, posts: null, postsError: '' };
  let renderId = 0;

  // ---------------------------------------------------------------- small helpers

  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    let value;
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'style') n.style.cssText = v; // CSSOM, so the strict CSP (no inline style attributes) still holds
      else if (k === 'value') value = v;
      else if (['checked', 'disabled', 'hidden', 'selected', 'open'].includes(k)) n[k] = !!v;
      else if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; n.append(kid instanceof Node ? kid : String(kid)); }
    if (value !== undefined) n.value = value;
    return n;
  }
  let uidn = 0;
  const uid = (p) => `${p}-${++uidn}`;
  const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

  function toast(text) {
    const t = el('div', { class: 'toast', role: 'status' }, text);
    document.body.append(t);
    setTimeout(() => t.remove(), 3200);
  }
  const safeImg = (u) => (/^(https:\/\/|data:image\/svg\+xml)/i.test(u || '') ? u : '');
  const when = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }); };

  // The key lives in this browser only: this tab by default, or this device if the person asks.
  const keep = {
    load() { try { return sessionStorage.getItem('mrdm.key') || localStorage.getItem('mrdm.key') || ''; } catch (e) { return ''; } },
    save(key, remember) {
      try {
        sessionStorage.removeItem('mrdm.key'); localStorage.removeItem('mrdm.key');
        (remember ? localStorage : sessionStorage).setItem('mrdm.key', key);
      } catch (e) { /* storage blocked: the key stays in memory for this visit */ }
    },
    clear() { try { sessionStorage.removeItem('mrdm.key'); localStorage.removeItem('mrdm.key'); } catch (e) { /* nothing to clear */ } },
    owner(v) { try { if (v === undefined) return localStorage.getItem('mrdm.owner') || ''; localStorage.setItem('mrdm.owner', v); } catch (e) { /* storage blocked */ } return ''; },
    account(id) { try { if (id) localStorage.setItem('mrdm.account', id); else return localStorage.getItem('mrdm.account') || ''; } catch (e) { return ''; } return ''; },
  };

  // ---------------------------------------------------------------- frame

  function shell(content) { // the sidebar frame: your account sits at its bottom
    root.replaceChildren(window.MRDash.frame({ S, el, go, signOut, keep, connect: connectDialog }, el('div', { class: 'editor-wrap' }, content), false));
  }
  /** What the dashboard runs on until Zernio is connected: every question gets an empty answer, so every section shows its empty state. */
  const NOBODY = { call: async () => ({}), automations: async () => [], posts: async () => [] };
  function disconnected() {
    Object.assign(S, { client: NOBODY, offline: true, accounts: [], account: { _id: '', username: '' }, automations: null, posts: null, postsError: '' });
  }
  function signOut() {
    keep.clear();
    disconnected();
    go('#/');
  }
  /** The Zernio key goes too, so the next person on this browser cannot use it. */
  async function logOut() {
    try { await ACC.logOut(); } catch (e) { toast(e.message); return; }
    keep.clear(); location.replace('../');
  }
  window.MRLogOut = logOut;

  // ---------------------------------------------------------------- connect

  /** The pop-up over the empty dashboard. It can be closed, and comes back from any Connect Zernio button. */
  function connectDialog(error) {
    const open = document.querySelector('.connectdlg');
    if (open) open.remove();
    const keyId = uid('key');
    const keyInput = el('input', { class: 'input', id: keyId, type: 'password', autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste your key here', required: true });
    const remember = el('input', { type: 'checkbox', checked: true });
    const status = el('div', { 'aria-live': 'polite' }, typeof error === 'string' && el('div', { class: 'notice error' }, error));
    const submit = el('button', { class: 'btn primary', type: 'submit' }, 'Connect Zernio');
    const out = (href, text) => el('a', { href, target: '_blank', rel: 'noopener' }, text);
    const dlg = el('dialog', { class: 'accdlg connectdlg', 'aria-labelledby': keyId + '-t' },
      el('button', { class: 'dlgx', type: 'button', 'aria-label': 'Close', onclick: () => dlg.close() }, '×'),
      el('h2', { id: keyId + '-t' }, 'Connect your Zernio'),
      el('p', null, 'Zernio links your Instagram account and sends the DMs. Your dashboard stays empty until it is connected.'),
      el('ol', { class: 'dlgsteps' },
        el('li', null, out(ZERNIO_HOME, 'Create a Zernio account'), ' and connect your Instagram in it. The first two connected accounts are free.'),
        el('li', null, 'Open ', out(ZERNIO_KEYS, 'your Zernio API keys page'), ', create a key and copy it.'),
        el('li', null, 'Paste it below.')),
      el('form', { onsubmit: async (e) => {
        e.preventDefault();
        const key = keyInput.value.trim();
        if (!key) return;
        submit.disabled = true; submit.textContent = 'Connecting…';
        status.replaceChildren();
        try { await connect(key, remember.checked); dlg.close(); toast('Connected to @' + S.account.username); }
        catch (err) {
          submit.disabled = false; submit.textContent = 'Connect Zernio';
          status.replaceChildren(el('div', { class: 'notice error' }, err.message || String(err)));
        }
      } },
        el('div', { class: 'field' }, el('label', { for: keyId }, 'Zernio API key'), keyInput),
        el('label', { class: 'check' }, remember, el('span', null, 'Keep me connected on this device', el('small', null, 'Untick this on a shared computer.'))),
        status,
        el('div', { class: 'btn-row' }, submit, el('button', { class: 'btn', type: 'button', onclick: () => dlg.close() }, 'Not now'))),
      el('p', { class: 'privacy' }, 'Your key is stored only in this browser and sent only to zernio.com. We never see it.'));
    dlg.addEventListener('close', () => dlg.remove());
    document.body.append(dlg);
    dlg.showModal();
    keyInput.focus();
  }

  async function connect(key, remember) {
    const client = MR.createClient(key);
    const accounts = await client.accounts();
    if (!accounts.length) {
      const e = new Error('This key works, but no Instagram account is connected in Zernio yet. Connect Instagram in Zernio, then try again.');
      throw e;
    }
    if (remember !== null) keep.save(key, remember); // null: it is the saved key already
    S.client = client; S.accounts = accounts; S.offline = false;
    const saved = keep.account();
    S.account = accounts.find((a) => a._id === saved) || accounts[0];
    S.automations = null; S.posts = null;
    render();
  }

  // ---------------------------------------------------------------- the words

  async function loadAutomations(force) {
    if (!S.automations || force) {
      const all = await S.client.automations(S.account.profileId);
      S.automations = all.filter((a) => a.platform === 'instagram' && (!a.accountId || a.accountId === S.account._id));
    }
    return S.automations;
  }
  async function loadPosts() {
    if (S.posts) return S.posts;
    try { S.posts = await S.client.posts(S.account._id); S.postsError = ''; }
    catch (e) { S.postsError = e.message; S.posts = []; }
    return S.posts;
  }

  function homeView(id = renderId) {
    return window.MRDash.home({ S, el, toast, go, signOut, connect: connectDialog, wordRow, loadAutomations, loadPosts, keep, clip: MR.clip,
      isCurrent: () => id === renderId, mountApp: (node) => root.replaceChildren(node) });
  }

  function wordRow(a, post) {
    const st = MR.statsOf(a);
    const thumb = post && safeImg(post.picture)
      ? el('img', { class: 'thumb', src: safeImg(post.picture), alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })
      : el('span', { class: 'thumb any' }, a.platformPostId ? 'POST' : 'ANY');
    const label = (post && post.message) || a.postTitle || (a.platformPostId ? 'One post' : 'Works on any of your posts');
    const row = el('div', { class: 'word-row' });
    const live = a.isActive !== false;
    const toggle = el('input', { type: 'checkbox', checked: live, onchange: async (e) => {
      const want = e.target.checked;
      e.target.disabled = true;
      try { await S.client.update(a.id, { isActive: want }); a.isActive = want; text.textContent = want ? 'Live' : 'Paused'; }
      catch (err) { e.target.checked = !want; toast(err.message); }
      e.target.disabled = false;
    } });
    const text = el('span', null, live ? 'Live' : 'Paused');
    const actions = el('div', { class: 'actions' });
    const drawActions = (confirming) => {
      actions.replaceChildren(
        el('label', { class: 'switch' }, toggle, el('i'), text),
        MR.isEditable(a) ? el('a', { class: 'btn quiet small', href: '#/edit/' + encodeURIComponent(a.id) }, 'Edit') : el('span', { class: 'hint', title: 'This word was made outside this dashboard, so it can only be paused or deleted here.' }, 'Made elsewhere'),
        ...(confirming
          ? [el('button', { class: 'btn quiet small danger', type: 'button', onclick: async (e) => {
                e.target.disabled = true;
                try { await S.client.remove(a.id); S.automations = S.automations.filter((x) => x.id !== a.id); row.remove(); toast('Deleted'); if (!S.automations.length) homeView(); }
                catch (err) { toast(err.message); e.target.disabled = false; }
              } }, 'Yes, delete'),
             el('button', { class: 'btn quiet small', type: 'button', onclick: () => drawActions(false) }, 'Keep')]
          : [el('button', { class: 'btn quiet small danger', type: 'button', onclick: () => drawActions(true) }, 'Delete')]));
    };
    drawActions(false);
    row.append(
      el('div', { class: 'chips' }, (a.keywords && a.keywords.length ? a.keywords : ['(any comment)']).map((k) => el('span', { class: 'chip' }, k))),
      el('div', { class: 'post-cell' }, thumb, el('div', { style: 'min-width:0' }, el('p', null, MR.clip(label, 90)), el('small', null, a.platformPostId ? 'One post' : 'Any post'))),
      el('dl', { class: 'stats' }, [['comments', st.comments], ['DMs sent', st.dms], ['link clicks', st.clicks], ['followed', st.followed]]
        .map(([t, n]) => el('div', { class: 'stat' }, el('dd', null, String(n)), el('dt', null, t)))),
      actions);
    return row;
  }

  // ---------------------------------------------------------------- the editor

  async function editorView(editId, id) {
    let existing = null;
    shell(el('p', { class: 'boot' }, 'Loading…'), true);
    try {
      const autos = await loadAutomations();
      if (editId) existing = autos.find((a) => a.id === editId) || null;
    } catch (e) {
      if (editId) return connectErrorToHome(e);
      S.automations = []; toast('Could not read your existing words (' + (e.message || e) + '). You can still create one.');
    }
    if (id !== renderId) return;
    if (editId && (!existing || !MR.isEditable(existing))) { toast('That word can’t be edited here.'); return go('#/'); }

    window.MREditor.open({ el, toast, account: S.account, client: S.client, automations: S.automations || [], existing, posts: loadPosts, postsError: () => S.postsError,
      show: (node) => { if (id === renderId) shell(node, true); }, close: () => go('#/'), made: () => { S.automations = null; } });
  }

  function connectErrorToHome(e) {
    const box = root.querySelector('.editor-wrap') || root.querySelector('.page');
    if (box) box.replaceChildren(el('div', { class: 'empty' }, el('h3', null, 'Could not load your words'), el('p', null, e.message),
      el('a', { class: 'btn', href: '#/' }, 'Back')));
  }

  // ---------------------------------------------------------------- routing

  function render() {
    const id = ++renderId;
    const h = location.hash || '#/';
    if (!S.client) return; // still starting
    const m = h.match(/^#\/edit\/(.+)$/);
    if (S.offline && (h === '#/new' || m)) { history.replaceState(null, '', '#/'); homeView(id); return connectDialog(); }
    if (h === '#/auto-reply') return window.MRAutoReply({ S, el, shell, toast, connect: connectDialog, loadAutomations, isCurrent: () => id === renderId });
    if (h === '#/new') return editorView(null, id);
    if (m) return editorView(decodeURIComponent(m[1]), id);
    return homeView(id);
  }
  window.addEventListener('hashchange', render);

  async function boot() {
    try { await ACC.check(); }
    catch (e) {
      return root.replaceChildren(el('div', { class: 'boot' }, el('p', null, e.message), el('p', null, el('button', { class: 'btn', type: 'button', onclick: () => location.reload() }, 'Try again'), ' ', el('a', { class: 'btn', href: '../' }, 'Home page'))));
    }
    if (ACC.on && !ACC.email()) return location.replace('../?signin=needed');
    if (keep.owner() !== (ACC.email() || '')) { keep.clear(); keep.owner(ACC.email() || ''); } // someone else's key on a shared browser
    const key = keep.load();
    disconnected();
    if (!key) { render(); return connectDialog(); }
    root.replaceChildren(el('p', { class: 'boot' }, 'Connecting to Zernio…'));
    try {
      await connect(key, null);
    } catch (e) {
      if (e.status === 401) keep.clear();
      render(); connectDialog(e.message);
    }
  }
  boot();
})();
