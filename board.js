/* The same on every ManyReply dashboard: up / down arrows on every table, a sort bar over Posted, and green / amber / red numbers.
 * It watches the page, so tables drawn later get them too. The pure part (num, grade) also runs in Node for the tests. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (root.document) api.watch(root.document.body);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /** "1,204", "3.4K", "+12", "1.5x", "40%" -> a number. A dash or nothing is null; anything else is not a number (NaN). */
  function num(text) {
    var t = String(text).replace(/,/g, '').replace(/[−–]/g, '-').trim();
    if (!t || t === '-' || /^-[x%]$/.test(t)) return null;
    var m = t.match(/^([+-]?\d+(?:\.\d+)?)\s*([KkMm])?\s*[x×%]?$/);
    return m ? parseFloat(m[1]) * ({ k: 1e3, m: 1e6 }[(m[2] || '').toLowerCase()] || 1) : NaN;
  }
  /** One column: green for the highest and the best third of the posts, red for the lowest third, amber between (by place, so one
   *  runaway post does not turn all the others red). Zeros are red, unless most are zero: then they stay plain. "x usual" has its own scale. */
  function grade(values, label, low) {
    var nums = values.filter(function (v) { return v !== null; });
    if (!nums.length || nums.some(Number.isNaN)) return values.map(function () { return ''; });
    var hi = Math.max.apply(null, nums), some = nums.filter(function (v) { return v !== 0; }), sparse = some.length < nums.length / 2;
    if (sparse) nums = some;
    return values.map(function (v) {
      if (v === null) return '';
      if (/usual/i.test(label)) return v >= 1.25 ? 'best' : v < 0.75 ? 'worst' : 'mid';
      if (low) return 'worst';
      if (!v && (sparse || !some.length)) return '';
      if (v === hi) return 'best';
      var f = nums.filter(function (x) { return x < v; }).length / (nums.length - 1);
      return f >= 2 / 3 ? 'best' : f <= 1 / 3 ? 'worst' : 'mid';
    });
  }
  var PLAIN = /^(#|posts|weeks|words|date|day|created|followers|)$/i; // how many there were, not how well they did
  var saved = {}; // card and column names -> the sort in use, so a repaint keeps it

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; }
  function all(box, sel) { return Array.prototype.slice.call(box.querySelectorAll(sel)); }
  function paint(node, k) { node.classList.remove('best', 'mid', 'worst'); if (k) node.classList.add(k); }

  /** collect() reads the page as it is now: lists (the visible one, then the folded ones, each with its size) and items (nodes that move together).
   *  value(item, column) is what to sort by. */
  function sorter(id, collect, value) {
    var buttons = [], state = saved[id] || { col: null, dir: 0 };
    collect().items.forEach(function (g, i) { g[0].boardOrder = i; });
    function apply() {
      var now = collect(), lists = now.lists, items = now.items, sizes = lists.map(function (l) { return l.n; });
      saved[id] = state;
      items.forEach(function (g) { g.order = g[0].boardOrder == null ? 1e9 : g[0].boardOrder; });
      var list = items.map(function (g) { return [g, state.dir ? value(g, state.col) : null]; });
      list.sort(function (a, b) {
        var x = a[1], y = b[1], back = a[0].order - b[0].order;
        if (!state.dir) return back;
        if (x === null || y === null) return (x === null) - (y === null) || back; // blanks always last
        var c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
        return c * state.dir || back;
      });
      var at = 0, left = sizes[0];
      list.forEach(function (p) {
        while (!left && at < lists.length - 1) left = sizes[++at];
        p[0].forEach(function (n) { lists[at].box.appendChild(n); }); left--;
      });
      buttons.forEach(function (b) { var on = b.col === state.col && b.dir === state.dir; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    }
    return {
      arrows: function (col, name) {
        var box = el('span', 'sort');
        [[1, 'low to high'], [-1, 'high to low']].forEach(function (d) {
          var b = el('button'); b.type = 'button'; b.col = col; b.dir = d[0]; b.dataset.dir = d[0]; b.title = 'Sort ' + name + ' ' + d[1];
          b.setAttribute('aria-label', b.title); b.setAttribute('aria-pressed', 'false');
          b.onclick = function (e) { e.stopPropagation(); state = b.classList.contains('on') ? { col: null, dir: 0 } : { col: col, dir: d[0] }; apply(); };
          buttons.push(b); box.appendChild(b);
        });
        return box;
      },
      reset: function (b) { b.col = null; b.dir = 0; b.classList.add('on'); b.onclick = function () { state = { col: null, dir: 0 }; apply(); }; buttons.push(b); return b; },
      go: function (col) { state = { col: col, dir: -1 }; apply(); },
      restore: function () { if (state.dir) apply(); }
    };
  }

  function cellValue(td) {
    if (!td) return null;
    if (td.dataset.v) return td.dataset.v; // a short date carries its full one
    var t = td.textContent.replace(/^[☆★\s]+/, '').trim(), n = num(t);
    return Number.isNaN(n) ? t.toLowerCase() : n;
  }
  function head(t) { return t.rows[0]; }
  function tables(card) {
    var groups = {};
    all(card, 'table').forEach(function (t) {
      if (t.classList.contains('heat') || !head(t) || !head(t).querySelector('th')) return;
      var sig = Array.prototype.map.call(head(t).cells, function (c) { return c.textContent.trim(); }).join('|');
      (groups[sig] = groups[sig] || []).push(t);
    });
    Object.keys(groups).forEach(function (sig) {
      var ts = groups[sig]; // the visible table and its "Show more" twin are one list
      if (ts.every(function (t) { return t.dataset.board; })) return;
      ts.forEach(function (t) { t.dataset.board = 1; all(t, '.sort').forEach(function (s) { s.remove(); }); });
      var collect = function () {
        var items = [], lists = ts.map(function (t) {
          var n = 0;
          Array.prototype.slice.call(t.rows, 1).forEach(function (r) { // a results row stays under the row it belongs to
            if (r.classList.contains('res-row') && n) items[items.length - 1].push(r); else { items.push([r]); n++; }
          });
          return { box: t.rows[1] ? t.rows[1].parentNode : t.tBodies[0] || t, n: n };
        });
        return { lists: lists, items: items };
      };
      var items = collect().items;
      if (!items.length) return;
      var cells = Array.prototype.slice.call(head(ts[0]).cells);
      cells.forEach(function (th, c) {
        var label = th.textContent.trim(), tds = items.map(function (g) { return g[0].cells[c]; });
        if (PLAIN.test(label) || tds.some(function (td) { return !td || td.dataset.v; })) return;
        var vals = tds.map(function (td) { return num(td.textContent.replace(/^[☆★\s]+/, '')); });
        grade(vals, label, ts[0].classList.contains('low') || card.id === 'worst').forEach(function (k, i) {
          paint(tds[i], k); if (vals[i] === 0 || vals[i] === null) tds[i].classList.add('zero');
        });
      });
      var s = sorter(card.id + '|' + sig, collect, function (g, c) { return cellValue(g[0].cells[c]); });
      ts.forEach(function (t) { Array.prototype.forEach.call(head(t).cells, function (th, c) { var n = th.textContent.trim(); if (n) th.appendChild(s.arrows(c, n)); }); });
      s.restore();
    });
  }

  function posted(card) {
    var boxes = all(card, '.posts'), first = boxes[0];
    if (!first || first.dataset.board) return;
    var rows = all(card, '.posts > details.post'), names = [];
    if (!rows.some(function (r) { return r.querySelector('.res'); })) return;
    first.dataset.board = 1;
    var read = rows.map(function (r) {
      var o = {};
      all(r, 'summary .res span').forEach(function (s) {
        var b = s.querySelector('b'); if (!b) return;
        var name = s.textContent.replace(b.textContent, '').trim();
        if (names.indexOf(name) < 0) names.push(name);
        o[name] = { v: num(b.textContent), at: s };
      });
      return o;
    });
    names.forEach(function (name) {
      var vals = read.map(function (o) { return o[name] ? o[name].v : null; });
      grade(vals, name).forEach(function (k, i) { if (read[i][name]) { read[i][name].at.classList.remove('win'); paint(read[i][name].at, k); }
        var pill = name === 'reached' && rows[i].querySelector('.rch'); if (pill) { pill.classList.remove('hi', 'lo'); paint(pill, k); } });
    });
    rows.forEach(function (r, i) { r.boardRead = read[i]; });
    var s = sorter(card.id + '|posted', function () {
      return { lists: boxes.map(function (b) { return { box: b, n: all(b, 'details.post').length }; }), items: all(card, '.posts > details.post').map(function (r) { return [r]; }) };
    }, function (g, name) { var o = (g[0].boardRead || {})[name]; return o ? o.v : null; });
    var bar = el('div', 'sortbar'); bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Sort your posts');
    bar.appendChild(el('span', 'lead', 'Sort by'));
    var fresh = el('button', 'pick', 'Newest'); fresh.type = 'button'; bar.appendChild(s.reset(fresh));
    names.forEach(function (name) {
      var it = el('span', 'by'), b = el('button', 'pick', name.charAt(0).toUpperCase() + name.slice(1)); b.type = 'button'; b.title = 'Most ' + name + ' first';
      b.onclick = function () { s.go(name); };
      it.appendChild(b); it.appendChild(s.arrows(name, name)); bar.appendChild(it);
    });
    var top = first; while (top.parentNode !== card) top = top.parentNode;
    var hd = top.previousElementSibling; if (hd && hd.classList.contains('post-head')) top = hd;
    card.insertBefore(bar, top);
    s.restore();
  }

  function run(box) { all(box, '.card').forEach(function (c) { tables(c); posted(c); }); }
  function watch(box) {
    var due = 0;
    run(box);
    new MutationObserver(function () { if (!due) due = setTimeout(function () { due = 0; run(box); }, 0); }).observe(box, { childList: true, subtree: true });
  }
  return { num: num, grade: grade, watch: watch };
});
