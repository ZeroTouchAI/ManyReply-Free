/* ManyReply accounts, the page side: who is signed in, logging out and deleting. Signing in itself happens at Google (api/account).
 * The account opens the dashboard. It never sees the Zernio key, which stays in this browser. */
(function () {
  'use strict';
  var CONTACT = 'info@zerotouchai.com', email = null;
  // Your own copy without accounts (for example on GitHub Pages): set accounts to false in config.js
  var on = !(window.MANYREPLY_CONFIG && window.MANYREPLY_CONFIG.accounts === false);

  async function ask(method, action) {
    var res, data = null;
    try {
      res = await fetch('../api/account', { method: method, credentials: 'same-origin', headers: action ? { 'Content-Type': 'application/json' } : {}, body: action && JSON.stringify({ action: action }) });
    } catch (e) { throw new Error('Could not reach ManyReply. Check your connection and try again.'); }
    try { data = await res.json(); } catch (e) { /* not our service answering */ }
    if (!res.ok || !data) throw new Error((data && data.error) || 'Accounts are not available right now. Try again in a moment.');
    email = data.email;
  }

  function deleteDialog(el, done) {
    var dlg = el('dialog', { class: 'accdlg', 'aria-labelledby': 'acc-del' }), note = el('div', { 'aria-live': 'polite' });
    dlg.append(el('h2', { id: 'acc-del' }, 'Delete your account?'),
      el('p', null, 'This removes ' + email + ' from ManyReply for good. Your words keep running in Zernio until you pause or delete them there.'), note,
      el('div', { class: 'btn-row' },
        el('button', { class: 'btn danger', type: 'button', onclick: async function () {
          try { await ask('POST', 'delete'); done(); } catch (err) { note.replaceChildren(el('div', { class: 'notice error' }, err.message)); }
        } }, 'Delete account'),
        el('button', { class: 'btn', type: 'button', onclick: function () { dlg.close(); } }, 'Keep account')));
    dlg.addEventListener('close', function () { dlg.remove(); });
    document.body.append(dlg); dlg.showModal();
  }

  window.MRAccount = { on: on, contact: CONTACT, email: function () { return email; }, deleteDialog: deleteDialog,
    check: async function () { if (on) await ask('GET'); }, logOut: async function () { if (on) await ask('POST', 'logout'); } };
})();
