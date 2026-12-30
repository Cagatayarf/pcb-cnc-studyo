import { describe, expect, it } from 'vitest'
import { AYAR, KARTLAR, svgKart } from './yardim'
import { izolasyon, kesimGenisligi, sigacakDerinlik, yerlesimMatrisi } from '../src/cekirdek/takimyolu'
import { donustur, kutu, nk, cizgidenAlan, kesistir, toplamAlan, birlestir } from '../src/cekirdek/geo'
import { gcodeUret, hareketler, Yorumlayici } from '../src/cekirdek/gcode'
import { alanKontrol, PROFIL, sureler } from '../src/cekirdek/hareket'
const kare = (x: number, y: number, w: number, h: number) => [nk(x, y), nk(x + w, y), nk(x + w, y + h), nk(x, y + h)]
describe('geometri', () => {
  it('V uç kesim genişliği', () => { expect(kesimGenisligi(AYAR)).toBeCloseTo(0.2 + 0.2 * Math.tan(Math.PI / 12), 6); expect(sigacakDerinlik(0.25, AYAR)!).toBeCloseTo(0.0933, 3); expect(sigacakDerinlik(0.15, AYAR)).toBeNull() })
  it('dar aralığı ölçüsüyle bildirir, geniş aralığı bildirmez', () => {
    const t = izolasyon([kare(0, 0, 5, 5), kare(5.15, 0, 5, 5), kare(12, 0, 5, 5)], AYAR)
    expect(t.ada).toBe(3); expect(t.dar.length).toBe(1); expect(t.dar[0].aralik).toBeCloseTo(0.15, 3); expect(t.dar[0].x).toBeCloseTo(5.075, 2)
  })
  it('aynalama bakırın yönünü bozmaz', () => {
    const b = donustur([kare(0, 0, 10, 4)], yerlesimMatrisi({ x: 50, y: 30, aci: 90, ayna: true }, 10, 4)), k = kutu(b)
    expect(toplamAlan(b)).toBeCloseTo(40, 3); expect(k.x1 - k.x0).toBeCloseTo(4, 3); expect((k.y0 + k.y1) / 2).toBeCloseTo(30, 3)
  })
  it('kuponda tam olarak 0,15 0,20 ve 0,25 mm aralıklar kazınamaz', () => {
    expect(izolasyon(svgKart('ayar-kuponu').bakir, AYAR).dar.map(d => +d.aralik.toFixed(2))).toEqual([0.15, 0.2, 0.25])
  })
})
describe.each(KARTLAR)('%s yolu', k => {
  const b = svgKart(k).bakir, t = izolasyon(b, AYAR)
  it('kesim bakır yolun içine girmez', () => {
    const w = t.genislik, kesik = birlestir(t.yollar.flatMap(({ n }) => { const p = []; for (let i = 0; i < n.length; i += 2) p.push(nk(n[i], n[i + 1])); return cizgidenAlan(p, w) }))
    expect(toplamAlan(kesistir(kesik, b)) / toplamAlan(b)).toBeLessThan(0.006)
  })
  it('G-code baştan sona okunur, kesimler hep doğru derinlikte, boş gidişler havada', () => {
    const g = gcodeUret(t, AYAR, k), { h } = hareketler(g)
    expect(Math.max(...g.map(s => s.length))).toBeLessThan(70)
    for (const x of h) if (x.b[0] !== x.a[0] || x.b[1] !== x.a[1]) expect(x.b[2]).toBeCloseTo(x.tur === 'bos' ? AYAR.guvenliZ : -AYAR.derinlik, 6)
    const kes = h.filter(x => x.tur === 'kes' && x.a[2] === x.b[2]).reduce((s, x) => s + Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]), 0)
    expect(kes / t.uzunluk).toBeCloseTo(1, 2); expect(g.at(-3)).toBe('M5')
  })
})
describe('süre ve alan', () => {
  it('tek hareketin süresi elle hesapla aynı', () => {
    const { h } = hareketler(['G1 X100 F600'], [0, 0, 0]); const v = 10, a = 100
    expect(sureler(h, PROFIL)[0]).toBeCloseTo(100 / v + v / a, 6)
  })
  it('alan dışı boş hareket, dalma ve güvenli Z yakalanır', () => {
    const o: [number, number, number] = [-100, -100, -47.5], bak = (s: string) => alanKontrol(hareketler([s], [-100, -100, -40], o).h, PROFIL)
    expect(bak('G0 X90 Y90')).toBeNull(); expect(bak('G0 X101')?.eksen).toBe('X'); expect(bak('G1 Z-13 F50')?.eksen).toBe('Z'); expect(bak('G0 Z48')?.eksen).toBe('Z'); expect(bak('G0 Y-70')?.deger).toBeCloseTo(-3)
  })
  it('yorumlayıcı GRBL hata kodlarını verir', () => {
    const y = new Yorumlayici()
    for (const [s, n] of [['G1 X1', 22], ['G5', 20], ['X', 2], ['5', 1], ['G4', 28]] as const) expect(() => y.satir(s)).toThrow('error:' + n)
  })
})
