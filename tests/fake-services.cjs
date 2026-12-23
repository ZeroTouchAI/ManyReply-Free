// A stand-in for Google's token address, the only service docs/api/account.js talks to.
module.exports = function fakeServices() {
  const google = { claims: { aud: 'client', sub: '1001', email: 'ann@example.com', email_verified: true }, asked: null, fail: false };
  return { google, fetch: async (url, o) => {
    if (String(url) !== 'https://oauth2.googleapis.com/token') throw new Error('unexpected request to ' + url);
    google.asked = Object.fromEntries(o.body);
    if (google.fail) return new Response('{"error":"invalid_grant"}', { status: 400 });
    return new Response(JSON.stringify({ id_token: 'x.' + Buffer.from(JSON.stringify(google.claims)).toString('base64url') + '.x' }));
  } };
};
