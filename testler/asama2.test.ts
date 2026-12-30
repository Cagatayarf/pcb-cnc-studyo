import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { KARTLAR, svgKart } from './yardim'
import { excellonOku, gerberKart, gerberOku } from '../src/yukle/gerber'
import { adalar, birlestir, cikar, kesistir, kutu, mm, nk, toplamAlan } from '../src/cekirdek/geo'
import { VARSAYILAN, delikGruplari, hazirGcode, isKur, isleriUret, tirnaklar } from '../src/cekirdek/isler'
import { PROFIL } from '../src/cekirdek/hareket'
import { hareketler } from '../src/cekirdek/gcode'
import { projeOku, projeYaz } from '../src/cekirdek/proje'
const gerber = (k: string) => gerberKart(readdirSync(`public/ornekler/gerber/${k}`).filter(f => !f.endsWith('job')).map(ad => ({ ad, metin: readFileSync(`public/ornekler/gerber/${k}/${ad}`, 'latin1') })))
const YER = { x: 50, y: 35, aci: 0, ayna: true }
describe.each(KARTLAR)('%s Gerber', k => {
  const g = gerber(k), s = svgKart(k)
  it('SVG ile aynı bakır, ölçü ve delikler', () => {
    expect(g.en).toBeCloseTo(s.en, 1); expect(g.boy).toBeCloseTo(s.boy, 1); expect(g.yuz).toBe('alt'); expect(g.kenarBulundu).toBe(true)
    expect(adalar(g.bakir).length).toBe(adalar(s.bakir).length); expect(g.delikler.length).toBe(s.delikler.length)
    // Delikler SVG'de bakır sayılıyor; farkı ölçmeden önce iki yanı da doldurulmuş kabul et
    expect((toplamAlan(cikar(g.bakir, s.bakir)) + toplamAlan(cikar(s.bakir, g.bakir))) / toplamAlan(s.bakir)).toBeLessThan(0.01)
    for (const d of g.delikler) expect(s.delikler.some(q => Math.hypot(q.x - d.x, q.y - d.y) < 0.02 && Math.abs(q.cap - d.cap) < 0.02)).toBe(true)
  })
})
describe('Gerber ayrıntıları', () => {
  const bas = '%FSLAX24Y24*%%MOIN*%%LPD*%'
  it('inç, bölge, temizleme ve yay', () => {
    const b = gerberOku(bas + '%ADD10C,0.1*%G36*X0Y0D02*G01*X10000D01*Y10000D01*X0D01*Y0D01*G37*%LPC*%D10*X5000Y5000D03*%LPD*%G75*X20000Y0D02*G03*X20000Y0I5000J0D01*M02*')
    expect(b.length).toBe(3); expect(toplamAlan(b[0].alan)).toBeCloseTo(645.16, 1); expect(b[1].beyaz).toBe(true); expect(toplamAlan(b[1].alan)).toBeCloseTo((Math.PI * 2.54 ** 2) / 4, 1)
    expect(toplamAlan(b[2].alan)).toBeCloseTo(Math.PI * 25.4 * 2.54, 0)
  })
  it('makro aritmetiği, delikli uç ve tekrar', () => {
    const b = gerberOku('%FSLAX33Y33*%%MOMM*%%AMK*$3=$1x2*21,1,$3,$2-1,0,0,0*%%ADD10K,2X4*%%ADD11C,3X1*%%SRX2Y3I10J10*%D10*X0Y0D03*%SR*%D11*X0Y50000D03*M02*')
    expect(b.length).toBe(7); expect(toplamAlan(b[0].alan)).toBeCloseTo(12, 3); expect(toplamAlan(b[6].alan)).toBeCloseTo(Math.PI * 2, 1); expect(kutu(b.slice(0, 6).flatMap(x => x.alan)).y1).toBeCloseTo(21.5, 2)
  })
  it('temizleme dairesi delik sanılmaz, iç kesik bulunur', () => {
    const c = '%TF.FileFunction,Copper,L2,Bot*%%FSLAX33Y33*%%MOMM*%%ADD10C,1*%%LPD*%G36*X1000Y1000D02*G01*X19000D01*Y19000D01*X1000D01*Y1000D01*G37*%LPC*%D10*X5000Y5000D03*M02*'
    const e = '%TF.FileFunction,Profile,NP*%%FSLAX33Y33*%%MOMM*%%ADD10C,0.1*%D10*X0Y0D02*G01*X20000D01*Y20000D01*X0D01*Y0D01*X10000Y10000D02*X15000D01*Y15000D01*X10000D01*Y10000D01*M02*'
    const k = gerberKart([{ ad: 'a', metin: c }, { ad: 'b', metin: e }]); expect(k.en).toBeCloseTo(20); expect(k.delikler.length).toBe(0); expect(k.icKesim.length).toBe(1); expect(toplamAlan(k.bakir)).toBeCloseTo(324 - Math.PI / 4, 1)
  })
  it('Excellon: ondalıksız inç, oval delik, eksik çap', () => {
    const d = excellonOku('M48\nINCH,TZ\nT1C0.0400\n%\nT1\nX10000Y5000\nY10000\nX0Y0G85X2000Y0\nM30'); expect(d.length).toBe(3); expect(d[0]).toMatchObject({ x: 25.4, y: 12.7 }); expect(d[1].y).toBeCloseTo(25.4); expect(d[2].x2).toBeCloseTo(5.08); expect(d[0].cap).toBeCloseTo(1.016)
    expect(excellonOku('M48\nMETRIC,LZ\nT1C1\n%\nT1\nX01Y0205\n')[0]).toMatchObject({ x: 10, y: 20.5 }); expect(() => excellonOku('M48\nMETRIC\n%\nT5\nX1Y1')).toThrow(/çapı/)
  })
  it('yalnızca delik dosyası gelirse ne eksik söyler', () => expect(() => gerberKart([{ ad: 'x.drl', metin: 'M48\n' }])).toThrow(/Bakır katmanı bulunamadı/))
})
describe.each(KARTLAR)('%s iş listesi', k => {
  const kart = svgKart(k), r = isleriUret(kart, YER, VARSAYILAN, 1.5), is = isKur(r.parcalar, PROFIL)
  it('sıra kazıma, ince matkaptan kalına, en son kesim', () => {
    const t = r.parcalar.map(p => p.tur); expect(t[0]).toBe('kazima'); expect(t.at(-1)).toBe('kesim'); const m = r.parcalar.filter(p => p.tur === 'delik').map(p => p.uc.cap); expect(m).toEqual([...m].sort((a, b) => a - b)); expect(m.length).toBe(delikGruplari(kart).length); expect(r.acilamayan).toEqual([])
  })
  it('her delik yerinde ve tam derinlikte; uç bakırın içinde yatay gitmez', () => {
    const dip = is.filter(p => p.tur === 'delik').flatMap(p => p.h.filter(h => h.b[2] < -1.79).map(h => h.b))
    const yer = [...new Set(dip.map(b => b[0].toFixed(2) + ',' + b[1].toFixed(2)))]; expect(yer.length).toBe(kart.delikler.length)
    for (const p of is.filter(q => q.tur === 'delik')) for (const h of p.h) if (h.a[0] !== h.b[0] || h.a[1] !== h.b[1]) expect(Math.min(h.a[2], h.b[2])).toBeGreaterThanOrEqual(2)
    for (const d of kart.delikler) expect(dip.some(b => Math.hypot(b[0] - (50 - (d.x - kart.en / 2)), b[1] - (35 + d.y - kart.boy / 2)) < 0.01)).toBe(true)
  })
  it('dış kesim karta girmez, tırnaklar kalır, kat derinliği aşılmaz', () => {
    const p = is.at(-1)!, x0 = 50 - kart.en / 2, x1 = 50 + kart.en / 2, y0 = 35 - kart.boy / 2, y1 = 35 + kart.boy / 2; let tirnak = 0
    for (const h of p.h) if (h.tur === 'kes') {
      const [x, y] = [(h.a[0] + h.b[0]) / 2, (h.a[1] + h.b[1]) / 2], uzak = Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)); expect(uzak).toBeGreaterThan(0.985); expect(uzak).toBeLessThan(1.015); expect(h.b[2]).toBeGreaterThanOrEqual(-1.701)
      if (Math.abs(h.b[2] + 0.9) < 1e-6 && h.a[2] === h.b[2]) { tirnak++; expect(Math.hypot(h.b[0] - h.a[0], h.b[1] - h.a[1])).toBeCloseTo(5, 2) }
      if (h.a[2] > h.b[2] && h.a[2] <= 0) expect(h.a[2] - h.b[2]).toBeLessThan(0.81)
    }
    expect(tirnak).toBe(12) // 4 tırnak, son üç katta
  })
  it('işler birbirine eklenince sıra ve süre tutar', () => { for (let i = 1; i < is.length; i++) { expect(is[i].bas).toBe(is[i - 1].bas + is[i - 1].h.length); expect(is[i].t0).toBeCloseTo(is[i - 1].t0 + is[i - 1].toplam) } for (const p of is) { expect(p.gcode.slice(-3)).toEqual(['M5', 'G0 X0 Y0', 'M30']); expect(Math.max(...p.gcode.map(s => s.length))).toBeLessThan(75) } })
})
describe('özel delikler', () => {
  const kart = { ...svgKart('led-555'), delikler: [{ x: 10, y: 10, cap: 4 }, { x: 20, y: 10, cap: 2, x2: 25, y2: 10 }, { x: 30, y: 10, cap: 1.2, x2: 32, y2: 10 }] }
  it('büyük ve oval delik frezeyle, dar olan bildirilir', () => { const r = isleriUret(kart, YER, { ...VARSAYILAN, kesim: { ...VARSAYILAN.kesim, acik: false } }, 1.5); expect(r.parcalar.map(p => p.tur)).toEqual(['kazima', 'kesim']); expect(r.acilamayan[0]).toMatch(/^1 oval/)
    const h = hareketler(r.parcalar[1].gcode).h.filter(x => x.tur === 'kes' && x.b[2] < 0); expect(Math.max(...h.map(x => Math.hypot(x.b[0] - 62.5, x.b[1] - 27.5)).filter(v => v < 3))).toBeCloseTo(1, 2) })
  it('yuvarlak kartta tırnaklar eşit aralıklı', () => { const p = Array.from({ length: 90 }, (_, i) => nk(20 * Math.cos((i / 45) * Math.PI), 20 * Math.sin((i / 45) * Math.PI))), t = tirnaklar(p, 4, 5); expect(t.length).toBe(4); expect(t[1][0] - t[0][0]).toBeCloseTo((2 * Math.PI * 20) / 4, 0) })
})
describe('hazır G-code', () => {
  it('uç değiştirmede böler, durumu korur', () => {
    const p = hazirGcode('d.nc', '%\nN10 G21 G90 (baş)\nM3 S9000\nG0 Z3\nG0 X10 Y10\nG1 Z-0.1 F100\nG1 X20\nG0 Z3\nM5\nT2 M6\nM3\nG0 X30\nG1 Z-1\nG0 Z3\nM5\nM30\n'); expect(p.length).toBe(2)
    const { h } = hareketler(p[1].gcode, [5, 5, 5]); expect(h.at(-1)!.b).toEqual([30, 10, 3]); expect(h.find(x => x.b[2] === -1)!.f).toBe(100)
  })
  it('yay GRBL gibi açılır; tam daire ve R', () => {
    const L = (g: string) => { const { h } = hareketler([g], [10, 0, 0]); return { l: h.reduce((s, x) => s + Math.hypot(x.b[0] - x.a[0], x.b[1] - x.a[1]), 0), b: h.at(-1)!.b } }
    expect(L('G3 X10 Y0 I-10 J0 F100').l).toBeCloseTo(62.8, 0); expect(L('G3 X0 Y10 R10 F100').l).toBeCloseTo(15.7, 1); expect(L('G2 X0 Y10 R10 F100').b).toEqual([0, 10, 0]); expect(L('G2 X0 Y10 I-10 J0 F100').l).toBeCloseTo(47.1, 0)
  })
  it('anlamadığı satırı ve ayar komutunu reddeder', () => { expect(() => hazirGcode('a', 'G21\nG28 X0')).toThrow(/2\. satır/); expect(() => hazirGcode('a', '$100=5')).toThrow(/ayarı/); expect(() => hazirGcode('a', 'merhaba')).toThrow(); expect(() => hazirGcode('a', 'G0 X1')).toThrow(/kesim/) })
})
describe('proje dosyası', () => {
  const p = { ad: 'x', katmanlar: { alt: svgKart('led-555'), ust: null }, yuz: 'alt' as const, yer: YER, plaket: { w: 100, h: 70, k: 1.5 }, ayarlar: VARSAYILAN, hazir: null }
  it('kaydet ve aç aynı işi verir', () => { const o = projeOku(projeYaz(p)); expect(isleriUret(o.katmanlar.alt!, o.yer, o.ayarlar, o.plaket.k).parcalar).toEqual(isleriUret(p.katmanlar.alt, YER, VARSAYILAN, 1.5).parcalar) })
  it('bozuk dosya ve bozuk değer', () => {
    expect(() => projeOku('{')).toThrow(/bozuk/); expect(() => projeOku('{}')).toThrow(/projesi değil/); const j = JSON.parse(projeYaz(p)); j.ayarlar.kesim.paso = 0; j.ayarlar.kazima.derinlik = 'x'; const o = projeOku(JSON.stringify(j)); expect(o.ayarlar.kesim.paso).toBe(0.4); expect(o.ayarlar.kazima.derinlik).toBe(0.1); j.katmanlar.alt.bakir = 3; expect(() => projeOku(JSON.stringify(j))).toThrow(/bozuk/)
  })
})
void [birlestir, kesistir, mm]
