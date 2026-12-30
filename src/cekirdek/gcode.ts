import type { Takimyolu, Ayar } from './takimyolu'
const f = (v: number) => { const s = v.toFixed(3).replace(/\.?0+$/, ''); return s === '-0' ? '0' : s }

/** GRBL 1.1 için izolasyon G-code'u. Sıfır noktası: X/Y plaketin ön sol köşesi, Z bakırın üstü. */
export function gcodeUret(t: Takimyolu, a: Ayar, ad: string): string[] {
  const s = [`(${ad.replace(/[^\x20-\x7e]|[()]/g, '').slice(0, 40)} izolasyon)`, 'G21 G90 G17 G94', `G0 Z${f(a.guvenliZ)}`, `M3 S${Math.round(a.devir)}`, 'G4 P3']
  let x = '', y = ''
  for (const { n } of t.yollar) {
    x = f(n[0]); y = f(n[1])
    s.push(`G0 X${x} Y${y}`, `G1 Z${f(-a.derinlik)} F${f(a.dalma)}`)
    for (let i = 2; i < n.length; i += 2) {
      const nx = f(n[i]), ny = f(n[i + 1]); if (nx === x && ny === y) continue
      s.push(`${nx !== x ? 'X' + nx : ''}${ny !== y ? 'Y' + ny : ''}${i === 2 ? `F${f(a.ilerleme)}` : ''}`)
      x = nx; y = ny
    }
    s.push(`G0 Z${f(a.guvenliZ)}`)
  }
  s.push('M5', 'G0 X0 Y0', 'M30')
  return s
}

export type Vek = [number, number, number]
export type Hareket = { tur: 'bos' | 'kes'; a: Vek; b: Vek; f: number; satir: number } // f mm/dk; boşta 0
export type Olay = { tur: 'hareket'; h: Hareket } | { tur: 'prob'; h: Hareket } | { tur: 'bekle'; sn: number } | { tur: 'spindle'; acik: boolean } | { tur: 'ofset'; p: Partial<Record<'X' | 'Y' | 'Z', number>>; l: 2 | 20 } | { tur: 'son' }
export class GrblHatasi extends Error { constructor(public kod: number) { super('error:' + kod) } }

/** GRBL'in durumlu G-code yorumlayıcısı. Önizleme, süre, alan kontrolü ve sanal makine aynı sınıfı kullanır.
 *  Konumlar makine koordinatıdır: iş koordinatı + ofset. */
export class Yorumlayici {
  konum: Vek; ofset: Vek; f = 0; s = 0; g = 0; mutlak = true; inc = false; spindle = false
  constructor(konum: Vek = [0, 0, 0], ofset: Vek = [0, 0, 0]) { this.konum = [...konum]; this.ofset = [...ofset] }
  sifirla() { this.f = 0; this.s = 0; this.g = 0; this.mutlak = true; this.inc = false; this.spindle = false }
  satir(ham: string, no = 0): Olay[] {
    const t = ham.replace(/\([^)]*\)|;.*$/g, '').replace(/\s+/g, '').toUpperCase()
    if (!t || t === '%') return []
    const e: Record<string, number> = {}, G: number[] = [], M: number[] = []
    for (let i = 0; i < t.length;) {
      const m = /^([A-Z])([+-]?(?:\d+\.?\d*|\.\d+))/.exec(t.slice(i))
      if (!m) throw new GrblHatasi(/[A-Z]/.test(t[i]) ? 2 : 1)
      const v = +m[2]
      if (m[1] === 'G') G.push(v); else if (m[1] === 'M') M.push(v); else if ('XYZFSPLNIJRT'.includes(m[1])) e[m[1]] = v; else throw new GrblHatasi(20)
      i += m[0].length
    }
    let g53 = false, ozel = 0, hareket: number | null = null, mutlak = this.mutlak, carpan = this.inc ? 25.4 : 1
    for (const g of G) {
      if (g >= 0 && g <= 3) hareket = g
      else if (g === 38.2) ozel = 38.2; else if (g === 4) ozel = 4; else if (g === 10) ozel = 10; else if (g === 53) g53 = true
      else if (g === 20) carpan = 25.4; else if (g === 21) carpan = 1
      else if (g === 90) mutlak = true; else if (g === 91) mutlak = false
      else if (![17, 94, 54, 40, 49, 61, 80, 91.1].includes(g)) throw new GrblHatasi(20)
    }
    for (const m of M) if (![0, 1, 2, 3, 4, 5, 7, 8, 9, 30].includes(m)) throw new GrblHatasi(20)
    if (e.F !== undefined && e.F < 0) throw new GrblHatasi(4)
    const F = e.F !== undefined ? e.F * carpan : this.f, eksen = (['X', 'Y', 'Z'] as const).filter(k => e[k] !== undefined), s: Olay[] = []
    const kod = hareket ?? this.g
    if (((ozel === 38.2) || (!ozel && kod >= 1 && eksen.length)) && F === 0) throw new GrblHatasi(22)
    if (ozel === 38.2 && !eksen.length) throw new GrblHatasi(26)
    if (ozel === 4 && e.P === undefined) throw new GrblHatasi(28)
    if (ozel === 10 && (![2, 20].includes(e.L) || !eksen.length)) throw new GrblHatasi(e.L === undefined ? 28 : 20)
    this.f = F; this.inc = carpan !== 1; this.mutlak = mutlak; if (hareket !== null) this.g = hareket; if (e.S !== undefined) this.s = e.S
    for (const m of M) if (m >= 3 && m <= 5) { this.spindle = m !== 5; s.push({ tur: 'spindle', acik: m !== 5 }) }
    if (ozel === 4) s.push({ tur: 'bekle', sn: e.P })
    else if (ozel === 10) { const p: Partial<Record<'X' | 'Y' | 'Z', number>> = {}; for (const k of eksen) p[k] = e[k] * carpan; s.push({ tur: 'ofset', p, l: e.L as 2 | 20 }) }
    else if (eksen.length) {
      const b = [...this.konum] as Vek
      eksen.forEach(k => { const i = 'XYZ'.indexOf(k), v = e[k] * carpan; b[i] = g53 ? v : mutlak ? v + this.ofset[i] : b[i] + v })
      if (kod >= 2 && !ozel) { for (const p of yay([...this.konum] as Vek, b, kod === 2, e, carpan)) { s.push({ tur: 'hareket', h: { tur: 'kes', a: [...this.konum] as Vek, b: p, f: F, satir: no } }); this.konum = p } return this.bitir(s, M) }
      const h: Hareket = { tur: kod === 0 && ozel !== 38.2 ? 'bos' : 'kes', a: [...this.konum] as Vek, b, f: kod === 0 && ozel !== 38.2 ? 0 : F, satir: no }
      s.push(ozel === 38.2 ? { tur: 'prob', h } : { tur: 'hareket', h }); this.konum = b
    }
    return this.bitir(s, M)
  }
  private bitir(s: Olay[], M: number[]) {
    if (M.includes(2) || M.includes(30)) { this.spindle = false; this.g = 1; this.mutlak = true; s.push({ tur: 'son' }) }
    return s
  }
}
/** G2/G3: GRBL gibi kısa doğrulara böler (sapma 0,005 mm). */
function yay(a: Vek, b: Vek, cw: boolean, e: Record<string, number>, k: number): Vek[] {
  let i = (e.I ?? 0) * k, j = (e.J ?? 0) * k; const dx = b[0] - a[0], dy = b[1] - a[1]
  if (e.R !== undefined) {
    const r = e.R * k, d = Math.hypot(dx, dy); if (!d) throw new GrblHatasi(33)
    const q = 4 * r * r - d * d; if (q < -1e-6) throw new GrblHatasi(34)
    let h = -Math.sqrt(Math.max(0, q)) / d; if (!cw) h = -h; if (r < 0) h = -h; i = 0.5 * (dx - dy * h); j = 0.5 * (dy + dx * h)
  } else if (e.I === undefined && e.J === undefined) throw new GrblHatasi(35)
  const cx = a[0] + i, cy = a[1] + j, r = Math.hypot(i, j), r1 = Math.hypot(b[0] - cx, b[1] - cy); if (Math.abs(r - r1) > Math.max(0.005, 0.001 * r)) throw new GrblHatasi(33)
  const a0 = Math.atan2(-j, -i); let t = Math.atan2(b[1] - cy, b[0] - cx) - a0; if (cw) { if (t >= -5e-7) t -= 2 * Math.PI } else if (t <= 5e-7) t += 2 * Math.PI
  const n = Math.max(1, Math.ceil(Math.abs(t) / (2 * Math.acos(Math.max(0, 1 - 0.005 / Math.max(r, 0.005)))))), s: Vek[] = []
  for (let q = 1; q < n; q++) s.push([cx + r * Math.cos(a0 + (t * q) / n), cy + r * Math.sin(a0 + (t * q) / n), a[2] + ((b[2] - a[2]) * q) / n]); s.push(b); return s
}
export function hareketler(gcode: string[], bas: Vek = [0, 0, 5], ofset: Vek = [0, 0, 0]) {
  const y = new Yorumlayici(bas, ofset), h: Hareket[] = []; let bekle = 0
  gcode.forEach((s, i) => { for (const o of y.satir(s, i)) if (o.tur === 'hareket') h.push(o.h); else if (o.tur === 'bekle') bekle += o.sn })
  return { h, bekle }
}
