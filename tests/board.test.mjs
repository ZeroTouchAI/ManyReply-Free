// Run: node --test tests/board.test.mjs   (reading numbers and colouring a column)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), B = require('../docs/board.js'), I = require('../docs/inbox.js');

test('numbers as the tables write them', () => {
  assert.deepEqual(['1,204', '3.4K', '+12', '1.5x', '40%', '–', '', '−3', '12-25', 'Photo'].map(B.num), [1204, 3400, 12, 1.5, 40, null, null, -3, NaN, NaN]);
});
test('a column is judged by place', () => {
  assert.deepEqual(B.grade([10, 5, 1, null], 'Reach'), ['best', 'mid', 'worst', '']);
  assert.deepEqual(B.grade([900, 30, 20, 10], 'Reach'), ['best', 'best', 'worst', 'worst'], 'one runaway post does not turn the rest red');
  assert.deepEqual(B.grade([0, 0, 0, 1], 'Saves'), ['', '', '', 'best'], 'mostly zeros stay plain');
  assert.deepEqual(B.grade([0, 3, 4, 5], 'Saves')[0], 'worst');
  assert.deepEqual(B.grade([0, 0], 'Saves'), ['', '']);
  assert.deepEqual(B.grade([1.3, 0.8, 0.5], 'x usual'), ['best', 'mid', 'worst']);
  assert.deepEqual(B.grade([1, NaN], 'Value'), ['', '']);
});
test('who is waiting for a reply', () => {
  assert.equal(I.needsReply({ direction: 'incoming' }, 0), true);
  assert.equal(I.needsReply({ direction: 'outgoing' }, 3), false, 'answered is answered, read or not');
  assert.equal(I.needsReply(undefined, 1), true);
});
