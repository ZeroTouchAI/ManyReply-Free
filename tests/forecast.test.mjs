import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const G = require('../docs/guide.js'), IB = require('../docs/inbox.js');
const DAY = 864e5, now = Date.parse('2026-12-26T12:00:00Z');
const series = (n, f) => Array.from({ length: n }, (_, i) => ({ date: new Date(now - (n - 1 - i) * DAY).toISOString().slice(0, 10), value: f(i) }));

test('the forecast: a steady pace gives a finish date and no change', () => {
  const f = G.forecast(series(60, (i) => 1000 + i * 2), { target: 1218, by: '2027-06-01' }, now);
  assert.equal(f.cur, 1118);
  assert.ok(Math.abs((f.finish - now) / DAY - 50) < 1.5, String((f.finish - now) / DAY));
  assert.ok(Math.abs(f.paceUp) < 0.2);
});
test('growing faster moves the date closer, losing people gives no date', () => {
  const up = G.forecast(series(60, (i) => 1000 + (i > 52 ? (i - 52) * 10 + 26 : i / 2)), { target: 2000, by: '2027-06-01' }, now);
  assert.ok(up.paceUp > 0 && up.movedDays > 0 && up.week > up.weekBefore);
  assert.equal(G.forecast(series(60, (i) => 1000 - i), { target: 2000, by: '2027-06-01' }, now).finish, null);
});
test('no forecast without a week of history, after the date, or once the goal is reached', () => {
  const goal = { target: 2000, by: '2027-06-01' };
  assert.equal(G.forecast(series(5, (i) => i), goal, now), null);
  assert.equal(G.forecast(series(60, (i) => i), { target: 2000, by: '2026-01-01' }, now), null);
  assert.equal(G.forecast(series(60, () => 2500), goal, now), null);
});
test('the inbox: when you can answer here, and where the links go', () => {
  const at = (h) => [{ direction: 'incoming', createdAt: new Date(now - h * 36e5).toISOString() }];
  assert.deepEqual([at(2), at(50), at(200), []].map((m) => IB.windowState(m, now)), ['open', 'person', 'closed', 'person']);
  assert.equal(IB.profileOf('a.b_c'), 'https://www.instagram.com/a.b_c/');
  assert.equal(IB.profileOf('evil/../x'), ''); assert.equal(IB.profileOf('x', 'facebook'), '');
  assert.equal(IB.chatOf({ participantUsername: 'a.b' }), 'https://ig.me/m/a.b');
  assert.equal(IB.chatOf({ url: 'javascript:alert(1)' }), 'https://www.instagram.com/direct/inbox/');
});
