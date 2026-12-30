# PCB CNC Stüdyosu

Kart dosyasını açar, yolları kazır, delikleri deler, kartı kesip çıkarır. Dört aşama da yazıldı.

## Çalıştırma
`npm install` (bir kez), sonra `npm run dev` ve http://localhost:5173

## Açabildiği dosyalar
- PDF, SVG, PNG: tek dosya. Çift yüzlü kart için "Üst yüzü ekle" ile ikinci dosya
- Gerber: bakır (`.gbl`, varsa `.gtl`), kenar (`.gm1` ya da `.gko`) ve delik (`.drl`) dosyalarını birlikte seç
- Hazır G-code: `.nc`, `.gcode`, `.ngc`, `.tap`. Uç değiştirme satırlarında (M0, M1, M6) bölümlere ayrılır
- Kayıtlı proje: `.pcbcnc`

## Durum
- Sanal makinede ve tarayıcıda (Chrome) denendi. **Gerçek kartta denenmedi.**
- USB bağlantısı, tarayıcı testinde sahte bir seri portla denendi. Derlenmiş GRBL dosyası, Uno işlemcisinin benzetiminde (avr8js) çalıştırıldı. İkisi de gerçek Arduino'nun yerini tutmaz.
- Hız, ivme, derinlik ve devir başlangıç değerleridir, makinede ölçülmedi.

## Gerçek makinede ilk açılış
1. Kesici motorun ve sürücülerin gücü kapalıyken **Makine → Arduino'ya GRBL yükle**.
2. **USB ile bağlan**, **Makine ayarları**nda farkları gör, gerekiyorsa **Karta yaz**.
3. Uç boştayken **Motor yönlerini dene**. Ters giden ekseni aynı yerden çevir.
4. Sınır anahtarlarını elinle basıp dene, sonra **Yerini bul**. Elin acil stop butonunda olsun.
5. Hareket mesafelerini cetvelle ölç, farklıysa ayarlardan düzelt.

Kurulumda ölçülecekler: hız modülünün PWM girişi ve en yüksek devir, sınır anahtarı yerleri, D11/D12'nin shield'deki yeri. USB kablosu çıkınca Uno kapanabilir ve PWM hattı boşta kalabilir. Motorun o anda döndüğünü görürsen hız modülü girişine çekme direnci gerekir.

## Veri kesilme koruması
Standart GRBL, bilgisayar donarsa kesici motoru durdurmaz. `firmware/grbl` içindeki GRBL 1.1h'ye `kopma.c` eklendi: iş sırasında 2,5 saniye veri gelmezse hareketi yavaşlatıp durdurur ve motoru kapatır. Standart GRBL ile de çalışılır, program eksik korumayı söyler.

Derleme: `node firmware/derle.mjs` (Arduino IDE ile gelen avr-gcc yeter). GRBL GPLv3 lisanslıdır: kaynak ve lisans, derlenmiş dosyayla birlikte `public/firmware` içinde dağıtılır.

## Yayın
https://cagatayarf.github.io/pcb-cnc-studyo/

`main` dalına her gönderimde `.github/workflows/yayin.yml` testleri çalıştırır ve siteyi yayınlar. Kendi kopyanda önce **Settings → Pages → Source: GitHub Actions** seçilmeli. İlk açılıştan sonra internetsiz de çalışır.

## Klasörler
- `src/cekirdek`: geometri, iş listesi (`isler.ts`), G-code, hareket planı, yükseklik haritası (`yuzey.ts`), proje dosyası
- `src/yukle`: PDF, SVG, PNG, Gerber ve Excellon okuyucular
- `src/makine`: sanal GRBL 1.1h, gönderici (`kontrol.ts`), USB (`seri.ts`), GRBL yükleme (`stk500.ts`)
- `src/sahne`: 3B makine ve kart
- `firmware`: GRBL kaynağı ve ek
- `araclar`: STEP → GLB, örnek kartlar (KiCad), PNG üretimi, çevrimdışı çalışma (`sw.js`)

## Test
`npm test` ve, `npm run build` sonrasında, `npm run uctan-uca`
