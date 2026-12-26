// Run: node --test tests/guide.test.mjs   (How it works, the missed goal, and the X on a conversation)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url), G = require('../docs/guide.js'), I = require('../docs/inbox.js');

test('every item in the menu is explained', () => {
  const src = fs.readFileSync(new URL('../docs/dash.js', import.meta.url), 'utf8');
  const nav = eval(src.match(/var NAV = (\[\[.*?\]\]);/)[1]).map((n) => n[2]).concat(['Auto Reply', 'New word']);
  assert.deepEqual(G.sections(nav, {}).map((r) => r[0]), nav);
  assert.equal(G.sections(["What's Working"], {}).length, 1); // straight or curly apostrophe
  assert.equal(G.sections(['Goal'], { goal: 'mine' })[0][1], 'mine');
});

test('the goal pop-up comes once, only after the date and only when it was not reached', () => {
  const goal = { target: 5000, by: '2027-03-31' };
  assert.equal(G.missed(goal, { done: false, weeksLeft: 0 }), true);
  assert.equal(G.missed(goal, { done: false, weeksLeft: 1 }), false);
  assert.equal(G.missed(goal, { done: true, weeksLeft: 0 }), false);
  assert.equal(G.missed({ ...goal, asked: 1 }, { done: false, weeksLeft: 0 }), false);
  assert.equal(G.missed(null, null), false);
  assert.equal(G.suggest(1000, 20), 1260); assert.ok(G.suggest(1000, -50) > 1000);
});

test('a hidden conversation stays away until the person writes again', () => {
  const gone = { a: 't1' };
  assert.equal(I.isGone({ id: 'a', updatedTime: 't1', unreadCount: 2 }, gone), true);
  assert.equal(I.isGone({ id: 'a', updatedTime: 't2', unreadCount: 0 }, gone), true); // only marked as read, or you wrote
  assert.equal(I.isGone({ id: 'a', updatedTime: 't2', unreadCount: 1 }, gone), false);
  assert.equal(I.isGone({ id: 'b', updatedTime: 't1', unreadCount: 0 }, gone), false);
});

test('a hidden comment is not new', () => {
  const x = { mine: [], c: { id: '1', createdTime: '2026-12-25T00:00:00Z' } };
  assert.equal(I.isNew(x, { since: 0, ids: {}, hidden: {} }), true); assert.equal(I.isNew(x, { since: 0, ids: {}, hidden: { 1: 1 } }), false);
});
