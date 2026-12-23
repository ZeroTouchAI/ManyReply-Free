/* ManyReply DM home page: plays the chat on the phone, walks through the steps, opens Help. */
(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); }, all = function (s) { return [].slice.call(document.querySelectorAll(s)); };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // A copy without accounts (config.js): the sign-in buttons open the dashboard
  if (window.MANYREPLY_CONFIG && window.MANYREPLY_CONFIG.accounts === false) all('a[href="api/account?login"]').forEach(function (a) { a.href = 'app/'; });

  // Back from Google, or sent here by the dashboard
  var why = new URLSearchParams(location.search).get('signin'), flash = $('#flash');
  var SAY = { needed: 'Log in to open your dashboard.', cancelled: 'Sign-in was cancelled. You can try again any time.', failed: 'Google sign-in did not finish. Please try again.', off: 'Sign-in is not switched on for this site yet. Please check back soon.' };
  if (flash && Object.prototype.hasOwnProperty.call(SAY, why)) { flash.textContent = SAY[why]; flash.hidden = false; history.replaceState(null, '', location.pathname + location.hash); }

  // Phone menu: close it once something is chosen
  $('#menu').addEventListener('click', function (e) { if (e.target.closest('a')) this.hidePopover(); });

  // Help opens from any link to #help, so it can be linked to from anywhere
  var help = $('#helpdlg');
  function openHelp() { if (help && location.hash === '#help' && !help.open) help.showModal(); }
  if (help) {
    help.addEventListener('close', function () { history.replaceState(null, '', location.pathname); });
    help.addEventListener('click', function (e) { if (e.target === help || e.target.closest('.x')) help.close(); });
    addEventListener('hashchange', openHelp); openHelp();
  }

  // The chat. It plays when seen, three times at most; choosing who comments plays it again.
  var chat = $('#chat');
  if (!chat) return;
  var timers = [], plays = 0;
  function play() {
    timers.forEach(clearTimeout); timers = [];
    chat.classList.toggle('gated', $('input[name=who]:checked').value === 'new');
    var steps = [].slice.call(chat.children).filter(function (s) { return getComputedStyle(s).display !== 'none'; });
    if (reduce) return; // the finished chat is already showing
    chat.classList.add('anim');
    [].forEach.call(chat.children, function (s) { s.classList.remove('in'); });
    steps.forEach(function (s, i) { timers.push(setTimeout(function () { s.classList.add('in'); }, 500 + i * 750)); });
    if (++plays < 3) timers.push(setTimeout(play, 500 + steps.length * 750 + 5000));
  }
  all('input[name=who]').forEach(function (r) { r.addEventListener('change', function () { plays = 2; play(); }); });
  play();

  // The steps move on by themselves while they are on screen, until someone touches them
  var steps = all('input[name=step]'), walk = $('.walk'), timer = null;
  function stop() { clearInterval(timer); timer = null; if (seen) seen.disconnect(); }
  var seen = !reduce && 'IntersectionObserver' in window && new IntersectionObserver(function (es) {
    clearInterval(timer);
    if (es[0].isIntersecting) timer = setInterval(function () {
      var i = steps.findIndex(function (s) { return s.checked; });
      if (i === steps.length - 1) return stop(); // one walk through, then it rests on the result
      steps[i + 1].checked = true;
    }, 3500);
  }, { threshold: 0.5 });
  if (seen) { seen.observe(walk); ['pointerenter', 'focusin', 'change'].forEach(function (n) { walk.addEventListener(n, stop); }); }
})();
