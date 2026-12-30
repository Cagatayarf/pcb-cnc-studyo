/** Clipper sarmalayıcısı. Dışarıda mm, içeride 0,1 µm tamsayı. */
import C from 'clipper-lib'
export type Nokta = { X: number; Y: number }
export type Yol = Nokta[]
export type Yollar = Yol[]
export const OLCEK = 10000
export const mm = (v: number) => v / OLCEK
export const tam = (v: number) => Math.round(v * OLCEK)
export const nk = (x: number, y: number): Nokta => ({ X: tam(x), Y: tam(y) })

function islem(tip: number, a: Yollar, b: Yollar = []): Yollar {
  const c = new C.Clipper(), s: Yollar = []
  c.StrictlySimple = true
  c.AddPaths(a, C.PolyType.ptSubject, true)
  if (b.length) c.AddPaths(b, C.PolyType.ptClip, true)
  c.Execute(tip, s, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero)
  return s
}
export const birlestir = (a: Yollar, b: Yollar = []) => islem(C.ClipType.ctUnion, a, b)
export const cikar = (a: Yollar, b: Yollar) => islem(C.ClipType.ctDifference, a, b)
export const kesistir = (a: Yollar, b: Yollar) => islem(C.ClipType.ctIntersection, a, b)
/** Çift-tek kuralıyla dolguyu normal yönlü çokgenlere çevirir. */
export function ciftTek(a: Yollar): Yollar {
  const c = new C.Clipper(), s: Yollar = []
  c.AddPaths(a, C.PolyType.ptSubject, true)
  c.Execute(C.ClipType.ctUnion, s, C.PolyFillType.pftEvenOdd, C.PolyFillType.pftEvenOdd)
  return s
}
const YAY = 0.004 * OLCEK
export function otele(a: Yollar, d: number): Yollar {
  const o = new C.ClipperOffset(2, YAY), s: Yollar = []
  o.AddPaths(a, C.JoinType.jtRound, C.EndType.etClosedPolygon)
  o.Execute(s, d * OLCEK)
  return s
}
export type Uc = 'round' | 'butt' | 'square'
/** Kalem çizgisini gerçek kalınlığıyla alana çevirir. */
export function cizgidenAlan(p: Yol, kalinlik: number, uc: Uc = 'round', kapali = false): Yollar {
  const o = new C.ClipperOffset(2, YAY), s: Yollar = []
  let q = p
  if (q.length === 1 || q.every(n => n.X === q[0].X && n.Y === q[0].Y)) q = [q[0], { X: q[0].X + 1, Y: q[0].Y }]
  o.AddPath(q, uc === 'round' ? C.JoinType.jtRound : C.JoinType.jtMiter,
    kapali ? C.EndType.etClosedLine : uc === 'round' ? C.EndType.etOpenRound : uc === 'butt' ? C.EndType.etOpenButt : C.EndType.etOpenSquare)
  o.Execute(s, (kalinlik / 2) * OLCEK)
  return s
}
export const alan = (p: Yol): number => C.Clipper.Area(p) / OLCEK / OLCEK
export const toplamAlan = (a: Yollar) => a.reduce((t, p) => t + alan(p), 0)

/** Bağlı bakır parçaları: her biri dış kontur + delikleri. */
export function adalar(a: Yollar): Yollar[] {
  const c = new C.Clipper(), t = new C.PolyTree(), s: Yollar[] = []
  c.AddPaths(a, C.PolyType.ptSubject, true)
  c.Execute(C.ClipType.ctUnion, t, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero)
  const gez = (d: any) => { for (const k of d.Childs()) { if (!k.IsHole()) s.push([k.Contour(), ...k.Childs().map((h: any) => h.Contour())]); gez(k) } }
  gez(t)
  return s
}
export type Kutu = { x0: number; y0: number; x1: number; y1: number }
export function kutu(a: Yollar): Kutu {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const p of a) for (const n of p) { if (n.X < x0) x0 = n.X; if (n.X > x1) x1 = n.X; if (n.Y < y0) y0 = n.Y; if (n.Y > y1) y1 = n.Y }
  return { x0: mm(x0), y0: mm(y0), x1: mm(x1), y1: mm(y1) }
}
export const kutuKesisir = (a: Kutu, b: Kutu, p = 0) => a.x0 - p <= b.x1 && b.x0 - p <= a.x1 && a.y0 - p <= b.y1 && b.y0 - p <= a.y1

/** Ölçüyü tol (mm) kadar bozmadan nokta azaltır (Douglas-Peucker). */
export function sadelestir(p: Yol, tol: number, kapali: boolean): Yol {
  if (p.length < 4) return p
  const q = kapali ? [...p, p[0]] : p, t2 = (tol * OLCEK) ** 2, tut = new Uint8Array(q.length)
  tut[0] = tut[q.length - 1] = 1
  const yigin: [number, number][] = []
  if (kapali) {
    let u = 0, e = -1
    q.forEach((n, i) => { const d = (n.X - q[0].X) ** 2 + (n.Y - q[0].Y) ** 2; if (d > e) { e = d; u = i } })
    tut[u] = 1; yigin.push([0, u], [u, q.length - 1])
  } else yigin.push([0, q.length - 1])
  while (yigin.length) {
    const [a, b] = yigin.pop()!
    let m = -1, md = t2
    for (let i = a + 1; i < b; i++) { const d = noktaParca2(q[i], q[a], q[b]); if (d > md) { md = d; m = i } }
    if (m > 0) { tut[m] = 1; yigin.push([a, m], [m, b]) }
  }
  const s = q.filter((_, i) => tut[i])
  if (kapali) s.pop()
  return s
}
export function noktaParca2(p: Nokta, a: Nokta, b: Nokta): number {
  const dx = b.X - a.X, dy = b.Y - a.Y, l = dx * dx + dy * dy
  const t = l ? Math.max(0, Math.min(1, ((p.X - a.X) * dx + (p.Y - a.Y) * dy) / l)) : 0
  return (p.X - a.X - t * dx) ** 2 + (p.Y - a.Y - t * dy) ** 2
}
export type Matris = [number, number, number, number, number, number]
export const carp = (m: Matris, n: Matris): Matris => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]]
/** mm biriminde dönüşüm uygular; aynalamada yönü düzeltir. */
export function donustur(a: Yollar, m: Matris): Yollar {
  const ters = m[0] * m[3] - m[1] * m[2] < 0
  return a.map(p => {
    const q = p.map(n => ({ X: Math.round(m[0] * n.X + m[2] * n.Y + m[4] * OLCEK), Y: Math.round(m[1] * n.X + m[3] * n.Y + m[5] * OLCEK) }))
    return ters ? q.reverse() : q
  })
}
/** Bezier ve yayları 5 µm hatayla parçalar. */
export function bezier(s: number[][], p0: number[], p1: number[], p2: number[], p3: number[], olcek = 1) {
  const d = Math.max(Math.hypot(p0[0] - 2 * p1[0] + p2[0], p0[1] - 2 * p1[1] + p2[1]), Math.hypot(p1[0] - 2 * p2[0] + p3[0], p1[1] - 2 * p2[1] + p3[1])) * olcek
  const n = Math.max(1, Math.min(200, Math.ceil(Math.sqrt((0.75 * d) / 0.005))))
  for (let i = 1; i <= n; i++) { const t = i / n, u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, e = t * t * t; s.push([a * p0[0] + b * p1[0] + c * p2[0] + e * p3[0], a * p0[1] + b * p1[1] + c * p2[1] + e * p3[1]]) }
}
