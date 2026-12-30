import { expect, it } from 'vitest'
import { bitir, evet, kur } from './uno'
it('elle hareket eder, sınır dışını reddeder, ölçer, kısa bir işi bitirir', async () => {
  const x = await evet(await kur()), { u, k, git } = x
  await bitir(k.elle({ X: 5, Y: 3 }, 1500), git); await git(() => false, 0.3); await git(() => k.durum === 'Idle', 5); expect(u.yer[0]).toBeCloseTo(6, 1); expect(u.yer[1]).toBeCloseTo(4, 1)
  await expect(bitir(k.elle({ X: -20 }, 1500), git)).rejects.toThrow('sınırının dışına'); k.hata = ''
  u.yuzey = 50; u.kablo = true; u.girdi(); k.kabloTestli = true; await bitir(k.xySifir(-182, -163), git); await bitir(k.zProb(-180, -161, -6, 10), git); expect(k.zSifir).toBe(true); expect(k.wco[2]).toBeCloseTo(-10, 1)
  expect(await bitir(k.nokta(3, 3, 2, 2), git)).toBeCloseTo(0, 1); u.kablo = false; u.girdi()
  k.basla(['G21 G90 G17 G94', 'G0 Z2', 'M3 S6000', 'G4 P0.2', 'G0 X2 Y2', 'G1 Z-0.1 F200', 'G1 X6 F600', 'Y5', 'G0 Z2', 'M5', 'M30']); let tepe = 0; await git(() => { tepe = Math.max(tepe, u.spindle); return !k.calisiyor }, 30); expect(k.hata).toBe(''); expect(u.tasma).toBe(false); expect(tepe).toBeCloseTo(0.5, 1); expect(u.spindle).toBe(0)
}, 60000)
