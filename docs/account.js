/* ManyReply accounts, the page side: the sign-up / log-in card and the calls to api/account.
 * The account opens the dashboard. It never sees the Zernio key, which stays in this browser. */
(function () {
  'use strict';
  var CONTACT = 'info@zerotouchai.com';
  var state = { email: null };
  // Your own copy without accounts (for example on GitHub Pages): set accounts to false in config.js
  var on = !(window.MANYREPLY_CONFIG && window.MANYREPLY_CONFIG.accounts === false);

  async function ask(method, body) {
    var res, data = null;
    try {
      res = await fetch('../api/account', { method: method, credentials: 'same-origin', headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) });
    } catch (e) { throw new Error('Could not reach ManyReply. Check your connection and try again.'); }
    try { data = await res.json(); } catch (e) { /* not our service answering */ }
    if (!res.ok || !data) throw new Error((data && data.error) || 'Accounts are not available right now. Try again in a moment.');
    state.email = data.email;
    return data.email;
  }

  function card(el, start, done) {
    var mode = start === 'login' ? 'login' : 'register', box = el('div', { class: 'panel connect-form' });
    function draw() {
      var signUp = mode === 'register', note = el('div', { 'aria-live': 'polite' });
      var email = el('input', { class: 'input', id: 'acc-email', type: 'email', autocomplete: 'email', required: true });
      var pass = el('input', { class: 'input', id: 'acc-pass', type: 'password', autocomplete: signUp ? 'new-password' : 'current-password', minlength: signUp ? 8 : null, maxlength: 200, required: true });
      var label = signUp ? 'Create account' : 'Log in', go = el('button', { class: 'btn primary wide', type: 'submit' }, label);
      box.replaceChildren(
        el('h2', null, signUp ? 'Create your free account' : 'Log in'),
        el('form', { onsubmit: async function (e) {
          e.preventDefault(); go.disabled = true; go.textContent = signUp ? 'Creating account…' : 'Logging in…'; note.replaceChildren();
          try { await ask('POST', { action: mode, email: email.value, password: pass.value }); done(); }
          catch (err) { go.disabled = false; go.textContent = label; note.replaceChildren(el('div', { class: 'notice error' }, err.message)); }
        } },
          el('div', { class: 'field' }, el('label', { for: 'acc-email' }, 'Email'), email),
          el('div', { class: 'field' }, el('label', { for: 'acc-pass' }, 'Password'), pass, signUp && el('p', { class: 'hint' }, 'At least 8 characters.')),
          el('div', { style: 'margin-top:1.2rem' }, go), note),
        el('p', { class: 'swap' }, signUp ? 'Already have an account? ' : 'New here? ',
          el('button', { class: 'linkbtn', type: 'button', onclick: function () { mode = signUp ? 'login' : 'register'; draw(); document.getElementById('acc-email').focus(); } }, signUp ? 'Log in' : 'Create an account')),
        signUp ? el('p', { class: 'privacy' }, 'We keep your email and a scrambled password, nothing else. ', el('a', { href: '../privacy.html' }, 'Privacy'))
          : el('p', { class: 'privacy' }, 'Forgot your password? Email ', el('a', { href: 'mailto:' + CONTACT + '?subject=ManyReply%20password' }, CONTACT), '.'));
    }
    draw();
    return box;
  }

  function deleteDialog(el, done) {
    var dlg = el('dialog', { class: 'accdlg', 'aria-labelledby': 'acc-del' }), note = el('div', { 'aria-live': 'polite' });
    var pass = el('input', { class: 'input', id: 'acc-delpass', type: 'password', autocomplete: 'current-password', required: true });
    dlg.append(el('h2', { id: 'acc-del' }, 'Delete your account?'),
      el('p', null, 'This removes ' + state.email + ' from ManyReply for good. Your words keep running in Zernio until you pause or delete them there.'),
      el('form', { onsubmit: async function (e) {
        e.preventDefault(); note.replaceChildren();
        try { await ask('POST', { action: 'delete', password: pass.value }); dlg.close(); dlg.remove(); done(); }
        catch (err) { note.replaceChildren(el('div', { class: 'notice error' }, err.message)); }
      } },
        el('div', { class: 'field' }, el('label', { for: 'acc-delpass' }, 'Your password'), pass), note,
        el('div', { class: 'btn-row' }, el('button', { class: 'btn danger', type: 'submit' }, 'Delete account'), el('button', { class: 'btn', type: 'button', onclick: function () { dlg.close(); } }, 'Keep account'))));
    dlg.addEventListener('close', function () { dlg.remove(); }); // also covers the Esc key
    document.body.append(dlg); dlg.showModal();
  }

  window.MRAccount = { on: on, contact: CONTACT, email: function () { return state.email; }, card: card, deleteDialog: deleteDialog,
    check: function () { return on ? ask('GET') : Promise.resolve(null); }, logOut: function () { return on ? ask('POST', { action: 'logout' }) : Promise.resolve(null); } };
})();
