/** Yükseklik haritası: eğri plakette kazıma derinliğini her yerde aynı tutar. Yükseklikler Z sıfırının alındığı noktaya göredir. */
import { Hareket, Yorumlayici } from './gcode'
export type Harita = { x: number[]; y: number[]; z: number[][] } // z[satır y][sütun x], mm
export type Bolge = { x0: number; y0: number; x1: number; y1: number }
const f = (v: number) => { const s = v.toFixed(3).replace(/\.?0+$/, ''); return s === '-0' ? '0' : s }
/** İşin kestiği bölge. */
export function kesimBolgesi(h: Hareket[]): Bolge | null {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }
  for (const x of h) if (x.tur === 'kes') for (const p of [x.a, x.b]) if (p[2] < 0) { b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]); b.y0 = Math.min(b.y0, p[1]); b.y1 = Math.max(b.y1, p[1]) }
  return b.x0 < Infinity ? b : null
}
/** Bölgeyi en çok "aralik" mm'lik karelere böler, kenarlar dahil. */
export function izgara(b: Bolge, aralik: number) { const d = (a: number, c: number) => { const n = Math.max(1, Math.ceil((c - a) / aralik - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => a + ((c - a) * i) / n) }; return { x: d(b.x0, b.x1), y: d(b.y0, b.y1) } }
/** Ölçüm sırası: satır satır, gidip gelerek. */
export const sira = (g: { x: number[]; y: number[] }) => g.y.flatMap((y, j) => { const s = g.x.map((x, i) => ({ x, y, i, j })); return j % 2 ? s.reverse() : s })
export function yukseklik(h: Harita, x: number, y: number): number {
  const yer = (d: number[], v: number) => { v = Math.max(d[0], Math.min(d[d.length - 1], v)); let i = 0; while (i < d.length - 2 && v > d[i + 1]) i++; return [i, (v - d[i]) / (d[i + 1] - d[i] || 1)] }, [i, u] = yer(h.x, x), [j, v] = yer(h.y, y), z = h.z
  return z[j][i] * (1 - u) * (1 - v) + z[j][i + 1] * u * (1 - v) + z[j + 1][i] * (1 - u) * v + z[j + 1][i + 1] * u * v
}
export const uclar = (h: Harita) => { const a = h.z.flat(); return { enAz: Math.min(...a), enCok: Math.max(...a) } }
/** Haritanın güvenle kullanılamamasının nedeni. */
export function haritaHatasi(h: Harita, guvenliZ: number): string | null {
  const { enAz, enCok } = uclar(h)
  if (enCok - enAz > 1.2) return `Yükseklik farkı ${(enCok - enAz).toFixed(2).replace('.', ',')} mm, bu kadarı plaketin yerinden oynadığını gösterir. Plaketi sabitleyip yeniden tara.`
  if (enCok > guvenliZ - 0.5) return 'Plaketin en yüksek yeri havada gidiş yüksekliğine çok yakın. Havada gidiş yüksekliğini artır.'
  return null
}
/** Bakırın içindeki kesimleri kısa parçalara böler ve Z'yi yüzeye uydurur. kaynak[i]: yeni i. satırın geldiği eski satır. */
export function yuzeyeUydur(gcode: string[], h: Harita, adim = 2): { gcode: string[]; kaynak: number[] } {
  const y = new Yorumlayici([0, 0, 5]), g: string[] = [], kaynak: number[] = []; let F = NaN, acik = false
  gcode.forEach((s, no) => {
    const o = y.satir(s, no), kes = o.flatMap(q => (q.tur === 'hareket' && q.h.tur === 'kes' && Math.min(q.h.a[2], q.h.b[2]) < 0 ? [q.h] : []))
    if (!kes.length) { g.push(s); kaynak.push(no); acik = false; return }
    for (const { a, b, f: hiz } of kes) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / adim))
      for (let i = 1; i <= n; i++) { const t = i / n, X = a[0] + (b[0] - a[0]) * t, Y = a[1] + (b[1] - a[1]) * t, Z = a[2] + (b[2] - a[2]) * t; g.push(`${acik ? '' : 'G1'}X${f(X)}Y${f(Y)}Z${f(Z + yukseklik(h, X, Y))}${acik && hiz === F ? '' : `F${f(hiz)}`}`); kaynak.push(no); acik = true; F = hiz }
    }
  })
  return { gcode: g, kaynak }
}
