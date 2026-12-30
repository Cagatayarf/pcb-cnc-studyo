import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SanalGrbl } from '../src/makine/sanal-grbl'
import { Kontrol } from '../src/makine/kontrol'
import { PROFIL, sureler } from '../src/cekirdek/hareket'
import { gcodeUret, hareketler } from '../src/cekirdek/gcode'
import { izolasyon } from '../src/cekirdek/takimyolu'
import { AYAR, svgKart } from './yardim'
let s: SanalGrbl, k: Kontrol
/** Simüle zamanı ilerletir; her 100 ms'de bir durum sorar. */
async function akit(sn: number, bitti?: () => boolean) { for (let t = 0; t < sn; t += 0.1) { s.ilerlet(0.1); k.yokla(); if (bitti) await Promise.resolve(); if (bitti?.()) return t } return sn }
async function yap(p: Promise<unknown>, sn = 400) { let b = false, h: unknown; p.then(() => (b = true), e => { b = true; h = e }); await akit(sn, () => b); await Promise.resolve(); if (h) throw h; expect(b).toBe(true) }
const KOSE: [number, number] = [-186 + 43, -167 + 52.7]
async function hazirla() {
  await yap(k.home()); await yap(k.xySifir(...KOSE)); s.kabloTakili = true; k.kabloTestli = true
  await yap(k.zProb(KOSE[0] + 5, KOSE[1] + 5, -40, 12)); s.kabloTakili = false; await akit(1)
}
beforeEach(() => { s = new SanalGrbl(PROFIL); k = new Kontrol(); k.baglan(s, 0) })

describe('protokol', () => {
  it('açılışta kilitli; homing sonrası konum -alan + $27', async () => {
    let r = ''; const v = s.veri; s.veri = x => { r += x; v(x) }
    s.yaz('G0 X1\n'); s.ilerlet(0.1); expect(r).toContain('error:9')
    await yap(k.home()); expect(s.pos).toEqual([-185, -166, -1]); await akit(0.2); expect(k.durum).toBe('Idle')
    s.yaz('?'); expect(r).toMatch(/<Idle\|MPos:-185\.000,-166\.000,-1\.000\|Bf:15,127\|FS:0,0/)
  })
  it('soft limit ALARM:2, switch bulunamazsa ALARM:9', async () => {
    await yap(k.home()); await expect(yap(k.komut('G0 X5'))).rejects.toThrow(/alanının dışında/); k.durdur(); await akit(0.5)
    s.switchBozuk = true; await expect(yap(k.home())).rejects.toThrow(/Sınır anahtarı/)
  })
  it('$$ ayarları profille aynı', () => { let r = ''; s.veri = x => (r += x); s.yaz('$$\n'); s.ilerlet(0.1); expect(r).toContain('$102=1600.000'); expect(r).toContain('$23=3') })
})
describe('hazırlık ve güvenlik', () => {
  it('prob gerçek yüzeyi bulur, eğri plakette de', async () => {
    await hazirla(); expect(k.zSifir).toBe(true); expect(s.y_ofset()[2]).toBeCloseTo(12.5 - 60, 1)
    s.yuzey = () => 12.8; s.kabloTakili = true; k.kabloTestli = true; await yap(k.zProb(-100, -100, -40, 12)); expect(s.y_ofset()[2]).toBeCloseTo(12.8 - 60, 1)
  })
  it('kablo takılı değilse prob ALARM:5, zaten değiyorsa ALARM:4', async () => {
    await yap(k.home()); k.kabloTestli = true; await expect(yap(k.zProb(-100, -100, -40, 12))).rejects.toThrow(/değmedi/)
    await yap(k.home()); s.kabloTakili = s.elleDegdir = true; k.kabloTestli = true; await expect(yap(k.zProb(-100, -100, -40, 12))).rejects.toThrow(/kapalıydı/)
  })
  it('şartlar eksikken Başlat nedenini söyler', async () => {
    const o = { isVar: true, alanHatasi: null, kabloTakili: false }
    await akit(0.2); expect(k.engeller(o).join()).toMatch(/kilitli.*yerini bulmadı.*yüksekliği ölçülmedi/)
    await hazirla(); expect(k.engeller(o)).toEqual([]); expect(k.engeller({ ...o, kabloTakili: true })[0]).toMatch(/Krokodil/); expect(k.engeller({ ...o, alanHatasi: 'X dışarı' })).toEqual(['X dışarı'])
    k.kes(''); expect(k.engeller(o)).toEqual(['Makine bağlı değil.'])
  })
})
describe('iş', () => {
  it('555 kartını tampon taşırmadan bitirir; süre tahmini %5 içinde', async () => {
    await hazirla(); const g = gcodeUret(izolasyon(svgKart('led-555').bakir, AYAR), AYAR, 'led'), { h, bekle } = hareketler(g, [5, 5, 5])
    const tahmin = sureler(h, PROFIL).at(-1)! + bekle, z0 = s.zaman; s.hiz = 5; k.basla(g)
    const is = k.is!; for (let i = 0; i < 20000 && !is.bitti; i++) { s.ilerlet(0.1); k.yokla() }
    expect(is.bitti).toBe(true); expect(s.tasma).toBe(false); expect(is.onaylanan).toBe(g.length); expect(s.spindle).toBe(false)
    expect((s.zaman - z0) / tahmin).toBeGreaterThan(0.95); expect((s.zaman - z0) / tahmin).toBeLessThan(1.05)
    expect(k.wpos[0]).toBeCloseTo(0, 2)
  }, 60000)
  it('duraklat: konum korunur, spindle döner; devam işi sürdürür', async () => {
    await hazirla(); k.basla(['M3 S8000', 'G1 X50 F300', 'M5']); await akit(4); k.duraklat(); await akit(1)
    expect(k.durum + k.alt).toBe('Hold0'); expect(s.spindle).toBe(true); const x = s.pos[0]; await akit(2); expect(s.pos[0]).toBe(x)
    k.devam(); await akit(20, () => !k.calisiyor); expect(k.wpos[0]).toBeCloseTo(50, 2); expect(s.spindle).toBe(false)
  })
  it('Durdur: yavaşlar, sonra reset; spindle durur, konum ve homing korunur', async () => {
    await hazirla(); k.basla(['M3 S8000', ...Array.from({ length: 50 }, (_, i) => `G1 X${i % 2 ? 0 : 50} F1000`)]); await akit(5)
    k.durdur(); await akit(1); expect(s.spindle).toBe(false); expect(k.durum).toBe('Idle'); expect(k.homingYapildi && k.zSifir).toBe(true); expect(k.calisiyor).toBe(false)
    const p = [...s.pos]; await akit(3); expect(s.pos).toEqual(p)
  })
  it('Durdur iki kez: beklemeden reset, ALARM:3, homing yeniden istenir', async () => {
    await hazirla(); k.basla(['M3 S8000', 'G1 X90 F1500']); await akit(2); k.durdur(); k.durdur(); expect(s.spindle).toBe(false); await akit(0.3)
    expect(k.durum).toBe('Alarm'); expect(k.homingYapildi).toBe(false)
  })
  it('hatalı satırda iş durur', async () => { await hazirla(); k.basla(['M3 S8000', 'G1 X10 F300', 'G77', 'G1 X90']); await akit(4); expect(k.hata).toMatch(/G77/); expect(s.spindle).toBe(false); expect(s.pos[0]).toBeLessThan(KOSE[0] + 11) })
})
describe('bağlantı kopması', () => {
  it('sayfa kapanırsa: koruma 2,5 sn içinde motoru durdurur, konum korunur', async () => {
    await hazirla(); k.basla(['M3 S8000', 'G1 X90 F300']); await akit(4); s.kopar('sayfa'); s.ilerlet(2); expect(s.spindle).toBe(true); s.ilerlet(1.5); expect(s.spindle).toBe(false); const p = [...s.pos]; s.ilerlet(5); expect(s.pos).toEqual(p); expect(k.hata).toMatch(/koruma.*2,5.*acil stop/)
  })
  it('elle hareket: sınır dışı reddedilir, Durdur konumu korur', async () => {
    await yap(k.home()); await yap(k.elle({ X: 10 }, 1000)); await akit(3); expect(s.pos[0]).toBeCloseTo(-175, 2); await expect(yap(k.elle({ X: -20 }, 1000))).rejects.toThrow(/sınırının dışına/); void k.elle({ X: 60 }, 1000).catch(() => {}); await akit(1); expect(k.durum).toBe('Jog'); k.durdur(); await akit(1); expect(k.durum).toBe('Idle'); expect(k.homingYapildi).toBe(true); expect(s.pos[0]).toBeLessThan(-120)
  })
  it('ayar karta yazılır, fark kalmaz, yer bulma yeniden istenir', async () => {
    await yap(k.home()); const p = { ...PROFIL, adim: [80, 80, 400] as any, hatve: 8 }; expect(k.farklar(p).map(f => f.n)).toEqual([102]); expect(k.engeller({ isVar: true, alanHatasi: null, kabloTakili: false, profil: p })[0]).toMatch(/farklı/); await yap(k.ayarYaz(p)); expect(k.farklar(p)).toEqual([]); expect(k.homingYapildi).toBe(false)
  })
  it('sayfa kapanırsa standart GRBL spindle’ı durdurmaz', async () => {
    s.koruma = false; k.baglan(s, 0); await hazirla(); k.basla(['M3 S8000', ...Array.from({ length: 400 }, (_, i) => `G1 X${i % 2 ? 0 : 5} F1500`), 'M5']); await akit(4)
    s.kopar('sayfa'); for (let i = 0; i < 600; i++) s.ilerlet(0.1)
    expect(s.spindle).toBe(true); expect(s.durum).toBe('Idle'); expect(k.hata).toMatch(/motor hâlâ dönüyor/); expect(k.bagli).toBe(false)
  })
  it('USB çıkarsa Uno kapanır; yeniden bağlanınca iş sürmez, homing istenir', async () => {
    await hazirla(); k.basla(['M3 S8000', 'G1 X90 F300']); await akit(3); s.kopar('usb'); expect(s.spindle).toBe(false)
    k.baglan(s, 0); await akit(1); expect(k.durum).toBe('Alarm'); expect(k.homingYapildi || k.zSifir || k.calisiyor).toBe(false)
  })
  it('makine susarsa 3 sn sonra bağlantı kesilir', async () => {
    await akit(1); s.veri = () => {}; const t = Date.now(); const saat = vi.spyOn(Date, 'now'); for (let i = 1; i < 45; i++) { saat.mockReturnValue(t + i * 100); k.yokla() } expect(k.bagli).toBe(false); vi.restoreAllMocks()
  })
})
