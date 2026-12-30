/** Arduino Uno'nun açılış yükleyicisi (optiboot, STK500v1) ile firmware yükler ve geri okuyup doğrular. */
export type Hat = { yaz(b: Uint8Array): unknown; oku(n: number, ms: number): Promise<number[]>; bosalt(): void; sifirla(): Promise<void> }
const SAYFA = 128, SINIR = 32256 // Uno'da son 512 bayt açılış yükleyicisinindir
export function hexOku(m: string): Uint8Array {
  const b = new Uint8Array(SINIR).fill(255); let son = 0, bitti = false
  for (const l of m.split(/\r?\n/)) {
    if (!l) continue
    const v = /^:((?:[0-9a-f]{2}){5,})$/i.exec(l)?.[1].match(/../g)!.map(x => parseInt(x, 16)); if (!v || v.length !== v[0] + 5 || v.reduce((a, c) => a + c, 0) & 255) throw new Error('Firmware dosyası bozuk.')
    if (v[3] === 1) { bitti = true; break } if (v[3] !== 0) continue
    const a = v[1] * 256 + v[2]; if (a + v[0] > SINIR) throw new Error('Firmware Arduino Uno’ya sığmıyor.')
    b.set(v.slice(4, -1), a); son = Math.max(son, a + v[0])
  }
  if (!bitti || !son) throw new Error('Firmware dosyası eksik.')
  return b.slice(0, Math.ceil(son / SAYFA) * SAYFA)
}
export async function yukle(h: Hat, veri: Uint8Array, ilerle: (oran: number, ne: 'yaz' | 'dogrula') => void) {
  const emir = async (b: number[], n = 0, ms = 1000) => {
    await h.yaz(Uint8Array.from([...b, 0x20])); const c = await h.oku(n + 2, ms)
    if (c[0] !== 0x14 || c[n + 1] !== 0x10) throw new Error('Arduino beklenmeyen bir cevap verdi. Kabloyu çıkarıp tak, yeniden dene.')
    return c.slice(1, -1)
  }
  let es = false
  for (let k = 0; k < 3 && !es; k++) {
    await h.sifirla()
    for (let i = 0; i < 2 && !es; i++) { h.bosalt(); try { await emir([0x30], 0, 400); es = true } catch { /* yükleyici henüz açılmadı */ } }
  }
  if (!es) throw new Error('Arduino Uno cevap vermedi. Doğru portu seçtiğinden ve kartın Uno olduğundan emin ol.')
  await new Promise(c => setTimeout(c, 60)); h.bosalt()
  const im = await emir([0x75], 3); if (im[0] !== 0x1e || im[1] !== 0x95 || (im[2] !== 0x0f && im[2] !== 0x14)) throw new Error('Bu kart Arduino Uno değil (işlemci ATmega328 olmalı). Hiçbir şey yazılmadı.')
  await emir([0x50])
  const adres = (a: number) => emir([0x55, (a >> 1) & 255, a >> 9])
  for (let a = 0; a < veri.length; a += SAYFA) { await adres(a); await emir([0x64, 0, SAYFA, 0x46, ...veri.subarray(a, a + SAYFA)]); ilerle((a + SAYFA) / veri.length, 'yaz') }
  for (let a = 0; a < veri.length; a += SAYFA) { await adres(a); const o = await emir([0x74, 0, SAYFA, 0x46], SAYFA); if (o.some((x, i) => x !== veri[a + i])) throw new Error('Yazılan firmware geri okununca tutmadı. Yeniden yükle.'); ilerle((a + SAYFA) / veri.length, 'dogrula') }
  await emir([0x51])
}
