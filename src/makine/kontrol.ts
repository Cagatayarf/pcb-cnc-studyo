/** GRBL ile konuşan taraf: karakter sayarak gönderir, durumu izler, güvenlik şartlarını uygular. */
import type { Vek } from '../cekirdek/gcode'
import { AYAR_ADI, Profil, grblAyar } from '../cekirdek/hareket'
import { ALARMLAR, Baglanti, HATALAR } from './baglanti'

export type MakineDurumu = 'Bağlı değil' | 'Idle' | 'Run' | 'Hold' | 'Home' | 'Alarm' | 'Jog' | 'Door' | 'Check' | 'Sleep'
type Bekleyen = { satir: string; n: number; is: boolean; coz?: () => void; red?: (e: Error) => void }
const TAMPON = 127 // 128 baytlık halka tamponun kullanılabilen kısmı
export class Kontrol {
  durum: MakineDurumu = 'Bağlı değil'
  alt = ''
  mpos: Vek = [0, 0, 0]; wco: Vek = [0, 0, 0]
  ilerleme = 0; devir = 0; temas = false
  homingYapildi = false; zSifir = false; kabloTestli = false
  alarm = ''; hata = ''
  is: { satirlar: string[]; gonderilen: number; onaylanan: number; bitti: boolean; bas: number } | null = null
  gunluk: { yon: 'giden' | 'gelen' | 'not'; s: string }[] = []
  degisti: () => void = () => {}
  b: Baglanti | null = null
  /** Karttan okunan $ ayarları, sürüm ve veri kesilme koruması (ms; standart GRBL'de 0). */
  ayar = new Map<number, number>(); surum = ''; koruma = 0; acildi = false; sonProb: Vek | null = null
  /** Yoklama saati. Arayüz bunu işçi saatiyle değiştirir: arka plandaki sekmede de yavaşlamaz. */
  saatKur: (f: () => void, ms: number) => () => void = (f, ms) => { const s = setInterval(f, ms); return () => clearInterval(s) }
  /** Testte benzetim saatiyle değiştirilir. */
  simdi: () => number = () => Date.now(); sonra: (f: () => void, ms: number) => unknown = (f, ms) => setTimeout(f, ms)
  /** GRBL yer bulurken durum sorgusuna cevap vermez; sessizlik o sürede kopma sayılmaz. */
  private yerBulma = false
  private saatDur = () => {}; private baglanis = 0; private durtuldu = false
  private bekleyen: Bekleyen[] = []; private sira: Bekleyen[] = []
  private parca = ''; private durduruluyor = 0
  private wcoBekleyen: { coz: () => void; red: (e: Error) => void } | null = null
  private wcoIptal(m: string) { this.wcoBekleyen?.red(new Error(m)); this.wcoBekleyen = null }
  private sonYanit = 0; private sorgu = 0; private sonYokla = 0

  get bagli() { return !!this.b }
  get calisiyor() { return !!this.is && !this.is.bitti }
  get wpos(): Vek { return this.mpos.map((v, i) => v - this.wco[i]) as Vek }
  not(s: string) { this.gunluk.push({ yon: 'not', s }); if (this.gunluk.length > 400) this.gunluk.splice(0, 100) }

  baglan(b: Baglanti, sorguMs = 100) {
    this.kes(''); this.b = b; b.veri = s => this.gelen(s); b.kapandi = n => { if (this.b === b) this.kes(n) }
    this.durum = 'Alarm'; this.acildi = this.durtuldu = false; this.ayar.clear(); this.surum = ''; this.koruma = 0; this.baglanis = this.simdi(); this.hata = ''; b.ac(); this.not(b.sanal ? 'Sanal makine bağlandı.' : 'Makine bağlandı.')
    this.sonYanit = this.simdi(); this.sorgu = 0
    if (sorguMs && this.b === b) this.saatDur = this.saatKur(() => this.yokla(), sorguMs)
    this.degisti()
  }
  /** Düzenli durum sorgusu. Uzun süre yanıt gelmezse bağlantı kopmuş sayılır. */
  yokla() {
    if (!this.b) return
    if (!this.acildi) {
      // Port açılınca Uno yeniden başlar. Başlamadıysa çalışan eski işi de durduran bir reset gönderilir.
      const t = this.simdi() - this.baglanis
      if (t > 6000) { const b = this.b; this.kes('Karttan GRBL cevabı gelmedi. Doğru portu seç, kartta GRBL yoksa önce yükle', true); void b.kapat() } else if (t > 2500 && !this.durtuldu) { this.durtuldu = true; this.b.yaz('\x18') }
      return
    }
    // Sayfa donup açıldıysa geçen süre makinenin suçu değildir: önce cevap beklenir.
    const t = this.simdi(); if (t - this.sonYokla > 1500) this.sonYanit = t
    this.sonYokla = t
    if (this.simdi() - this.sonYanit > (this.yerBulma ? 180000 : 3000) && this.sorgu > 5) { const b = this.b; this.kes('Makine 3 saniyedir yanıt vermiyor'); void b.kapat(); return }
    this.sorgu++; this.b.yaz('?')
  }
  /** Bağlantı gidince konum bilinmiyor sayılır; homing ve Z sıfırlama yeniden istenir. */
  kes(neden: string, acilmadi = false) {
    this.saatDur(); this.saatDur = () => {}; this.wcoIptal('Bağlantı kesildi')
    const calisti = this.calisiyor
    ;[...this.bekleyen, ...this.sira].forEach(x => x.red?.(new Error('Bağlantı kesildi')))
    this.bekleyen = []; this.sira = []; this.parca = ''; this.is = null
    this.homingYapildi = this.zSifir = this.kabloTestli = this.yerBulma = false; this.alarm = ''; this.temas = false; this.durduruluyor = 0
    const vardi = this.b; this.b = null; this.durum = 'Bağlı değil'; this.devir = 0; this.ilerleme = 0
    if (neden) {
      this.hata = acilmadi ? `${neden}.` : calisti ? `${neden}. ${this.koruma ? `Karttaki koruma kesici motoru ${String(this.koruma / 1000).replace('.', ',')} saniye içinde durdurmalı. Yine de motor hâlâ dönüyor olabilir: dönüyorsa` : 'Makinede güç varsa kesici motor hâlâ dönüyor olabilir:'} fiziksel acil stopa bas. İş kaldığı yerden sürdürülmez.` : `${neden}. Yeniden bağlanınca makine yerini baştan bulur, yükseklik yeniden ölçülür.`
      this.not(this.hata)
    }
    if (vardi) this.degisti()
  }
  private gonder(x: Bekleyen) { this.sira.push(x); this.pompala() }
  komut(s: string): Promise<void> {
    if (!this.b) return Promise.reject(new Error('Makine bağlı değil'))
    if (this.calisiyor) return Promise.reject(new Error('İş sürerken komut gönderilemez'))
    return new Promise((coz, red) => this.gonder({ satir: s, n: s.length + 1, is: false, coz, red }))
  }
  basla(satirlar: string[]) {
    this.hata = ''; this.is = { satirlar, gonderilen: 0, onaylanan: 0, bitti: false, bas: this.simdi() }
    this.not(`İş başladı: ${satirlar.length} satır.`); this.pompala(); this.degisti()
  }
  private pompala() {
    if (!this.b || this.durduruluyor || !this.acildi) return
    let dolu = this.bekleyen.reduce((t, x) => t + x.n, 0)
    for (;;) {
      let x = this.sira[0]
      if (!x && this.is && !this.is.bitti && this.is.gonderilen < this.is.satirlar.length) { const s = this.is.satirlar[this.is.gonderilen]; x = { satir: s, n: s.length + 1, is: true } }
      if (!x || dolu + x.n > TAMPON) return
      if (x.is) this.is!.gonderilen++; else { this.sira.shift(); this.gunluk.push({ yon: 'giden', s: x.satir }) }
      dolu += x.n; this.bekleyen.push(x); this.b.yaz(x.satir + '\n')
    }
  }
  duraklat() { this.b?.yaz('!') }
  devam() { this.b?.yaz('~') }
  /** Durdur: kuyruğa girmez. Önce '!' ile yavaşlat, durunca reset at; böylece konum korunur ve spindle durur.
   *  İkinci basışta ya da 1 sn içinde durmazsa beklemeden reset atılır. */
  durdur() {
    if (!this.b) return
    if (this.durduruluyor === 2) return
    const surer = this.calisiyor || this.durum === 'Run' || this.durum === 'Hold' || this.durum === 'Home' || this.durum === 'Jog'
    if (this.durduruluyor === 1 || this.durum === 'Home') { this.reset(); return }
    if (this.is) this.is.bitti = true
    this.sira.forEach(x => x.red?.(new Error('Durduruldu'))); this.sira = []
    this.not('Durdur')
    if (!surer) { this.reset(); return }
    this.durduruluyor = 1; this.b.yaz('!?')
    const b = this.b; this.sonra(() => { if (this.b === b && this.durduruluyor === 1) this.reset() }, 1000)
    this.degisti()
  }
  private reset() {
    this.durduruluyor = 2; this.b?.yaz('\x18'); this.wcoIptal('Durduruldu')
    this.bekleyen.forEach(x => x.red?.(new Error('Durduruldu'))); this.bekleyen = []; this.is = null; this.degisti()
  }
  private gelen(s: string) {
    this.sonYanit = this.simdi(); this.parca += s
    for (let i; (i = this.parca.indexOf('\n')) >= 0;) { const l = this.parca.slice(0, i).trim(); this.parca = this.parca.slice(i + 1); if (l) this.satir(l) }
    this.degisti()
  }
  private satir(l: string) {
    if (l[0] === '<') { this.rapor(l); return }
    if (l === 'ok' || l.startsWith('error:')) {
      const x = this.bekleyen.shift()
      if (l !== 'ok') {
        const n = +l.slice(6), m = `${HATALAR[n] ?? 'Bilinmeyen hata.'} (${l}${x ? `, "${x.satir}"` : ''})`
        this.gunluk.push({ yon: 'gelen', s: l }); this.hata = m; x?.red?.(new Error(m))
        if (x?.is) this.durdur()
      } else {
        x?.coz?.()
        if (x?.is && this.is) { this.is.onaylanan++ }
      }
      this.pompala(); return
    }
    this.gunluk.push({ yon: 'gelen', s: l })
    const a = /^\$(\d+)=(-?[\d.]+)/.exec(l); if (a) { this.ayar.set(+a[1], +a[2]); return }
    if (l.startsWith('[PRB:')) { const [k, o] = l.slice(5, -1).split(':'); this.sonProb = o === '1' ? (k.split(',').map(Number) as Vek) : null; return }
    if (l.startsWith('[VER:')) { this.surum = l.slice(5, -1).split(':')[0]; return }
    if (l.startsWith('[KOPMA:')) { this.koruma = parseInt(l.slice(7)) || 0; return }
    if (l.startsWith('ALARM:')) {
      const n = +l.slice(6); this.alarm = ALARMLAR[n] ?? l; this.durum = 'Alarm'
      if (n <= 3 || n >= 6) this.homingYapildi = this.zSifir = false
      ;[...this.bekleyen, ...this.sira].forEach(x => x.red?.(new Error(this.alarm))); this.bekleyen = []; this.sira = []; this.is = null
    } else if (/^Grbl \d/.test(l)) {
      if (!/^Grbl 1\.1/.test(l)) { const b = this.b!; this.kes(`Karttaki yazılım GRBL 1.1 değil (${l.slice(0, 12)}). GRBL 1.1h yükle`, true); void b.kapat(); return }
      const ilk = !this.acildi; this.acildi = true
      // Beklenmeyen açılış satırı: kart yeniden başladı
      if (!this.durduruluyor && (this.homingYapildi || this.is)) { this.homingYapildi = this.zSifir = false; this.is = null; this.hata = 'Arduino yeniden başladı. Makine yerini yeniden bulmalı, yükseklik yeniden ölçülmeli.' }
      this.durduruluyor = 0; this.bekleyen.forEach(x => x.red?.(new Error('Arduino yeniden başladı'))); this.bekleyen = []; this.pompala()
      if (ilk) for (const s of ['$I', '$$']) this.gonder({ satir: s, n: s.length + 1, is: false })
    }
  }
  private rapor(l: string) {
    const [d, ...a] = l.slice(1, -1).split('|'), [ana, alt] = d.split(':')
    this.durum = ana as MakineDurumu; this.alt = alt ?? ''; this.temas = false
    if (this.durum !== 'Alarm') this.alarm = ''
    for (const x of a) {
      const i = x.indexOf(':'), k = x.slice(0, i), v = x.slice(i + 1).split(',').map(Number)
      if (k === 'WCO') { this.wco = v as Vek; this.wcoBekleyen?.coz(); this.wcoBekleyen = null } else if (k === 'MPos') this.mpos = v as Vek; else if (k === 'WPos') this.mpos = v.map((q, j) => q + this.wco[j]) as Vek
      else if (k === 'FS') [this.ilerleme, this.devir] = v; else if (k === 'F') this.ilerleme = v[0]; else if (k === 'Pn') this.temas = x.includes('P', 3)
    }
    if (this.durduruluyor === 1 && ((this.durum === 'Hold' && this.alt === '0') || this.durum === 'Idle')) this.reset()
    if (this.durum === 'Door' && !this.durduruluyor) {
      this.hata = 'Bilgisayardan veri kesildiği için karttaki koruma makineyi ve kesici motoru durdurdu. İş kaldığı yerden sürdürülmez.'
      if (this.is) this.is.bitti = true; if (this.alt === '0') { this.not(this.hata); this.reset() }
      return
    }
    const s = this.is; if (s && !s.bitti && s.onaylanan === s.satirlar.length && this.durum === 'Idle') { s.bitti = true; this.not('İş bitti.') }
  }

  // --- Hazırlık adımları ---
  async home() { this.hata = ''; this.homingYapildi = this.zSifir = false; const p = this.komut('$H'); this.yerBulma = true; this.durum = 'Home'; this.degisti()
    try { await p } finally { this.yerBulma = false; this.sonYanit = this.simdi() } this.homingYapildi = true; this.degisti() }
  /** Plaketin ön sol köşesini X/Y sıfırı yapar (makine koordinatı). */
  async xySifir(mx: number, my: number) { await this.komut(`G10 L2 P1 X${mx.toFixed(3)} Y${my.toFixed(3)}`) }
  /** Elle hareket. Yazılımsal sınırın dışına çıkan istek reddedilir. */
  async elle(d: Partial<Record<'X' | 'Y' | 'Z', number>>, hiz: number) { await this.komut(`$J=G91 G21 ${Object.entries(d).map(([e, v]) => e + v!.toFixed(3)).join(' ')} F${Math.round(hiz)}`) }
  /** Kilidi açar. Konum bilinmediği için iş başlatılamaz; yalnızca kurulum denemesinde kullanılır. */
  async kilitAc() { this.hata = ''; await this.komut('$X') }
  /** Karttaki ayarlarla profil arasındaki farklar. */
  farklar(p: Profil) { return grblAyar(p).filter(([n]) => AYAR_ADI[n]).filter(([n, v]) => this.ayar.has(n) && Math.abs(this.ayar.get(n)! - v) > 0.0006).map(([n, v]) => ({ n, ad: AYAR_ADI[n], kart: this.ayar.get(n)!, istenen: v })) }
  async ayarYaz(p: Profil) {
    this.hata = ''
    for (const [n, v] of grblAyar(p)) if (Math.abs((this.ayar.get(n) ?? NaN) - v) > 0.0006 || !this.ayar.has(n)) await this.komut(`$${n}=${v}`)
    this.homingYapildi = this.zSifir = false; await this.komut('$$'); const f = this.farklar(p); if (f.length) throw new Error(`Ayar karta yazılamadı: ${f[0].ad}.`); this.degisti()
  }
  /** Ucu boşluktan bakıra indirir, değdiği makine yüksekliğini verir. İş koordinatıyla çalışır, Z sıfırı alınmış olmalı. */
  async nokta(x: number, y: number, yukari: number, asagi: number): Promise<number> {
    await this.komut(`G90 G21 G0 Z${yukari.toFixed(3)}`); await this.komut(`G0 X${x.toFixed(3)} Y${y.toFixed(3)}`)
    this.sonProb = null; await this.komut(`G38.2 Z${(-asagi).toFixed(3)} F60`); const p = this.sonProb as Vek | null
    if (!p) throw new Error('Ölçüm sonucu gelmedi.')
    await this.komut(`G0 Z${yukari.toFixed(3)}`); return p[2] - this.wco[2]
  }
  /** Uç elle bakıra değdirildiyse burayı Z sıfırı yapar. */
  async zBurasi() {
    if (!this.homingYapildi) throw new Error('Önce makine yerini bulsun.')
    await this.komut('G90 G10 L20 P1 Z0'); await new Promise<void>((coz, red) => (this.wcoBekleyen = { coz, red })); this.zSifir = true; this.degisti()
  }
  /** Bakıra değdirerek Z sıfırı. Kablo testi yapılmadan başlamaz. */
  async zProb(mx: number, my: number, yaklas: number, inis: number) {
    if (!this.homingYapildi) throw new Error('Önce makine yerini bulsun.')
    if (!this.kabloTestli) throw new Error('Önce krokodil kabloları sına.')
    this.zSifir = false
    await this.komut(`G21 G90 G53 G0 Z${(-1).toFixed(1)}`); await this.komut(`G53 G0 X${mx.toFixed(3)} Y${my.toFixed(3)}`)
    await this.komut(`G53 G0 Z${yaklas.toFixed(3)}`)
    // Önce hızlı ara, 1 mm geri çekil, sonra yavaş ölç.
    await this.komut(`G91 G38.2 Z${(-inis).toFixed(3)} F150`); await this.komut('G0 Z1'); await this.komut('G38.2 Z-2 F30'); await this.komut('G90 G10 L20 P1 Z0')
    // Yeni sıfırı makinenin kendisi bildirmeden ölçüm bitmiş sayılmaz; alan kontrolü bu değeri kullanır.
    await new Promise<void>((coz, red) => (this.wcoBekleyen = { coz, red })); await this.komut('G0 Z5')
    this.zSifir = true; this.degisti()
  }
  /** Başlat düğmesini kapatan nedenler. Boşsa iş başlayabilir. */
  engeller(o: { isVar: boolean; alanHatasi: string | null; kabloTakili: boolean; ucEksik?: string; profil?: Profil }): string[] {
    const s: string[] = []
    if (!o.isVar) s.push('Yapılacak iş yok. Önce bir kart yükle.')
    if (!this.bagli) { s.push('Makine bağlı değil.'); return s }
    if (this.durum === 'Alarm') s.push('Makine kilitli. Yerini bulması gerekiyor.')
    if (o.profil && !this.ayar.has(132)) s.push('Kartın ayarları henüz okunmadı.')
    else if (o.profil && this.farklar(o.profil).length) s.push('Karttaki ayarlar makine ayarlarından farklı. Makine ayarlarını karta yaz.')
    if (!this.homingYapildi) s.push('Makine henüz yerini bulmadı.')
    if (o.ucEksik) s.push(o.ucEksik)
    if (!this.zSifir) s.push('Bakırın yüksekliği ölçülmedi.')
    if (o.alanHatasi) s.push(o.alanHatasi)
    if (o.kabloTakili) s.push('Krokodil kablolar hâlâ takılı. Başlamadan önce sök.')
    if (this.homingYapildi && !this.calisiyor && this.durum !== 'Idle' && this.durum !== 'Alarm') s.push('Makine şu an hareket ediyor.')
    return s
  }
}
