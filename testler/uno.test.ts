import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { expect, it } from 'vitest'
import { PROFIL, grblAyar } from '../src/cekirdek/hareket'
import { hexOku, yukle } from '../src/makine/stk500'
import { HEX, Uno, evet, hexYukle, kur } from './uno'
it('açılır, varsayılanlar makine profiline eşit, koruma bildirilir', async () => {
  const { k } = await kur(); expect(k.surum).toMatch(/^1\.1h/); expect(k.koruma).toBe(2500); expect(k.durum).toBe('Alarm'); expect(k.farklar(PROFIL)).toEqual([]); for (const [n, v] of grblAyar(PROFIL)) expect(k.ayar.get(n), '$' + n).toBeCloseTo(v, 3)
}, 60000)
it('yerini bulur: X ve Y eksi uçta, Z üstte; konum beklenen yerde', async () => {
  const { u, k, git } = await evet(await kur()); await git(() => k.durum === 'Idle', 3); expect(k.mpos[0]).toBeCloseTo(-185, 1); expect(k.mpos[1]).toBeCloseTo(-166, 1); expect(k.mpos[2]).toBeCloseTo(-1, 1); expect(u.yer[0]).toBeCloseTo(1, 1); expect(u.yer[2]).toBeCloseTo(59, 1)
}, 60000)
const kutuphane = `${process.env.LOCALAPPDATA ?? homedir()}/Arduino15/packages/arduino/hardware/avr`
it('firmware yükleme: Uno’nun gerçek açılış yükleyicisine yazar, doğrular; bozuk dosya reddedilir', async ctx => {
  if (!existsSync(kutuphane)) return ctx.skip()
  const boot = `${kutuphane}/${readdirSync(kutuphane)[0]}/bootloaders/optiboot/optiboot_atmega328.hex`, u = new Uno(undefined, 0x3f00); hexYukle(u.hafiza, readFileSync(boot, 'utf8'))
  const kutu: number[] = []; u.bayt = b => kutu.push(b); const metin = readFileSync(HEX, 'utf8'), v = hexOku(metin), sifirla = async () => { u.kur(); u.cpu.data[0x54] = 2; u.ilerlet(0.5) }
  let son = 0; await yukle({ yaz: b => u.yazBayt(b), bosalt: () => { kutu.length = 0 }, sifirla, async oku(n, ms) { for (let t = 0; t < ms; t++) { if (kutu.length >= n) return kutu.splice(0, n); u.ilerlet(0.001) } throw new Error('zaman') } }, v, o => (son = o))
  expect(son).toBe(1); expect(new Uint8Array(u.hafiza.buffer).slice(0, v.length)).toEqual(v)
  expect(() => hexOku(metin.replace(/:10000000../, ':1000000000'))).toThrow('bozuk'); expect(() => hexOku(metin.slice(0, 5000).replace(/[^\n]*$/, ''))).toThrow('eksik')
}, 60000)
