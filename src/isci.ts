/** Ağır hesaplar burada: dosya okuma ve takım yolu. Arayüz donmaz. */
import { svgOku } from './yukle/svg'
import { pikselden, pngOlcusu } from './yukle/png'
import { kartiCikar, YuklemeHatasi } from './yukle/ortak'
import { gerberKartlar } from './yukle/gerber'
import { isleriUret } from './cekirdek/isler'
async function yap(m: any) {
  if (m.is === 'svg') return svgOku(new TextDecoder().decode(m.veri), m.ad)
  if (m.is === 'pdf') return kartiCikar(m.ad, m.boyalar, true, 'PDF')
  if (m.is === 'png') {
    const olcu = pngOlcusu(m.veri), b = await createImageBitmap(new Blob([m.veri]))
    if (b.width * b.height > 60e6) throw new YuklemeHatasi('Resim çok büyük. 1200 dpi’ye kadar bir çıktı kullan.')
    const c = new OffscreenCanvas(b.width, b.height).getContext('2d', { willReadFrequently: true })!; c.fillStyle = '#fff'; c.fillRect(0, 0, b.width, b.height); c.drawImage(b, 0, 0)
    const d = c.getImageData(0, 0, b.width, b.height).data, g = new Uint8Array(b.width * b.height); for (let i = 0; i < g.length; i++) g[i] = 0.3 * d[4 * i] + 0.59 * d[4 * i + 1] + 0.11 * d[4 * i + 2]
    return pikselden(g, b.width, b.height, olcu ?? 25.4 / 600, m.ad, olcu !== null)
  }
  if (m.is === 'gerber') return gerberKartlar(m.dosyalar)
  if (m.is === 'yol') return isleriUret(m.kart, m.yer, m.ayarlar, m.kalinlik, m.cift)
}
self.onmessage = async e => { try { self.postMessage({ no: e.data.no, sonuc: await yap(e.data) }) } catch (h: any) { if (!(h instanceof YuklemeHatasi)) console.error(h); self.postMessage({ no: e.data.no, hata: h instanceof YuklemeHatasi ? h.message : 'Dosya işlenemedi: ' + h.message }) } }
