// Ortak mantık: hem uygulama (tarayıcı) hem bildirim betiği (Node) kullanır.
// EŞİKLER: buradan değiştirebilirsiniz. Sıra: [sarı, turuncu, kırmızı]
export const ESIK = {
  sarsinti: [3, 5, 6.5],      // konumdaki tahmini şiddet (MMI)
  hamle: [60, 80, 100],       // rüzgâr hamlesi, km/sa
  yagisSaat: [10, 20, 40],    // mm / 1 saat
  yagisGun: [30, 50, 100],    // mm / 24 saat
  kar: [5, 15, 30],           // cm / 24 saat
  taskinYil: [2, 5, 20],      // nehir debisi tekerrür süresi, yıl
  uzay: [3, 4, 5],            // NOAA G/R/S ölçeği
};
export const SEVIYE = ['Normal', 'Dikkat', 'Uyarı', 'Tehlike'];
export const level = (v, e) => e.reduce((n, x, i) => (v >= x ? i + 1 : n), 0);
const num = (n, d = 0) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: d, minimumFractionDigits: d });
export const fmt = num;
export const clock = (t, tz) => new Date(t).toLocaleString('tr-TR', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const dayKey = (t, tz) => new Date(t).toLocaleDateString('sv-SE', { timeZone: tz });

async function getJSON(url, ms = 20000) {
  const c = new AbortController(); const id = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal, cache: 'no-store' });
    if (r.status === 204) return null;
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(id); }
}

/* ---------- Deprem ---------- */
const R = Math.PI / 180;
export function distance(a, b, c, d) {
  const h = Math.sin((c - a) * R / 2) ** 2 + Math.cos(a * R) * Math.cos(c * R) * Math.sin((d - b) * R / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export function bearing(a, b, c, d) {
  const y = Math.sin((d - b) * R) * Math.cos(c * R);
  const x = Math.cos(a * R) * Math.sin(c * R) - Math.sin(a * R) * Math.cos(c * R) * Math.cos((d - b) * R);
  return (Math.atan2(y, x) / R + 360) % 360;
}
// Allen, Wald & Worden (2012), odak uzaklığına bağlı şiddet ilişkisi. Zemin etkisi yoktur.
export function intensity(m, km, depth) {
  const r = Math.hypot(km, Math.max(depth || 10, 1));
  const rm = -0.209 + 2.042 * Math.exp(m - 5);
  const i = 2.085 + 1.428 * m - 1.402 * Math.log(Math.hypot(r, rm)) + (r > 50 ? 0.078 * Math.log(r / 50) : 0);
  return Math.min(10, Math.max(1, i));
}
export function makeQuake(q, loc) {
  const km = distance(loc.lat, loc.lon, q.lat, q.lon);
  const mmi = intensity(q.mag, km, q.depth);
  return { ...q, km, dir: bearing(loc.lat, loc.lon, q.lat, q.lon), mmi, level: level(mmi, ESIK.sarsinti) };
}
export function fromEMSC(f) {
  const p = f.properties, s = String(p.time);
  return { id: 'e' + (p.unid || f.id), t: Date.parse(/Z|[+-]\d\d:\d\d$/.test(s) ? s : s + 'Z'), mag: +p.mag, depth: Math.abs(+p.depth), lat: +p.lat, lon: +p.lon, place: p.flynn_region || '', src: 'EMSC' };
}
export function fromUSGS(f) {
  const p = f.properties, [lon, lat, depth] = f.geometry.coordinates;
  return { id: 'u' + f.id, t: +p.time, mag: +p.mag, depth: +depth, lat, lon, place: p.place || '', src: 'USGS' };
}
export function mergeQuakes(list) { // ilk gelen kaynak öncelikli; aynı deprem bir kez
  const out = [];
  for (const q of list) {
    if (![q.t, q.mag, q.lat, q.lon].every(Number.isFinite)) continue;
    if (!out.some(o => o.id === q.id || (Math.abs(o.t - q.t) < 40000 && distance(o.lat, o.lon, q.lat, q.lon) < 100))) out.push(q);
  }
  return out.sort((a, b) => b.t - a.t);
}
export async function loadQuakes(loc, radius, minmag) {
  const start = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19);
  const [e, u] = await Promise.allSettled([
    getJSON(`https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=500&orderby=time&lat=${loc.lat}&lon=${loc.lon}&maxradius=${(radius / 111.19).toFixed(2)}&minmag=${minmag}&start=${start}`),
    getJSON(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&limit=500&orderby=time&latitude=${loc.lat}&longitude=${loc.lon}&maxradiuskm=${radius}&minmagnitude=${minmag}&starttime=${start}`),
  ]);
  if (e.status === 'rejected' && u.status === 'rejected') throw new Error('EMSC ve USGS yanıt vermedi');
  const a = e.value?.features?.map(fromEMSC) || [], b = u.value?.features?.map(fromUSGS) || [];
  return {
    list: mergeQuakes([...a, ...b]).map(q => makeQuake(q, loc)),
    missing: [e.status === 'rejected' && 'EMSC', u.status === 'rejected' && 'USGS'].filter(Boolean),
  };
}

/* ---------- Hava ---------- */
export async function loadWeather(loc) {
  const j = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&hourly=temperature_2m,precipitation,snowfall,wind_gusts_10m,weather_code&forecast_days=4&timezone=auto&timeformat=unixtime&wind_speed_unit=kmh`);
  const h = j.hourly, from = Date.now() - 36e5;
  const hours = h.time.map((t, i) => ({ t: t * 1000, temp: h.temperature_2m[i], rain: h.precipitation[i] ?? 0, snow: h.snowfall[i] ?? 0, gust: h.wind_gusts_10m[i] ?? 0, code: h.weather_code[i] ?? 0 }))
    .filter(x => x.t >= from).slice(0, 72);
  if (hours.length < 24) throw new Error('Hava tahmini eksik geldi');
  return { tz: j.timezone, hours };
}

/* ---------- Nehir taşkını ---------- */
export function gumbel(maxima, T) {
  const n = maxima.length, mean = maxima.reduce((a, b) => a + b, 0) / n;
  const sd = Math.sqrt(maxima.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1));
  const beta = sd * Math.sqrt(6) / Math.PI;
  return mean - 0.5772 * beta - beta * Math.log(-Math.log(1 - 1 / T));
}
export async function loadFloodLimits(loc) { // büyük istek: uygulama sonucu saklar
  const last = new Date().getUTCFullYear() - 1;
  const j = await getJSON(`https://flood-api.open-meteo.com/v1/flood?latitude=${loc.lat}&longitude=${loc.lon}&daily=river_discharge&start_date=2000-01-01&end_date=${last}-12-31`, 45000);
  const y = {};
  j.daily.time.forEach((d, i) => { const v = j.daily.river_discharge[i]; if (v != null) (y[d.slice(0, 4)] ||= []).push(v); });
  const maxima = Object.values(y).filter(a => a.length > 300).map(a => Math.max(...a));
  if (maxima.length < 15) return { none: true };
  const lim = ESIK.taskinYil.map(T => gumbel(maxima, T));
  return lim[2] > lim[0] ? { lim } : { none: true };
}
export async function loadFlood(loc, limits) {
  if (limits.none) return { none: true };
  const j = await getJSON(`https://flood-api.open-meteo.com/v1/flood?latitude=${loc.lat}&longitude=${loc.lon}&daily=river_discharge&past_days=3&forecast_days=10`);
  const today = new Date().toISOString().slice(0, 10);
  const days = j.daily.time.map((d, i) => ({ d, v: j.daily.river_discharge[i] })).filter(x => x.v != null);
  if (!days.some(x => x.d >= today)) throw new Error('Debi tahmini eksik geldi');
  return { days, lim: limits.lim, today };
}

/* ---------- Uzay havası (NOAA SWPC) ---------- */
export async function loadSpace() {
  const [s, k] = await Promise.all([
    getJSON('https://services.swpc.noaa.gov/products/noaa-scales.json'),
    getJSON('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json'),
  ]);
  const rows = Array.isArray(k[0]) ? k.slice(1).map(r => ({ time_tag: r[0], kp: r[1], observed: r[2] })) : k;
  const kp = rows.map(r => ({ t: Date.parse(String(r.time_tag).replace(' ', 'T').replace(/Z?$/, 'Z')), kp: +r.kp, obs: r.observed === 'observed' })).filter(r => Number.isFinite(r.t));
  const now = s['0'], v = x => (x == null ? null : +x);
  return {
    now: { G: v(now.G.Scale), R: v(now.R.Scale), S: v(now.S.Scale) },
    days: ['1', '2', '3'].filter(d => s[d]).map(d => ({ date: s[d].DateStamp, G: v(s[d].G.Scale), rMinor: v(s[d].R.MinorProb), rMajor: v(s[d].R.MajorProb), S: v(s[d].S.Prob) })),
    kp: kp.filter(r => r.t > Date.now() - 864e5),
  };
}

/* ---------- Uyarı üretimi ---------- */
export function quakeAlert(q, tz) {
  return { kind: 'deprem', level: q.level, t: q.t, key: 'q:' + Math.floor(q.t / 120000),
    title: `Deprem: M${num(q.mag, 1)}, ${num(q.km)} km uzakta`,
    text: `${clock(q.t, tz)} · ${q.place} · derinlik ${num(q.depth)} km. Konumunuzda tahmini şiddet ${num(q.mmi, 1)}. Artçı sarsıntılara karşı dikkatli olun, AFAD duyurularını izleyin.` };
}
export function buildAlerts(d, tz) {
  const out = [], now = Date.now(); tz = d.weather?.tz || tz;
  for (const q of d.quakes?.list || []) if (q.level && now - q.t < 864e5) out.push(quakeAlert(q, tz));

  if (d.weather) {
    const h = d.weather.hours.filter(x => x.t >= now - 36e5).slice(0, 48);
    const add = (kind, vals, esik, make) => { // ilk aşım zamanı + en yüksek değer
      let best = 0, lv = 0, first = -1, peak = 0;
      vals.forEach((v, i) => { const l = level(v, esik); if (l && first < 0) first = i; if (v > best) { best = v; peak = i; } lv = Math.max(lv, l); });
      if (lv) out.push({ kind, level: lv, t: h[first].t, key: `${kind}:${dayKey(h[first].t, tz)}`, ...make(best, h[first].t, h[peak].t) });
    };
    // i. saatten başlayan 24 saatlik toplam
    const day = f => h.slice(0, Math.max(1, h.length - 23)).map((_, i) => h.slice(i, i + 24).reduce((a, x) => a + x[f], 0));
    add('ruzgar', h.map(x => x.gust), ESIK.hamle, (v, a, p) => ({ title: `Kuvvetli rüzgâr: hamle ${num(v)} km/sa`, text: `Başlangıç ${clock(a, tz)}, en kuvvetli ${clock(p, tz)}. Yüksekte çalışma, iskele ve vinç işlerini gözden geçirin; uçabilecek malzemeyi sabitleyin.` }));
    const rainText = 'Altgeçit, bodrum ve dere yataklarından uzak durun.';
    add('saganak', h.map(x => x.rain), ESIK.yagisSaat, (v, a, p) => ({ title: `Şiddetli sağanak: saatte ${num(v)} mm`, text: `Başlangıç ${clock(a, tz)}, en yoğun ${clock(p, tz)}. Ani sel ve su baskını olabilir. ${rainText}` }));
    add('yagis', day('rain'), ESIK.yagisGun, (v, a) => ({ title: `Yoğun yağış: 24 saatte ${num(v)} mm`, text: `${clock(a, tz)} sonrasındaki 24 saat. Sel ve su baskını olabilir. ${rainText}` }));
    add('kar', day('snow'), ESIK.kar, (v, a) => ({ title: `Kar: 24 saatte ${num(v)} cm`, text: `${clock(a, tz)} sonrasındaki 24 saat. Ulaşımda aksama, buzlanma ve çatı yükü riski.` }));
    const th = h.find(x => x.code >= 95);
    if (th) out.push({ kind: 'firtina', level: h.some(x => x.code >= 96) ? 2 : 1, t: th.t, key: `firtina:${dayKey(th.t, tz)}`, title: h.some(x => x.code >= 96) ? 'Dolulu gök gürültülü fırtına' : 'Gök gürültülü fırtına', text: `İlk beklenen saat ${clock(th.t, tz)}. Açık alanda ve yüksekte çalışmayı durdurun, yıldırıma karşı kapalı alana geçin.` });
  }

  if (d.flood?.days) {
    const f = d.flood.days.filter(x => x.d >= new Date().toISOString().slice(0, 10));
    const hit = f.find(x => level(x.v, d.flood.lim)), p = f.reduce((a, b) => (b.v > a.v ? b : a), f[0]);
    if (hit) { const l = level(p.v, d.flood.lim); out.push({ kind: 'taskin', level: l, t: Date.parse(hit.d), key: `taskin:${hit.d}`, title: `Nehir taşkını riski: ${num(p.v, 1)} m³/sn`, text: `${hit.d.split('-').reverse().join('.')} tarihinden itibaren. Tahmini debi, ortalama ${ESIK.taskinYil[l - 1]} yılda bir görülen düzeyin üzerinde.` }); }
  }

  if (d.space) {
    const ad = { G: ['Jeomanyetik fırtına', 'Elektrik şebekesi, GPS ve uydu sistemlerinde bozulma olabilir.'], R: ['Radyo kesintisi', 'HF radyo ve GPS/GNSS konumlamada bozulma olabilir.'], S: ['Güneş radyasyon fırtınası', 'Uydu ve kutup bölgesi haberleşmesi etkilenebilir.'] };
    for (const c of ['G', 'R', 'S']) {
      const next = c === 'G' ? d.space.days.slice().sort((a, b) => b.G - a.G)[0] : null;
      const cur = d.space.now[c] ?? 0, v = Math.max(cur, next?.G ?? 0), l = level(v, ESIK.uzay);
      if (l) { const when = v === cur ? dayKey(now, 'UTC') : next.date; out.push({ kind: 'uzay' + c, level: l, t: v === cur ? now : Date.parse(when), key: `uzay${c}:${when}`, title: `${ad[c][0]}: ${c}${v}`, text: `${v === cur ? 'Şu anda etkin' : 'Beklenen gün ' + when.split('-').reverse().join('.')}. ${ad[c][1]}` }); }
    }
  }
  return out.sort((a, b) => b.level - a.level || a.t - b.t);
}
