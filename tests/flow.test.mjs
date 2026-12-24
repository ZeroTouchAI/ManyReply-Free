// Run: node --test tests     Walks whole conversations through the Zernio graph, the way Zernio's docs say it runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const F = createRequire(import.meta.url)('../docs/flow.js');

const SILENCE = Symbol('silence');
/** Plays `turns` (what the person writes, or SILENCE) and returns what they were sent, the tags, and how it ended. */
function play(g, turns, ctx = {}) {
  const by = Object.fromEntries(g.nodes.map((n) => [n.id, n])), sent = [], tags = [...(ctx.tags || [])], fields = {};
  const vars = { lastMessage: turns[0], 'contact.isFollower': !!ctx.follower, 'contact.tags': tags, 'postback.payload': ctx.postback || '' };
  const left = turns.slice(1); let id = 'start', minutes = 0, quietFor = 0;
  const fill = (s) => String(s).replace(/\{\{(.+?)\}\}/g, (_, k) => vars[k.trim()] ?? '');
  const hit = (r) => { const v = vars[r.variable], t = String(v ?? '').toLowerCase(), x = String(r.value ?? '').toLowerCase();
    return { exists: !!v, not_exists: !v, equals: t === x, starts_with: t.startsWith(x), matches: () => new RegExp(r.value, 'i').test(String(v ?? '')), has_tag: Array.isArray(v) && v.includes(r.value), is_true: v === true }[r.operator]; };
  for (let i = 0; i < 200; i++) {
    const n = by[id], c = n.config; let out;
    if (n.type === 'end' || n.type === 'handoff') return { sent, tags, fields, end: n.type, note: c.note && fill(c.note), minutes };
    if (n.type === 'send_message') { assert.ok(quietFor < 24 * 60, 'sent after Instagram closed the window'); sent.push(c.text); }
    if (n.type === 'add_tag') tags.push(c.tag);
    if (n.type === 'set_variable') c.assignments.forEach((a) => { vars[a.name] = fill(a.value); });
    if (n.type === 'set_field') fields[c.field] = fill(c.value);
    if (n.type === 'condition') { const r = c.rules.find((x) => { const h = hit(x); return typeof h === 'function' ? h() : h; }); out = r ? r.id : 'default'; }
    if (n.type === 'wait_for_reply') { const t = left.length ? left.shift() : SILENCE; if (t === SILENCE) { out = 'timeout'; quietFor += c.timeoutMinutes; } else { out = 'reply'; vars[c.saveAs] = t; vars.lastMessage = t; quietFor = 0; } }
    const e = g.edges.find((x) => x.source === id && (x.sourceHandle || undefined) === out);
    assert.ok(e, `nothing leads on from ${id} (${out})`); id = e.target;
  }
  assert.fail('never ended');
}
const f = F.defaults('service'), g = F.graph(f, ['GUIDE']);

test('every starting point is valid, and every graph is sound', () => {
  for (const p of Object.keys(F.PRESETS)) for (const change of [{}, { follow: false }, { nudge: { ...f.nudge, on: false } }, { last: { ...f.last, on: false } }, { asks: { ...f.asks, need: { on: false }, when: { on: false }, contact: { on: false } } }]) {
    const form = { ...F.defaults(p), ...change }; assert.deepEqual(F.check(form), {}, p);
    const { nodes, edges } = F.graph(form); const ids = nodes.map((n) => n.id);
    assert.equal(new Set(ids).size, ids.length, 'node ids are unique');
    assert.equal(new Set(edges.map((e) => e.source + '>' + (e.sourceHandle || ''))).size, edges.length, 'one way out per answer');
    edges.forEach((e) => assert.ok(ids.includes(e.source) && ids.includes(e.target), JSON.stringify(e)));
    const next = (id) => edges.filter((e) => e.source === id).map((e) => e.target), seen = new Set();
    const walk = (id, path) => { assert.ok(!path.includes(id), 'loop at ' + id); if (seen.has(id)) return; seen.add(id); next(id).forEach((t) => walk(t, [...path, id])); };
    walk('start', []); assert.deepEqual(ids.filter((i) => !seen.has(i)), [], 'nothing is unreachable');
    nodes.forEach((n) => { if (n.type === 'condition') [...n.config.rules.map((r) => r.id), 'default'].forEach((h) => assert.ok(edges.some((e) => e.source === n.id && e.sourceHandle === h), n.id + ' ' + h));
      if (n.type === 'send_message') { assert.ok(n.config.text.length <= 640); (n.config.quickReplies || []).forEach((q) => assert.ok(q.title.length <= 20)); assert.ok(!(n.config.buttons && n.config.quickReplies)); } });
  }
});
test('a new follower is thanked once, asked, answered, and handed over with their answers', () => {
  const r = play(g, ['Hi!', f.welcomeTap, '💰 Get a price', 'A new kitchen', 'This month', 'Ann, ann@x.com'], { follower: true });
  assert.equal(r.sent[0], f.welcome); assert.equal(r.sent.at(-1), f.thanks); assert.equal(r.end, 'handoff');
  assert.equal(r.note, 'Asked about: Get a price. Need: A new kitchen. When: This month. Contact: Ann, ann@x.com');
  assert.deepEqual(r.tags, ['welcomed', 'interest:get-a-price', 'lead']); assert.equal(r.fields.reach, 'Ann, ann@x.com');
  const again = play(g, ['Hello there'], { follower: true, tags: ['welcomed'] }); assert.ok(again.sent[0].startsWith(f.hello));
});
test('someone who goes quiet is reminded twice, never after 24 hours, then left alone', () => {
  const r = play(g, ['Hey']); assert.equal(r.sent.length, 3); assert.equal(r.end, 'end');
  assert.ok(r.sent[1].startsWith(f.nudge.text)); assert.ok(r.sent[2].startsWith(f.last.text));
});
test('someone who comes back after a reminder carries on, and one who stops half way still reaches a person', () => {
  const r = play(g, ['Hey', SILENCE, 'how much is it?', 'A shed']); assert.equal(r.end, 'handoff');
  assert.ok(r.tags.includes('interest:get-a-price') && r.tags.includes('went-quiet') && !r.tags.includes('lead')); assert.equal(r.fields.need, 'A shed');
});
test('typing their own words counts as the need and is not asked again', () => {
  const r = play(g, ['hi', 'My roof is leaking badly', 'As soon as I can', 'Bob 555']); assert.equal(r.fields.need, 'My roof is leaking badly');
  assert.ok(!r.sent.includes(f.asks.need.text)); assert.equal(r.end, 'handoff');
});
test('a person on request, and just looking', () => {
  assert.equal(play(g, ['hi', 'can I talk to someone', 'x', 'y', 'z']).note, 'Asked about: Talk to a person. Need: x. When: y. Contact: z');
  const look = play(g, ['hi', F.LOOK, 'actually, do you do fences?']); assert.equal(look.end, 'handoff'); assert.equal(look.sent[1], f.look);
  assert.equal(play(g, ['hi', F.LOOK]).sent.length, 3);
});
test('comment words, button taps and shared posts are left alone, real one word questions are not', () => {
  for (const m of ['GUIDE', 'guide!', 'RECIPES', '']) assert.equal(play(g, [m]).sent.length, 0, m);
  assert.equal(play(g, ['Open it'], { postback: 'zernio:workflow:1' }).sent.length, 0);
  for (const m of ['Hi', 'hello!', 'price?', 'Quote']) assert.ok(play(g, [m]).sent.length, m);
  assert.ok(play(F.graph(f, ['PRICE']), ['price']).sent.length === 0, 'a live comment word wins');
});
test('an ice breaker tap goes straight to its answer', () => {
  assert.equal(play(g, [F.iceBreakers(f).ice_breakers[0].question]).sent[0], f.options[0].reply);
  assert.equal(play(g, [f.options[0].label], { postback: F.iceBreakers(f).ice_breakers[0].payload }).sent[0], f.options[0].reply);
});
test('the form comes back exactly from the workflow', () => {
  const own = F.defaults('shop'); own.options[0] = { label: 'C++ (new)', words: 'a|b, c.d', reply: 'Two\n\nparts', link: 'https://x.com/a' }; own.hello = 'One\n\nTwo'; own.nudge.hours = 5; own.cooldownDays = 7; own.asks.when.on = false; own.asks.when.taps = f.asks.when.taps;
  for (const form of [f, own, { ...f, follow: false, welcome: f.welcome }, { ...f, nudge: { ...f.nudge, on: false } }]) assert.deepEqual(F.fromGraph(F.graph(form, ['GUIDE'])), form);
  assert.equal(F.fromGraph({ nodes: [{ id: 'x' }] }), null);
});
test('what Instagram would refuse is explained', () => {
  const bad = F.defaults(); bad.options[0].label = 'A name that is far too long'; bad.options[1].link = 'example.com'; bad.last.hours = 30; bad.thanks = '';
  assert.deepEqual(Object.keys(F.check(bad)).sort(), ['last.hours', 'option0.label', 'option1.link', 'thanks']);
  const early = F.defaults(); early.last.hours = 2; assert.match(F.check(early)['last.hours'], /after the reminder/);
});
test('people and their answers are read from the runs', () => {
  const [p] = F.people([{ id: '1', status: 'exited', createdAt: 't', variables: { contact: { name: 'Ann' }, interest: 'Prices', need: 'A shed' } }]);
  assert.deepEqual([p.who, p.interest, p.need, p.state], ['Ann', 'Prices', 'A shed', 'Yours now']);
});
