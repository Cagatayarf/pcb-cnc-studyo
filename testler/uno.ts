/** Arduino Uno benzetimi (avr8js): derlenmiş GRBL'i bayt bayt çalıştırır. Adımları sayar, sınır anahtarı ve prob girişlerini üretir. */
import { readFileSync } from 'node:fs'
import { AVREEPROM, AVRIOPort, AVRTimer, AVRUSART, AVRWatchdog, CPU, EEPROMMemoryBackend, PinState, avrInstruction, eepromConfig, portBConfig, portCConfig, portDConfig, timer0Config, timer1Config, timer2Config, usart0Config, watchdogConfig } from 'avr8js'
import { Kontrol } from '../src/makine/kontrol'
import type { Baglanti } from '../src/makine/baglanti'
const HZ = 16e6
export function hexYukle(hafiza: Uint16Array, metin: string) { const b = new Uint8Array(hafiza.buffer); for (const l of metin.split(/\r?\n/)) if (l[0] === ':' && l.slice(7, 9) === '00') { const n = parseInt(l.slice(1, 3), 16), a = parseInt(l.slice(3, 7), 16); for (let i = 0; i < n; i++) b[a + i] = parseInt(l.substr(9 + 2 * i, 2), 16) } }
export class Uno implements Baglanti {
  sanal = false; veri: (s: string) => void = () => {}; kapandi: (n: string) => void = () => {}
  hafiza = new Uint16Array(0x4000).fill(0xffff); cpu!: CPU; private seri!: AVRUSART; private kuyruk: number[] = []; private ee = new EEPROMMemoryBackend(1024)
  adim = [80, 80, 1600]; alan = [186, 167, 60]; yer = [5, 5, 55]; yuzey = 12.5; kablo = false; bagli = true
  bayt: (b: number) => void = b => { if (this.bagli) this.veri(String.fromCharCode(b)) }
  constructor(hex?: string, private bas = 0) { if (hex) hexYukle(this.hafiza, readFileSync(hex, 'utf8')); this.kur() }
  kur() {
    this.yolda = false; this.kuyruk = []
    const c = (this.cpu = new CPU(this.hafiza)); c.pc = this.bas; new AVRTimer(c, timer0Config); new AVRTimer(c, timer1Config); new AVRTimer(c, timer2Config); new AVREEPROM(c, this.ee, eepromConfig)
    new AVRWatchdog(c, watchdogConfig, { frequency: HZ } as any)
    c.writeData(0x89, 0); c.writeData(0x88, 100) // avr8js, OCR1A = 0 iken kesme üretmez; gerçek çip üretir
    const B = new AVRIOPort(c, portBConfig), C = new AVRIOPort(c, portCConfig), D = new AVRIOPort(c, portDConfig)
    this.seri = new AVRUSART(c, usart0Config, HZ); this.seri.onByteTransmit = b => this.bayt(b);
    const girdi = () => { B.setPin(1, this.yer[0] > 0); B.setPin(2, this.yer[1] > 0); B.setPin(4, this.yer[2] < this.alan[2]); C.setPin(5, !(this.kablo && this.yer[2] <= this.yuzey)) }
    let once = 0; D.addListener(v => { const y = v & ~once; once = v; for (let i = 0; i < 3; i++) if (y & (4 << i)) this.yer[i] += (v & (32 << i) ? -1 : 1) / this.adim[i]; if (y & 28) girdi() })
    for (let i = 0; i < 3; i++) C.setPin(i, true) // boştaki kontrol girişleri çipte yukarı çekilidir
    this.girdi = girdi; girdi(); void PinState
  }
  girdi = () => {}
  /** Çipin 2 baytlık alım deposu avr8js'te yok: önceki bayt okunmadıysa beklenir. İki bayt süresini aşan gecikme gerçek çipte de kayıp olurdu, tasma ile bildirilir. */
  tasma = false; private yolda = false; private gec = 0
  private besle() { if (!this.yolda && this.kuyruk.length) { this.yolda = true; this.cpu.addClockEvent(() => this.ver(), (this.seri as any).cyclesPerChar) } }
  private ver() {
    if (this.cpu.data[0xc0] & 0x80) { this.gec += 50; if (this.gec > 2 * (this.seri as any).cyclesPerChar) this.tasma = true; this.cpu.addClockEvent(() => this.ver(), 50); return }
    this.gec = 0; this.yolda = false; this.seri.writeByte(this.kuyruk.shift()!, true); this.besle()
  }
  ac() {} kapat() { this.bagli = false }
  yaz(s: string) { if (this.bagli) this.yazBayt([...s].map(c => c.charCodeAt(0))) }
  yazBayt(b: Iterable<number>) { this.kuyruk.push(...b); this.besle() }
  /** D11 PWM açık mı ve doluluk oranı. */
  get spindle() { return this.cpu.data[0xb0] & 0x80 ? this.cpu.data[0xb3] / 255 : 0 }
  private spm() { // avr8js SPM komutunu yapmaz; açılış yükleyicisi için sayfa yazmayı burada karşılarız
    const c = this.cpu, k = c.data[0x57], z = c.dataView.getUint16(30, true)
    if (k & 2 && k & 1) this.hafiza.fill(0xffff, (z & ~127) >> 1, ((z & ~127) >> 1) + 64); else if (k & 4 && k & 1) { for (let i = 0; i < 64; i++) this.hafiza[((z & ~127) >> 1) + i] = this.sayfa[i]; this.sayfa.fill(0xffff) } else if (k & 1 && !(k & 0x18)) this.sayfa[(z & 126) >> 1] = c.data[0] | (c.data[1] << 8)
    c.data[0x57] &= ~7
  }
  private sayfa = new Uint16Array(64).fill(0xffff)
  /** Benzetimde sn kadar ilerler. */
  ilerlet(sn: number) { const c = this.cpu, son = c.cycles + sn * HZ; this.besle(); while (c.cycles < son) { if (this.hafiza[c.pc] === 0x95e8) this.spm(); avrInstruction(c); c.tick() } }
}
export const HEX = 'public/firmware/grbl-pcb-cnc.hex'
/** Kontrol'ü derlenmiş firmware'e bağlar; yoklama 100 ms'de bir. */
export async function kur() { const u = new Uno(HEX), k = new Kontrol(), sure = () => u.cpu.cycles / 16e3, is: { t: number; f: () => void }[] = []; k.simdi = sure; k.sonra = (f, ms) => is.push({ t: sure() + ms, f }); k.baglan(u, 0); const git = async (kosul: () => boolean, enCok = 60) => { for (let t = 0; t < enCok; t += 0.05) { if (kosul()) return true; if (u.bagli && Math.round(t * 20) % 2 === 0) k.yokla(); u.ilerlet(0.05); for (const x of is.splice(0)) x.t <= sure() ? x.f() : is.push(x); await new Promise(c => setImmediate(c)) } return kosul() }; await git(() => k.ayar.has(132), 5); return { u, k, git } }
export async function bitir<T>(p: Promise<T>, git: (k: () => boolean, n?: number) => Promise<boolean>, n = 60) { let s: any, b = false; p.then(v => { s = v; b = true }, e => { s = e; b = true }); await git(() => b, n); if (s instanceof Error) throw s; if (!b) throw new Error('Süre yetmedi'); return s as T }
export const evet = async (x: Awaited<ReturnType<typeof kur>>) => { await bitir(x.k.home(), x.git); return x }

