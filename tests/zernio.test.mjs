import test from 'node:test';
import assert from 'node:assert/strict';
import { GET, POST, PATCH } from '../site/api/zernio.mjs';

const ask = (path, method = 'GET', own = true) => new Request('https://x.test/api/zernio?path=' + encodeURIComponent(path), { method, headers: own ? { 'X-ManyReply': '1' } : {}, body: method !== 'GET' ? '{}' : undefined });

test('the inbox function only lets our page do inbox things, and keeps the key to itself', async () => {
  const sent = [], real = globalThis.fetch;
  globalThis.fetch = async (u, o) => { sent.push([o.method, u, o.headers.Authorization]); return new Response('{"data":[]}', { status: 200 }); };
  try {
    delete process.env.ZERNIO_API_KEY;
    assert.equal((await GET(ask('/accounts'))).status, 500);
    process.env.ZERNIO_API_KEY = 'test-key';
    assert.equal((await GET(ask('/accounts', 'GET', false))).status, 403, 'another site');
    for (const p of ['/posts', '/inbox/conversations/../posts', '/accounts/1', '/comment-automations/a1']) assert.equal((await GET(ask(p))).status, 403, p);
    assert.equal((await POST(ask('/posts', 'POST'))).status, 403);
    assert.equal((await PATCH(ask('/accounts/1', 'PATCH'))).status, 403);
    assert.equal((await PATCH(ask('/comment-automations/a1', 'PATCH', false))).status, 403, 'another site');
    assert.equal(sent.length, 0);
    const ok = await GET(ask('/inbox/conversations?accountId=a&limit=50'));
    assert.equal(ok.status, 200); assert.ok(!(await ok.text()).includes('test-key'));
    assert.equal((await POST(ask('/inbox/conversations/c1/read', 'POST'))).status, 200);
    assert.equal((await GET(ask('/inbox/comments/p1?accountId=a'))).status, 200);
    assert.equal((await POST(ask('/inbox/comments/p1', 'POST'))).status, 200);
    assert.equal((await POST(ask('/inbox/comments/p1/c1/private-reply', 'POST'))).status, 403);
    assert.equal((await PATCH(ask('/comment-automations/a1', 'PATCH'))).status, 200);
    assert.equal((await POST(ask('/comment-automations', 'POST'))).status, 200);
    assert.deepEqual(sent.map((x) => x[0]), ['GET', 'POST', 'GET', 'POST', 'PATCH', 'POST']); assert.equal(sent[0][2], 'Bearer test-key');
  } finally { globalThis.fetch = real; delete process.env.ZERNIO_API_KEY; }
});
