'use strict';
/* Time-based one-time passwords (RFC 6238), no dependencies. Works with Google Authenticator, Microsoft Authenticator, Authy and 1Password. */
const crypto = require('crypto');
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function newSecret() { const b = crypto.randomBytes(20); let bits = '', out = ''; for (const x of b) bits += x.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)]; return out; }
function b32decode(s) {
  let bits = ''; for (const ch of String(s).replace(/[\s=-]/g, '').toUpperCase()) { const v = B32.indexOf(ch); if (v < 0) throw new Error('bad secret'); bits += v.toString(2).padStart(5, '0'); }
  const out = []; for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(out);
}
function codeAt(secret, step) {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', b32decode(secret)).update(msg).digest(), o = h[h.length - 1] & 15;
  return String(((h[o] & 0x7f) << 24 | h[o + 1] << 16 | h[o + 2] << 8 | h[o + 3]) % 1e6).padStart(6, '0');
}
/* Returns the matching time step (so the caller can refuse to reuse it), or 0 when the code is wrong. Allows one step of clock drift each way. */
function verify(secret, code, now, lastStep) {
  code = String(code || '').replace(/\s/g, ''); if (!/^\d{6}$/.test(code)) return 0;
  const cur = Math.floor((now === undefined ? Date.now() : now) / 30000);
  for (const d of [0, -1, 1]) { const st = cur + d; if (st > (lastStep || 0) && crypto.timingSafeEqual(Buffer.from(codeAt(secret, st)), Buffer.from(code))) return st; }
  return 0;
}
const uri = (secret, account, issuer) => 'otpauth://totp/' + encodeURIComponent(issuer + ':' + account) + '?secret=' + secret + '&issuer=' + encodeURIComponent(issuer) + '&algorithm=SHA1&digits=6&period=30';
module.exports = { newSecret, codeAt, verify, uri, b32decode };
