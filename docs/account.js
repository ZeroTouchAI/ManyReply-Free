/* ManyReply login, the page side: who is signed in, and logging out. Signing in itself happens at Google (api/account).
 * The login opens the dashboard. It never sees the Zernio key, which stays in this browser. */
(function () {
  'use strict';
  var CONTACT = 'info@zerotouchai.com', email = null;
  // Your own copy without accounts (for example on GitHub Pages): set accounts to false in config.js
  var on = !(window.MANYREPLY_CONFIG && window.MANYREPLY_CONFIG.accounts === false);

  async function ask(method) {
    var res, data = null;
    try {
      res = await fetch('../api/account', { method: method, credentials: 'same-origin' });
    } catch (e) { throw new Error('Could not reach ManyReply. Check your connection and try again.'); }
    try { data = await res.json(); } catch (e) { /* not our service answering */ }
    if (!res.ok || !data) throw new Error((data && data.error) || 'Accounts are not available right now. Try again in a moment.');
    email = data.email;
  }

  window.MRAccount = { on: on, contact: CONTACT, email: function () { return email; },
    check: async function () { if (on) await ask('GET'); }, logOut: async function () { if (on) await ask('POST'); } };
})();
