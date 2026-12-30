/** PNG yedek yoldur: eşikler, konturunu çıkarır. */
import { Kutu, Yollar, Yol, OLCEK, mm, adalar, alan, kutu, nk, otele, sadelestir, tam, toplamAlan } from '../cekirdek/geo'
import { Kart, kartiCikar, YuklemeHatasi, Boya } from './ortak'

const icindeMi = (a: Kutu, b: Kutu) => a.x0 > b.x0 && a.y0 > b.y0 && a.x1 < b.x1 && a.y1 < b.y1
/** Matkap deliği: 3 mm'den küçük ve her köşesi merkeze aynı uzaklıkta (piksel payıyla). Termal boşluklar elenir. */
function yuvarlakMi(d: Yol): boolean {
  const k = kutu([d]), w = k.x1 - k.x0, h = k.y1 - k.y0, R = Math.sqrt(Math.abs(alan(d)) / Math.PI)
  if (w >= 3 || Math.abs(w - h) > 0.08 * w) return false
  const x = (k.x0 + k.x1) / 2, y = (k.y0 + k.y1) / 2
  return d.every(n => Math.abs(Math.hypot(mm(n.X) - x, mm(n.Y) - y) - R) < 0.05 * R + 0.02)
}
/** pHYs bilgisinden mm/piksel; yoksa null */
export function pngOlcusu(b: Uint8Array): number | null {
  const g = new DataView(b.buffer, b.byteOffset, b.byteLength)
  for (let i = 8; i + 12 < b.length;) {
    const n = g.getUint32(i), t = String.fromCharCode(...b.subarray(i + 4, i + 8))
    if (t === 'pHYs' && b[i + 16] === 1 && g.getUint32(i + 8) > 0) return 1000 / g.getUint32(i + 8)
    if (t === 'IDAT') break
    i += 12 + n
  }
  return null
}
/** Marching squares; gri değerle ara değerleme yaptığı için kenar piksel altı doğrulukta çıkar. */
export function pikselden(gri: Uint8Array | Uint8ClampedArray, w: number, h: number, mmPx: number, ad: string, olcuKesin: boolean, esik = 128): Kart {
  const v = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 255 : gri[y * w + x])
  const sonraki = new Map<number, number>(), nokta = new Map<number, { X: number; Y: number }>(), G = w + 3
  // Kenar kimliği: hücre köşesinden sağa (0) ya da aşağı (1)
  const kenar = (x: number, y: number, dik: number) => {
    const id = ((y + 1) * G + x + 1) * 2 + dik
    if (!nokta.has(id)) { const a = v(x, y), b = dik ? v(x, y + 1) : v(x + 1, y), t = (esik - a) / (b - a || 1); nokta.set(id, { X: tam((x + 0.5 + (dik ? 0 : t)) * mmPx), Y: tam((h - (y + 0.5 + (dik ? t : 0))) * mmPx) }) }
    return id
  }
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = v(x, y) < esik, b = v(x + 1, y) < esik, c = v(x + 1, y + 1) < esik, d = v(x, y + 1) < esik, k = +a | (+b << 1) | (+c << 2) | (+d << 3)
    if (!k || k === 15) continue
    const U = () => kenar(x, y, 0), A = () => kenar(x, y + 1, 0), L = () => kenar(x, y, 1), R = () => kenar(x + 1, y, 1), e = (p: number, q: number) => sonraki.set(p, q)
    // dolu alan hep aynı tarafta kalır
    switch (k) {
      case 1: e(L(), U()); break; case 2: e(U(), R()); break; case 3: e(L(), R()); break; case 4: e(R(), A()); break
      case 5: e(L(), U()); e(R(), A()); break; case 6: e(U(), A()); break; case 7: e(L(), A()); break; case 8: e(A(), L()); break
      case 9: e(A(), U()); break; case 10: e(U(), R()); e(A(), L()); break; case 11: e(A(), R()); break; case 12: e(R(), L()); break
      case 13: e(R(), U()); break; case 14: e(U(), L()); break
    }
  }
  const p: Yollar = []
  while (sonraki.size) {
    const bas = sonraki.keys().next().value!; const y: Yol = []
    for (let k: number | undefined = bas; k !== undefined && sonraki.has(k);) { y.push(nokta.get(k)!); const s: number = sonraki.get(k)!; sonraki.delete(k); k = s }
    if (y.length > 4) p.push(sadelestir(y, mmPx * 0.25, true))
  }
  if (!p.length) throw new YuklemeHatasi('Resimde koyu alan bulunamadı. Bakır siyah, zemin beyaz olmalı.')
  // Dolu alan saatin tersi yönde gelsin
  const top = p.reduce((t, q) => t + q.reduce((s, n, i) => { const m = q[(i + 1) % q.length]; return s + n.X * m.Y - m.X * n.Y }, 0), 0)
  const yonlu = top < 0 ? p.map(q => [...q].reverse()) : p
  const boya: Boya[] = [], tum = kutu(yonlu)
  const parcalar = adalar(yonlu)
  for (const ada of parcalar) {
    const dis = ada[0], cevre = dis.reduce((s, n, i) => { const m = dis[(i + 1) % dis.length]; return s + Math.hypot(n.X - m.X, n.Y - m.Y) }, 0) / OLCEK
    const kalin = toplamAlan(ada) / cevre
    // İçi boş ince halka kart kenarıdır, bakır değildir.
    if (ada.length > 1 && kalin <= 0.3) { boya.push({ beyaz: false, alan: ada, ince: { yol: otele([dis], -kalin / 2)[0] ?? dis, kapali: true } }); continue }
    // Kenar çizgisi resmin sınırında kesilmiş olabilir: bütün resmi saran ince şerit yine kart kenarıdır.
    const q = kutu([dis]), sarar = q.x1 - q.x0 > 0.97 * (tum.x1 - tum.x0) && q.y1 - q.y0 > 0.97 * (tum.y1 - tum.y0)
    if (sarar && 2 * kalin <= 0.3) { boya.push({ beyaz: false, alan: ada, ince: { yol: [nk(q.x0, q.y0), nk(q.x1, q.y0), nk(q.x1, q.y1), nk(q.x0, q.y1)], kapali: true } }); continue }
    const delik = ada.slice(1).filter(d => yuvarlakMi(d) && !parcalar.some(p => p !== ada && icindeMi(kutu([p[0]]), kutu([d]))))
    boya.push({ beyaz: false, alan: ada.filter(d => !delik.includes(d)) })
    for (const d of delik) boya.push({ beyaz: true, alan: [[...d].reverse()] })
  }
  return kartiCikar(ad, boya, olcuKesin, 'PNG')
}
