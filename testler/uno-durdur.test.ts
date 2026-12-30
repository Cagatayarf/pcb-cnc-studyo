import { expect, it } from 'vitest'
import { evet, kur } from './uno'
it('Durdur: hareket yavaşlayarak durur, motor kapanır, konum korunur', async () => {
  const { u, k, git } = await evet(await kur()); k.basla(['G21 G90', 'M3 S9000', 'G1 X-100 Y-100 F600']); await git(() => u.yer[0] > 4, 20); k.durdur(); await git(() => k.durum === 'Idle' && !k.calisiyor, 3); expect(u.spindle).toBe(0); expect(k.homingYapildi).toBe(true); expect(k.mpos[0] + 186).toBeCloseTo(u.yer[0], 1)
}, 60000)
