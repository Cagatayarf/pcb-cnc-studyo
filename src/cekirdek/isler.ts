/** Karttan iş listesi: her uç için ayrı bir parça. Parçalar arasında makine durur, uç değişir, yükseklik yeniden ölçülür. */
import { Yol, Yollar, alan, cizgidenAlan, donustur, mm, nk, otele, sadelestir } from './geo'
import { Ayar, Takimyolu, Yerlesim, izolasyon, yerlesimMatrisi } from './takimyolu'
import { gcodeUret, GrblHatasi, Hareket, Vek, Yorumlayici, hareketler } from './gcode'
import { Profil, sureler } from './hareket'
import type { Kart } from '../yukle/ortak'

export type Tur = 'kazima' | 'delik' | 'kesim' | 'hazir'
export type Takilan = { tip: 'V' | 'matkap' | 'freze' | 'bilinmiyor'; cap: number; aci: number; ad: string }
export type Parca = { tur: Tur; ad: string; uc: Takilan; gcode: string[]; genislik: number }
export type Ayarlar = {
  kazima: Ayar & { acik: boolean }
  delik: { acik: boolean; gaga: number; dalma: number; devir: number; uclar: Record<string, number> } // çap grubu → matkap
  kesim: { acik: boolean; uc: number; paso: number; ilerleme: number; dalma: number; devir: number; tirnak: number; tirnakEn: number; tirnakKalinlik: number }
  pim: { cap: number; derinlik: number } // çift yüzde merkezleme pimi; derinlik plaketin altına
}
/** Çift yüz: önce alt yüz (pim delikleri + kazıma), kart çevrilir, sonra üst yüz (kazıma + delik + kesim). */
export type CiftYuz = { sira: 'ilk' | 'ikinci'; plaketBoy: number }
/** Hepsi başlangıç değeri, gerçek makinede denenmedi. */
export const VARSAYILAN: Ayarlar = {
  kazima: { acik: true, uc: 0.2, aci: 30, derinlik: 0.1, gecis: 2, ortusme: 0.4, ilerleme: 200, dalma: 60, devir: 10000, guvenliZ: 2 },
  delik: { acik: true, gaga: 0.6, dalma: 60, devir: 10000, uclar: {} },
  kesim: { acik: true, uc: 2, paso: 0.4, ilerleme: 150, dalma: 40, devir: 10000, tirnak: 4, tirnakEn: 3, tirnakKalinlik: 0.6 },
  pim: { cap: 3, derinlik: 3 },
}
export const DELIK_PAYI = 0.3, KESIM_PAYI = 0.2, EN_BUYUK_MATKAP = 3.2 // mm
const say = (v: number, n = 1) => v.toFixed(n).replace('.', ',')
export const grup = (cap: number) => (Math.round(cap * 10) / 10).toFixed(1)
export const freze = (d: { cap: number; x2?: number }) => d.x2 !== undefined || d.cap > EN_BUYUK_MATKAP
/** Matkapla açılacak çap grupları ve adetleri. */
export function delikGruplari(k: Kart) { const g = new Map<string, number>(); for (const d of k.delikler) if (!freze(d)) g.set(grup(d.cap), (g.get(grup(d.cap)) ?? 0) + 1); return [...g].sort((a, b) => +a[0] - +b[0]) }

const f = (v: number) => { const s = v.toFixed(3).replace(/\.?0+$/, ''); return s === '-0' ? '0' : s }
const bas = (ad: string, z: number, devir: number) => [`(${ad})`, 'G21 G90 G17 G94', `G0 Z${f(z)}`, `M3 S${Math.round(devir)}`, 'G4 P3']
const SON = ['M5', 'G0 X0 Y0', 'M30']
type N = { x: number; y: number }
function enYakinSira(d: N[]): N[] { const k = [...d], s: N[] = []; let x = 0, y = 0; while (k.length) { let e = Infinity, i = 0; k.forEach((q, j) => { const u = (q.x - x) ** 2 + (q.y - y) ** 2; if (u < e) { e = u; i = j } }); const [q] = k.splice(i, 1); s.push(q); x = q.x; y = q.y } return s }

/** Gagalayarak delme: her dalışta biraz derine in, talaşı boşaltmak için yüzeye çık. */
export function delmeGcode(d: N[], derinlik: number, a: Ayarlar['delik'], z: number, ad: string): string[] {
  const s = bas(ad, z, a.devir)
  for (const q of enYakinSira(d)) {
    s.push(`G0 X${f(q.x)} Y${f(q.y)}`)
    for (let i = 0; i < derinlik - 1e-6; i += a.gaga) { if (i) s.push('G0 Z0.3', `G0 Z${f(-i + 0.1)}`); s.push(`G1 Z${f(-Math.min(derinlik, i + a.gaga))} F${f(a.dalma)}`) }
    s.push(`G0 Z${f(z)}`)
  }
  return [...s, ...SON]
}
/** Tırnak aralıkları (yay uzunluğu olarak): önce en uzun düz kenarların ortasına. */
export function tirnaklar(p: Yol, n: number, en: number): [number, number][] {
  if (n < 1) return []
  const L: number[] = [], b: number[] = []; let t = 0; p.forEach((q, i) => { const r = p[(i + 1) % p.length], l = Math.hypot(r.X - q.X, r.Y - q.Y) / 1e4; b.push(t); L.push(l); t += l })
  n = Math.min(n, Math.floor(t / (2 * en))); const adet = L.map(() => 0), s: [number, number][] = []
  for (let k = 0; k < n; k++) { let e = 0, i = -1; L.forEach((l, j) => { const v = l / (adet[j] + 1); if (v > e && v > en * 1.5) { e = v; i = j } }); if (i < 0) break; adet[i]++ }
  if (adet.reduce((a, c) => a + c, 0) < n) { for (let k = 0; k < n; k++) { const o = ((k + 0.5) / n) * t; s.push([o - en / 2, o + en / 2]) } return s }
  adet.forEach((c, i) => { for (let k = 0; k < c; k++) { const o = b[i] + (L[i] * (k + 1)) / (c + 1); s.push([o - en / 2, o + en / 2]) } })
  return s
}
/** Kapalı ya da açık yolu kat kat keser; tırnak yerlerinde yukarıda kalır. */
function katKat(p: Yol, kapali: boolean, D: number, a: Ayarlar['kesim'], z: number, tir: [number, number][], tirZ: number): string[] {
  const n: { x: number; y: number; t: number }[] = []; let t = 0
  const q = (kapali ? [...p, p[0]] : p).map(v => [mm(v.X), mm(v.Y)])
  q.forEach(([x, y], i) => {
    if (i) { const [x0, y0] = q[i - 1], l = Math.hypot(x - x0, y - y0); for (const c of tir.flat().filter(c => c > t + 1e-6 && c < t + l - 1e-6).sort((u, v) => u - v)) n.push({ x: x0 + ((x - x0) * (c - t)) / l, y: y0 + ((y - y0) * (c - t)) / l, t: c }); t += l }
    n.push({ x, y, t })
  })
  const tirnakta = (o: number) => tir.some(([b, s]) => o > b && o < s), s = [`G0 X${f(n[0].x)} Y${f(n[0].y)}`], kat = Math.max(1, Math.ceil(D / a.paso - 1e-6))
  let sonZ = NaN; const inis = (v: number) => { if (v !== sonZ) { s.push(`G1 Z${f(v)} F${f(a.dalma)}`); sonZ = v; return true } return false }
  for (let k = 1; k <= kat; k++) {
    const d = -(D * k) / kat, sira = kapali || k % 2 ? n : [...n].reverse()
    for (let i = 0; i < sira.length; i++) {
      if (!i) { inis(sira.length > 1 && tirnakta((sira[0].t + sira[1].t) / 2) ? Math.max(d, tirZ) : d); continue }
      const v = inis(tirnakta((sira[i - 1].t + sira[i].t) / 2) ? Math.max(d, tirZ) : d)
      s.push(`G1 X${f(sira[i].x)} Y${f(sira[i].y)}${v || i === 1 ? ` F${f(a.ilerleme)}` : ''}`)
    }
  }
  s.push(`G0 Z${f(z)}`); return s
}
export type IsSonucu = { yol: Takimyolu; parcalar: Parca[]; acilamayan: string[]; engel?: string }
/** Pim delikleri çevirme ekseninin üstündedir (x = kartın ortası): kart sağdan sola çevrilince kendi üstlerine düşerler. */
export function pimYerleri(k: Kart, yer: Yerlesim, a: Ayarlar): N[] { const r = (yer.aci % 180 ? k.en : k.boy) / 2 + a.kesim.uc + a.pim.cap / 2 + 2; return [{ x: yer.x, y: yer.y - r }, { x: yer.x, y: yer.y + r }] }
/** Öteki yüzün yerleşimi: x = yer.x ekseninde aynadaki görüntü. */
export const oteyuz = (y: Yerlesim): Yerlesim => ({ ...y, ayna: !y.ayna, aci: (360 - y.aci) % 360 })
export function isleriUret(k: Kart, yer: Yerlesim, a: Ayarlar, kalinlik: number, cift?: CiftYuz): IsSonucu {
  const M = yerlesimMatrisi(yer, k.en, k.boy), z = a.kazima.guvenliZ, yol = izolasyon(donustur(k.bakir, M), a.kazima), p: Parca[] = [], acilamayan: string[] = [], ad = k.ad.replace(/[^\x20-\x7e]|[()]/g, '').slice(0, 30), sonYuz = cift?.sira !== 'ilk'; let engel: string | undefined
  if (cift?.sira === 'ilk') {
    const n = pimYerleri(k, yer, a), pay = a.pim.cap / 2 + 1.5
    if (n[0].y < pay || n[1].y > cift.plaketBoy - pay) engel = `Merkezleme pimleri plakete sığmıyor. Kart ortadayken plaketin boyu en az ${Math.ceil(n[1].y - n[0].y + 2 * pay)} mm olmalı.`
    p.push({ tur: 'delik', ad: 'Merkezleme delikleri', genislik: a.pim.cap, uc: { tip: 'matkap', cap: a.pim.cap, aci: 0, ad: `${say(a.pim.cap)} mm matkap` }, gcode: delmeGcode(n, kalinlik + a.pim.derinlik, a.delik, z, `${ad} pim`) })
  }
  if (a.kazima.acik) p.push({ tur: 'kazima', ad: 'Yolları kazıma', genislik: yol.genislik, uc: { tip: 'V', cap: a.kazima.uc, aci: a.kazima.aci, ad: a.kazima.aci ? `${a.kazima.aci}° V uç` : `${say(a.kazima.uc, 2)} mm düz uç` }, gcode: gcodeUret(yol, a.kazima, ad) })
  const at = (x: number, y: number) => ({ x: M[0] * x + M[2] * y + M[4], y: M[1] * x + M[3] * y + M[5] })
  const kes: string[] = [], D = kalinlik + KESIM_PAYI, c = a.kesim
  if (a.delik.acik && sonYuz) {
    const m = new Map<number, N[]>()
    for (const d of k.delikler) if (!freze(d)) { const g = grup(d.cap), u = a.delik.uclar[g] ?? Math.max(0.3, +g); m.set(u, [...(m.get(u) ?? []), at(d.x, d.y)]) }
    for (const [u, d] of [...m].sort((x, y) => x[0] - y[0])) p.push({ tur: 'delik', ad: `${d.length} delik`, genislik: u, uc: { tip: 'matkap', cap: u, aci: 0, ad: `${say(u)} mm matkap` }, gcode: delmeGcode(d, kalinlik + DELIK_PAYI, a.delik, z, `${ad} delik ${u} mm`) })
    let dar = 0
    for (const d of k.delikler) if (freze(d)) {
      if (d.cap < c.uc - 0.05) { dar++; continue }
      const n = at(d.x, d.y), o = d.x2 === undefined ? n : at(d.x2, d.y2!), r = (d.cap - c.uc) / 2, orta = [nk(n.x, n.y), nk(o.x, o.y)]
      if (r < 0.03) kes.push(...katKat(orta, false, D, c, z, [], 0))
      else for (const q of cizgidenAlan(orta, 2 * r)) kes.push(...katKat(sadelestir(q, 0.004, true), true, D, c, z, [], 0))
    }
    if (dar) acilamayan.push(`${dar} oval ya da büyük delik ${say(c.uc)} mm frezeye dar geliyor, açılmayacak. Daha ince bir freze seç.`)
  }
  if (c.acik && sonYuz) {
    const tz = -(kalinlik - c.tirnakKalinlik), en = c.tirnakEn + c.uc, ekle = (q: Yollar) => { for (const y of q) if (Math.abs(alan(y)) > 0.01) { const u = sadelestir(y, 0.004, true); kes.push(...katKat(u, true, D, c, z, tirnaklar(u, c.tirnak, en), tz)) } }
    for (const y of donustur(k.icKesim, M)) { const o = otele([y], -c.uc / 2); if (o.length) ekle(o); else acilamayan.push(`Kart içindeki bir kesik ${say(c.uc)} mm frezeye dar geliyor, kesilmeyecek.`) }
    ekle(otele(donustur([k.kenar], M), c.uc / 2).slice(0, 1))
  }
  if (kes.length) p.push({ tur: 'kesim', ad: c.acik ? 'Kartı kesip çıkarma' : 'Büyük delikler', genislik: c.uc, uc: { tip: 'freze', cap: c.uc, aci: 0, ad: `${say(c.uc)} mm freze` }, gcode: [...bas(`${ad} kesim ${c.uc} mm`, z, c.devir), ...kes, ...SON] })
  return { yol, parcalar: p, acilamayan, engel }
}
export type Is = Parca & { h: Hareket[]; sure: Float64Array; toplam: number; bekle: number; bas: number; t0: number } // bas, t0: bütün iş içindeki yeri
export function isKur(p: Parca[], profil: Profil): Is[] {
  let b = 0, t = 0
  return p.map(x => { const { h, bekle } = hareketler(x.gcode, [5, 5, 5]), sure = sureler(h, profil), toplam = (sure.at(-1) ?? 0) + bekle, s = { ...x, h, sure, toplam, bekle, bas: b, t0: t }; b += h.length; t += toplam; return s })
}

/** Hazır G-code: temizler, desteklenmeyen satırı söyler, uç değiştirme satırlarında (M0, M1, M6) parçalara böler. */
export function hazirGcode(ad: string, metin: string): Parca[] {
  const p: Parca[] = [], y = new Yorumlayici([0, 0, 5]); let s: string[] = [], kesti = false
  const kapat = () => { if (kesti) p.push({ tur: 'hazir', ad: `${p.length + 1}. bölüm`, genislik: 0.25, uc: { tip: 'bilinmiyor', cap: 1, aci: 30, ad: `${p.length + 1}. bölümün ucu` }, gcode: [...s, ...(y.spindle || !/^M(2|30)$/.test(s.at(-1) ?? '') ? ['M5', 'M30'] : [])] }); s = []; kesti = false }
  metin.split(/\r?\n/).forEach((ham, i) => {
    const t = ham.replace(/\([^)]*\)|;.*$/g, '').replace(/\s+/g, '').toUpperCase().replace(/^N\d+/, '')
    if (!t || t === '%') return
    if (t[0] === '$') throw new Error(`${i + 1}. satır makine ayarı değiştiriyor (${t.slice(0, 20)}). Güvenlik için açılmadı.`)
    if (t.length > 79) throw new Error(`${i + 1}. satır GRBL için çok uzun.`)
    if (/M0*[016](?!\d)/.test(t)) {
      const once = { f: y.f, s: y.s, mut: y.mutlak, inc: y.inc, sp: y.spindle, k: [...y.konum] as Vek, g: y.g }
      if (!kesti) return
      if (once.k[2] < 0) throw new Error(`${i + 1}. satırda uç bakırın içindeyken duruluyor. Bu dosya güvenle bölünemez.`)
      kapat(); const o = once.inc ? 25.4 : 1
      s = [`G21G90G17G94`, `G0X${f(once.k[0])}Y${f(once.k[1])}`, `G0Z${f(once.k[2])}`, `${once.inc ? 'G20' : 'G21'}${once.mut ? 'G90' : 'G91'}${once.f ? `F${f(once.f / o)}` : ''}S${f(once.s)}`, ...(once.sp ? ['M3', 'G4P3'] : []), ...(once.g ? [`G${once.g > 1 ? 1 : once.g}`] : [])]
      return
    }
    try { if (y.satir(t, i).some(o => o.tur === 'hareket' && o.h.tur === 'kes')) kesti = true } catch (e) { if (e instanceof GrblHatasi) throw new Error(`${i + 1}. satır desteklenmiyor: ${ham.trim().slice(0, 40)}`); throw e }
    s.push(t)
  })
  kapat(); if (!p.length) throw new Error('Dosyada kesim hareketi bulunamadı.')
  if (p.length === 1) { p[0].ad = ad; p[0].uc.ad = 'Dosyanın istediği uç' }
  return p
}
