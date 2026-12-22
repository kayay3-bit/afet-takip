// GitHub Actions içinde çalışır; yeni uyarıları ntfy ile iPhone'a gönderir.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import * as C from './core.js';
const { KONUM, NTFY_KONU, TEST } = process.env;
const [lat, lon] = (KONUM || '').split(',').map(Number);
if (!KONUM || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) { console.error('KONUM hatalı. Örnek: 40.766,29.917'); process.exit(1); }
if (!NTFY_KONU) { console.error('NTFY_KONU tanımlı değil.'); process.exit(1); }
const send = async (title, message, priority, tags) => {
  const r = await fetch('https://ntfy.sh/', { method: 'POST', body: JSON.stringify({ topic: NTFY_KONU, title, message, priority, tags }) });
  if (!r.ok) throw new Error('ntfy HTTP ' + r.status);
};
if (TEST === 'true') await send('Afet Takip: deneme', 'Bildirimler çalışıyor.', 3, ['white_check_mark']);

const loc = { lat, lon }, F = 'durum.json';
let st; try { st = JSON.parse(await readFile(F, 'utf8')); } catch { st = {}; }
st.gonderilen ||= {};
const hash = s => createHash('sha256').update(NTFY_KONU + KONUM + s).digest('hex').slice(0, 20); // depo herkese açık olsa da konum okunmaz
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
  try { await send(`${C.SEVIYE[a.level]}: ${a.title}`, a.text, a.level + 2, [['', 'warning', 'warning', 'rotating_light'][a.level]]); st.gonderilen[hash(a.key)] = { l: a.level, t: Date.now() }; n++; }
  catch (e) { sendFail = true; console.error('Gönderilemedi:', e.message); }
}
for (const [k, v] of Object.entries(st.gonderilen)) if (Date.now() - v.t > 14 * 864e5) delete st.gonderilen[k];
st.hafta = Math.floor(Date.now() / (7 * 864e5)); // haftalık kayıt: GitHub zamanlayıcıyı durdurmasın
await writeFile(F, JSON.stringify(st));
console.log(`${n} bildirim gönderildi, ${failed} kaynak alınamadı.`);
if (failed === 4 || sendFail) process.exitCode = 1;
