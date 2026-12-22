# Afet Takip: kurulum

Gerekenler: ücretsiz bir GitHub hesabı ve iPhone (iOS 16.4 veya üzeri). Mac gerekmez.

## 1. Uygulamayı yayınlayın (bilgisayardan)
1. github.com'da **New repository** ile `afet-takip` adında, **Public** bir depo açın.
2. **uploading an existing file** bağlantısına tıklayın, zip'ten çıkan klasörün *içindekilerin tamamını* sürükleyin, **Commit changes** deyin.
3. Depoda `.github/workflows/bildirim.yml` görünmüyorsa **Add file > Create new file** ile bu adı yazıp dosyanın içeriğini yapıştırın. `.nojekyll` görünmüyorsa aynı şekilde boş bir dosya olarak ekleyin.
4. **Settings > Pages > Branch: main, / (root) > Save**. Birkaç dakika sonra adresiniz: `https://KULLANICIADINIZ.github.io/afet-takip/`

## 2. iPhone'a ekleyin
1. Adresi **Safari** ile açın.
2. **Paylaş > Ana Ekrana Ekle** deyin ve simgeden açın.
3. Sol üstteki yer adına dokunup konumunuzu seçin.

## 3. Uygulama kapalıyken bildirim
1. App Store'dan **ntfy** uygulamasını kurun, bildirimlere izin verin.
2. Tahmin edilemez bir konu adı uydurup abone olun (örneğin `afet-` ve ardından 15-20 rastgele harf/rakam). Konu adını bilen herkes mesajları okuyabilir.
3. GitHub'da **Settings > Secrets and variables > Actions > New repository secret** ile iki kayıt ekleyin:
   - `KONUM`: enlem,boylam. Örnek: `40.766,29.917`
   - `NTFY_KONU`: seçtiğiniz konu adı
4. **Actions > Afet bildirimi > Run workflow** deyin. Telefonunuza deneme bildirimi gelmeli.

Kontrol 10 dakikada bir planlıdır; GitHub yoğun saatlerde geciktirebilir. Bildirim konumu, uygulamadaki konumdan bağımsızdır.

## Eşikleri değiştirmek
`core.js` dosyasının başındaki `ESIK` bölümünü düzenleyin. Bu değerler başlangıç değerleridir, resmî MGM veya AFAD eşikleri değildir.

## Sınırlar
- Deprem önceden tahmin edilmez. Olmuş deprem, kaynak yayımladıktan sonra bildirilir; sarsıntıdan önce uyarı vermez.
- Tahmini şiddet, büyüklük ve uzaklıktan hesaplanır. Zemin ve bina etkisi yoktur.
- Nehir modeli küçük dereleri ve şehir içi su baskınını görmez.
- Can güvenliği için tek başına kullanmayın. AFAD, MGM ve 112 esastır.

Veri: NOAA SWPC, USGS, EMSC (CC BY 4.0), Open-Meteo (CC BY 4.0, ücretsiz API ticari olmayan kullanım içindir), Copernicus GloFAS.
