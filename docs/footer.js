/* More from the makers: the shared footer from https://github.com/ZeroTouchAI/More-from-the-makers (more-from-makers.html).
 * Change the style there first, then copy it here. The list is read live from that repo; projects.json beside this file is the backup.
 * It is a file of its own because this site allows no inline scripts. */
(function () {
  'use strict';
  var SOURCE = 'manyreply', VERSION = '2.1.0';
  var LIVE = 'https://raw.githubusercontent.com/ZeroTouchAI/More-from-the-makers/main/projects.json', BACKUP = new URL('projects.json', document.currentScript.src).href;
  var root = document.getElementById('zt-makers');
  function el(tag, cls, text, parent) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; (parent || root).appendChild(e); return e; }
  function link(a, url) { a.href = url; a.target = '_blank'; a.rel = 'noreferrer'; return a; }
  function read(url) {
    return fetch(url).then(function (r) { return r.json(); }).then(function (all) {
      var list = all.filter(function (p) { return p.id !== SOURCE && p.name && /^https:\/\//.test(p.url); });
      if (!list.length) throw new Error('empty list');
      return list;
    });
  }
  var by = el('span', '', 'Powered by ');
  link(el('a', 'z', 'ZeroTouchAI.com', by), 'https://www.zerotouchai.com');
  el('span', 'v', 'v' + VERSION, by);
  read(LIVE).catch(function () { return read(BACKUP); }).then(function (list) {
    el('div', 't', 'More from the makers');
    var grid = el('div', 'g');
    list.forEach(function (p) {
      var a = link(el('a', '', '', grid), p.url + '?utm_source=' + SOURCE + '&utm_medium=referral');
      el('b', '', p.name, a); el('span', '', p.about, a);
    });
  }).catch(function () { /* no list: Powered by still shows */ });
})();
