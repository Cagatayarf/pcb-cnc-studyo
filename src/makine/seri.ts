/** Gerçek bağlantı: Web Serial. Port yalnızca kullanıcı tıklamasıyla seçilir. */
import type { Baglanti } from './baglanti'
type Port = { open(o: object): Promise<void>; close(): Promise<void>; setSignals(s: object): Promise<void>; readable: ReadableStream<Uint8Array> | null; writable: WritableStream<Uint8Array> | null; addEventListener(t: string, f: () => void): void; removeEventListener(t: string, f: () => void): void }
/** Web Serial kullanılamıyorsa nedeni, kullanılabiliyorsa boş metin. */
export function seriEngeli(): string {
  if (typeof navigator === 'undefined') return 'Tarayıcı yok.'
  if (!isSecureContext) return 'USB bağlantısı yalnızca https adresinde ya da bu bilgisayardaki localhost adresinde çalışır.'
  if (!('serial' in navigator)) return 'Bu tarayıcı USB bağlantısını desteklemiyor. Bilgisayarda Chrome, Edge ya da güncel Firefox kullan.'
  return ''
}
export async function portSec(): Promise<Port> {
  try { return await (navigator as any).serial.requestPort() }
  catch (e: any) { throw new Error(e?.name === 'NotFoundError' ? 'Port seçilmedi.' : e?.name === 'SecurityError' ? 'Tarayıcı bu pencerede USB bağlantısına izin vermiyor. Sayfayı kendi sekmesinde aç.' : `Port açılamadı: ${e?.message ?? e}`) }
}
const acHatasi = (e: any) => new Error(/already open|InvalidState/i.test(`${e?.name} ${e?.message}`) ? 'Port zaten açık. Öbür sekmeyi kapatıp yeniden dene.' : 'Port açılamadı. Arduino IDE’nin seri ekranı ya da başka bir program portu kullanıyor olabilir.')

export class SeriBaglanti implements Baglanti {
  sanal = false
  veri: (s: string) => void = () => {}
  kapandi: (neden: string) => void = () => {}
  private yazici: WritableStreamDefaultWriter<Uint8Array> | null = null; private okuyucu: ReadableStreamDefaultReader<Uint8Array> | null = null; private bitti = false; private kapanis: Promise<void> | null = null
  private cikti = () => this.kop('USB bağlantısı kesildi')
  private constructor(private port: Port) {}
  static async ac(port: Port) { try { await port.open({ baudRate: 115200, bufferSize: 4096 }) } catch (e) { throw acHatasi(e) } return new SeriBaglanti(port) }
  ac() { this.yazici = this.port.writable!.getWriter(); this.port.addEventListener('disconnect', this.cikti); void this.oku() }
  private async oku() {
    while (!this.bitti && this.port.readable) {
      this.okuyucu = this.port.readable.getReader()
      try { for (;;) { const { value, done } = await this.okuyucu.read(); if (done) break; let s = ''; for (const b of value) s += String.fromCharCode(b); if (!this.bitti) this.veri(s) } }
      catch { /* çerçeve hatası: akış yenilenir; cihaz gittiyse readable null olur */ }
      finally { try { this.okuyucu.releaseLock() } catch { /* zaten bırakıldı */ } }
    }
    if (!this.bitti) this.kop('USB bağlantısı kesildi')
  }
  /** Her karakter tek bayttır; anlık komutlar da (0x18, 0x85) sıraya girmeden sürücüye verilir. */
  yaz(s: string) { if (this.bitti || !this.yazici) return; const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255; this.yazici.write(b).catch(() => this.kop('USB bağlantısı kesildi')) }
  private kop(neden: string) { if (this.bitti) return; void this.kapat(); this.kapandi(neden) }
  kapat(): Promise<void> {
    if (this.kapanis) return this.kapanis
    this.bitti = true; this.port.removeEventListener('disconnect', this.cikti)
    return (this.kapanis = (async () => { try { await this.okuyucu?.cancel() } catch { /* kapanıyor */ } try { await this.yazici?.close() } catch { /* kapanıyor */ } try { this.yazici?.releaseLock() } catch { /* kapanıyor */ } try { await this.port.close() } catch { /* cihaz gitmiş olabilir */ } })())
  }
}
/** Firmware yüklemek için ham bayt hattı. */
export async function hamHat(port: Port) {
  try { await port.open({ baudRate: 115200 }) } catch (e) { throw acHatasi(e) }
  const y = port.writable!.getWriter(), o = port.readable!.getReader(), kutu: number[] = []; let uyandir = () => {}, bitti = false
  const akis = (async () => { try { for (;;) { const { value, done } = await o.read(); if (done) break; for (const b of value) kutu.push(b); uyandir() } } catch { /* kapandı */ } bitti = true; uyandir() })()
  return {
    yaz: (b: Uint8Array) => y.write(b),
    async oku(n: number, ms: number) { const son = Date.now() + ms; while (kutu.length < n) { const k = son - Date.now(); if (k <= 0 || bitti) throw new Error('zaman'); await new Promise<void>(c => { const t = setTimeout(c, k); uyandir = () => { clearTimeout(t); c() } }) } return kutu.splice(0, n) },
    bosalt: () => { kutu.length = 0 },
    async sifirla() { await port.setSignals({ dataTerminalReady: false, requestToSend: false }); await new Promise(c => setTimeout(c, 250)); await port.setSignals({ dataTerminalReady: true, requestToSend: true }); /* yükleyici önce ışığını üç kez yakıp söndürür (0,4 sn), o sırada gelen bayt kayar */ await new Promise(c => setTimeout(c, 450)) },
    async kapat() { try { await o.cancel() } catch { /* */ } await akis; try { o.releaseLock(); await y.close(); y.releaseLock() } catch { /* */ } try { await port.close() } catch { /* */ } },
  }
}
