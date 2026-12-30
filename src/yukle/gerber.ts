/** Gerber (RS-274X/X2) ve Excellon okuyucu. Katmanlar aynı koordinat sistemindedir, birlikte yüklenir. */
import { Yollar, Yol, Matris, alan, birlestir, cikar, cizgidenAlan, donustur, nk, tam } from '../cekirdek/geo'
import { Boya, Delik, Kart, kartiCikar, YuklemeHatasi } from './ortak'

export type KatmanTuru = 'alt' | 'ust' | 'kenar' | 'delik' | 'diger'
const arti = (p: Yol) => (alan(p) < 0 ? [...p].reverse() : p)
const tasi = (a: Yollar, x: number, y: number): Yollar => { const X = tam(x), Y = tam(y); return a.map(p => p.map(n => ({ X: n.X + X, Y: n.Y + Y }))) }
const cokgen = (n: number, cap: number, x = 0, y = 0, aci = 0): Yol => Array.from({ length: n }, (_, i) => { const a = (i / n) * 2 * Math.PI + (aci * Math.PI) / 180; return nk(x + (cap / 2) * Math.cos(a), y + (cap / 2) * Math.sin(a)) })
const daire = (cap: number, x = 0, y = 0): Yol => cokgen(Math.max(16, Math.min(180, Math.ceil(Math.PI / Math.acos(1 - Math.min(0.5, 0.003 / (cap / 2)))))), cap, x, y)
const dortgen = (w: number, h: number, x = 0, y = 0): Yol => [nk(x - w / 2, y - h / 2), nk(x + w / 2, y - h / 2), nk(x + w / 2, y + h / 2), nk(x - w / 2, y + h / 2)]
const dondur = (a: Yollar, d: number): Yollar => { if (!d) return a; const r = (d * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return donustur(a, [c, s, -s, c, 0, 0] as Matris) }

export function katmanTuru(ad: string, m: string): KatmanTuru {
  if (/^\s*M48\b/m.test(m.slice(0, 2000))) return 'delik'
  const f = /TF\.FileFunction,([^*]+)/.exec(m)?.[1] ?? ''
  if (/^Copper/i.test(f)) return /Bot/i.test(f) ? 'alt' : /Top/i.test(f) ? 'ust' : 'diger'
  if (/^Profile/i.test(f)) return 'kenar'
  if (f) return 'diger'
  if (/\.(gbl|bot)$|b[._-]?cu|bottom.*copper|copper.*bottom/i.test(ad)) return 'alt'
  if (/\.(gtl|top)$|f[._-]?cu|top.*copper|copper.*top/i.test(ad)) return 'ust'
  if (/\.(gko|gm1|gml|gm|oln)$|edge|outline|profile|board.?shape/i.test(ad)) return 'kenar'
  return 'diger'
}

/** Aperture makrosundaki aritmetik: + - x / ve parantez, $n değişkenleri. */
function hesapla(s: string, d: Record<string, number>): number {
  let i = 0
  const cimri = (): number => { if (s[i] === '-') { i++; return -cimri() } if (s[i] === '+') { i++; return cimri() } if (s[i] === '(') { i++; const v = topla(); i++; return v }
    const m = /^(\$\d+|\d*\.?\d+|\d+\.?)/.exec(s.slice(i)); if (!m) throw new YuklemeHatasi('Gerber makrosu okunamadı.'); i += m[0].length; return m[0][0] === '$' ? d[m[0].slice(1)] ?? 0 : +m[0] }
  const carp = (): number => { let v = cimri(); while (/[xX/]/.test(s[i] ?? '')) { const o = s[i++], w = cimri(); v = o === '/' ? v / w : v * w } return v }
  const topla = (): number => { let v = carp(); while (s[i] === '+' || s[i] === '-') { const o = s[i++], w = carp(); v = o === '+' ? v + w : v - w } return v }
  return topla()
}
function makro(govde: string[], prm: number[], k: number): Yollar {
  const d: Record<string, number> = {}; prm.forEach((v, i) => (d[i + 1] = v)); let s: Yollar = []
  for (const ham of govde) {
    const b = ham.replace(/\s+/g, ''); if (!b || /^0(\D|$)/.test(ham.trim())) continue
    const at = /^\$(\d+)=(.+)$/.exec(b); if (at) { d[at[1]] = hesapla(at[2], d); continue }
    const p = b.split(',').map(x => hesapla(x, d)), [tip] = p; let y: Yollar, isik = p[1]
    if (tip === 1) y = dondur([daire(p[2] * k, p[3] * k, p[4] * k)], p[5] ?? 0)
    else if (tip === 20 || tip === 2) y = dondur(cizgidenAlan([nk(p[3] * k, p[4] * k), nk(p[5] * k, p[6] * k)], p[2] * k, 'butt'), p[7] ?? 0)
    else if (tip === 21) y = dondur([dortgen(p[2] * k, p[3] * k, p[4] * k, p[5] * k)], p[6] ?? 0)
    else if (tip === 22) y = dondur([dortgen(p[2] * k, p[3] * k, (p[4] + p[2] / 2) * k, (p[5] + p[3] / 2) * k)], p[6] ?? 0)
    else if (tip === 4) { const n = p[2], q: Yol = []; for (let i = 0; i < n; i++) q.push(nk(p[3 + 2 * i] * k, p[4 + 2 * i] * k)); y = dondur([q], p[5 + 2 * n] ?? 0) }
    else if (tip === 5) y = dondur([cokgen(p[2], p[5] * k, p[3] * k, p[4] * k)], p[6] ?? 0)
    else if (tip === 7) { isik = 1; const [, x, yy, dd, ic, g, r] = p; y = dondur(cikar(cikar([daire(dd * k, x * k, yy * k)], [daire(ic * k, x * k, yy * k)]), [dortgen(dd * k, g * k, x * k, yy * k), dortgen(g * k, dd * k, x * k, yy * k)]), r ?? 0) }
    else throw new YuklemeHatasi(`Gerber makrosunda desteklenmeyen şekil var (${tip}).`)
    y = y.map(arti); s = isik ? birlestir(s, y) : cikar(s, y)
  }
  return s
}
type Aciklik = { sekil: Yollar; cap: number | null } // cap: yalnızca düz daire
/** Dışbükey kabuk: yuvarlak olmayan uçla çizilen çizgi için. */
function kabuk(p: Yol): Yol {
  const q = [...p].sort((a, b) => a.X - b.X || a.Y - b.Y), c = (o: any, a: any, b: any) => (a.X - o.X) * (b.Y - o.Y) - (a.Y - o.Y) * (b.X - o.X)
  const yari = (d: Yol) => { const s: Yol = []; for (const n of d) { while (s.length > 1 && c(s[s.length - 2], s[s.length - 1], n) <= 0) s.pop(); s.push(n) } s.pop(); return s }
  return [...yari(q), ...yari(q.reverse())]
}
export function gerberOku(m: string, kenar = false): Boya[] {
  const s: Boya[] = [], uc = new Map<number, Aciklik>(), makrolar = new Map<string, string[]>()
  let k = 1, bas = true, on = 4, art = 6, artimli = false, x = 0, y = 0, sec: Aciklik | null = null, mod = 1, cok = true, bolge = false, beyaz = false, son = 0
  let iz: number[][] = [], kontur: number[][] = [], tekrar: { x: number; y: number; i: number; j: number; bas: number } | null = null
  const sayi = (t: string) => { const e = t[0] === '-' ? -1 : 1; t = t.replace(/^[+-]/, ''); if (t.includes('.')) return e * +t * k; if (!bas) t = t.padEnd(on + art, '0'); return (e * +t * k) / 10 ** art }
  const koy = (a: Yollar, ek: Partial<Boya> = {}) => { if (a.length) s.push({ beyaz, silgi: beyaz, alan: a, kenar, ...ek }) }
  const izBitir = () => {
    if (iz.length > 1 && sec) {
      const p = iz.map(n => nk(n[0], n[1])), kapali = p.length > 3 && p[0].X === p[p.length - 1].X && p[0].Y === p[p.length - 1].Y
      if (sec.cap !== null) { if (sec.cap > 0 || kenar) koy(cizgidenAlan(p, Math.max(sec.cap, 0.02)), kenar ? { ince: { yol: kapali ? p.slice(0, -1) : p, kapali } } : {}) }
      else { const a: Yollar = []; for (let i = 1; i < iz.length; i++) for (const c of sec.sekil) a.push(kabuk([...tasi([c], iz[i - 1][0], iz[i - 1][1])[0], ...tasi([c], iz[i][0], iz[i][1])[0]])); koy(birlestir(a)) }
    }
    iz = []
  }
  const konturBitir = () => { if (kontur.length > 2) { const p = arti(kontur.map(n => nk(n[0], n[1]))); koy([p], kenar ? { ince: { yol: p, kapali: true } } : {}) } kontur = [] }
  const yay = (x1: number, y1: number, i: number, j: number): number[][] => {
    const cw = mod === 2; let cx = x + i, cy = y + j
    if (!cok) { let e = Infinity; for (const a of [1, -1]) for (const b of [1, -1]) { const X = x + a * Math.abs(i), Y = y + b * Math.abs(j), h = Math.abs(Math.hypot(x - X, y - Y) - Math.hypot(x1 - X, y1 - Y)); let t = Math.atan2(y1 - Y, x1 - X) - Math.atan2(y - Y, x - X); if (cw) t = -t; t = (t + 4 * Math.PI) % (2 * Math.PI); if (t <= Math.PI / 2 + 0.01 && h < e) { e = h; cx = X; cy = Y } } }
    const r = Math.hypot(x - cx, y - cy), a0 = Math.atan2(y - cy, x - cx); let t = Math.atan2(y1 - cy, x1 - cx) - a0
    if (cw) { if (t >= -1e-9) t -= 2 * Math.PI } else if (t <= 1e-9) t += 2 * Math.PI
    const n = Math.max(2, Math.ceil(Math.abs(t) / Math.max(0.02, 2 * Math.acos(Math.max(0.5, 1 - 0.004 / Math.max(r, 0.01)))))), q: number[][] = []
    for (let a = 1; a < n; a++) q.push([cx + r * Math.cos(a0 + (t * a) / n), cy + r * Math.sin(a0 + (t * a) / n)]); q.push([x1, y1]); return q
  }
  const uygula = (t: string) => {
    if (/^G0?4/.test(t) || !t) return
    if (/^M0?[02]/.test(t)) { izBitir(); return }
    for (const g of t.match(/G\d+/g) ?? []) { const n = +g.slice(1); if (n >= 1 && n <= 3) { mod = n } else if (n === 36) { izBitir(); bolge = true; kontur = [] } else if (n === 37) { konturBitir(); bolge = false } else if (n === 74) cok = false; else if (n === 75) cok = true; else if (n === 70) k = 25.4; else if (n === 71) k = 1; else if (n === 90) artimli = false; else if (n === 91) artimli = true }
    t = t.replace(/G\d+/g, ''); if (!t) return
    const e: Record<string, string> = {}; for (const q of t.matchAll(/([XYIJD])([+-]?[\d.]+)/g)) e[q[1]] = q[2]
    let D = e.D !== undefined ? +e.D : son
    if (D >= 10) { izBitir(); sec = uc.get(D) ?? null; if (!sec) throw new YuklemeHatasi(`Gerber dosyasında tanımsız uç kullanılmış (D${D}).`); return }
    if (e.X === undefined && e.Y === undefined && e.D === undefined) return
    const nx = e.X === undefined ? x : sayi(e.X) + (artimli ? x : 0), ny = e.Y === undefined ? y : sayi(e.Y) + (artimli ? y : 0); son = D
    if (D === 1) {
      const p = mod === 1 ? [[nx, ny]] : yay(nx, ny, e.I ? sayi(e.I) : 0, e.J ? sayi(e.J) : 0)
      if (bolge) { if (!kontur.length) kontur.push([x, y]); kontur.push(...p) } else { if (!iz.length) iz.push([x, y]); iz.push(...p) }
    } else if (D === 2) { if (bolge) konturBitir(); else izBitir() }
    else if (D === 3) { izBitir(); if (sec) koy(tasi(sec.sekil, nx, ny)) }
    x = nx; y = ny
  }
  const uzatma = (parca: string[]) => {
    const t = parca[0]
    if (t.startsWith('AM')) { makrolar.set(t.slice(2).trim(), parca.slice(1)); return }
    for (const c of parca) {
      if (c.startsWith('FS')) { const f = /FS([LT])([AI])X(\d)(\d)/.exec(c); if (f) { bas = f[1] === 'L'; artimli = f[2] === 'I'; on = +f[3]; art = +f[4] } }
      else if (c.startsWith('MO')) k = c.includes('IN') ? 25.4 : 1
      else if (c.startsWith('LP')) { izBitir(); beyaz = c[2] === 'C' }
      else if (c.startsWith('AD')) {
        const a = /^ADD(\d+)([^,]+),?(.*)$/.exec(c); if (!a) continue
        const p = a[3] ? a[3].split('X').map(Number) : [], v = p.map(q => q * k); let sekil: Yollar, cap: number | null = null, delik = 0
        if (a[2] === 'C') { sekil = v[0] > 0 ? [daire(v[0])] : []; delik = v[1] ?? 0; if (!delik) cap = v[0] }
        else if (a[2] === 'R') { sekil = [dortgen(v[0], v[1])]; delik = v[2] ?? 0 }
        else if (a[2] === 'O') { const w = Math.min(v[0], v[1]), u = (Math.max(v[0], v[1]) - w) / 2, yat = v[0] > v[1]; sekil = cizgidenAlan([nk(yat ? -u : 0, yat ? 0 : -u), nk(yat ? u : 0, yat ? 0 : u)], w); delik = v[2] ?? 0 }
        else if (a[2] === 'P') { sekil = [cokgen(p[1], v[0], 0, 0, p[2] ?? 0)]; delik = v[3] ?? 0 }
        else { const g = makrolar.get(a[2]); if (!g) throw new YuklemeHatasi(`Gerber dosyasında tanımsız makro var (${a[2]}).`); sekil = makro(g, p, k) }
        if (delik > 0) sekil = cikar(sekil, [daire(delik)])
        uc.set(+a[1], { sekil, cap })
      } else if (c.startsWith('SR')) {
        izBitir()
        if (tekrar) { const t = tekrar, o = s.slice(t.bas); for (let i = 0; i < t.x; i++) for (let j = 0; j < t.y; j++) if (i || j) for (const b of o) s.push({ ...b, alan: tasi(b.alan, i * t.i, j * t.j), ince: b.ince && { ...b.ince, yol: tasi([b.ince.yol], i * t.i, j * t.j)[0] } }); tekrar = null }
        const f = /SRX(\d+)Y(\d+)I([\d.]+)J([\d.]+)/.exec(c); if (f && +f[1] * +f[2] > 1) tekrar = { x: +f[1], y: +f[2], i: +f[3] * k, j: +f[4] * k, bas: s.length }
      } else if (c.startsWith('AB') || /^LM[^N]|^LR0*[1-9]|^LS(?!1(\.0*)?$)/.test(c)) throw new YuklemeHatasi('Bu Gerber dosyası henüz okunamayan bir özellik kullanıyor (blok uç ya da uç döndürme). Aynı kartı PDF ya da SVG olarak dışa aktar.')
    }
  }
  for (const q of m.replace(/[\r\n]+/g, '').matchAll(/%([^%]*)%|([^*%]+)\*/g)) q[1] !== undefined ? uzatma(q[1].split('*').filter(Boolean)) : uygula(q[2].trim())
  izBitir(); if (tekrar) uzatma(['SR'])
  return s
}
export function excellonOku(m: string): Delik[] {
  let k = 1, art = 3, on = 3, sonSifir = false, cap = 0, x = 0, y = 0, frez = false, indi = false; const uc = new Map<number, number>(), s: Delik[] = []
  const f = /FORMAT=\{(\d):(\d)\/[^}]*?(suppress (leading|trailing) zeros|keep zeros)?\}/i.exec(m)
  const sayi = (t: string) => { if (t.includes('.')) return +t * k; const e = t[0] === '-' ? -1 : 1; t = t.replace(/^[+-]/, ''); return (e * +(sonSifir ? t.padEnd(on + art, '0') : t) * k) / 10 ** art }
  for (const ham of m.split(/\r?\n/)) {
    const l = ham.trim(); if (!l || l[0] === ';') continue
    if (/^(METRIC|INCH|M71|M72)/.test(l)) { const i = /^(INCH|M72)/.test(l); k = i ? 25.4 : 1; if (i) { on = 2; art = 4 } if (f) { on = +f[1]; art = +f[2] } if (/,LZ/.test(l)) sonSifir = true; const o = /,(0+)\.(0+)/.exec(l); if (o) { on = o[1].length; art = o[2].length } continue }
    const T = /^T0*(\d+)/.exec(l); if (T) { const c = /C([\d.]+)/.exec(l); if (c) uc.set(+T[1], +c[1] * k); else if (+T[1]) { if (!uc.has(+T[1])) throw new YuklemeHatasi(`Delik dosyasında ${T[1]} numaralı matkabın çapı yok.`); cap = uc.get(+T[1])! } continue }
    if (/^G00/.test(l)) frez = true; else if (/^G05/.test(l)) frez = false; else if (/^M15/.test(l)) indi = true; else if (/^M1[67]/.test(l)) indi = false
    const [a, b] = l.split('G85'), oku = (t: string) => { const X = /X([+-]?[\d.]+)/.exec(t), Y = /Y([+-]?[\d.]+)/.exec(t); if (!X && !Y) return false; if (X) x = sayi(X[1]); if (Y) y = sayi(Y[1]); return true }
    const x0 = x, y0 = y; if (!oku(a)) continue
    if (b) { const x1 = x, y1 = y; oku(b); s.push({ x: x1, y: y1, cap, x2: x, y2: y }) }
    else if (frez) { if (indi) { if (/^G0?[23]/.test(l)) throw new YuklemeHatasi('Delik dosyasında yay biçiminde oval delik var, okunamıyor.'); s.push({ x: x0, y: y0, cap, x2: x, y2: y }) } }
    else s.push({ x, y, cap })
  }
  return s
}
/** İki bakır katmanı da seçildiyse ikisini de okur. */
export function gerberKartlar(dosyalar: { ad: string; metin: string }[]): { alt: Kart | null; ust: Kart | null } {
  const t = dosyalar.map(d => katmanTuru(d.ad, d.metin)), biri = gerberKart(dosyalar), s: { alt: Kart | null; ust: Kart | null } = { alt: null, ust: null }; s[biri.yuz] = biri
  if (t.includes('alt') && t.includes('ust')) s.ust = gerberKart(dosyalar.filter((_, i) => t[i] !== 'alt'))
  return s
}
export function gerberKart(dosyalar: { ad: string; metin: string }[]): Kart {
  const k = dosyalar.map(d => ({ ...d, tur: katmanTuru(d.ad, d.metin) })), alt = k.filter(d => d.tur === 'alt'), ust = k.filter(d => d.tur === 'ust'); let bakir = alt[0] ?? ust[0]
  if (!bakir) { const d = k.filter(q => q.tur === 'diger' && /%FS|%MO/.test(q.metin) && !/FileFunction/.test(q.metin)); if (d.length === 1) bakir = d[0] }
  if (!bakir) throw new YuklemeHatasi('Bakır katmanı bulunamadı. Bakır (.gbl), kart kenarı (.gm1 ya da .gko) ve delik (.drl) dosyalarını birlikte seç.')
  const kenar = k.filter(d => d.tur === 'kenar').flatMap(d => gerberOku(d.metin, true)), delik = k.filter(d => d.tur === 'delik').flatMap(d => excellonOku(d.metin))
  const ad = bakir.ad.replace(/\.[^.]+$/, '').replace(/[-_.](B|F)[._]Cu$/i, '')
  return { ...kartiCikar(ad, [...gerberOku(bakir.metin), ...kenar], true, 'Gerber', delik), yuz: bakir.tur === 'ust' ? 'ust' : 'alt' }
}
