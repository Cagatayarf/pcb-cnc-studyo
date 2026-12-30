import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { KARTLAR, pdfKart, svgKart } from './yardim'
import { adalar, cikar, toplamAlan, alan } from '../src/cekirdek/geo'
import { svgOku, yolCoz } from '../src/yukle/svg'
import { pikselden, pngOlcusu } from '../src/yukle/png'
const OLCU = { 'led-555': [45, 35], 'guc-7805': [60, 40], 'ayar-kuponu': [50, 30] }
/** Delik sayısı, Excellon dosyasındaki koordinat satırı kadar olmalı. */
const drl = (k: string) => readFileSync(`public/ornekler/gerber/${k}/${k}.drl`, 'utf8').split('\n').filter(s => /^X/.test(s)).length
describe.each(KARTLAR)('%s', k => {
  it('PDF ve SVG aynı kartı, gerçek ölçüde verir', async () => {
    const p = await pdfKart(k), s = svgKart(k)
    for (const x of [p, s]) {
      expect(x.kenarBulundu).toBe(true); expect(x.olcuKesin).toBe(true)
      expect(x.en).toBeCloseTo(OLCU[k][0], 1); expect(x.boy).toBeCloseTo(OLCU[k][1], 1)
      expect(x.delikler.length).toBe(drl(k))
    }
    expect(adalar(p.bakir).length).toBe(adalar(s.bakir).length)
    const fark = toplamAlan(cikar(p.bakir, s.bakir)) + toplamAlan(cikar(s.bakir, p.bakir))
    expect(fark / toplamAlan(s.bakir)).toBeLessThan(0.02)
  })
  it('kapalı ada sayısı = ağ sayısı (kısa devre ve kopuk yol yok)', () => {
    const pcb = readFileSync(`araclar/kicad/${k}.kicad_pcb`, 'utf8')
    const aglar = new Set([...pcb.matchAll(/\(net (?:\d+ )?"([^"]+)"\)/g)].map(m => m[1]))
    expect(adalar(svgKart(k).bakir).length).toBe(aglar.size)
  })
})
describe('SVG', () => {
  it('dönüşüm, birim ve beyaz silme', () => {
    const k = svgOku('<svg width="20mm" height="20mm" viewBox="0 0 200 200"><rect x="1" y="1" width="198" height="198" fill="none" stroke="#000" stroke-width="1"/><g transform="translate(50 50) rotate(90)"><rect width="100" height="40"/></g><rect x="20" y="100" width="20" height="50" fill="#fff"/></svg>')
    expect(k.en).toBeCloseTo(19.8, 3); expect(toplamAlan(k.bakir)).toBeCloseTo(40 - 10, 1) // sola dönen dikdörtgen x 10..50
  })
  it('bitişik yay bayrakları', () => { const p = yolCoz('M0 0A5 5 0 0110 0', 1)[0].n; expect(p.at(-1)![0]).toBeCloseTo(10); expect(Math.max(...p.map(n => Math.abs(n[1])))).toBeCloseTo(5, 1) })
  it('ölçü yoksa kesin demez, boş dosyada nedenini söyler', () => {
    expect(svgOku('<svg><rect width="50" height="50"/></svg>').olcuKesin).toBe(false)
    expect(() => svgOku('<svg><rect width="5" height="5" fill="white"/></svg>')).toThrow(/siyah/)
    expect(() => svgOku('merhaba')).toThrow(/SVG/)
  })
})
describe('PNG', () => {
  it('daireyi piksel altı doğrulukta çıkarır', () => {
    const n = 200, g = new Uint8Array(n * n).fill(255)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) g[y * n + x] = Math.max(0, Math.min(255, (Math.hypot(x - 99.5, y - 99.5) - 60 + 0.5) * 255))
    const k = pikselden(g, n, n, 0.05, 'd', true)
    expect(adalar(k.bakir).length).toBe(1); expect(alan(k.bakir[0])).toBeCloseTo(Math.PI * 9, 0)
    expect(toplamAlan(k.bakir) / (Math.PI * 9)).toBeCloseTo(1, 2)
  })
  it('pHYs yoksa null', () => expect(pngOlcusu(new Uint8Array(60))).toBeNull())
})
import { inflateSync } from 'node:zlib'
import { izolasyon } from '../src/cekirdek/takimyolu'
import { AYAR } from './yardim'
/** Küçük PNG çözücü: 8 bit RGB/RGBA, testte tarayıcı olmadığı için. */
function pngCoz(b: Buffer) {
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), k = b[25] === 6 ? 4 : 3, p: Buffer[] = []
  for (let i = 8; i < b.length;) { const n = b.readUInt32BE(i); if (b.toString('latin1', i + 4, i + 8) === 'IDAT') p.push(b.subarray(i + 8, i + 8 + n)); i += 12 + n }
  const r = inflateSync(Buffer.concat(p)), s = w * k, o = new Uint8Array(s * h), g = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) { const f = r[y * (s + 1)]; for (let x = 0; x < s; x++) { const a = x >= k ? o[y * s + x - k] : 0, u = y ? o[(y - 1) * s + x] : 0, c = x >= k && y ? o[(y - 1) * s + x - k] : 0, q = a + u - c, pa = Math.abs(q - a), pb = Math.abs(q - u), pc = Math.abs(q - c)
    o[y * s + x] = r[y * (s + 1) + 1 + x] + [0, a, u, (a + u) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? u : c][f] } }
  for (let i = 0; i < g.length; i++) g[i] = o[i * k + 1]; return { w, h, g }
}
it.each(KARTLAR)('%s PNG çıktısı SVG ile aynı adaları ve deliği verir', k => {
  const b = readFileSync(`public/ornekler/${k}.png`), { w, h, g } = pngCoz(b), p = pikselden(g, w, h, pngOlcusu(b)!, k, true), s = svgKart(k)
  expect(p.kenarBulundu).toBe(true); expect(p.en).toBeCloseTo(s.en, 0); expect(adalar(p.bakir).length).toBe(adalar(s.bakir).length); expect(p.delikler.length).toBe(s.delikler.length)
  expect(toplamAlan(p.bakir) / toplamAlan(s.bakir)).toBeCloseTo(1, 1); expect(izolasyon(p.bakir, AYAR).ada).toBe(adalar(s.bakir).length)
})
it('PNG: içinde pad olan yuvarlak boşluk delik sanılıp doldurulmaz', () => {
  const n = 200, g = new Uint8Array(n * n).fill(0)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const r = Math.hypot(x - 99.5, y - 99.5); g[y * n + x] = Math.max(0, Math.min(255, Math.min(50 - r, r - 30) * 255 + 128)) }
  const k = pikselden(g, n, n, 0.025, 'd', true); expect(adalar(k.bakir).length).toBe(2); expect(k.delikler.length).toBe(0)
})
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { pdfBoyalari } from '../src/yukle/pdf'
import { kartiCikar } from '../src/yukle/ortak'
it('KiCad’in varsayılan antetli sayfasından yalnızca kart alınır', async () => {
  const k = kartiCikar('a', await pdfBoyalari(pdfjs, new Uint8Array(readFileSync('testler/veri/led-555-antetli.pdf'))), true, 'PDF')
  expect(k.en).toBeCloseTo(45, 1); expect(k.boy).toBeCloseTo(35, 1); expect(adalar(k.bakir).length).toBe(7); expect(k.delikler.length).toBe(24)
})
