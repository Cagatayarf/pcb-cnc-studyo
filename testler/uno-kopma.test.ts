import { expect, it } from 'vitest'
import { evet, kur } from './uno'
it('veri kesilince 3 saniye içinde durur ve motoru kapatır, konum korunur; kendiliğinden sürmez', async () => {
  const x = await evet(await kur()), { u, k, git } = x; k.basla(['G21 G90', 'M3 S9000', 'G1 X-100 Y-100 F300']); await git(() => u.spindle > 0.5 && u.yer[0] > 4, 20)
  u.bagli = false; u.ilerlet(1.5); expect(u.spindle).toBeGreaterThan(0.5); u.ilerlet(2); expect(u.spindle).toBe(0); const y = [...u.yer]; u.ilerlet(2); expect(u.yer).toEqual(y)
  u.bagli = true; await git(() => k.durum === 'Idle', 4); expect(k.hata).toContain('koruma'); expect(k.calisiyor).toBe(false); expect(k.homingYapildi).toBe(true); u.ilerlet(2); expect(u.yer).toEqual(y); expect(u.spindle).toBe(0); expect(k.mpos[0] + 186).toBeCloseTo(u.yer[0], 1)
}, 60000)
