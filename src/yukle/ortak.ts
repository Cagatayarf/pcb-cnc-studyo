/** Bütün okuyucuların ortak çıktısı ve kartı sayfadan ayıklama. */
import { Yollar, Yol, Kutu, Matris, nk, birlestir, cikar, kutu, alan, toplamAlan, donustur, mm, tam } from '../cekirdek/geo'

/** Sayfadaki tek boya darbesi. Sıra önemlidir: sonra gelen beyaz, siyahı siler. */
export type Boya = {
  beyaz: boolean
  alan: Yollar                       // boyanan alan
  ince?: { yol: Yol; kapali: boolean } // 0,3 mm ve altı çizgi: kart kenarı adayı
  silgi?: boolean  // Gerber'in temizleme katmanı: yuvarlak olsa da delik değildir
  kenar?: boolean  // kenar katmanından geldi: asla bakır sayılmaz
}
export type Delik = { x: number; y: number; cap: number; x2?: number; y2?: number } // x2,y2: oval deliğin öbür ucu
export type Kart = {
  ad: string
  bakir: Yollar          // sol alt köşe 0,0; y yukarı; mm×OLCEK
  en: number; boy: number
  delikler: Delik[]
  kenarBulundu: boolean
  olcuKesin: boolean     // ölçü dosyadan mı geldi
  kenar: Yol             // dış kesim çizgisi
  icKesim: Yollar        // kart içindeki kesikler
  yuz: 'alt' | 'ust'
  kaynak: 'PDF' | 'SVG' | 'PNG' | 'Gerber'
}
export class YuklemeHatasi extends Error {}

function halkalar(boyalar: Boya[]): { yol: Yol; kaynak: Set<Boya> }[] {
  const s: { yol: Yol; kaynak: Set<Boya> }[] = [], acik: { yol: Yol; kaynak: Set<Boya> }[] = []
  const yakin = (a: { X: number; Y: number }, b: { X: number; Y: number }) => Math.abs(a.X - b.X) < 300 && Math.abs(a.Y - b.Y) < 300
  for (const b of boyalar) if (b.ince && !b.beyaz) {
    const y = b.ince.yol
    if (b.ince.kapali || (y.length > 3 && yakin(y[0], y[y.length - 1]))) s.push({ yol: y, kaynak: new Set([b]) })
    else if (y.length > 1) acik.push({ yol: [...y], kaynak: new Set([b]) })
  }
  // Kart kenarı dört ayrı çizgi olarak da gelebilir: uç uca ekle.
  if (acik.length < 3000) while (acik.length) {
    const h = acik.pop()!
    for (let devam = true; devam && !(h.yol.length > 3 && yakin(h.yol[0], h.yol[h.yol.length - 1]));) {
      devam = false
      const son = h.yol[h.yol.length - 1]
      for (let i = 0; i < acik.length; i++) {
        const k = acik[i], bas = yakin(k.yol[0], son)
        if (bas || yakin(k.yol[k.yol.length - 1], son)) {
          h.yol.push(...(bas ? k.yol : [...k.yol].reverse()).slice(1)); k.kaynak.forEach(b => h.kaynak.add(b))
          acik.splice(i, 1); devam = true; break
        }
      }
    }
    if (h.yol.length > 3 && yakin(h.yol[0], h.yol[h.yol.length - 1])) s.push(h)
  }
  return s
}
const icinde = (a: Kutu, b: Kutu, p = 0.2) => a.x0 >= b.x0 - p && a.y0 >= b.y0 - p && a.x1 <= b.x1 + p && a.y1 <= b.y1 + p

export function kartiCikar(ad: string, boyalar: Boya[], olcuKesin: boolean, kaynak: Kart['kaynak'], hazirDelik: Delik[] = []): Kart {
  boyalar = boyalar.filter(b => b.alan.length)
  if (!boyalar.some(b => !b.beyaz && !b.kenar)) throw new YuklemeHatasi('Dosyada bakır olarak kullanılabilecek siyah bir şekil yok.')
  const kutular = new Map(boyalar.map(b => [b, kutu(b.alan)]))
  const agir = new Map(boyalar.map(b => [b, b.beyaz || b.kenar ? 0 : Math.abs(toplamAlan(b.alan))]))
  // Kenar = bakırın en az %70'ini saran en küçük ince kapalı çizgi. Sayfa çerçevesi ondan büyüktür, elenir.
  let kenar: { yol: Yol; kaynak: Set<Boya> } | null = null, enKucuk = Infinity
  const tum = halkalar(boyalar)
  const cizgi = new Set(tum.flatMap(h => [...h.kaynak]))
  const bakirAlan = boyalar.reduce((t, b) => t + (cizgi.has(b) ? 0 : agir.get(b)!), 0)
  for (const h of tum) {
    const k = kutu([h.yol]), a = Math.abs(alan(h.yol))
    if (k.x1 - k.x0 < 3 || k.y1 - k.y0 < 3 || a >= enKucuk) continue
    const ic = boyalar.reduce((t, b) => t + (!cizgi.has(b) && icinde(kutular.get(b)!, k) ? agir.get(b)! : 0), 0)
    if (ic >= bakirAlan * 0.7 && ic > 0) { kenar = h; enKucuk = a }
  }
  let cerceve: Kutu, secilen = boyalar, dis = new Set<Boya>(), kenarYol: Yol, icKesim: Yollar = []
  if (kenar) {
    cerceve = kutu([kenar.yol])
    const kc = cerceve; dis = new Set(tum.filter(h => icinde(kc, kutu([h.yol]))).flatMap(h => [...h.kaynak]))
    kenarYol = kenar.yol; icKesim = tum.filter(h => h !== kenar && [...h.kaynak].every(b => b.kenar) && icinde(kutu([h.yol]), kc)).map(h => h.yol)
    secilen = boyalar.filter(b => !dis.has(b) && icinde(kutular.get(b)!, kc))
  } else {
    const k = kutu(boyalar.filter(b => !b.beyaz).flatMap(b => b.alan))
    cerceve = { x0: k.x0 - 1, y0: k.y0 - 1, x1: k.x1 + 1, y1: k.y1 + 1 }
    const c = cerceve; kenarYol = [nk(c.x0, c.y0), nk(c.x1, c.y0), nk(c.x1, c.y1), nk(c.x0, c.y1)]
  }
  let bakir: Yollar = [], biriken: Yollar = []
  const delikler: Delik[] = []
  for (const b of secilen) {
    if (b.kenar) continue
    if (!b.beyaz) { biriken.push(...b.alan); continue }
    const k = kutular.get(b)!, w = k.x1 - k.x0, h = k.y1 - k.y0
    const yuvarlak = Math.abs(w - h) < 0.03 * Math.max(w, h) && Math.abs(Math.abs(toplamAlan(b.alan)) / (w * h) - Math.PI / 4) < 0.03
    // Pad ortasındaki beyaz daire matkap deliğidir; izolasyonda bakır sayılır.
    if (yuvarlak && w < 7 && !b.silgi) { delikler.push({ x: (k.x0 + k.x1) / 2 - cerceve.x0, y: (k.y0 + k.y1) / 2 - cerceve.y0, cap: w }); continue }
    bakir = cikar(birlestir(bakir, biriken), b.alan); biriken = []
  }
  const M: Matris = [1, 0, 0, 1, -cerceve.x0, -cerceve.y0], c = cerceve, say = (p: Yol) => (alan(p) < 0 ? [...p].reverse() : p)
  for (const d of hazirDelik) { const e = { ...d, x: d.x - c.x0, y: d.y - c.y0 }; if (d.x2 !== undefined) { e.x2 = d.x2 - c.x0; e.y2 = d.y2! - c.y0 } delikler.push(e) }
  bakir = donustur(birlestir(bakir, biriken), M)
  if (!bakir.length) throw new YuklemeHatasi('Kart kenarının içinde bakır bulunamadı.')
  return { ad, bakir, en: cerceve.x1 - cerceve.x0, boy: cerceve.y1 - cerceve.y0, delikler, kenar: say(donustur([kenarYol], M)[0]), icKesim: donustur(icKesim, M).map(say), yuz: 'alt', kenarBulundu: !!kenar, olcuKesin, kaynak }
}
/** Ölçüsü bilinmeyen kartı kullanıcının girdiği ene göre büyütür. */
export function olcekle(k: Kart, yeniEn: number): Kart {
  const s = yeniEn / k.en
  const M: Matris = [s, 0, 0, s, 0, 0]
  return { ...k, bakir: donustur(k.bakir, M), kenar: donustur([k.kenar], M)[0], icKesim: donustur(k.icKesim, M), en: yeniEn, boy: k.boy * s, delikler: k.delikler.map(d => ({ x: d.x * s, y: d.y * s, cap: d.cap * s, ...(d.x2 !== undefined && { x2: d.x2 * s, y2: d.y2! * s }) })) }
}
export { mm, tam }
