// Web Push gönderimi (RFC 8291 şifreleme, RFC 8292 kimlik). Dış paket kullanmaz.
import { createECDH, createPrivateKey, createCipheriv, hkdfSync, randomBytes, sign } from 'node:crypto';
const B = s => Buffer.from(s, 'base64url'), J = o => Buffer.from(JSON.stringify(o)).toString('base64url');
export function encrypt(sub, text) {
  const e = createECDH('prime256v1'), pub = e.generateKeys(), ua = B(sub.p), salt = randomBytes(16);
  const h = (s, k, i, n) => Buffer.from(hkdfSync('sha256', k, s, i, n));
  const ikm = h(B(sub.a), e.computeSecret(ua), Buffer.concat([Buffer.from('WebPush: info\0'), ua, pub]), 32);
  const c = createCipheriv('aes-128-gcm', h(salt, ikm, 'Content-Encoding: aes128gcm\0', 16), h(salt, ikm, 'Content-Encoding: nonce\0', 12));
  const rs = Buffer.alloc(5); rs.writeUInt32BE(4096); rs[4] = pub.length;
  return Buffer.concat([salt, rs, pub, c.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), c.final(), c.getAuthTag()]);
}
export function vapid(sub) {
  const u = B(sub.u), key = createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', d: sub.d, x: u.subarray(1, 33).toString('base64url'), y: u.subarray(33).toString('base64url') } });
  const t = J({ typ: 'JWT', alg: 'ES256' }) + '.' + J({ aud: new URL(sub.e).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'https://github.com/' + (process.env.GITHUB_REPOSITORY || 'afet-takip') });
  return `vapid t=${t}.${sign('sha256', Buffer.from(t), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}, k=${sub.u}`;
}
export async function push(sub, msg) {
  const r = await fetch(sub.e, { method: 'POST', headers: { TTL: '21600', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: vapid(sub) }, body: encrypt(sub, JSON.stringify(msg)) });
  if (!r.ok) throw new Error(r.status === 404 || r.status === 410 ? 'Bildirim izni sona ermiş. Uygulamadan yeni kod oluşturun.' : `Bildirim sunucusu HTTP ${r.status} ${(await r.text()).slice(0, 80)}`);
}
