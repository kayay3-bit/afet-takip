// "Bildirimleri aç" penceresi. Kod yalnızca telefonda üretilir ve saklanır.
const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const raw = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const user = location.hostname.split('.')[0], repo = location.pathname.split('/')[1] || 'afet-takip';
const d = document.createElement('dialog');
d.setAttribute('aria-labelledby', 'pbas');
d.innerHTML = `<h2 id="pbas">Bildirimler</h2><p class="note" id="pmsg" role="status"></p>
<button class="btn" id="pac">İzin ver ve kodu oluştur</button>
<div id="pson" hidden>
<button class="btn" id="pkop">1. Kodu kopyala</button>
<a class="btn" id="pgit" target="_blank" rel="noopener" style="display:grid;place-items:center;text-decoration:none">2. GitHub sayfasını aç</a>
<p class="note">Name alanına <b>BILDIRIM_KODU</b> yazın, Secret alanına kodu yapıştırın, sonra <b>Add secret</b> düğmesine basın. Kod şifre gibidir, kimseyle paylaşmayın.</p>
<button class="btn alt" id="pden">Bu telefonda deneme göster</button></div>
<button class="btn alt" id="pkap">Kapat</button>`;
document.body.append(d);
const $ = i => d.querySelector('#' + i), say = t => { $('pmsg').textContent = t; };
$('pgit').href = `https://github.com/${user}/${repo}/settings/secrets/actions/new`;
const code = () => {
  const p = get('bildirim'); if (!p) return null;
  const a = get('ayar') || { lat: 40.766, lon: 29.917 };
  return 'AFET1.' + b64(new TextEncoder().encode(JSON.stringify({ e: p.e, p: p.p, a: p.a, d: p.d, u: p.u, l: [a.lat, a.lon] })));
};
const ready = async () => {
  await navigator.serviceWorker.register('sw.js');
  return Promise.race([navigator.serviceWorker.ready, new Promise((_, r) => setTimeout(() => r(new Error('Uygulama parçası başlatılamadı')), 15000))]);
};
function show() {
  const alone = navigator.standalone || matchMedia('(display-mode: standalone)').matches, ok = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  $('pac').hidden = !ok || !!get('bildirim'); $('pson').hidden = !ok || !get('bildirim');
  say(!ok ? (alone ? 'Bu telefon desteklemiyor. iOS 16.4 veya üzeri gerekir.' : 'Bu sayfa Safari sekmesinde açık. Kapatın ve ana ekrandaki Afet Takip simgesinden açın.')
    : get('bildirim') ? 'İzin verildi. Aşağıdaki iki adımı tamamlayın. Uygulamada konumu değiştirirseniz yeni kodu GitHub’a tekrar yapıştırın.'
    : 'Uygulama kapalıyken de uyarı alırsınız. Sorulduğunda “İzin Ver” deyin.');
}
document.addEventListener('click', e => { if (e.target.closest('[data-push]')) { show(); d.showModal(); } });
$('pkap').onclick = () => d.close();
$('pac').onclick = async () => {
  try {
    // İzin isteği dokunuşun hemen ardından gelmeli
    if (await Notification.requestPermission() !== 'granted') return say('İzin verilmedi. iPhone’da Ayarlar > Bildirimler > Afet Takip bölümünden açın.');
    say('Hazırlanıyor…');
    const reg = await ready();
    const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const u = b64(await crypto.subtle.exportKey('raw', k.publicKey)), priv = (await crypto.subtle.exportKey('jwk', k.privateKey)).d;
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw(u) });
    localStorage.setItem('bildirim', JSON.stringify({ e: s.endpoint, p: b64(s.getKey('p256dh')), a: b64(s.getKey('auth')), d: priv, u }));
    show();
  } catch (x) { say('Açılamadı: ' + x.message); }
};
$('pkop').onclick = async () => { try { await navigator.clipboard.writeText(code()); say('Kod kopyalandı. Şimdi 2. adıma geçin.'); } catch { say('Kopyalanamadı. Tekrar dokunun.'); } };
$('pden').onclick = async () => { try { await (await ready()).showNotification('Afet Takip: deneme', { body: 'Telefon bildirimi gösterebiliyor.', icon: 'icon-180.png' }); say('Deneme gönderildi.'); } catch (x) { say('Gösterilemedi: ' + x.message); } };
