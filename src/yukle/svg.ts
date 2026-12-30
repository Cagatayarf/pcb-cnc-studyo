/** Küçük SVG okuyucu. DOM kullanmaz, bu yüzden işçide ve testte de çalışır. */
import { Matris, carp, cizgidenAlan, nk, bezier, birlestir, ciftTek, Yollar, Uc } from '../cekirdek/geo'
import { Boya, Kart, kartiCikar, YuklemeHatasi } from './ortak'

type Dugum = { ad: string; oz: Record<string, string>; cocuk: Dugum[] }
function xml(s: string): Dugum {
  const kok: Dugum = { ad: '#', oz: {}, cocuk: [] }, yigin = [kok]
  const r = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?[^>]*>|<\/([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g
  for (let m; (m = r.exec(s));) {
    if (m[1]) { if (yigin.length > 1) yigin.pop() } else if (m[2]) {
      const oz: Record<string, string> = {}
      for (const a of m[3].matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) oz[a[1]] = a[2] ?? a[3]
      const d = { ad: m[2].replace(/^svg:/, ''), oz, cocuk: [] }
      yigin[yigin.length - 1].cocuk.push(d)
      if (!m[4]) yigin.push(d)
    }
  }
  return kok
}
const BIRIM: Record<string, number> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, '': 25.4 / 96 }
function uzunluk(s?: string): { v: number; kesin: boolean } | null {
  const m = s?.trim().match(/^([\d.eE+-]+)\s*(mm|cm|in|pt|pc|px)?$/)
  return m ? { v: +m[1] * BIRIM[m[2] ?? ''], kesin: !!m[2] && m[2] !== 'px' } : null
}
const sayilar = (s = '') => (s.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number)
function donusum(s = ''): Matris {
  let m: Matris = [1, 0, 0, 1, 0, 0]
  for (const [, ad, a] of s.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const v = sayilar(a), r = ((v[0] ?? 0) * Math.PI) / 180
    if (ad === 'matrix') m = carp(m, v as Matris)
    else if (ad === 'translate') m = carp(m, [1, 0, 0, 1, v[0], v[1] ?? 0])
    else if (ad === 'scale') m = carp(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0])
    else if (ad === 'rotate') { const [x, y] = [v[1] ?? 0, v[2] ?? 0]; m = carp(carp(carp(m, [1, 0, 0, 1, x, y]), [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]), [1, 0, 0, 1, -x, -y]) }
    else if (ad === 'skewX') m = carp(m, [1, 0, Math.tan(r), 1, 0, 0])
    else if (ad === 'skewY') m = carp(m, [1, Math.tan(r), 0, 1, 0, 0])
  }
  return m
}
/** null: boya yok, true: beyaz, false: bakır */
function renk(s: string | undefined): boolean | null {
  if (!s || s === 'none' || s === 'transparent') return null
  s = s.trim().toLowerCase()
  if (s === 'white') return true
  let c: number[] | null = null
  const h = s.match(/^#([0-9a-f]{3,8})$/)
  if (h) c = h[1].length < 6 ? [...h[1]].slice(0, 3).map(x => parseInt(x + x, 16)) : [0, 2, 4].map(i => parseInt(h[1].slice(i, i + 2), 16))
  else if (s.startsWith('rgb')) c = sayilar(s)
  return c ? (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255 > 0.9 : false
}
type Parca = { n: number[][]; kapali: boolean }
export function yolCoz(d: string, olcek: number): Parca[] {
  const s: Parca[] = [], t = d.match(/[a-zA-Z]|[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []
  let i = 0, k = '', x = 0, y = 0, bx = 0, by = 0, sx = 0, sy = 0, onceki = '', p: Parca | null = null
  const sayi = () => +t[i++]
  while (i < t.length) {
    if (/[a-zA-Z]/.test(t[i])) k = t[i++]
    else if (!k) break
    else if (k === 'M') k = 'L'
    else if (k === 'm') k = 'l'
    const g = k === k.toLowerCase(), K = k.toUpperCase(), ox = g ? x : 0, oy = g ? y : 0
    if (K === 'Z') { if (p) p.kapali = true; x = bx; y = by; p = null; onceki = K; continue }
    if (K === 'M') { x = ox + sayi(); y = oy + sayi(); bx = x; by = y; p = { n: [[x, y]], kapali: false }; s.push(p); onceki = K; continue }
    if (!p) { p = { n: [[x, y]], kapali: false }; bx = x; by = y; s.push(p) }
    if (K === 'L') { x = ox + sayi(); y = oy + sayi(); p.n.push([x, y]) }
    else if (K === 'H') { x = ox + sayi(); p.n.push([x, y]) }
    else if (K === 'V') { y = oy + sayi(); p.n.push([x, y]) }
    else if (K === 'C' || K === 'S') {
      const c1 = K === 'C' ? [ox + sayi(), oy + sayi()] : 'CS'.includes(onceki) ? [2 * x - sx, 2 * y - sy] : [x, y]
      const c2 = [ox + sayi(), oy + sayi()], e = [ox + sayi(), oy + sayi()]
      bezier(p.n, [x, y], c1, c2, e, olcek); [sx, sy] = c2; [x, y] = e
    } else if (K === 'Q' || K === 'T') {
      const q = K === 'Q' ? [ox + sayi(), oy + sayi()] : 'QT'.includes(onceki) ? [2 * x - sx, 2 * y - sy] : [x, y]
      const e = [ox + sayi(), oy + sayi()]
      bezier(p.n, [x, y], [x + (2 / 3) * (q[0] - x), y + (2 / 3) * (q[1] - y)], [e[0] + (2 / 3) * (q[0] - e[0]), e[1] + (2 / 3) * (q[1] - e[1])], e, olcek);
      [sx, sy] = q; [x, y] = e
    } else if (K === 'A') {
      const rx = Math.abs(sayi()), ry = Math.abs(sayi()), a = (sayi() * Math.PI) / 180
      // "0 01 10" gibi bitişik bayraklar
      const bayrak = () => { const v = t[i]; if (v.length > 1 && /^[01]/.test(v)) { t[i] = v.slice(1); return v[0] === '1' } i++; return v === '1' }
      const buyuk = bayrak(), yon = bayrak(), ex = ox + sayi(), ey = oy + sayi()
      yay(p.n, x, y, rx, ry, a, buyuk, yon, ex, ey, olcek); x = ex; y = ey
    } else break
    onceki = K
  }
  return s
}
function yay(s: number[][], x1: number, y1: number, rx: number, ry: number, f: number, buyuk: boolean, yon: boolean, x2: number, y2: number, olcek: number) {
  if (!rx || !ry) { s.push([x2, y2]); return }
  const c = Math.cos(f), q = Math.sin(f), dx = (x1 - x2) / 2, dy = (y1 - y2) / 2, a = c * dx + q * dy, b = -q * dx + c * dy
  const l = (a * a) / (rx * rx) + (b * b) / (ry * ry)
  if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l) }
  const n = rx * rx * ry * ry - rx * rx * b * b - ry * ry * a * a, m = rx * rx * b * b + ry * ry * a * a
  const k = (buyuk === yon ? -1 : 1) * Math.sqrt(Math.max(0, m ? n / m : 0)), cx = (k * rx * b) / ry, cy = (-k * ry * a) / rx
  const X = c * cx - q * cy + (x1 + x2) / 2, Y = q * cx + c * cy + (y1 + y2) / 2
  const t1 = Math.atan2((b - cy) / ry, (a - cx) / rx); let d = Math.atan2((-b - cy) / ry, (-a - cx) / rx) - t1
  if (yon && d < 0) d += 2 * Math.PI; if (!yon && d > 0) d -= 2 * Math.PI
  const r = Math.max(rx, ry) * olcek, N = Math.max(2, Math.ceil(Math.abs(d) / (2 * Math.acos(Math.max(0, 1 - 0.005 / Math.max(r, 0.006))))))
  for (let i = 1; i <= N; i++) { const t = t1 + (d * i) / N, u = rx * Math.cos(t), v = ry * Math.sin(t); s.push([c * u - q * v + X, q * u + c * v + Y]) }
}
type Stil = Record<string, string>
const MIRAS = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'fill-rule', 'fill-opacity', 'stroke-opacity', 'visibility']

export function svgOku(metin: string, ad = 'kart.svg'): Kart {
  const kok = xml(metin).cocuk.find(d => d.ad === 'svg')
  if (!kok) throw new YuklemeHatasi('Bu dosya geçerli bir SVG değil.')
  const vb = sayilar(kok.oz.viewBox), w = uzunluk(kok.oz.width), h = uzunluk(kok.oz.height)
  let m: Matris, kesin = false
  if (vb.length === 4) {
    const s = w ? w.v / vb[2] : h ? h.v / vb[3] : BIRIM.px; kesin = !!(w?.kesin || h?.kesin)
    m = [s, 0, 0, -s, -vb[0] * s, vb[1] * s]
  } else m = [BIRIM.px, 0, 0, -BIRIM.px, 0, 0]
  const boyalar: Boya[] = [], idler = new Map<string, Dugum>()
  const topla = (d: Dugum) => { if (d.oz.id) idler.set(d.oz.id, d); d.cocuk.forEach(topla) }; topla(kok)
  const gez = (d: Dugum, m: Matris, st: Stil, derin: number) => {
    if (['defs', 'clipPath', 'mask', 'symbol', 'title', 'desc', 'metadata', 'style', 'text'].includes(d.ad) && derin < 100) return
    const yerel: Stil = { ...st }, bildirim: Stil = {}
    for (const [k, v] of Object.entries(d.oz)) bildirim[k] = v
    for (const p of (d.oz.style ?? '').split(';')) { const i = p.indexOf(':'); if (i > 0) bildirim[p.slice(0, i).trim()] = p.slice(i + 1).trim() }
    for (const k of MIRAS) if (bildirim[k] && bildirim[k] !== 'inherit') yerel[k] = bildirim[k]
    if (bildirim.display === 'none' || yerel.visibility === 'hidden') return
    if (d.oz.transform) m = carp(m, donusum(d.oz.transform))
    const o = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), n = (k: string) => { const v = parseFloat(d.oz[k] ?? '0'); return isNaN(v) ? 0 : v }
    let y: Parca[] = []
    if (d.ad === 'path') y = yolCoz(d.oz.d ?? '', o)
    else if (d.ad === 'circle' || d.ad === 'ellipse') {
      const rx = d.ad === 'circle' ? n('r') : n('rx'), ry = d.ad === 'circle' ? rx : n('ry'), x = n('cx'), yy = n('cy')
      if (rx && ry) y = yolCoz(`M${x - rx},${yy}A${rx},${ry} 0 1 0 ${x + rx},${yy}A${rx},${ry} 0 1 0 ${x - rx},${yy}Z`, o)
    } else if (d.ad === 'rect') {
      const x = n('x'), yy = n('y'), W = n('width'), H = n('height'), r = Math.min(n('rx') || n('ry'), W / 2, H / 2)
      y = r ? yolCoz(`M${x + r},${yy}H${x + W - r}A${r},${r} 0 0 1 ${x + W},${yy + r}V${yy + H - r}A${r},${r} 0 0 1 ${x + W - r},${yy + H}H${x + r}A${r},${r} 0 0 1 ${x},${yy + H - r}V${yy + r}A${r},${r} 0 0 1 ${x + r},${yy}Z`, o)
        : [{ n: [[x, yy], [x + W, yy], [x + W, yy + H], [x, yy + H]], kapali: true }]
    } else if (d.ad === 'line') y = [{ n: [[n('x1'), n('y1')], [n('x2'), n('y2')]], kapali: false }]
    else if (d.ad === 'polyline' || d.ad === 'polygon') { const v = sayilar(d.oz.points), q: number[][] = []; for (let i = 0; i + 1 < v.length; i += 2) q.push([v[i], v[i + 1]]); if (q.length) y = [{ n: q, kapali: d.ad === 'polygon' }] }
    else if (d.ad === 'use' && derin < 20) { const h = idler.get((d.oz.href ?? d.oz['xlink:href'] ?? '').slice(1)); if (h) { const mm: Matris = carp(m, [1, 0, 0, 1, n('x'), n('y')]); if (h.ad === 'symbol') h.cocuk.forEach(c => gez(c, mm, yerel, derin + 1)); else gez(h, mm, yerel, derin + 1) } }
    if (y.length) boyala(boyalar, y.map(p => ({ kapali: p.kapali, n: p.n.map(([a, b]) => nk(m[0] * a + m[2] * b + m[4], m[1] * a + m[3] * b + m[5])) })),
      yerel['fill-opacity'] && +yerel['fill-opacity'] === 0 ? null : renk(yerel.fill ?? 'black'), yerel['fill-rule'] === 'evenodd',
      yerel['stroke-opacity'] && +yerel['stroke-opacity'] === 0 ? null : renk(yerel.stroke), parseFloat(yerel['stroke-width'] ?? '1') * o, (yerel['stroke-linecap'] ?? 'butt') as Uc)
    d.cocuk.forEach(c => gez(c, m, yerel, derin + 1))
  }
  gez(kok, m, {}, 0)
  return kartiCikar(ad, boyalar, kesin, 'SVG')
}
/** Dolgu ve çizgiyi boya listesine ekler. PDF okuyucu da kullanır. */
export function boyala(boyalar: Boya[], y: { n: { X: number; Y: number }[]; kapali: boolean }[], dolgu: boolean | null, tekCift: boolean, cizgi: boolean | null, kalinlik: number, uc: Uc) {
  if (dolgu !== null) {
    const p = y.map(q => q.n).filter(q => q.length > 2)
    if (p.length) boyalar.push({ beyaz: dolgu, alan: tekCift ? ciftTek(p) : birlestir(p) })
  }
  if (cizgi !== null && kalinlik > 0.005) for (const q of y) {
    const kapali = q.kapali && q.n.length > 2
    // kendi üstüne binen çizgi alanları birleşsin
    const alan: Yollar = birlestir(cizgidenAlan(q.n, kalinlik, uc, kapali))
    boyalar.push({ beyaz: cizgi, alan, ince: kalinlik <= 0.3 ? { yol: q.n, kapali } : undefined })
  }
}
