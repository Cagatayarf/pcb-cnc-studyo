import { describe, expect, it } from 'vitest'
import { hareketler } from '../src/cekirdek/gcode'
import { PROFIL, alanKontrol } from '../src/cekirdek/hareket'
import { CiftYuz, VARSAYILAN, isKur, isleriUret, oteyuz, pimYerleri } from '../src/cekirdek/isler'
import { Harita, haritaHatasi, izgara, kesimBolgesi, sira, yukseklik, yuzeyeUydur } from '../src/cekirdek/yuzey'
import { projeOku, projeYaz } from '../src/cekirdek/proje'
import { yerlesimMatrisi } from '../src/cekirdek/takimyolu'
import { svgKart } from './yardim'
const egri = (x: number, y: number) => 0.004 * (x - 50) - 0.003 * (y - 35), yer = { x: 50, y: 35, aci: 0, ayna: true }
describe('yükseklik haritası', () => {
  const p = isKur(isleriUret(svgKart('led-555'), yer, VARSAYILAN, 1.5).parcalar, PROFIL)[0], b = kesimBolgesi(p.h)!, g = izgara(b, 12), h: Harita = { ...g, z: g.y.map(y => g.x.map(x => egri(x, y))) }
  it('ızgara bölgeyi kaplar, sıra her noktaya bir kez uğrar', () => { expect(g.x[0]).toBe(b.x0); expect(g.x.at(-1)).toBeCloseTo(b.x1, 9); expect(Math.max(...g.x.slice(1).map((x, i) => x - g.x[i]))).toBeLessThanOrEqual(12); const s = sira(g); expect(new Set(s.map(q => q.i + '/' + q.j)).size).toBe(g.x.length * g.y.length); for (let i = 1; i < s.length; i++) expect(Math.abs(s[i].i - s[i - 1].i) + Math.abs(s[i].j - s[i - 1].j)).toBe(1) })
  it('kazıma derinliği eğri yüzeyde her yerde aynı; X/Y yolu değişmez; satırlar kısa', () => {
    const u = yuzeyeUydur(p.gcode, h), y = hareketler(u.gcode, [5, 5, 5]).h, kes = y.filter(m => m.tur === 'kes'); expect(kes.length).toBeGreaterThan(p.h.length)
    for (const m of kes) { const [X, Y, Z] = m.b; if (Z - egri(X, Y) < -0.05) expect(Z - egri(X, Y)).toBeCloseTo(-VARSAYILAN.kazima.derinlik, 2) }
    const boy = (q: typeof y) => q.reduce((t, m) => t + Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]), 0); expect(boy(y)).toBeCloseTo(boy(p.h), 0); expect(y.at(-1)!.b.slice(0, 2)).toEqual(p.h.at(-1)!.b.slice(0, 2)); expect(u.kaynak.length).toBe(u.gcode.length); expect(u.gcode.every(q => q.length < 79)).toBe(true); expect(alanKontrol(y.map(m => ({ ...m, a: [m.a[0] - 143, m.a[1] - 114, m.a[2] - 47] as any, b: [m.b[0] - 143, m.b[1] - 114, m.b[2] - 47] as any })), PROFIL)).toBeNull()
  })
  it('ara değer, kenar dışı ve hatalı harita', () => { expect(yukseklik(h, 50, 35)).toBeCloseTo(0, 6); expect(yukseklik(h, -99, -99)).toBeCloseTo(egri(b.x0, b.y0), 6); expect(haritaHatasi(h, 2)).toBeNull(); expect(haritaHatasi({ ...h, z: h.z.map((r, i) => r.map(v => v + (i ? 0 : 1.4))) }, 2)).toMatch(/oynadığını/); expect(haritaHatasi({ ...h, z: h.z.map(r => r.map(() => 0.4)) }, 0.8)).toMatch(/yakın/) })
})
describe('çift yüz', () => {
  const k = svgKart('led-555'), c = (s: CiftYuz['sira'], plaketBoy = 70) => isleriUret(k, s === 'ilk' ? yer : oteyuz(yer), VARSAYILAN, 1.5, { sira: s, plaketBoy })
  it('kart çevrilince iki yüzün delikleri üst üste gelir, her açıda', () => { for (const aci of [0, 90, 180, 270]) { const a = { ...yer, aci }, A = yerlesimMatrisi(a, 45, 35), B = yerlesimMatrisi(oteyuz(a), 45, 35), u = (M: any, x: number, y: number) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]; for (const d of k.delikler) { const p = u(A, d.x, d.y), q = u(B, d.x, d.y); expect(2 * yer.x - p[0]).toBeCloseTo(q[0], 6); expect(p[1]).toBeCloseTo(q[1], 6) } } })
  it('ilk yüz pim deliği ve kazıma, ikinci yüz kazıma, delik ve kesim', () => { const a = c('ilk'), b = c('ikinci'); expect(a.parcalar.map(p => p.tur)).toEqual(['delik', 'kazima']); expect(b.parcalar[0].tur).toBe('kazima'); expect(b.parcalar.at(-1)!.tur).toBe('kesim'); expect(a.engel).toBeUndefined(); expect(c('ilk', 50).engel).toMatch(/en az \d+ mm/) })
  it('pimler eksende, kesimin dışında; proje iki yüzü saklar', () => { const n = pimYerleri(k, yer, VARSAYILAN); for (const q of n) { expect(q.x).toBe(50); expect(Math.abs(q.y - 35) - 1.5 - VARSAYILAN.kesim.uc).toBeGreaterThan(k.boy / 2) } const p = projeOku(projeYaz({ ad: 'x', katmanlar: { alt: k, ust: k }, yuz: 'alt', yer, plaket: { w: 100, h: 70, k: 1.5 }, ayarlar: VARSAYILAN, hazir: null })); expect(p.katmanlar.ust?.delikler.length).toBe(k.delikler.length); expect(p.ayarlar.pim).toEqual(VARSAYILAN.pim) })
})
