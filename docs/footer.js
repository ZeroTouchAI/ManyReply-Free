/* More from the makers: the shared footer, copied from more-from-makers.html in https://github.com/ZeroTouchAI/More-from-the-makers.
 * Change the design there first, then copy it here (only SOURCE and VERSION are ours). The project list is read live from that repo.
 * It is a file of its own because this site allows no inline scripts. */
(function () {
  var SOURCE = 'manyreply', root = document.getElementById('zt-makers'), VERSION = root.dataset.version || '2.4.0';
  function el(tag, cls, text, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; parent.appendChild(e); return e; }
  function link(a, url) { a.href = url; a.target = '_blank'; a.rel = 'noreferrer'; return a; }
  var by = el('span', '', 'Powered by ', root);
  link(el('a', '', 'ZeroTouchAI.com', by), 'https://www.zerotouchai.com');
  if (VERSION) el('span', 'v', 'v' + VERSION, by);
  fetch('https://raw.githubusercontent.com/ZeroTouchAI/More-from-the-makers/main/projects.json')
    .then(function (r) { return r.ok ? r.json() : []; }).then(function (all) {
      var list = all.filter(function (p) { return p.id !== SOURCE && p.name && /^https:\/\//.test(p.url); });
      if (!list.length) return;
      var btn = el('button', '', 'More from the makers ▴', root), box = el('div', '', '', document.body);
      btn.type = 'button'; btn.setAttribute('aria-expanded', 'false');
      box.id = 'zt-makers-list'; box.hidden = true; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'More from the makers');
      function show(open) {
        if (open) { // above the arrow, or under it when the footer sits near the top of the screen
          var r = btn.getBoundingClientRect(), below = innerHeight - r.bottom, up = r.top >= below;
          box.style.bottom = up ? below + r.height + 12 + 'px' : 'auto';
          box.style.top = up ? 'auto' : r.bottom + 12 + 'px';
          box.style.maxHeight = (up ? r.top : below) - 24 + 'px';
        }
        box.hidden = !open; btn.textContent = 'More from the makers ' + (open ? '▾' : '▴'); btn.setAttribute('aria-expanded', String(open));
      }
      btn.onclick = function () { show(box.hidden); };
      addEventListener('keydown', function (e) { if (e.key === 'Escape') show(false); });
      var title = el('div', 't', 'More from the makers', box), x = el('button', '', '✕', title);
      x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.onclick = function () { show(false); };
      var grid = el('div', 'g', '', box);
      list.forEach(function (p) {
        var a = link(el('a', '', '', grid), p.url + '?utm_source=' + SOURCE + '&utm_medium=referral');
        el('b', '', p.name, a); el('span', '', p.about, a);
      });
    }).catch(function () {});
})();
