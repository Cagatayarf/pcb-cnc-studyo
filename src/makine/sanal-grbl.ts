/** Sanal GRBL 1.1h: gerçek kartla aynı bayt akışını konuşur. Arayüz farkı bilmez. */
import { Yorumlayici, GrblHatasi, Hareket, Vek } from '../cekirdek/gcode'
import { Blok, Profil, blok, grblAyar, planla } from '../cekirdek/hareket'
import type { Baglanti } from './baglanti'

export const RX = 128
const PLAN = 15
type Durum = 'Idle' | 'Run' | 'Hold' | 'Home' | 'Alarm'
export class SanalGrbl implements Baglanti {
  sanal = true
  veri: (s: string) => void = () => {}
  kapandi: (neden: string) => void = () => {}
  // Deney düğmeleri
  kabloTakili = false
  yuzey: (x: number, y: number) => number = () => 12.5 // 0 tabanlı Z, uç bakıra bu yükseklikte değer
  switchBozuk = false
  bagli = true
  enerji = true
  tasma = false
  hiz = 1
  zaman = 0

  durum: Durum = 'Alarm'
  pos: Vek = [0, 0, 0]
  spindle = false; devir = 0
  private kayma: Vek            // fiziksel (0 tabanlı) − sayılan
  private rx: string[] = []
  private y = new Yorumlayici()
  private plan: Blok[] = []
  private kalan = 0; private v = 0
  private holdBitti = false; private bekle = 0
  private satir: string | null = null
  private prob: Hareket | null = null
  private homing: { eksen: number[]; hedef: number[]; hiz: number }[] = []
  private wcoSay = 0
  private park: Vek = [0, 0, 0]
  /** Firmware'deki veri kesilme koruması: 2,5 sn bayt gelmezse yavaşlayıp durur, spindle kapanır. */
  koruma = true; private sessiz = 0; private kapi = false
  private jog = false; private jogIptal = false
  p: Profil; private ayarlar = new Map<number, number>()
  constructor(p: Profil, fiziksel: Vek = [93, 83.5, 45]) { this.kayma = fiziksel; this.p = structuredClone(p); this.ayarlar = new Map(grblAyar(p)) }

  ac() { this.enerji = this.bagli = true; this.baslangic() }
  private baslangic() {
    this.durum = 'Alarm'; this.temizle(); this.y.sifirla()
    this.yolla("\r\nGrbl 1.1h ['$' for help]\r\n[MSG:'$H'|'$X' to unlock]\r\n")
  }
  private temizle() { this.rx = []; this.plan = []; this.kalan = this.v = this.bekle = 0; this.satir = null; this.prob = null; this.homing = []; this.holdBitti = false; this.spindle = false; this.kapi = this.jog = this.jogIptal = false; this.y.konum = [...this.pos] }
  private yolla(s: string) { if (this.bagli) this.veri(s) }
  get fiziksel(): Vek { return this.pos.map((v, i) => v + this.kayma[i]) as Vek }
  get bosYer() { return RX - 1 - this.rx.length }

  /** 'sayfa': veri kesilir, Uno çalışmayı sürdürür. 'usb': Uno'nun gücü gider. */
  kopar(tur: 'sayfa' | 'usb') {
    this.bagli = false
    if (tur === 'usb') { this.enerji = false; const f = this.fiziksel; this.temizle(); this.pos = [0, 0, 0]; this.kayma = f; this.y = new Yorumlayici() }
    this.kapandi(tur === 'usb' ? 'USB bağlantısı kesildi' : 'Bağlantı yanıt vermiyor')
  }
  kapat() { this.bagli = false }

  yaz(s: string) {
    if (!this.bagli || !this.enerji) return
    if (s) this.sessiz = 0
    for (const c of s) {
      const k = c.charCodeAt(0)
      if (c === '?') { if (this.durum !== 'Home') this.yolla(this.rapor()) } // GRBL yer bulurken durum bildirmez
      else if ((c === '!' || k === 0x85) && this.jog) this.jogIptal = true
      else if (c === '!') { if (this.durum === 'Run' || this.prob) { this.durum = 'Hold'; this.holdBitti = this.v === 0 } }
      else if (c === '~') { if (!this.kapi && this.durum === 'Hold' && this.holdBitti) { this.durum = this.plan.length || this.bekle ? 'Run' : 'Idle'; planla(this.plan, 0, this.kalan) } }
      else if (k === 0x18) this.resetle()
      else if (k === 0x9e) { if (this.durum === 'Hold' && this.holdBitti) this.spindle = !this.spindle && this.y.spindle }
      else if (k >= 0x80) { /* desteklenmeyen anlık komut yok sayılır */ }
      else if (c !== '\r') { if (this.rx.length >= RX - 1) this.tasma = true; else this.rx.push(c) }
    }
  }
  private resetle() {
    const hareketli = this.v > 0 || (this.durum === 'Run' && this.plan.length > 0) || this.durum === 'Home'
    const alarm = this.durum === 'Alarm'
    this.temizle(); this.y.sifirla()
    if (hareketli) { this.durum = 'Alarm'; this.yolla('ALARM:3\r\n') } else this.durum = alarm ? 'Alarm' : 'Idle'
    this.yolla("\r\nGrbl 1.1h ['$' for help]\r\n")
    if (this.durum === 'Alarm') this.yolla("[MSG:'$H'|'$X' to unlock]\r\n")
  }
  private alarm(n: number) { this.temizle(); this.durum = 'Alarm'; this.yolla(`ALARM:${n}\r\n[MSG:Reset to continue]\r\n`) }

  rapor(): string {
    const f = (v: Vek) => v.map(x => x.toFixed(3)).join(','), d = this.kapi ? `Door:${this.holdBitti ? 0 : 2}` : this.jog && this.durum === 'Run' ? 'Jog' : this.durum === 'Hold' ? `Hold:${this.holdBitti ? 0 : 1}` : this.durum
    let s = `<${d}|MPos:${f(this.pos)}|Bf:${Math.max(0, PLAN - this.plan.length)},${this.bosYer}|FS:${Math.round(this.v * 60)},${this.spindle ? Math.round(this.devir) : 0}`
    const pn = (this.temas() ? 'P' : ''); if (pn) s += `|Pn:${pn}`
    if (this.wcoSay-- <= 0) { s += `|WCO:${f(this.y.ofset)}`; this.wcoSay = 10 } else if (this.wcoSay === 8) s += `|Ov:100,100,100${this.spindle ? '|A:S' : ''}`
    return s + '>\r\n'
  }
  /** Prob devresi kapalı mı: kablo takılı ve uç bakıra değiyor. */
  elleDegdir = false
  private temas() { const [x, y, z] = this.fiziksel; return this.kabloTakili && (this.elleDegdir || z <= this.yuzey(x, y) + 1e-6) }

  /** Gerçek geçen süreyi (sn) simüle eder. */
  ilerlet(sn: number) {
    if (!this.enerji) return
    this.sessiz += sn
    if (this.koruma && this.sessiz > 2.5 && !this.kapi && (this.durum === 'Run' || this.durum === 'Hold' || this.durum === 'Home' || this.spindle)) {
      if (this.durum === 'Home') this.alarm(7)
      else if (this.jog) this.jogIptal = true
      else { this.holdBitti = this.v === 0; this.durum = 'Hold'; this.kapi = true }
    }
    const dt = 0.002; this.artik += sn * this.hiz
    while (this.artik >= dt) { this.artik -= dt; this.zaman += dt; this.oku(); this.adimla(dt) }
  }
  private artik = 0
  y_ofset(): Vek { return [...this.y.ofset] as Vek }

  private oku() {
    for (let n = 0; n < 40; n++) {
      if (this.durum === 'Home') return
      if (this.satir === null) {
        const i = this.rx.indexOf('\n'); if (i < 0) return
        this.satir = this.rx.splice(0, i + 1).join('').trim()
      }
      const c = this.isle(this.satir)
      if (c === null) return   // planlayıcı dolu ya da boşalması bekleniyor
      this.satir = null; if (c) this.yolla(c + '\r\n')
    }
  }
  private isle(s: string): string | null {
    if (s.length > 79) return 'error:11'
    if (s.startsWith('$')) return this.dolar(s.toUpperCase())
    if (this.durum === 'Alarm') return s ? 'error:9' : 'ok'
    if (this.plan.length >= PLAN || this.bekle > 0 || this.prob) return null
    const saf = s.replace(/\([^)]*\)/g, '').toUpperCase()
    // Planlayıcının boşalmasını bekleten komutlar
    if (/G0*4(?!\d)|G38|G10|M\d/.test(saf) && this.plan.length) return null
    const yedek = { k: [...this.y.konum] as Vek }
    try {
      for (const o of this.y.satir(s)) {
        if (o.tur === 'hareket' || o.tur === 'prob') {
          if (o.h.b.some((v, i) => v > 1e-6 || v < -this.p.alan[i] - 1e-6)) { this.y.konum = yedek.k; this.alarm(2); return '' }
          if (o.tur === 'prob' && this.temas()) { this.alarm(4); return '' }
          const b = blok(o.h, this.p, this.plan[this.plan.length - 1] ?? null)
          if (!b) continue
          this.plan.push(b); if (this.plan.length === 1) this.kalan = b.L
          planla(this.plan, this.plan.length === 1 ? 0 : this.v * this.v, this.kalan)
          if (this.durum === 'Idle') this.durum = 'Run'
          if (o.tur === 'prob') { this.prob = o.h; return '' }
        } else if (o.tur === 'bekle') { this.bekle = o.sn; this.durum = 'Run' }
        else if (o.tur === 'spindle') { this.spindle = o.acik; this.devir = Math.min(this.y.s, this.p.enCokDevir) }
        else if (o.tur === 'ofset') { for (const k of ['X', 'Y', 'Z'] as const) if (o.p[k] !== undefined) { const i = 'XYZ'.indexOf(k); this.y.ofset[i] = o.l === 2 ? o.p[k]! : this.pos[i] - o.p[k]! } this.wcoSay = 0 }
        else if (o.tur === 'son') { this.spindle = false; return '[MSG:Pgm End]\r\nok' }
      }
      return 'ok'
    } catch (e) { if (e instanceof GrblHatasi) return e.message; throw e }
  }
  private dolar(s: string): string | null {
    const p = this.p
    if (s === '$H') {
      if (this.durum !== 'Idle' && this.durum !== 'Alarm') return 'error:8'
      const [a, b, c] = p.alan, g = p.geriCekilme, S = p.aramaHizi, Y = p.yaklasmaHizi, f = this.fiziksel
      this.park = f
      // Önce Z yukarı, sonra X ve Y eksi uca; her birinde hızlı ara, geri çekil, yavaş yaklaş, geri çekil
      this.homing = [
        { eksen: [2], hedef: [c], hiz: S }, { eksen: [2], hedef: [c - g], hiz: S }, { eksen: [2], hedef: [c], hiz: Y }, { eksen: [2], hedef: [c - g], hiz: S },
        { eksen: [0, 1], hedef: [0, 0], hiz: S }, { eksen: [0, 1], hedef: [g, g], hiz: S }, { eksen: [0, 1], hedef: [0, 0], hiz: Y }, { eksen: [0, 1], hedef: [g, g], hiz: S }]
      void a; void b
      this.durum = 'Home'; return ''
    }
    if (s.startsWith('$J=')) {
      if (this.durum === 'Alarm') return 'error:9'
      if (this.durum === 'Hold' || (this.durum === 'Run' && !this.jog)) return 'error:8'
      if (this.plan.length >= PLAN) return null
      const g = this.y.g, m = this.y.mutlak, f = this.y.f, inc = this.y.inc, k = [...this.y.konum] as Vek; let h: Hareket | undefined
      try { for (const o of this.y.satir('G1' + s.slice(3))) if (o.tur === 'hareket') h = o.h } catch (e) { if (e instanceof GrblHatasi) return e.message; throw e } finally { this.y.g = g; this.y.mutlak = m; this.y.f = f; this.y.inc = inc }
      if (!h) return 'error:16'
      if (h.b.some((v, i) => v > 1e-6 || v < -this.p.alan[i] - 1e-6)) { this.y.konum = k; return 'error:15' }
      const b = blok(h, this.p, this.plan[this.plan.length - 1] ?? null); if (!b) return 'ok'
      this.plan.push(b); if (this.plan.length === 1) this.kalan = b.L; planla(this.plan, this.plan.length === 1 ? 0 : this.v * this.v, this.kalan); this.jog = true; this.durum = 'Run'; return 'ok'
    }
    if (this.durum === 'Run' || this.durum === 'Hold') return 'error:8'
    const yaz = /^\$(\d+)=(-?[\d.]+)$/.exec(s)
    if (yaz) {
      const n = +yaz[1], v = +yaz[2], i = n % 10; if (!this.ayarlar.has(n)) return 'error:3'; if (v < 0) return 'error:4'; if (n === 20 && v && !this.ayarlar.get(22)) return 'error:10'
      this.ayarlar.set(n, v); if (n >= 100) (n < 110 ? p.adim : n < 120 ? p.hiz : n < 130 ? p.ivme : p.alan)[i] = v; else if (n === 27) p.geriCekilme = v; else if (n === 25) p.aramaHizi = v; else if (n === 24) p.yaklasmaHizi = v; else if (n === 30) p.enCokDevir = v; else if (n === 23) p.homingYon = v
      return 'ok'
    }
    if (s === '$X') { if (this.durum === 'Alarm') { this.durum = 'Idle'; return '[MSG:Caution: Unlocked]\r\nok' } return 'ok' }
    if (s === '$I') return (this.koruma ? '[KOPMA:2500]\r\n' : '') + '[VER:1.1h.20190825:SANAL]\r\n[OPT:V,15,128]\r\nok'
    if (s === '$$') return [...this.ayarlar].sort((a, b) => a[0] - b[0]).map(([k, v]) => `$${k}=${k > 10 && ![13, 20, 21, 22, 23, 26, 30, 31, 32].includes(k) ? v.toFixed(3) : v}`).join('\r\n') + '\r\nok'
    if (s === '$G') return `[GC:G${this.y.g} G54 G17 G21 G9${this.y.mutlak ? 0 : 1} G94 ${this.spindle ? 'M3' : 'M5'} M9 T0 F${this.y.f} S${this.y.s}]\r\nok`
    return s === '$' ? '[HLP:$$ $# $G $I $N $x=val $Nx=line $J=line $SLP $C $X $H ~ ! ? ctrl-x]\r\nok' : 'error:3'
  }

  private adimla(dt: number) {
    if (this.durum === 'Home') { this.home(dt); return }
    if (this.durum === 'Hold') {
      const b = this.plan[0]
      if (!this.holdBitti) { this.v = Math.max(0, this.v - (b?.a ?? 100) * dt); if (b) this.ilerle(this.v * dt); if (this.v === 0) { this.holdBitti = true; if (this.kapi) this.spindle = false } } else if (this.kapi) this.spindle = false
      return
    }
    if (this.durum !== 'Run') return
    if (this.jogIptal) {
      this.v = Math.max(0, this.v - (this.plan[0]?.a ?? 100) * dt); if (this.v > 0) { this.ilerle(this.v * dt); if (this.plan.length) return }
      this.plan = []; this.kalan = this.v = 0; this.jog = this.jogIptal = false; this.y.konum = [...this.pos]; this.durum = 'Idle'; return
    }
    if (this.bekle > 0 && !this.plan.length) { this.bekle = Math.max(0, this.bekle - dt); if (!this.bekle) this.durum = 'Idle'; return }
    const b = this.plan[0]
    if (!b) { this.v = 0; this.jog = false; this.durum = 'Idle'; return }
    const cikis2 = this.plan[1]?.giris2 ?? 0
    this.v = Math.max(Math.min(this.v + b.a * dt, b.v, Math.sqrt(cikis2 + 2 * b.a * this.kalan)), b.a * dt * 0.5)
    this.ilerle(this.v * dt)
    if (!this.plan.length && this.durum === 'Run' && this.satir === null && !this.rx.includes('\n')) { this.v = 0; this.jog = false; this.durum = 'Idle' }
  }
  private ilerle(d: number) {
    while (this.plan.length) {
      const b = this.plan[0], k = Math.min(d, this.kalan); this.kalan -= k; d -= k
      const t = 1 - this.kalan / b.L
      this.pos = b.h.a.map((v, i) => (this.kalan < 1e-9 ? b.h.b[i] : v + (b.h.b[i] - v) * t)) as Vek
      if (this.prob && this.temas()) {
        const r = this.pos.map(x => x.toFixed(3)).join(','); this.plan = []; this.prob = null; this.kalan = this.v = 0; this.y.konum = [...this.pos]; this.durum = 'Idle'
        this.yolla(`[PRB:${r}:1]\r\nok\r\n`); return
      }
      if (this.fiziksel.some((v, i) => v < -0.5 || v > this.p.alan[i] + 0.5)) { this.alarm(1); return }
      if (this.kalan > 1e-9) return
      this.plan.shift()
      if (this.prob) { this.alarm(5); return }
      this.kalan = this.plan[0]?.L ?? 0
      if (d < 1e-9) return
    }
  }
  private home(dt: number) {
    const a = this.homing[0], f = this.fiziksel
    if (!a) {
      const p = this.p, g = p.geriCekilme; this.kayma = [p.alan[0], p.alan[1], p.alan[2]]; this.pos = [-p.alan[0] + g, -p.alan[1] + g, -g]
      this.y.konum = [...this.pos]; this.v = 0; this.durum = 'Idle'; this.yolla('ok\r\n'); return
    }
    this.v = a.hiz / 60
    let bitti = true
    a.eksen.forEach((e, i) => { const k = a.hedef[i] - f[e], d = Math.min(Math.abs(k), this.v * dt); if (Math.abs(k) > 1e-9) { this.pos[e] += Math.sign(k) * d; if (Math.abs(k) - d > 1e-9) bitti = false } })
    if (bitti) { if (this.switchBozuk) { this.alarm(9); return } this.homing.shift() }
    void this.park
  }
}
