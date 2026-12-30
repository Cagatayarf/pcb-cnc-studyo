import { Yollar, Yol, Nokta, Matris, adalar, birlestir, carp, donustur, kesistir, kutu, kutuKesisir, noktaParca2, otele, sadelestir, mm, OLCEK } from './geo'

export type Uc = { uc: number; aci: number; derinlik: number }  // mm, derece, mm
export type Ayar = Uc & { gecis: number; ortusme: number; ilerleme: number; dalma: number; devir: number; guvenliZ: number }
export type Yerlesim = { x: number; y: number; aci: number; ayna: boolean } // kart merkezinin plaketteki yeri

/** V uçta kesim genişliği = uç genişliği + 2 × derinlik × tan(açı/2) */
export const kesimGenisligi = (u: Uc) => u.uc + 2 * u.derinlik * Math.tan((u.aci * Math.PI) / 360)
/** Verilen aralığa sığan en büyük derinlik; uç zaten genişse null. */
export function sigacakDerinlik(aralik: number, u: Uc): number | null {
  const t = Math.tan((u.aci * Math.PI) / 360)
  if (aralik <= u.uc) return null
  return t > 0 ? (aralik - u.uc) / (2 * t) : u.derinlik
}
export function yerlesimMatrisi(y: Yerlesim, en: number, boy: number): Matris {
  const r = (y.aci * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
  return carp(carp([1, 0, 0, 1, y.x, y.y], [c, s, -s, c, 0, 0]), carp([y.ayna ? -1 : 1, 0, 0, 1, 0, 0], [1, 0, 0, 1, -en / 2, -boy / 2]))
}
export type DarAralik = { x: number; y: number; aralik: number; gereken: number; bolge: number[][] }
export type KazimaYolu = { n: Float64Array }  // kapalı: ilk nokta sonda tekrar
export type Takimyolu = { yollar: KazimaYolu[]; genislik: number; uzunluk: number; ada: number; dar: DarAralik[] }

export function izolasyon(bakir: Yollar, a: Ayar): Takimyolu {
  const w = kesimGenisligi(a), temiz = birlestir(bakir), parca = adalar(temiz)
  const kontur: Yollar = []
  for (let g = 0; g < a.gecis; g++) for (const p of otele(temiz, w / 2 + g * w * (1 - a.ortusme))) {
    const s = sadelestir(p, 0.004, true); if (s.length > 2) kontur.push(s)
  }
  const yollar = sirala(kontur)
  let uzunluk = 0
  for (const { n } of yollar) for (let i = 2; i < n.length; i += 2) uzunluk += Math.hypot(n[i] - n[i - 2], n[i + 1] - n[i - 1])
  return { yollar, genislik: w, uzunluk, ada: parca.length, dar: darAraliklar(parca, w) }
}
/** İki ayrı bakır arasındaki boşluk uçtan dar mı: her adayı w/2 büyüt, çakışan yer kazınamaz. */
export function darAraliklar(parca: Yollar[], w: number): DarAralik[] {
  const sis = parca.map(p => otele(p, w / 2 - 0.001)), ks = sis.map(kutu), s: DarAralik[] = []
  for (let i = 0; i < parca.length; i++) for (let j = i + 1; j < parca.length; j++) {
    if (!kutuKesisir(ks[i], ks[j])) continue
    for (const b of kesistir(sis[i], sis[j])) {
      const k = kutu([b]), m = enYakin(kirp(parca[i], k, w), kirp(parca[j], k, w))
      if (m && m.d < w - 0.0005) s.push({ x: m.x, y: m.y, aralik: m.d, gereken: w, bolge: b.map(n => [mm(n.X), mm(n.Y)]) })
    }
  }
  return s.sort((a, b) => a.aralik - b.aralik)
}
type Parca = [Nokta, Nokta]
function kirp(a: Yollar, k: ReturnType<typeof kutu>, p: number): Parca[] {
  const s: Parca[] = [], x0 = (k.x0 - p) * OLCEK, x1 = (k.x1 + p) * OLCEK, y0 = (k.y0 - p) * OLCEK, y1 = (k.y1 + p) * OLCEK
  for (const y of a) for (let i = 0; i < y.length; i++) {
    const m = y[i], n = y[(i + 1) % y.length]
    if (Math.max(m.X, n.X) >= x0 && Math.min(m.X, n.X) <= x1 && Math.max(m.Y, n.Y) >= y0 && Math.min(m.Y, n.Y) <= y1) s.push([m, n])
  }
  return s
}
function enYakin(a: Parca[], b: Parca[]) {
  let e = Infinity, x = 0, y = 0
  const bak = (p: Nokta, s: Parca[]) => { for (const [m, n] of s) { const d = noktaParca2(p, m, n); if (d < e) { e = d
    const dx = n.X - m.X, dy = n.Y - m.Y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((p.X - m.X) * dx + (p.Y - m.Y) * dy) / l)) : 0
    x = (p.X + m.X + t * dx) / 2; y = (p.Y + m.Y + t * dy) / 2 } } }
  for (const [p] of a) bak(p, b); for (const [p] of b) bak(p, a)
  return e < Infinity ? { d: Math.sqrt(e) / OLCEK, x: mm(x), y: mm(y) } : null
}
/** Boş hareketi kısaltmak için en yakın konturdan sürdürür, konturu en yakın köşesinden başlatır. */
function sirala(k: Yol[]): KazimaYolu[] {
  const kalan = new Set(k), s: KazimaYolu[] = []; let x = 0, y = 0
  while (kalan.size) {
    let e = Infinity, p: Yol | null = null, bas = 0
    for (const q of kalan) for (let i = 0; i < q.length; i++) { const d = (q[i].X - x) ** 2 + (q[i].Y - y) ** 2; if (d < e) { e = d; p = q; bas = i } }
    kalan.delete(p!)
    const n = new Float64Array((p!.length + 1) * 2)
    for (let i = 0; i <= p!.length; i++) { const q = p![(bas + i) % p!.length]; n[2 * i] = mm(q.X); n[2 * i + 1] = mm(q.Y) }
    x = p![bas].X; y = p![bas].Y; s.push({ n })
  }
  return s
}
export { donustur }
