/** GRBL'in ileri bakışlı hız planı: köşede sapma kuralı + ivme sınırı. */
import type { Hareket, Vek } from './gcode'
export type Profil = {
  alan: Vek            // mm: X 186, Y 167, Z 60
  adim: Vek            // adım/mm ($100-102)
  hiz: Vek             // mm/dk ($110-112)
  ivme: Vek            // mm/s² ($120-122)
  geriCekilme: number  // $27
  aramaHizi: number; yaklasmaHizi: number // $25, $24 mm/dk
  enCokDevir: number   // $30
  hatve: number        // Z vidalı mil, mm/tur
  homingYon: number    // $23: eksi uca giden eksenlerin biti (X=1, Y=2, Z=4)
  yonTers: number      // $3
  limitTers: boolean; probTers: boolean // $5, $6
}
export const PROFIL: Profil = { alan: [186, 167, 60], adim: [80, 80, 1600], hiz: [1500, 1500, 300], ivme: [100, 100, 30], geriCekilme: 1, aramaHizi: 500, yaklasmaHizi: 50, enCokDevir: 12000, hatve: 2, homingYon: 3, yonTers: 0, limitTers: false, probTers: false }
/** Karta yazılacak GRBL ayarları. Sıra önemli: homing açılmadan yazılımsal sınır açılamaz. */
export const grblAyar = (p: Profil): [number, number][] => [[1, 255], [2, 0], [3, p.yonTers], [4, 0], [5, +p.limitTers], [6, +p.probTers], [10, 1], [11, 0.01], [12, 0.002], [13, 0], [22, 1], [20, 1], [21, 1], [23, p.homingYon], [24, p.yaklasmaHizi], [25, p.aramaHizi], [26, 250], [27, p.geriCekilme], [30, p.enCokDevir], [31, 0], [32, 0],
  ...p.adim.map((v, i): [number, number] => [100 + i, v]), ...p.hiz.map((v, i): [number, number] => [110 + i, v]), ...p.ivme.map((v, i): [number, number] => [120 + i, v]), ...p.alan.map((v, i): [number, number] => [130 + i, v])]
export const AYAR_ADI: Record<number, string> = { 1: 'Motorlar beklerken tutsun', 3: 'Motor yönü', 5: 'Sınır anahtarı tipi', 6: 'Ölçüm girişi tipi', 13: 'Ölçü birimi', 20: 'Yazılımsal sınır', 21: 'Sınır anahtarı koruması', 22: 'Yer bulma', 23: 'Yer bulma yönü', 24: 'Yavaş yer bulma hızı', 25: 'Yer bulma hızı', 27: 'Anahtardan geri çekilme', 30: 'En yüksek devir', 32: 'Lazer kipi', 100: 'X adım/mm', 101: 'Y adım/mm', 102: 'Z adım/mm', 110: 'X en yüksek hız', 111: 'Y en yüksek hız', 112: 'Z en yüksek hız', 120: 'X ivme', 121: 'Y ivme', 122: 'Z ivme', 130: 'X hareket mesafesi', 131: 'Y hareket mesafesi', 132: 'Z hareket mesafesi' }
const SAPMA = 0.01  // $11 mm

export type Blok = { h: Hareket; u: Vek; L: number; v: number; a: number; kose2: number; giris2: number } // mm, mm/s, mm/s²
export function blok(h: Hareket, p: Profil, onceki: Blok | null): Blok | null {
  const d = [0, 1, 2].map(i => h.b[i] - h.a[i]) as Vek, L = Math.hypot(...d)
  if (L < 1e-6) return null
  const u = d.map(x => x / L) as Vek, sinir = (s: Vek) => Math.min(...[0, 1, 2].map(i => (Math.abs(u[i]) > 1e-9 ? s[i] / Math.abs(u[i]) : Infinity)))
  const a = sinir(p.ivme), hizli = sinir(p.hiz), v = Math.min(h.f || hizli, hizli) / 60
  let kose2 = 0
  if (onceki) {
    const c = -(u[0] * onceki.u[0] + u[1] * onceki.u[1] + u[2] * onceki.u[2])
    if (c < 0.999999) {
      if (c < -0.999999) kose2 = Infinity
      else {
        const j = u.map((x, i) => x - onceki.u[i]) as Vek, jl = Math.hypot(...j), ja = Math.min(...[0, 1, 2].map(i => (Math.abs(j[i]) > 1e-9 ? p.ivme[i] / (Math.abs(j[i]) / jl) : Infinity)))
        const s = Math.sqrt(0.5 * (1 - c)); kose2 = (ja * SAPMA * s) / (1 - s)
      }
    }
    kose2 = Math.min(kose2, v * v, onceki.v * onceki.v)
  }
  return { h, u, L, v, a, kose2, giris2: 0 }
}
/** Geri + ileri geçiş. ilk: ilk bloğun şu anki hızının karesi; ilkL: ilk blokta kalan yol. */
export function planla(b: Blok[], ilk = 0, ilkL?: number) {
  if (!b.length) return
  let son = 0
  for (let i = b.length - 1; i > 0; i--) { b[i].giris2 = Math.min(b[i].kose2, son + 2 * b[i].a * b[i].L); son = b[i].giris2 }
  b[0].giris2 = ilk
  for (let i = 0; i + 1 < b.length; i++) b[i + 1].giris2 = Math.min(b[i + 1].giris2, b[i].giris2 + 2 * b[i].a * (i ? b[i].L : ilkL ?? b[0].L))
}
export function blokSuresi(b: Blok, cikis2: number): number {
  const v0 = Math.sqrt(b.giris2), v1 = Math.sqrt(cikis2), tepe = Math.min(b.v, Math.sqrt(b.a * b.L + (b.giris2 + cikis2) / 2))
  const d = (2 * tepe * tepe - b.giris2 - cikis2) / (2 * b.a)
  return (2 * tepe - v0 - v1) / b.a + Math.max(0, b.L - d) / tepe
}
/** Her hareketin bitiş anı (sn). */
export function sureler(h: Hareket[], p: Profil): Float64Array {
  const s = new Float64Array(h.length), bl: Blok[] = [], es: number[] = []; let o: Blok | null = null
  h.forEach((x, i) => { const b = blok(x, p, o); if (b) { bl.push(b); es.push(i); o = b } })
  planla(bl)
  let t = 0, k = 0
  for (let i = 0; i < h.length; i++) { if (es[k] === i) { t += blokSuresi(bl[k], bl[k + 1]?.giris2 ?? 0); k++ } s[i] = t }
  return s
}

export type AlanHatasi = { eksen: 'X' | 'Y' | 'Z'; deger: number; sinir: number; satir: number; bos: boolean }
/** Boş hareket, dalma ve güvenli Z dahil bütün hedefler makine alanında mı? Koordinatlar GRBL makine koordinatı (eksi). */
export function alanKontrol(h: Hareket[], p: Profil): AlanHatasi | null {
  for (const x of h) for (let i = 0; i < 3; i++) {
    const v = x.b[i]
    if (v > 1e-6 || v < -p.alan[i] - 1e-6) return { eksen: 'XYZ'[i] as 'X', deger: v + p.alan[i], sinir: v > 0 ? p.alan[i] : 0, satir: x.satir, bos: x.tur === 'bos' }
  }
  return null
}
export const sureYaz = (sn: number) => { sn = Math.max(0, Math.round(sn)); const s = Math.floor(sn / 3600), d = Math.floor((sn % 3600) / 60); return s ? `${s} sa ${d} dk` : d ? `${d} dk ${sn % 60} sn` : `${sn} sn` }
