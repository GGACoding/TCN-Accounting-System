'use strict';
/* Web Push with no outside packages: VAPID signing (RFC 8292) and message encryption (RFC 8291, aes128gcm). */
const crypto = require('node:crypto'), https = require('node:https'), http = require('node:http');
const b64u = b => Buffer.from(b).toString('base64url');
const hkdf = (salt, ikm, info, len) => Buffer.from(crypto.hkdfSync('sha256', ikm, salt, info, len));

function makeVapid() {
  const { privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' }), jwk = privateKey.export({ format: 'jwk' });
  const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
  return { pub: b64u(pub), priv: privateKey.export({ type: 'pkcs8', format: 'pem' }) };
}
function vapidHeader(endpoint, vapid, subject) {
  const head = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' })), body = b64u(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject }));
  const sig = crypto.sign('sha256', Buffer.from(head + '.' + body), { key: vapid.priv, dsaEncoding: 'ieee-p1363' });
  return 'vapid t=' + head + '.' + body + '.' + b64u(sig) + ', k=' + vapid.pub;
}
function encrypt(sub, text) {
  const ua = Buffer.from(sub.p256dh, 'base64url'), auth = Buffer.from(sub.auth, 'base64url');
  if (ua.length !== 65 || ua[0] !== 4 || auth.length < 16) throw new Error('Bad subscription keys.');
  const e = crypto.createECDH('prime256v1'); e.generateKeys(); const as = e.getPublicKey(), secret = e.computeSecret(ua), salt = crypto.randomBytes(16);
  const prk = hkdf(auth, secret, Buffer.concat([Buffer.from('WebPush: info\0'), ua, as]), 32);
  const cek = hkdf(salt, prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16), nonce = hkdf(salt, prk, Buffer.from('Content-Encoding: nonce\0'), 12);
  const c = crypto.createCipheriv('aes-128-gcm', cek, nonce), data = Buffer.concat([c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([as.length]), as, data]);
}
/* Only the real push services are contacted, so a person cannot make the server call an address of their choosing. */
const HOSTS = [/(^|\.)googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
function endpointOk(ep, allowLocal) {
  let u; try { u = new URL(ep); } catch (e) { return false; }
  if (allowLocal && u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) return true;
  return u.protocol === 'https:' && !u.port && ep.length < 600 && HOSTS.some(r => r.test(u.hostname));
}
/* Resolves with the HTTP status (201 = accepted, 404 or 410 = the person turned alerts off), or 0 when the service could not be reached. */
function send(sub, payload, vapid, subject) {
  return new Promise(resolve => {
    let body; try { body = encrypt(sub, JSON.stringify(payload)); } catch (e) { return resolve(410); }
    const u = new URL(sub.endpoint), mod = u.protocol === 'http:' ? http : https;
    const req = mod.request(u, { method: 'POST', timeout: 8000, headers: { Authorization: vapidHeader(sub.endpoint, vapid, subject), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', 'Content-Length': body.length, TTL: '3600', Urgency: 'high' } }, r => { r.resume(); r.on('end', () => resolve(r.statusCode)); });
    req.on('timeout', () => { req.destroy(); resolve(0); }); req.on('error', () => resolve(0)); req.end(body);
  });
}
/* Receiving side, used by the tests to prove the message can be read by the person's browser. */
function decrypt(body, uaPrivate, uaPublic, auth) {
  const salt = body.subarray(0, 16), idlen = body[20], as = body.subarray(21, 21 + idlen), data = body.subarray(21 + idlen);
  const e = crypto.createECDH('prime256v1'); e.setPrivateKey(uaPrivate); const secret = e.computeSecret(as);
  const prk = hkdf(auth, secret, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, as]), 32);
  const d = crypto.createDecipheriv('aes-128-gcm', hkdf(salt, prk, Buffer.from('Content-Encoding: aes128gcm\0'), 16), hkdf(salt, prk, Buffer.from('Content-Encoding: nonce\0'), 12));
  d.setAuthTag(data.subarray(data.length - 16)); const plain = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()]);
  return plain.subarray(0, plain.lastIndexOf(2)).toString();
}
module.exports = { makeVapid, vapidHeader, encrypt, decrypt, endpointOk, send };
