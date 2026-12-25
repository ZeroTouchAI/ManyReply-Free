// Run: node --test tests/inbox.test.mjs   (the pure helpers behind the inbox)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const I = createRequire(import.meta.url)('../docs/inbox.js');

const H = 3600000, now = Date.parse('2026-11-17T12:00:00Z');

test('ago', () => {
  assert.equal(I.ago(new Date(now - 20000).toISOString(), now), 'now');
  assert.equal(I.ago(new Date(now - 5 * 60000).toISOString(), now), '5m');
  assert.equal(I.ago(new Date(now - 3 * H).toISOString(), now), '3h');
  assert.equal(I.ago(new Date(now - 49 * H).toISOString(), now), '2d');
  assert.equal(I.ago('nonsense', now), '');
});

test('conversations sort newest first', () => {
  const l = I.sortConvos([{ id: 'a', updatedTime: '2026-11-01T00:00:00Z' }, { id: 'b', updatedTime: '2026-11-10T00:00:00Z' }, { id: 'c' }]);
  assert.deepEqual(l.map((c) => c.id), ['b', 'a', 'c']);
});

test('the 24 hour window follows their last message', () => {
  const m = (dir, h) => ({ direction: dir, createdAt: new Date(now - h * H).toISOString() });
  assert.equal(I.windowOpen([m('incoming', 30), m('incoming', 2), m('outgoing', 1)], now), true);
  assert.equal(I.windowOpen([m('incoming', 25), m('outgoing', 1)], now), false);
  assert.equal(I.windowOpen([m('outgoing', 1)], now), false);
  assert.equal(I.windowOpen([], now), false);
});

test('tags are tidied, counted and used to filter', () => {
  assert.equal(I.normalizeTag('  Hot Lead! '), 'hot-lead');
  assert.equal(I.normalizeTag(''), '');
  const contacts = { u1: { tags: ['lead', 'vip'] }, u2: { tags: ['lead'] }, u3: { tags: [] } };
  assert.deepEqual(I.allTags(contacts), [{ tag: 'lead', n: 2 }, { tag: 'vip', n: 1 }]);
  const list = [{ participantId: 'u1', unreadCount: 0 }, { participantId: 'u2', unreadCount: 2 }, { participantId: 'u3', unreadCount: 1 }];
  assert.equal(I.filterConvos(list, contacts, 'lead', false).length, 2);
  assert.equal(I.filterConvos(list, contacts, 'lead', true).length, 1);
  assert.equal(I.filterConvos(list, contacts, '', true).length, 2);
  assert.equal(I.filterConvos(list, contacts, '', false).length, 3);
});

test('message text falls back to what the message was', () => {
  assert.equal(I.messageText({ message: 'hi' }), 'hi');
  assert.equal(I.messageText({ storyReply: { storyId: '1' } }), 'Replied to your story');
  assert.equal(I.messageText({ isStoryMention: true }), 'Mentioned you in a story');
  assert.equal(I.messageText({ attachments: [{ type: 'image' }] }), '[image]');
  assert.equal(I.messageText({ isDeleted: true, message: 'x' }), '(deleted message)');
  assert.equal(I.messageText({}), '(no text)');
});

test('the bell counts conversations you have not opened, not ones you have not answered', () => {
  assert.equal(I.unreadOf([{ unreadCount: 3, waiting: true }, { unreadCount: 0, waiting: true }, { waiting: true }, { unreadCount: 1, waiting: false }]), 2);
  assert.equal(I.unreadOf([]), 0);
});

test('a comment is new until it is read or answered, and replies from other people count too', () => {
  const me = { isOwner: true }, at = (h) => new Date(Date.UTC(2026, 11, 25, h)).toISOString();
  const rows = I.commentRows({ id: 'p' }, { _id: 'a' }, [
    { id: '1', from: {}, createdTime: at(1) }, { id: '2', from: {}, createdTime: at(2), replies: [{ id: '2a', from: me, createdTime: at(3) }, { id: '2b', from: {}, createdTime: at(4) }] },
    { id: '3', from: me, createdTime: at(5) }, { id: '4', from: {}, createdTime: at(6), isHidden: true }]);
  const marks = { since: Date.parse(at(0)), ids: {} }, fresh = () => rows.filter((x) => I.isNew(x, marks)).map((x) => x.c.id);
  assert.deepEqual(rows.map((x) => x.c.id + '>' + x.to), ['1>1', '2>2', '2b>2']);
  assert.deepEqual(fresh(), ['1', '2b']); marks.ids['1'] = 1; assert.deepEqual(fresh(), ['2b']); marks.since = Date.parse(at(4)); assert.deepEqual(fresh(), []);
});

test('the bell names what is waiting and never says all read while half is unknown', () => {
  assert.equal(I.bellText(2, 1), '2 messages, 1 comment'); assert.equal(I.bellText(0, 3), '3 comments'); assert.equal(I.bellText(0, 0), 'All read');
  assert.equal(I.bellText(null, 0), null); assert.equal(I.bellText(0, null), null); assert.equal(I.bellText(null, 2), '2 comments');
});
