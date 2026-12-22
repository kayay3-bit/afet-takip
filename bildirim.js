// GitHub Actions içinde çalışır; yeni uyarıları doğrudan Afet Takip uygulamasına gönderir.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import * as C from './core.js';
import { push } from './webpush.js';
const test = process.env.TEST === 'true', kod = (process.env.BILDIRIM_KODU || '').trim();
if (!kod) { console.log('BILDIRIM_KODU henüz eklenmemiş.'); process.exit(test ? 1 : 0); }
let sub; try { sub = JSON.parse(Buffer.from(kod.match(/^AFET1\.([\w-]+)$/)[1], 'base64url')); if (!sub.e.startsWith('https://') || !sub.l.every(Number.isFinite)) throw 0; }
catch { console.error('BILDIRIM_KODU hatalı. Uygulamadan yeniden kopyalayın.'); process.exit(1); }
if (test) await push(sub, { title: 'Afet Takip: deneme', body: 'Bildirimler çalışıyor. Uygulama kapalıyken de uyarı alacaksınız.' });

const loc = { lat: sub.l[0], lon: sub.l[1] }, F = 'durum.json';
// Depo herkese açık olduğundan durum dosyası şifrelenir (konum buradan anlaşılmasın).
const key = createHash('sha256').update('durum' + sub.d).digest();
let st, old = '';
try {
  const b = Buffer.from(JSON.parse(await readFile(F, 'utf8')).v, 'base64'), x = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  x.setAuthTag(b.subarray(12, 28)); old = x.update(b.subarray(28), undefined, 'utf8') + x.final('utf8'); st = JSON.parse(old);
} catch { st = {}; old = ''; }
st.gonderilen ||= {};
const hash = s => createHash('sha256').update(sub.l + s).digest('hex').slice(0, 20);
const jobs = {
  quakes: () => C.loadQuakes(loc, 500, 3), weather: () => C.loadWeather(loc), space: C.loadSpace,
  flood: async () => {
    const k = hash('esik'); if (st.esik?.k !== k || Date.now() - st.esik.t > 90 * 864e5) st.esik = { k, t: Date.now(), v: await C.loadFloodLimits(loc) };
    return C.loadFlood(loc, st.esik.v);
  },
};
const d = {}; let failed = 0;
await Promise.all(Object.entries(jobs).map(async ([n, f]) => { try { d[n] = await f(); } catch (e) { failed++; console.error(n, 'alınamadı:', e.message); } }));
if (d.quakes) d.quakes.list = d.quakes.list.filter(q => Date.now() - q.t < 3 * 36e5); // eski depremi bildirme
let sendFail = false, n = 0;
for (const a of C.buildAlerts(d, 'Europe/Istanbul')) {
  const m = a.key.match(/^q:(\d+)$/), near = m ? [-1, 0, 1].map(i => 'q:' + (+m[1] + i)) : [a.key];
  if (near.some(k => (st.gonderilen[hash(k)]?.l || 0) >= a.level)) continue;
  try { await push(sub, { title: `${C.SEVIYE[a.level]}: ${a.title}`, body: a.text, tag: hash(a.key) }); st.gonderilen[hash(a.key)] = { l: a.level, t: Date.now() }; n++; }
  catch (e) { sendFail = true; console.error('Gönderilemedi:', e.message); }
}
for (const [k, v] of Object.entries(st.gonderilen)) if (Date.now() - v.t > 14 * 864e5) delete st.gonderilen[k];
st.hafta = Math.floor(Date.now() / (7 * 864e5)); // haftalık kayıt: GitHub zamanlayıcıyı durdurmasın
const yeni = JSON.stringify(st);
if (yeni !== old) {
  const iv = randomBytes(12), x = createCipheriv('aes-256-gcm', key, iv), v = Buffer.concat([x.update(yeni, 'utf8'), x.final()]);
  await writeFile(F, JSON.stringify({ v: Buffer.concat([iv, x.getAuthTag(), v]).toString('base64') }));
}
console.log(`${n} bildirim gönderildi, ${failed} kaynak alınamadı.`);
if (failed === 4 || sendFail) process.exitCode = 1;
