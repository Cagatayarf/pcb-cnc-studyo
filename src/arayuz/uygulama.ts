import { Sahne, Bakis } from '../sahne/sahne'
import type { Kart } from '../yukle/ortak'
import { olcekle } from '../yukle/ortak'
import { donustur } from '../cekirdek/geo'
import { DarAralik, Takimyolu, Yerlesim, kesimGenisligi, sigacakDerinlik, yerlesimMatrisi } from '../cekirdek/takimyolu'
import type { Vek } from '../cekirdek/gcode'
import { PROFIL, Profil, alanKontrol, sureYaz } from '../cekirdek/hareket'
import { Is, IsSonucu, Parca, Takilan, Tur, VARSAYILAN, delikGruplari, freze, hazirGcode, isKur, oteyuz } from '../cekirdek/isler'
import { Plaket, projeOku, projeYaz } from '../cekirdek/proje'
import { Harita, haritaHatasi, izgara, kesimBolgesi, sira as taramaSirasi, uclar, yukseklik, yuzeyeUydur } from '../cekirdek/yuzey'
import { SeriBaglanti, hamHat, portSec, seriEngeli } from '../makine/seri'
import { hexOku, yukle as firmwareYaz } from '../makine/stk500'
import { Kontrol } from '../makine/kontrol'
import { SanalGrbl } from '../makine/sanal-grbl'
import { $, alan, h, mmYaz, sayi } from './dom'

const ADIMLAR = ['Kart', 'İşlemler', 'Önizleme', 'Makine', 'İzle'] as const
const ORNEKLER = [
  { id: 'led-555', ad: 'LED yakıp söndüren 555', not: 'Başlangıç kartı, delikli parçalar', en: 45, boy: 35 },
  { id: 'guc-7805', ad: '7805 güç kaynağı', not: 'Kalın yollar, geniş toprak alanı', en: 60, boy: 40 },
  { id: 'ayar-kuponu', ad: 'Ayar kuponu', not: 'Ucun hangi aralığa sığdığını gösterir', en: 50, boy: 30 },
]
const UCLAR = [{ ad: 'V uç 30°, 0,2 mm', uc: 0.2, aci: 30, derinlik: 0.1 }, { ad: 'V uç 20°, 0,1 mm', uc: 0.1, aci: 20, derinlik: 0.08 }, { ad: 'V uç 60°, 0,1 mm', uc: 0.1, aci: 60, derinlik: 0.06 }]
const DURUM: Record<string, string> = { Idle: 'Hazır bekliyor', Run: 'Çalışıyor', Hold: 'Duraklatıldı', Home: 'Yerini buluyor', Alarm: 'Kilitli', Jog: 'Elle hareket ediyor', Door: 'Koruma durdurdu' }
const RENK: Record<Tur, [string, string]> = { kazima: ['#b4532a', '#f3cdb8'], delik: ['#1668b0', '#c3def4'], kesim: ['#14804f', '#bfe5d0'], hazir: ['#b4532a', '#f3cdb8'] }
const SIMGE: Record<Tur, string> = {
  kazima: '<path d="M4 17h5l4-8h7"/><path d="M4 21h7l4-8h5" opacity=".45"/>', delik: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/>',
  kesim: '<rect x="4" y="5" width="16" height="14" rx="2" stroke-dasharray="5 3"/>', hazir: '<path d="M8 6l-5 6 5 6M16 6l5 6-5 6"/>',
}
const KART_UZ = /\.(pdf|svg|png|jpe?g)$/i, KOD_UZ = /\.(nc|gcode|ngc|tap|cnc|gc|g)$/i, PROJE_UZ = /\.(pcbcnc|json)$/i
type Dosya = { ad: string; veri: Uint8Array }
type Yuz = 'alt' | 'ust'
const YUZ: Record<Yuz, string> = { alt: 'Alt yüz', ust: 'Üst yüz' }
const PROFIL_YERI = 'pcb-cnc-makine'
/** Kayıtlı makine ayarlarını okur; bozuk ya da eksik değer varsayılanda kalır. */
function profilOku() {
  try {
    const k = JSON.parse(localStorage.getItem(PROFIL_YERI) ?? 'null'); if (!k) return; const u = (v: unknown, a: number, b: number) => typeof v === 'number' && v >= a && v <= b
    for (const [ad, a, b] of [['alan', 10, 1000], ['adim', 1, 10000], ['hiz', 10, 10000], ['ivme', 1, 2000]] as const) if (Array.isArray(k[ad]) && k[ad].length === 3 && k[ad].every((v: unknown) => u(v, a, b))) PROFIL[ad] = [...k[ad]] as Vek
    for (const [ad, a, b] of [['aramaHizi', 10, 3000], ['yaklasmaHizi', 5, 500], ['enCokDevir', 100, 60000], ['hatve', 0.5, 20], ['homingYon', 0, 7], ['yonTers', 0, 7], ['geriCekilme', 0.2, 10]] as const) if (u(k[ad], a, b)) PROFIL[ad] = k[ad]
    for (const ad of ['limitTers', 'probTers'] as const) if (typeof k[ad] === 'boolean') PROFIL[ad] = k[ad]
  } catch { /* depo kapalı ya da bozuk: varsayılan ayarlar */ }
}

export function baslat() {
  profilOku()
  const s = new Sahne($('#tuval')), k = new Kontrol()
  const isci = new Worker(new URL('../isci.ts', import.meta.url), { type: 'module' }), bekleyen = new Map<number, [(v: any) => void, (e: Error) => void]>()
  let isNo = 0
  isci.onmessage = e => { const b = bekleyen.get(e.data.no); bekleyen.delete(e.data.no); e.data.hata ? b?.[1](new Error(e.data.hata)) : b?.[0](e.data.sonuc) }
  const iste = <T>(m: object) => new Promise<T>((c, r) => { bekleyen.set(++isNo, [c, r]); isci.postMessage({ ...m, no: isNo }) })

  const d = {
    adim: 0, kartlar: { alt: null, ust: null } as Record<Yuz, Kart | null>, yuz: 'alt' as Yuz, get kart(): Kart | null { return this.kartlar[this.yuz] }, get cift() { return !!this.kartlar.alt && !!this.kartlar.ust },
    koseEl: null as [number, number] | null, kablo: false, harita: null as Harita | null, tara: false, taramaAraligi: 12, kaynak: null as number[] | null, elAdim: 1, firmware: '', firmwareOnay: false, oteki: false, hazir: null as { ad: string; parcalar: Parca[] } | null, yukleniyor: '', hata: '', yer: { x: 50, y: 35, aci: 0, ayna: true } as Yerlesim, plaket: { w: 100, h: 70, k: 1.5 } as Plaket,
    ayar: structuredClone(VARSAYILAN), yol: null as Takimyolu | null, acilamayan: [] as string[], isler: [] as Is[], hesap: false, toplam: 0, alanHatasi: null as string | null,
    t: 0, oynuyor: false, canliK: 0, sirada: 0, bitti: false, takili: null as string | null, otomatik: '', hiz: 20, hazirlikHizi: new URLSearchParams(location.search).has('test') ? 25 : 5,
  }
  let sanal: SanalGrbl | null = null
  // İşçi saati arka plandaki sekmede de yavaşlamaz; karttaki veri kesilme koruması boşuna çalışmaz.
  k.saatKur = (f, ms) => { const w = new Worker(URL.createObjectURL(new Blob([`setInterval(()=>postMessage(0),${ms})`], { type: 'text/javascript' }))); w.onmessage = f; return () => w.terminate() }
  const varMi = () => !!d.kart || !!d.hazir
  const isAdi = () => (d.kart ? ORNEKLER.find(o => o.id + '.pdf' === d.kart!.ad)?.ad ?? d.kart.ad.replace(KART_UZ, '') : d.hazir?.ad ?? '')
  const ucNo = (u: Takilan) => `${u.tip}/${u.cap}/${u.aci}/${u.tip === 'bilinmiyor' ? u.ad : ''}`
  const siradaki = () => d.isler[d.sirada] as Is | undefined

  // ---------- Kart ve işler ----------
  const kose = (): [number, number] => d.koseEl ?? varsayilanKose()
  const varsayilanKose = (): [number, number] => [93 - d.plaket.w / 2 - PROFIL.alan[0], 87.7 - d.plaket.h / 2 - PROFIL.alan[1]]
  const matris = () => yerlesimMatrisi(d.yer, d.kart!.en, d.kart!.boy)
  function koseler() { const M = matris(), { en, boy } = d.kart!; return [[0, 0], [en, 0], [en, boy], [0, boy]].map(([x, y]) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]]) }
  const tasiyor = () => !!d.kart && koseler().some(([x, y]) => x < -0.01 || y < -0.01 || x > d.plaket.w + 0.01 || y > d.plaket.h + 0.01)
  function kartCiz() {
    if (!d.kart) { s.kart.kart([], [], []); s.ciz(); return }
    const M = matris(); s.kart.kart(donustur(d.kart.bakir, M), koseler(), d.kart.delikler.map(q => ({ x: M[0] * q.x + M[2] * q.y + M[4], y: M[1] * q.x + M[3] * q.y + M[5], cap: q.cap }))); s.ciz()
  }
  s.kartIcinde = (x, y) => { if (!d.kart) return false; const q = koseler(); let i = false; for (let a = 0, b = 3; a < 4; b = a++) if (q[a][1] > y !== q[b][1] > y && x < ((q[b][0] - q[a][0]) * (y - q[a][1])) / (q[b][1] - q[a][1]) + q[a][0]) i = !i; return i }
  function isSil() { haritaSil(); d.yol = null; d.isler = []; d.acilamayan = []; d.toplam = 0; d.t = 0; basaAl(); s.kart.yol([]); s.kart.darlar([]); etiketler([]) }
  function haritaSil() { d.harita = null; s.kart.yuzey(null) }
  function basaAl() { d.sirada = 0; d.canliK = 0; d.bitti = false }
  /** Boş gidişler dahil bütün hedefler makine alanında ve feda MDF'nin üstünde mi? */
  function alanBak(isler: Is[], wco?: Vek): string | null {
    const [kx, ky] = kose(), o: Vek = wco ?? [kx, ky, 12.5 - PROFIL.alan[2]], kay = (v: Vek): Vek => [v[0] + o[0], v[1] + o[1], v[2] + o[2]]
    for (const i of isler) {
      const a = alanKontrol(i.h.map(x => ({ ...x, a: kay(x.a), b: kay(x.b) })), PROFIL); if (a) return `"${i.ad}" makine alanının dışına çıkıyor: ${a.eksen} ${mmYaz(a.deger, 1)} (${a.satir + 1}. satır, ${a.bos ? 'havada gidiş' : 'kesim'}).`
      if (i.h.some(x => x.b[2] < -(d.plaket.k + 5))) return `"${i.ad}" plaketi ve altındaki koruyucu MDF’yi delip tablaya giriyor.`
    }
    return null
  }
  let sira = 0, zamanlayici: any
  function hesapla(bekle = 0) {
    clearTimeout(zamanlayici); if (!varMi() || k.calisiyor) return
    const no = ++sira; d.hesap = true; canli()
    zamanlayici = setTimeout(async () => {
      try {
        const y: IsSonucu = d.hazir ? { yol: null as any, parcalar: d.hazir.parcalar, acilamayan: [] } : await iste<IsSonucu>({ is: 'yol', kart: d.kart, yer: d.yer, ayarlar: d.ayar, kalinlik: d.plaket.k, cift: d.cift ? { sira: d.yuz === 'alt' ? 'ilk' : 'ikinci', plaketBoy: d.plaket.h } : undefined }); if (no !== sira) return
        d.yol = y.yol; d.acilamayan = y.acilamayan; d.isler = isKur(y.parcalar, PROFIL); haritaSil(); d.toplam = d.isler.reduce((t, i) => t + i.toplam, 0); basaAl()
        d.alanHatasi = tasiyor() ? 'Kart plaketin dışına taşıyor. Kart adımında yerini düzelt.' : y.engel ?? alanBak(d.isler)
        s.kart.yol(d.isler); s.kart.darlar(d.ayar.kazima.acik ? d.yol?.dar ?? [] : []); d.t = d.adim === 2 ? d.toplam : 0; d.hesap = false; goster(); panel()
      } catch (e: any) { if (no === sira) { d.hesap = false; d.hata = e.message; panel() } }
    }, bekle)
  }
  /** Çift yüzde kart plaketin ortasına oturur; çevirme ekseni oradan geçer. */
  function ortala() { if (d.cift) d.yer.x = d.plaket.w / 2 }
  /** Öteki yüze geçer: yerleşim, çevrilmiş kartın yerleşimidir. */
  function yuzGec(y: Yuz) { if (y === d.yuz || !d.kartlar[y]) return; isSil(); d.yuz = y; d.yer = oteyuz(d.yer); kartCiz(); hesapla(); panel() }
  function otekiYuz(kart: Kart) {
    const bu = d.kart!, y: Yuz = d.yuz === 'alt' ? 'ust' : 'alt'
    if (Math.abs(bu.en - kart.en) > 0.2 || Math.abs(bu.boy - kart.boy) > 0.2) throw new Error(`İki yüzün ölçüsü tutmuyor: ${sayi(bu.en, 1)} × ${sayi(bu.boy, 1)} mm ve ${sayi(kart.en, 1)} × ${sayi(kart.boy, 1)} mm. İki çıktıda da kart kenarı çizili olmalı.`)
    d.kartlar[y] = { ...kart, yuz: y }; ciftKur(); isSil(); kartCiz(); hesapla()
  }
  /** Delikler tek yüzde okunabildiyse iki yüz de aynı delikleri kullanır; iş alt yüzden başlar. */
  function ciftKur() { const { alt, ust } = d.kartlar; if (!alt || !ust) return; if (!ust.delikler.length) ust.delikler = alt.delikler; if (!alt.delikler.length) alt.delikler = ust.delikler; if (d.yuz === 'ust') { d.yuz = 'alt'; d.yer = oteyuz(d.yer) } d.yer.ayna = true; ortala() }
  function yeniIs(kart: Kart | null, hazir: typeof d.hazir, yer?: Yerlesim) {
    isSil(); d.koseEl = null; s.plaketYeri(0, 0); d.yuz = kart?.yuz ?? 'alt'; d.kartlar = { alt: null, ust: null }; d.kartlar[d.yuz] = kart; d.hazir = hazir; d.yer = yer ?? { x: d.plaket.w / 2, y: d.plaket.h / 2, aci: 0, ayna: kart?.kaynak === 'Gerber' && kart.yuz === 'alt' }
    kartCiz(); if (d.adim === 0) s.bak('kart'); if (innerWidth <= 760) scrollTo(0, 0); hesapla()
  }
  const metin = (v: Uint8Array) => new TextDecoder().decode(v)
  async function ac(dosyalar: Dosya[], ayna?: boolean) {
    if (!dosyalar.length) return
    const oteki = d.oteki && !!d.kart; d.oteki = false
    d.hata = ''; d.yukleniyor = dosyalar.length > 1 ? `${dosyalar.length} dosya` : dosyalar[0].ad; panel()
    try {
      const { ad, veri } = dosyalar[0], delikMi = (x: Dosya) => /^\s*M48\b/m.test(metin(x.veri.subarray(0, 2000)))
      if (dosyalar.length === 1 && PROJE_UZ.test(ad)) projeAc(metin(veri))
      else if (dosyalar.length === 1 && KOD_UZ.test(ad) && !delikMi(dosyalar[0])) { const p = hazirGcode(ad, metin(veri)); yeniIs(null, { ad, parcalar: p }) }
      else if (KART_UZ.test(ad)) {
        if (dosyalar.length > 1) throw new Error('PDF, SVG ya da PNG kartı tek dosya olarak yükle.')
        const uz = ad.toLowerCase().split('.').pop(); let kart: Kart
        if (uz === 'pdf') {
          const [pdfjs, isciUrl, { pdfBoyalari }] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url'), import('../yukle/pdf')]); pdfjs.GlobalWorkerOptions.workerSrc = isciUrl.default
          kart = await iste({ is: 'pdf', ad, boyalar: await pdfBoyalari(pdfjs, veri) })
        } else kart = await iste({ is: uz === 'svg' ? 'svg' : 'png', ad, veri })
        if (oteki) otekiYuz(kart)
        else yeniIs(kart, null, { x: d.plaket.w / 2, y: d.plaket.h / 2, aci: 0, ayna: ayna ?? false })
      } else if (/\.zip$/i.test(ad)) throw new Error('Zip dosyasını önce aç, içindeki bakır, kenar ve delik dosyalarını birlikte seç.')
      else if (dosyalar.every(x => delikMi(x) || /%FS|%MO|G04/.test(metin(x.veri.subarray(0, 4000))) || /job$/i.test(x.ad))) {
        const g = await iste<Record<Yuz, Kart | null>>({ is: 'gerber', dosyalar: dosyalar.map(x => ({ ad: x.ad, metin: metin(x.veri) })) }), ilk = (g.alt ?? g.ust)!
        if (oteki) otekiYuz((d.yuz === 'alt' ? g.ust : g.alt) ?? ilk); else { yeniIs(ilk, null); if (g.alt && g.ust) otekiYuz(g.ust) }
      }
      else throw new Error('Bu dosya türü açılamıyor. PDF, SVG, PNG, Gerber, G-code ya da kayıtlı proje aç.')
    } catch (e: any) { d.hata = e.message }
    d.yukleniyor = ''; panel()
  }
  async function ornek(o: (typeof ORNEKLER)[number]) {
    try { const r = await fetch(`${import.meta.env.BASE_URL}ornekler/${o.id}.pdf`); if (!r.ok) throw 0; await ac([{ ad: `${o.id}.pdf`, veri: new Uint8Array(await r.arrayBuffer()) }], true) }
    catch { d.hata = 'Örnek kart dosyası okunamadı.'; panel() }
  }
  const dosyaOku = (l: Iterable<File>) => Promise.all([...l].map(async f => ({ ad: f.name, veri: new Uint8Array(await f.arrayBuffer()) })))
  const sec = h('input', { type: 'file', multiple: true, name: 'kart', 'aria-label': 'Kart dosyası', hidden: true })
  sec.onchange = async () => { const f = await dosyaOku(sec.files ?? []); sec.value = ''; await ac(f) }; sec.oncancel = () => (d.oteki = false); document.body.append(sec)
  addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('birak') }); addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('birak') })
  addEventListener('drop', async e => { e.preventDefault(); document.body.classList.remove('birak'); const f = [...(e.dataTransfer?.files ?? [])]; if (f.length && !k.calisiyor && !d.otomatik) { git(0); await ac(await dosyaOku(f)) } })

  // ---------- Kaydetme ----------
  const dosyaAdi = () => isAdi().toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\.[a-z]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kart'
  function indir(ad: string, icerik: string) { const a = h('a', { href: URL.createObjectURL(new Blob([icerik], { type: 'application/octet-stream' })), download: ad }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
  function kaydet() {
    const yuz = d.kart?.yuz ?? 'alt'
    indir(dosyaAdi() + '.pcbcnc', projeYaz({ ad: isAdi(), katmanlar: d.kartlar, yuz: d.kart ? d.yuz : yuz, yer: d.yer, plaket: d.plaket, ayarlar: d.ayar, hazir: d.hazir })); bildir('Proje kaydedildi. Dosya indirilenler klasöründe.')
  }
  function projeAc(m: string) {
    const p = projeOku(m), kart = p.katmanlar[p.yuz]; if (!kart && !p.hazir) throw new Error('Projede kart yok.')
    // Projedeki G-code da dışarıdan gelen dosya gibi yeniden denetlenir.
    const hazir = p.hazir && !kart ? { ad: p.hazir.ad, parcalar: p.hazir.parcalar.map(x => ({ ...hazirGcode(x.ad, x.gcode.join('\n'))[0], ad: x.ad })) } : null
    d.ayar = p.ayarlar; plaket(p.plaket); yeniIs(kart, hazir, p.yer); if (p.katmanlar.alt && p.katmanlar.ust) { d.kartlar = p.katmanlar; kartCiz(); hesapla() }
  }

  // ---------- Adımlar ----------
  const acik = (i: number) => (k.calisiyor || d.otomatik ? i >= 3 : i === 0 || i === 3 || (varMi() && (i < 2 || !!d.isler.length || d.hesap)))
  function git(i: number) {
    if (!acik(i) && !(i === 4 && d.isler.length)) return
    d.adim = i; d.oynuyor = false
    if (i === 2) d.t = d.toplam
    const b: Bakis = i === 3 || (i === 0 && !varMi()) ? 'makine' : 'kart'
    if (innerWidth <= 760) scrollTo(0, 0)
    s.bak(b); goster(); ray(); panel()
  }
  const surukle = (dx: number, dy: number, bitti: boolean) => { if (!d.kart || k.calisiyor) return; if (!bitti) { if (!d.cift) d.yer.x += dx; d.yer.y += dy; if (d.isler.length) isSil(); kartCiz() } else { d.yer.x = Math.round(d.yer.x * 10) / 10; d.yer.y = Math.round(d.yer.y * 10) / 10; kartCiz(); hesapla(); panel() } }
  /** İşleri, adıma göre doğru yere kadar yapılmış gösterir; ucu da oraya koyar. */
  function goster() {
    document.body.dataset.adim = String(d.adim)
    s.kart.gorunum({ is: d.adim >= 1, bekleyen: d.adim >= 2, bos: d.adim === 2 }); s.kart.plan(d.adim === 1)
    ;(s.kart.cizim.material as any).opacity = d.adim === 0 ? 0.9 : d.adim === 1 ? 0.4 : 0.16
    s.kart.dar.visible = d.adim >= 1; if (s.kart.delikler) s.kart.delikler.visible = d.adim < 1
    const u = d.adim === 2 ? d.isler[anda(d.t).no]?.uc : d.takili && d.adim >= 3 ? d.isler.find(i => ucNo(i.uc) === d.takili)?.uc : siradaki()?.uc; if (u) s.ucDegistir(u)
    if (d.adim === 1) { s.kart.ilerle(1e9); parkEt() }
    else if (d.adim === 2) { const { key, p } = anda(d.t); s.kart.ilerle(key); if (d.isler.length && d.t < d.toplam - 0.01) s.git(s.plaketten(...p), true); else parkEt() }
    else if (d.adim >= 3) s.kart.ilerle(d.canliK); else parkEt()
    etiketler((d.adim === 1 || d.adim === 2) && d.ayar.kazima.acik ? (d.yol?.dar ?? []) : []); s.ciz()
  }
  function parkEt() { if (!k.bagli) s.git([93, 83.5, 45]); else makineKonum() }
  /** t anında hangi iş, hangi hareket, uç nerede. */
  function anda(t: number): { key: number; p: Vek; no: number; i: number } {
    let no = 0; while (no < d.isler.length - 1 && t >= d.isler[no + 1].t0) no++
    const P = d.isler[no]; if (!P) return { key: 0, p: [0, 0, 5], no: 0, i: 0 }
    const u = t - P.t0 - P.bekle; let i = 0, j = P.sure.length; while (i < j) { const o = (i + j) >> 1; P.sure[o] < u ? (i = o + 1) : (j = o) }
    if (i >= P.h.length) return { key: P.bas + P.h.length, p: P.h.at(-1)?.b ?? [0, 0, 5], no, i: P.h.length - 1 }
    const x = P.h[i], t0 = i ? P.sure[i - 1] : 0, f = Math.max(0, Math.min(1, (u - t0) / (P.sure[i] - t0 || 1))); return { key: P.bas + i + f, p: x.a.map((v, q) => v + (x.b[q] - v) * f) as Vek, no, i }
  }

  // ---------- Makine ----------
  let homeBas: Vek | null = null
  function makineKonum() {
    if (k.durum === 'Home') return // GRBL bu sırada konum bildirmez
    // Yer bulma öncesi gerçek konum bilinmez: park duruşundan göreli gösterilir.
    const m = k.mpos; if (k.homingYapildi) { homeBas = null; s.git([m[0] + PROFIL.alan[0], m[1] + PROFIL.alan[1], m[2] + PROFIL.alan[2]]) }
    else { homeBas ??= [...m]; s.git([93 + m[0] - homeBas[0], 83.5 + m[1] - homeBas[1], 45 + m[2] - homeBas[2]]) }
  }
  function izle() {
    // Bildirilen konumu yol üstünde ileriye doğru arar.
    const P = siradaki(); if (!P) return
    const w = k.wpos, yer = d.canliK - P.bas, son = Math.min(P.h.length, Math.floor(yer) + 1500), gon = k.is?.gonderilen ?? 0, ak = d.kaynak ? (d.kaynak[gon - 1] ?? -1) + 1 : gon;
    if (d.kaynak && d.harita) w[2] -= yukseklikte(w)
    let en = 0.25, key = yer
    for (let i = Math.max(0, Math.floor(yer)); i < son; i++) {
      const x = P.h[i]; if (x.satir > ak) break
      const u = x.b.map((v, q) => v - x.a[q]), L = u[0] ** 2 + u[1] ** 2 + u[2] ** 2, f = L ? Math.max(0, Math.min(1, ((w[0] - x.a[0]) * u[0] + (w[1] - x.a[1]) * u[1] + (w[2] - x.a[2]) * u[2]) / L)) : 0
      const e = Math.hypot(...x.a.map((v, q) => v + u[q] * f - w[q])); if (e < en - 1e-4 && i + f >= yer) { en = e; key = i + f; if (e < 0.012) break }
    }
    if (key !== yer) { d.canliK = P.bas + key; s.kart.ilerle(d.canliK) }
  }
  const yukseklikte = (w: Vek) => (w[2] < 1.5 ? yukseklik(d.harita!, w[0], w[1]) : 0)
  let bakAnahtar = '', bakSonuc: string | null = null
  function gercekAlan(): string | null {
    if (d.alanHatasi || !k.zSifir || !siradaki()) return d.alanHatasi
    const hh = d.harita && siradaki()!.tur === 'kazima' ? haritaHatasi(d.harita, d.ayar.kazima.guvenliZ) : null; if (hh) return hh
    const a = [...k.wco, d.sirada, sira].join('|'); if (a !== bakAnahtar) { bakAnahtar = a; bakSonuc = alanBak([siradaki()!], k.wco) } return bakSonuc
  }
  const engel = () => { const u = siradaki()?.uc; return k.engeller({ isVar: d.isler.length > 0 && !d.hesap, alanHatasi: gercekAlan(), kabloTakili: d.kablo, profil: PROFIL, ucEksik: u && d.takili !== ucNo(u) ? `Uç takılmadı: ${u.ad}.` : undefined }) }
  let onceki = '', duyuruldu = true
  k.degisti = () => {
    s.spindle = k.devir > 0
    if (k.bagli) { if (d.adim !== 2 || k.calisiyor) makineKonum() } else { homeBas = null; d.takili = null; if (d.harita) haritaSil(); if (d.kablo) { d.kablo = false; s.kablolar(false) } }
    if (k.calisiyor && k.is!.gonderilen > 0) izle()
    if (k.is?.bitti && !duyuruldu && k.is.onaylanan === k.is.satirlar.length) {
      duyuruldu = true; const P = siradaki()!; d.canliK = P.bas + P.h.length; s.kart.ilerle(d.canliK)
      if (d.sirada < d.isler.length - 1) { d.sirada++; bildir(`${P.ad} bitti. Sırada ${siradaki()!.uc.ad} var.`) } else { d.bitti = true; bildir(d.cift && d.yuz === 'alt' ? 'Alt yüz bitti. Kesici motor durdu.' : 'Bütün işler bitti. Kesici motor durdu.') }
    }
    const im = [k.durum, k.bagli, k.homingYapildi, k.zSifir, k.kabloTestli, k.calisiyor, k.is?.bitti, k.alarm, k.hata, d.kablo, k.acildi, k.koruma, k.ayar.size, k.ayar.size && k.farklar(PROFIL).length, !!d.harita, d.otomatik, d.takili, d.sirada, d.bitti].join('|')
    if (im !== onceki) { onceki = im; ray(); if (d.adim >= 3) panel(); $('#durdur').classList.toggle('etkin', k.calisiyor || k.durum === 'Run' || k.durum === 'Home') } else canli()
  }
  const egriYuzey = (x: number, y: number) => 12.5 + 0.16 * Math.sin(x / 45) + 0.11 * Math.cos(y / 32)
  let egriPlaket = false
  function baglan() {
    sanal = new SanalGrbl(PROFIL); if (egriPlaket) sanal.yuzey = egriYuzey; sanal.hiz = d.hazirlikHizi; k.baglan(sanal); homeBas = null; let t = performance.now(); const o = sanal
    const saat = setInterval(() => { const n = performance.now(); if (!o.bagli) { clearInterval(saat); return } o.ilerlet(Math.min(2, (n - t) / 1000)); t = n; if (o.durum === 'Home') s.git(o.fiziksel) }, 40)
  }
  /** Gerçek Arduino. Sanal makineyle aynı Kontrol kodunu kullanır. */
  async function usbBaglan() { const b = await SeriBaglanti.ac(await portSec()); sanal = null; k.baglan(b, 150); homeBas = null }
  const FIRMWARE = `${import.meta.env.BASE_URL}firmware/`
  async function firmwareYukle() {
    d.firmwareOnay = false; let hat: Awaited<ReturnType<typeof hamHat>> | null = null; const de = (x: string) => { d.firmware = x; const e = document.querySelector('[data-c="firmware"]'); e ? (e.textContent = x) : panel() }
    try {
      const port = await portSec(), r = await fetch(FIRMWARE + 'grbl-pcb-cnc.hex'); if (!r.ok) throw new Error('Firmware dosyası okunamadı.')
      const veri = hexOku(await r.text()); hat = await hamHat(port); d.otomatik = 'Arduino’ya GRBL yükleniyor. Kabloyu çıkarma.'; panel(); de('Arduino’ya bağlanılıyor…')
      await firmwareYaz(hat, veri, (o, ne) => de(`${ne === 'yaz' ? 'Yazılıyor' : 'Denetleniyor'}: %${Math.round(o * 100)}`)); d.firmware = 'GRBL yüklendi ve geri okunarak doğrulandı. Şimdi USB ile bağlan.'
    } catch (e: any) { d.firmware = 'Yüklenemedi. ' + e.message }
    await hat?.kapat(); d.otomatik = ''; panel()
  }
  const sonra = (p: Promise<unknown>) => p.catch(e => { k.hata = e.message; k.degisti() })
  const uyu = (ms: number) => new Promise(c => setTimeout(c, ms))
  async function kabloTesti() {
    const o = sanal, t = Date.now(), sure = o ? 2000 : 30000; k.hata = ''; k.kabloTestli = false; d.kablo = true; s.kablolar(true); if (o) { o.kabloTakili = true; o.elleDegdir = true } else bildir('Şimdi krokodilleri birbirine değdir, sonra ayır.'); k.degisti()
    while (!k.temas && k.bagli && Date.now() - t < sure) await uyu(60)
    if (!k.temas) throw new Error(o ? 'Kablolar değdirildi ama devre kapanmadı. Bağlantıyı kontrol et.' : '30 saniye içinde temas görülmedi. Kabloların A5 ve GND bağlantısını kontrol et.')
    if (o) o.elleDegdir = false; const t2 = Date.now(); while (k.temas && Date.now() - t2 < sure) await uyu(60)
    if (k.temas) throw new Error('Devre hep kapalı görünüyor. Uç bakıra değiyor ya da kablolar kısa devre.'); k.kabloTestli = true; k.degisti()
  }
  function kabloSok() { if (sanal) sanal.kabloTakili = false; d.kablo = false; s.kablolar(false); k.degisti() }
  /** Yeni ucun boyu bilinmez: yüksekten başlar, bakırı arar. */
  async function olc() { const [x, y] = kose(); await k.xySifir(x, y); await k.zProb(x + 5, y + 5, -20, 39) }
  async function ucYerine() { await k.komut('G21 G90 G53 G0 Z-1'); await k.komut(`G53 G0 X${(-PROFIL.alan[0] / 2).toFixed(1)} Y-2`) }
  /** Kazınacak bölgede bakırın yüksekliğini nokta nokta ölçer. */
  async function tara() {
    const P = d.isler.find(i => i.tur === 'kazima'), b = P && kesimBolgesi(P.h); if (!b) return
    haritaSil(); const g = izgara(b, d.taramaAraligi), n = taramaSirasi(g), h: Harita = { ...g, z: g.y.map(() => g.x.map(() => 0)) }, oto = d.otomatik; s.bak('kart')
    try {
      for (let i = 0; i < n.length; i++) { d.otomatik = `Yüzey taranıyor: ${i + 1} / ${n.length}`; k.degisti(); h.z[n[i].j][n[i].i] = await k.nokta(n[i].x, n[i].y, 2, 2); if (!d.otomatik) throw new Error('Durduruldu') }
      await k.komut('G0 Z5'); d.harita = h; s.kart.yuzey(h)
    } finally { d.otomatik = d.otomatik && oto; k.degisti() }
  }
  /** Elle getirilen yeri plaketin sol ön köşesi sayar. */
  async function koseBurasi() { const m = k.mpos, y: [number, number] = [m[0], m[1]], o = varsayilanKose(); haritaSil(); d.koseEl = y; await k.xySifir(...y); s.plaketYeri(y[0] - o[0], y[1] - o[1]); d.alanHatasi = tasiyor() ? d.alanHatasi : alanBak(d.isler); goster(); k.degisti(); panel() }
  async function zElle() { await k.xySifir(...kose()); await k.zBurasi(); await k.komut('G0 Z5') }
  /** Uç değişince eski yükseklik ölçüsü ve kablo testi geçersizdir. */
  function ucTakildi() { const P = siradaki(); if (!P) return; d.takili = ucNo(P.uc); k.zSifir = k.kabloTestli = false; s.ucDegistir(P.uc); k.degisti() }
  function basla() {
    if (engel().length) return
    d.canliK = siradaki()!.bas; duyuruldu = false; if (sanal) sanal.hiz = d.hiz; s.kart.ilerle(d.canliK)
    const P = siradaki()!, u = d.harita && P.tur === 'kazima' ? yuzeyeUydur(P.gcode, d.harita) : null; d.kaynak = u?.kaynak ?? null; k.basla(u?.gcode ?? P.gcode); git(4)
  }
  /** Sanal makinede bütün hazırlığı sırayla yapar ve sıradaki işi başlatır. */
  async function hepsi() {
    if (d.bitti) basaAl()
    if (k.bagli && !sanal) return
    try {
      const de = (x: string) => { d.otomatik = x; k.degisti() }, dur = () => { if (!d.otomatik) throw new Error('Durduruldu') }
      de('Sanal makine bağlanıyor…'); if (d.adim !== 3) git(3); if (!k.bagli) baglan(); await uyu(250); if (sanal) sanal.hiz = d.hazirlikHizi; dur()
      if (!k.homingYapildi) { de('Makine yerini buluyor…'); await k.home(); dur() }
      const P = siradaki()!; if (d.takili !== ucNo(P.uc)) { de(`${P.uc.ad} takılıyor…`); await ucYerine(); await uyu(500); dur(); ucTakildi() }
      if (!k.zSifir) { de('Krokodil kablolar sınanıyor…'); await kabloTesti(); dur(); de('Bakırın yüksekliği ölçülüyor…'); s.bak('kart'); await olc(); dur() }
      if (d.tara && P.tur === 'kazima' && !d.harita) { if (!d.kablo) { await kabloTesti(); dur() } await tara(); dur() }
      de('Kablolar sökülüyor…'); kabloSok(); await uyu(400); dur(); d.otomatik = ''; if (engel().length) throw new Error(engel()[0]); basla()
    } catch (e: any) { d.otomatik = ''; if (e.message !== 'Durduruldu') k.hata = e.message; k.degisti() }
  }
  function durdur() { d.oynuyor = false; if (!k.bagli) { bildir('Makine bağlı değil, durdurulacak hareket yok.'); return } d.otomatik = ''; k.durdur(); bildir('Durdur komutu gönderildi.') }
  $('#durdur').onclick = durdur; $('#kaydet').onclick = kaydet
  addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); durdur() } }, { capture: true })
  addEventListener('beforeunload', e => { if (k.calisiyor || d.firmware.includes('%')) e.preventDefault() })

  let bilT: any
  function bildir(m: string) { const b = $('#bildirim'); b.textContent = m; b.hidden = false; clearTimeout(bilT); bilT = setTimeout(() => (b.hidden = true), 5000) }

  // ---------- Üst bölüm ----------
  function ray() {
    const r = $('#ray'), gecti = (i: number) => (i === 0 ? varMi() : i < d.adim && d.isler.length > 0) && i !== d.adim
    if (!r.firstChild) r.append(h('ol', {}, ADIMLAR.map((a, i) => h('li', {}, h('button', { type: 'button', onclick: () => git(i) }, h('b', { 'aria-hidden': 'true' }), a)))))
    r.querySelectorAll('button').forEach((b, i) => { b.disabled = !(acik(i) || i === d.adim || (i === 4 && !!d.isler.length && k.bagli)); b.classList.toggle('gecti', gecti(i)); b.firstElementChild!.textContent = gecti(i) ? '✓' : String(i + 1); i === d.adim ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current') })
    ;($('#kaydet') as HTMLButtonElement).disabled = !varMi()
  }
  function bakisCiz() { $('#bakis').replaceChildren(...([['makine', 'Makine'], ['kart', 'Yakın'], ['ustten', 'Üstten']] as const).map(([b, a]) => h('button', { type: 'button', 'aria-pressed': String(s.bakis === b), onclick: () => s.bak(b) }, a))) }
  s.bakisDegisti = bakisCiz
  const profilKaydet = () => { try { localStorage.setItem(PROFIL_YERI, JSON.stringify(PROFIL)) } catch { /* depo kapalı */ } }

  // ---------- Dar aralık etiketleri ----------
  let etiket: { e: HTMLElement; x: DarAralik }[] = []
  function etiketler(a: DarAralik[]) { etiket = a.slice(0, 12).map(x => ({ x, e: h('span', {}, mmYaz(x.aralik)) })); $('#etiketler').replaceChildren(...etiket.map(x => x.e)); s.ciz() }
  s.kareSonu = () => { for (const { e, x } of etiket) { const p = s.ekranda(x.x, x.y); e.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px) translate(-50%,-46px)`; e.hidden = !p.gorunur || s.bakis === 'makine' } }

  // ---------- Paneller ----------
  const ana = (m: string, f: () => void, kapali = false) => h('button', { type: 'button', class: 'ana', onclick: f, disabled: kapali }, m)
  const dugme = (m: string, f: () => void, oz: object = {}) => h('button', { type: 'button', onclick: f, ...oz }, m)
  const satir = (a: string, v: string, c?: string) => h('div', {}, h('dt', {}, a), h('dd', { 'data-c': c }, v))
  const uyari = (m: string) => h('p', { class: 'hata', role: 'alert' }, m)
  const simge = (t: Tur) => { const e = h('span', { class: 'simge', 'data-tur': t, 'aria-hidden': 'true' }); e.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${SIMGE[t]}</svg>`; return e }
  const degis = (f: () => void, ms = 200) => { f(); hesapla(ms); panel() }

  function kartPaneli() {
    const ornekler = h('section', {}, h('h3', {}, 'Örnek kartlar'), h('ul', { class: 'ornekler' }, ORNEKLER.map(o => h('li', {}, h('button', { type: 'button', onclick: () => ornek(o), 'aria-pressed': String(d.kart?.ad === o.id + '.pdf') },
      h('img', { src: `${import.meta.env.BASE_URL}ornekler/${o.id}.svg`, alt: '', width: 84, height: 60 }), h('span', {}, h('strong', {}, o.ad), h('small', {}, o.not), h('small', {}, `${o.en} × ${o.boy} mm`)))))))
    if (!varMi()) return [h('h2', {}, 'Kartını yükle, makine kazısın'), h('p', {}, 'Çizim programından aldığın tek yüzlü kart çıktısı yeterli. Ölçü dosyadan okunur.'),
      h('button', { type: 'button', class: 'birak-alani', onclick: () => sec.click(), disabled: !!d.yukleniyor }, h('strong', {}, d.yukleniyor ? 'Okunuyor…' : 'Dosya seç'), h('span', {}, d.yukleniyor || 'PDF, SVG, PNG, Gerber, G-code ya da kayıtlı proje. Buraya da sürükleyebilirsin.')), d.hata && uyari(d.hata), ornekler]
    const kart = d.kart, y = d.yer, P = d.plaket, deg = (f: () => void) => { f(); ortala(); isSil(); kartCiz(); hesapla(150); panel() }
    const plaketAlani = [h('h3', {}, 'Bakır plaket'), h('div', { class: 'uclu' }, alan('En', P.w, { ad: 'pw', birim: 'mm', min: 20, max: 170, adim: 1 }, v => deg(() => plaket({ ...P, w: v }))), alan('Boy', P.h, { ad: 'ph', birim: 'mm', min: 20, max: 130, adim: 1 }, v => deg(() => plaket({ ...P, h: v }))), alan('Kalınlık', P.k, { ad: 'pk', birim: 'mm', min: 0.4, max: 3.2, adim: 0.1 }, v => deg(() => plaket({ ...P, k: v }))))]
    const baska = h('details', {}, h('summary', {}, 'Başka kart aç'), h('div', { class: 'sira' }, dugme('Dosya seç', () => sec.click())), ornekler), ileri = (m: string, kapali: boolean) => h('div', { class: 'alt' }, ana(m, () => git(1), kapali))
    if (!kart) return [h('h2', {}, d.hazir!.ad), d.hata && uyari(d.hata), h('p', {}, `Hazır G-code. ${d.hazir!.parcalar.length > 1 ? `Dosya ${d.hazir!.parcalar.length} ayrı uç istiyor, aralarda makine durup seni bekler.` : 'Tek uçla çalışır.'} Dosyanın sıfır noktası plaketin sol ön köşesi sayılır.`), ...plaketAlani, baska, ileri('İşlemlere geç', false)]
    const yuv = kart.delikler.length
    return [h('h2', {}, isAdi()), d.hata && uyari(d.hata),
      h('p', {}, `${kart.kaynak} dosyasından okundu${kart.kenarBulundu ? ', kart kenarı bulundu' : ''}. ${yuv ? `${yuv} delik var.` : ''}`),
      !kart.olcuKesin && h('p', { class: 'not' }, 'Dosyada gerçek ölçü yok. Kartın enini cetvelle ölçüp yaz, boyu ona göre hesaplanır.'),
      !kart.kenarBulundu && h('p', { class: 'not' }, 'Kart kenarı çizgisi bulunamadı. Bakırın çevresine 1 mm pay bırakıldı, dış kesim buna göre yapılır.'),
      h('div', { class: 'ikili' }, alan('Kart eni', kart.en, { ad: 'en', birim: 'mm', kilit: kart.olcuKesin, min: 3, max: 200, basamak: 2 }, v => deg(() => (d.kartlar[d.yuz] = olcekle(kart, v)))), alan('Kart boyu', kart.boy, { ad: 'boy', birim: 'mm', kilit: true, basamak: 2 }, () => {})),
      d.cift ? h('div', { class: 'secim', role: 'group', 'aria-label': 'Yüz' }, (['alt', 'ust'] as const).map(y => dugme(YUZ[y], () => yuzGec(y), { 'aria-pressed': String(d.yuz === y) }))) : null,
      d.cift ? h('p', {}, 'Çift yüzlü kart. Önce iki merkezleme deliği açılıp alt yüz kazınır. Sonra kartı pimlerin üstünde sağdan sola çevirirsin, üst yüz kazınır, delinir ve kesilir.') : h('div', { class: 'sira' }, dugme(d.yuz === 'alt' ? 'Üst yüzü ekle' : 'Alt yüzü ekle', () => { d.oteki = true; sec.click() })),
      h('h3', {}, 'Plaketteki yeri'), h('p', {}, d.cift ? 'Kart çevrildiğinde aynı yere düşsün diye plaketin ortasında durur.' : 'Kartı sahnede tutup sürükleyebilirsin. Ölçüler sol ön köşeden kartın ortasına.'),
      h('div', { class: 'ikili' }, alan('Sağa', y.x, { ad: 'x', kilit: d.cift, birim: 'mm', adim: 1, basamak: 1 }, v => deg(() => (y.x = v))), alan('Arkaya', y.y, { ad: 'y', birim: 'mm', adim: 1, basamak: 1 }, v => deg(() => (y.y = v)))),
      h('div', { class: 'sira' }, dugme('Ortala', () => deg(() => { y.x = P.w / 2; y.y = P.h / 2 })), dugme('90° döndür', () => deg(() => (y.aci = (y.aci + 90) % 360))), h('output', {}, `${y.aci}°`)),
      !d.cift && h('label', { class: 'tik' }, h('input', { type: 'checkbox', name: 'ayna', checked: y.ayna, onchange: (e: any) => deg(() => (y.ayna = e.target.checked)) }), h('span', {}, h('strong', {}, 'Aynala'), h('small', {}, 'Çizim programı alt bakırı üstten bakılmış gibi çizer. Alttan kazırken açık olmalı, yoksa kart ters çıkar.'))),
      ...plaketAlani, tasiyor() && uyari('Kart plaketin dışına taşıyor. Ortala ya da plaket ölçüsünü büyüt.'), baska, ileri('İşlemlere geç', tasiyor())]
  }
  function plaket(p: Plaket) { d.plaket = p; d.koseEl = null; s.plaketYeri(0, 0); s.plaketKur(p.w, p.h); k.zSifir = false }

  /** Ucun bakıra girişinin ölçekli kesiti. */
  function kesit() {
    const a = d.ayar.kazima, w = kesimGenisligi(a), o = 150 / Math.max(0.6, w * 2.2), t = Math.tan((a.aci * Math.PI) / 360), X = 160, Y = 62, D = a.derinlik * o, r = (a.uc / 2) * o, us = r + (Y + D) * t, g = (w / 2) * o, cu = 0.035 * o
    const e = document.createElement('div'); e.className = 'kesit'
    e.innerHTML = `<svg viewBox="0 0 320 118" role="img" aria-label="Uç kesiti: ${sayi(w)} mm genişlik"><path d="M0 ${Y}H320V118H0Z" fill="#d9b48c"/><path d="M0 ${Y}H320v${cu}H0Z" fill="#c8693a"/><path d="M${X - r} ${Y + D}L${X - us} 0H${X + us}L${X + r} ${Y + D}Z" fill="#8d959b"/><path d="M${X} ${Y + D}h${r}L${X + us} 0H${X}Z" fill="#b8c0c5"/><path d="M${X - g} ${Y - 7}V${Y - 15}M${X + g} ${Y - 7}V${Y - 15}M${X - g} ${Y - 11}H${X + g}" stroke="#17191c" stroke-width="1.6"/></svg><p>Uç bakırda <strong>${mmYaz(w)}</strong> genişliğinde iz bırakır.</p>`
    return e
  }
  function islem(tur: 'kazima' | 'delik' | 'kesim', ad: string, acikla: string, ozet: string, icerik: any[], ayarAdi: string) {
    const a = d.ayar[tur]
    return h('section', { class: 'islem' + (a.acik ? '' : ' kapali') }, h('div', { class: 'islem-bas' }, simge(tur), h('div', {}, h('h3', {}, ad), h('p', {}, a.acik ? ozet : 'Yapılmayacak')), h('input', { type: 'checkbox', role: 'switch', class: 'anahtar', name: 'ac-' + tur, 'aria-label': ad, checked: a.acik, onchange: (e: any) => degis(() => (a.acik = e.target.checked), 0) })),
      a.acik && h('details', {}, h('summary', {}, ayarAdi), h('p', {}, acikla), ...icerik))
  }
  const deneme = () => h('p', { class: 'not' }, 'Hız ve devir başlangıç değeri, gerçek makinede denenmedi. Düşük başla.')
  function islemler() {
    const ileri = h('div', { class: 'alt' }, d.alanHatasi && uyari(d.alanHatasi), ana(d.hesap ? 'Hesaplanıyor…' : 'Önizlemeye geç', () => git(2), !d.isler.length || d.hesap))
    if (d.hazir) return [h('h2', {}, 'Dosyadaki işler'), h('p', {}, 'Hazır G-code olduğu gibi çalıştırılır. Uç ve derinlik dosyada belirlenmiş.'), isListesi(false), ileri]
    const a = d.ayar.kazima, c = d.ayar.kesim, dl = d.ayar.delik, kart = d.kart!, dar = a.acik ? d.yol?.dar ?? [] : [], sigan = dar.length ? sigacakDerinlik(dar[0].aralik - 0.002, a) : null, g = delikGruplari(kart), buyuk = kart.delikler.filter(freze).length, matkap = new Set(g.map(([x]) => dl.uclar[x] ?? Math.max(0.3, +x))).size
    const hiz = (o: any, ad: string, n: string) => [alan(ad, o.ilerleme, { ad: n + 'i', birim: 'mm/dk', min: 10, max: 1500, adim: 10 }, v => degis(() => (o.ilerleme = v)))], giris = (o: any, n: string) => alan('Dalış hızı', o.dalma, { ad: n + 'd', birim: 'mm/dk', min: 5, max: 300, adim: 5 }, v => degis(() => (o.dalma = v))), devir = (o: any, n: string) => alan('Motor devri', o.devir, { ad: n + 'v', birim: 'd/dk', min: 1000, max: PROFIL.enCokDevir, adim: 500 }, v => degis(() => (o.devir = v)))
    return [h('h2', {}, d.cift ? `${YUZ[d.yuz]}e ne yapılsın?` : 'Bu karta ne yapılsın?'), d.cift && h('div', { class: 'secim', role: 'group', 'aria-label': 'Yüz' }, (['alt', 'ust'] as const).map(y => dugme(YUZ[y], () => yuzGec(y), { 'aria-pressed': String(d.yuz === y) }))),
      h('p', {}, 'Her iş ayrı bir uçla yapılır. Aralarda makine durur, ucu değiştirmeni bekler.'),
      islem('kazima', 'Yolları kazı', 'Uç, bakır yolların çevresini dolaşıp onları birbirinden ayırır.', d.yol ? `${d.yol.ada} ayrı bakır parçası çıkacak` : 'Hesaplanıyor…', [
        h('div', { class: 'alan' }, h('label', { for: 'uc' }, 'Uç'), (() => { const e = h('select', { id: 'uc', name: 'uc', onchange: (ev: any) => { const u = UCLAR[+ev.target.value]; if (u) degis(() => Object.assign(a, { uc: u.uc, aci: u.aci, derinlik: u.derinlik })) } }, UCLAR.map((u, i) => h('option', { value: i }, u.ad)), h('option', { value: 9 }, 'Kendi ölçüm')); const i = UCLAR.findIndex(u => u.uc === a.uc && u.aci === a.aci); e.value = String(i < 0 ? 9 : i); return e })()),
        kesit(),
        h('div', { class: 'ikili' }, alan('Uç genişliği', a.uc, { ad: 'ucg', birim: 'mm', min: 0.05, max: 3.2, adim: 0.05 }, v => degis(() => (a.uc = v))), alan('Uç açısı', a.aci, { ad: 'aci', birim: '°', min: 0, max: 120, adim: 5 }, v => degis(() => (a.aci = v))),
          alan('Kazıma derinliği', a.derinlik, { ad: 'derinlik', birim: 'mm', min: 0.02, max: 0.5, adim: 0.01 }, v => degis(() => (a.derinlik = v))), alan('Çevresinde kaç tur', a.gecis, { ad: 'gecis', min: 1, max: 8, adim: 1 }, v => degis(() => (a.gecis = Math.round(v)))),
          ...hiz(a, 'Kazıma hızı', 'k'), giris(a, 'k'), devir(a, 'k'), alan('Havada gidiş yüksekliği', a.guvenliZ, { ad: 'gz', birim: 'mm', min: 0.5, max: 20, adim: 0.5 }, v => degis(() => (a.guvenliZ = v)))), deneme()], 'Kazıma ayarları'),
      dar.length ? h('section', { class: 'darlar' }, h('h3', {}, `${dar.length} aralık kazınamaz`), h('p', {}, `Uç ${mmYaz(kesimGenisligi(a))} yer istiyor, bu yerlerde bakırlar birleşik kalır.`),
        h('ul', {}, dar.slice(0, 8).map(x => h('li', {}, h('span', {}, `${mmYaz(x.aralik)} aralık`), dugme('Göster', () => { s.bak('kart', false, { ...x, en: 9 }) }, { 'aria-label': `${mmYaz(x.aralik)} aralığı göster` })))),
        h('p', {}, sigan && sigan >= 0.04 ? `Derinliği ${mmYaz(Math.floor(sigan * 1000) / 1000, 3)} yaparsan hepsi sığar. Bakır kalınlığından (genelde 0,035 mm) derin kalmalı.` : 'Derinlik azaltmak hepsine yetmez. Daha ince bir uç seç ya da aralıkları çizimde aç.'))
        : a.acik && d.yol && h('p', { class: 'iyi' }, 'Bütün aralıklar uca yetiyor.'),
      d.cift && d.yuz === 'alt' ? h('section', { class: 'islem' }, h('div', { class: 'islem-bas' }, simge('delik'), h('div', {}, h('h3', {}, 'Merkezleme delikleri'), h('p', {}, `2 delik, ${sayi(d.ayar.pim.cap, 1)} mm. Kart çevrilince pimler bu deliklere girer.`))),
        h('details', {}, h('summary', {}, 'Pim ayarları'), h('div', { class: 'ikili' }, alan('Pim çapı', d.ayar.pim.cap, { ad: 'pimc', birim: 'mm', min: 1, max: 3.2, adim: 0.1 }, v => degis(() => (d.ayar.pim.cap = v))), alan('Plaketin altına', d.ayar.pim.derinlik, { ad: 'pimd', birim: 'mm', min: 1, max: 4.5, adim: 0.5 }, v => degis(() => (d.ayar.pim.derinlik = v)))), h('p', {}, 'Delik koruyucu MDF’ye de girer, pim orada tutunur.')))
      : kart.delikler.length ? islem('delik', 'Delikleri del', 'Her delik çapı için takacağın matkabı yaz. Aynı matkabı yazdığın delikler birlikte delinir.', `${kart.delikler.length} delik, ${matkap} matkap${buyuk ? `, ${buyuk} tanesi frezeyle` : ''}`, [
        h('div', { class: 'ikili' }, ...g.map(([x, n]) => alan(`${x.replace('.', ',')} mm, ${n} delik`, dl.uclar[x] ?? Math.max(0.3, +x), { ad: 'm' + x, birim: 'mm', min: 0.3, max: 3.2, adim: 0.1 }, v => degis(() => (dl.uclar[x] = v))))),
        h('div', { class: 'ikili' }, giris(dl, 'm'), devir(dl, 'm'), alan('Her dalışta derinlik', dl.gaga, { ad: 'gaga', birim: 'mm', min: 0.1, max: 3, adim: 0.1 }, v => degis(() => (dl.gaga = v)))), deneme()], 'Delik ayarları') : h('p', {}, 'Dosyada delik yok, delme işi eklenmedi.'),
      !(d.cift && d.yuz === 'alt') && islem('kesim', 'Kartı kesip çıkar', 'Freze kartın dışından kat kat keser. Tırnaklar kartı yerinde tutar, sonra elle kırılır.', `${sayi(c.uc, 1)} mm freze, ${c.tirnak} tırnak`, [
        h('div', { class: 'ikili' }, alan('Freze çapı', c.uc, { ad: 'fc', birim: 'mm', min: 0.5, max: 6, adim: 0.1 }, v => degis(() => (c.uc = v))), alan('Kat derinliği', c.paso, { ad: 'paso', birim: 'mm', min: 0.1, max: 2, adim: 0.1 }, v => degis(() => (c.paso = v))),
          alan('Tırnak sayısı', c.tirnak, { ad: 'tirnak', min: 0, max: 12, adim: 1 }, v => degis(() => (c.tirnak = Math.round(v)))), alan('Tırnak eni', c.tirnakEn, { ad: 'te', birim: 'mm', min: 1, max: 10, adim: 0.5 }, v => degis(() => (c.tirnakEn = v))),
          ...hiz(c, 'Kesme hızı', 'f'), giris(c, 'f'), devir(c, 'f')), c.tirnak < 2 && h('p', { class: 'not' }, 'Tırnaksız kart kesim biterken yerinden oynayıp ucu kırabilir.'), deneme()], 'Kesim ayarları'),
      ...d.acilamayan.map(uyari), d.hata && uyari(d.hata), !d.hesap && !d.isler.length && h('p', {}, 'Bütün işler kapalı. En az birini aç.'), ileri]
  }
  /** Uç sırasıyla iş listesi; Önizleme'de indirme, Makine'de sıra gösterir. */
  function isListesi(makinede: boolean) {
    return h('ol', { class: 'isler' }, d.isler.map((p, i) => { const durum = !makinede ? '' : d.bitti || i < d.sirada ? 'bitti' : i === d.sirada ? 'simdi' : ''
      return h('li', { class: durum }, simge(p.tur), h('div', {}, h('strong', {}, p.ad), h('small', {}, `${p.uc.ad}, ${sureYaz(p.toplam)}`)),
        makinede ? (durum === 'bitti' ? h('span', { class: 'rozet' }, 'Bitti') : durum === 'simdi' ? h('span', { class: 'rozet simdi' }, 'Sırada') : dugme('Buna geç', () => { d.sirada = i; d.bitti = false; d.canliK = p.bas; s.kart.ilerle(p.bas); s.ciz(); k.degisti() }, { 'aria-label': `${p.ad}: buna geç`, disabled: !!d.otomatik || k.calisiyor }))
          : dugme('İndir', () => indir(`${dosyaAdi()}-${i + 1}-${{ kazima: 'kazima', delik: `delik-${p.uc.cap}mm`, kesim: 'kesim', hazir: 'is' }[p.tur]}.nc`, p.gcode.join('\n') + '\n'), { 'aria-label': `${p.ad}, ${p.uc.ad}: G-code indir` })) }))
  }
  function onizleme() {
    const n = d.isler.length
    return [h('h2', {}, sureYaz(d.toplam) + ' sürer'), h('p', {}, `${n > 1 ? `${n} ayrı uç kullanılır, uç değiştirme süresi buna dahil değil. ` : ''}Süre, denenmemiş başlangıç hızlarıyla hesaplandı.`),
      isListesi(false), h('p', {}, 'İndirilen G-code’da her uç ayrı dosyadır. Her dosyadan önce ucu tak ve bakır yüksekliğini yeniden ölç.'),
      d.alanHatasi ? uyari(d.alanHatasi) : h('p', { class: 'iyi' }, 'İşin tamamı makinenin alanına sığıyor. Havada gidişler de denetlendi.'),
      ...d.acilamayan.map(uyari), !!d.yol?.dar.length && d.ayar.kazima.acik && h('div', { class: 'hata' }, h('p', {}, `${d.yol.dar.length} aralık uca dar geliyor, kırmızı işaretli.`), dugme('İşlemlerde düzelt', () => git(1))),
      h('details', {}, h('summary', {}, 'Makineye giden komutlar (G-code)'), h('pre', { class: 'gkod', 'data-c': 'gkod', translate: 'no' })),
      h('div', { class: 'alt' }, ana('Makineye geç', () => git(3), !n))]
  }
  function makine() {
    const e = engel(), bos = k.durum === 'Idle' && !d.otomatik, bagli = k.bagli, P = siradaki(), takildi = !!P && d.takili === ucNo(P.uc)
    const adim = (tamam: boolean, ad: string, acikla: string, dug: HTMLElement | false) => h('li', { class: tamam ? 'tamam' : '' }, h('div', {}, h('strong', {}, ad, tamam && h('span', { class: 'gizli' }, ' (tamam)')), h('small', {}, acikla)), dug)
    return [h('h2', {}, bagli ? (sanal ? 'Sanal makine' : 'Makine bağlı') : 'Makineyi hazırla'), h('p', { 'data-c': 'durum' }), (k.alarm || k.hata) && uyari(k.alarm || k.hata),
      h('p', { class: 'acil' }, 'Durdur: Bu düğme fiziksel acil stop butonunun yerine geçmez.'),
      d.isler.length > 1 && isListesi(true),
      h('h3', {}, d.isler.length > 1 && P ? `${P.ad} için hazırlık` : 'Hazırlık'),
      h('ol', { class: 'denetim' },
        adim(bagli && k.acildi, 'Bağlan', bagli ? (sanal ? 'Sanal makine yanıt veriyor.' : k.acildi ? `GRBL ${k.surum.split('.').slice(0, 2).join('.') || '1.1'} yanıt veriyor.` : 'Arduino’nun açılması bekleniyor…') : 'Sanal makine için Arduino gerekmez.',
          bagli ? dugme('Bağlantıyı kes', () => { kabloSok(); const b = k.b; k.kes(''); void b?.kapat() }, { disabled: !!d.otomatik || k.calisiyor }) : h('div', { class: 'cift' }, dugme('Sanal makine', baglan, { disabled: !!d.otomatik }), dugme('USB ile bağlan', () => sonra(usbBaglan()), { disabled: !!d.otomatik || !!seriEngeli() }))),
        adim(k.homingYapildi, 'Makine yerini bulsun', 'Eksenler sınır anahtarlarına gidip konumu öğrenir (homing).', dugme('Yerini bul', () => sonra(k.home()), { disabled: !bagli || !k.acildi || !!d.otomatik || !(k.durum === 'Idle' || k.durum === 'Alarm') })),
        adim(takildi, P ? `Ucu tak: ${P.uc.ad}` : 'Ucu tak', 'Kesici motor duruyorken değiştir, pensi sık.', h('div', { class: 'cift' }, dugme('Öne getir', () => sonra(ucYerine()), { disabled: !bos || !k.homingYapildi }), dugme('Taktım', ucTakildi, { disabled: !bos || !P || takildi }))),
        adim(k.kabloTestli, 'Kabloları dene', 'Krokodilleri uca ve plakete tak, birbirine değdir.', dugme(d.kablo ? 'Yeniden dene' : 'Tak ve dene', () => sonra(kabloTesti()), { disabled: !bos || !takildi })),
        adim(k.zSifir, 'Bakır yüksekliğini ölç', 'Uç yavaşça iner, bakıra değdiği yer sıfır olur.', dugme('Ölç', () => sonra(olc()), { disabled: !bos || !k.homingYapildi || !takildi || !k.kabloTestli || !d.kablo })),
        P?.tur === 'kazima' && adim(!!d.harita, 'Yüzeyi tara (önerilir)', d.harita ? (({ enAz, enCok }) => `Bakır ${mmYaz(enCok - enAz)} eğri. Kazıma derinliği buna uyduruldu.`)(uclar(d.harita)) : 'Plaket eğriyse kazıma derinliğini her yerde aynı tutar.', dugme(d.harita ? 'Yeniden tara' : 'Tara', () => sonra(tara()), { disabled: !bos || !k.zSifir || !k.kabloTestli || !d.kablo })),
        adim(k.zSifir && !d.kablo, 'Kabloları sök', 'Takılı kalırsa dönen uca dolanır.', dugme('Söktüm', kabloSok, { disabled: !d.kablo || !!d.otomatik }))),
      !bagli && seriEngeli() && h('p', { class: 'not' }, seriEngeli()),
      bagli && k.acildi && k.ayar.size > 0 && !k.koruma && h('p', { class: 'not' }, 'Bu karttaki GRBL’de veri kesilme koruması yok. Tarayıcı ya da bilgisayar donarsa kesici motor dönmeye devam eder. Aşağıdan bu programın GRBL’ini yükleyebilirsin.'),
      elle(bos), ayarlar(bagli, bos),
      (!bagli || sanal) && h('details', {}, h('summary', {}, 'Arıza dene'), h('p', {}, 'Sanal makinede bir sorun çıkarıp programın ne yaptığını gör.'), h('div', { class: 'sira' },
        dugme('USB’yi çek', () => { sanal?.kopar('usb'); s.kablolar(false) }, { disabled: !bagli }), dugme('Sayfa donsun', () => sanal?.kopar('sayfa'), { disabled: !bagli }),
        dugme(sanal?.switchBozuk ? 'Sınır anahtarını onar' : 'Sınır anahtarı bozulsun', () => { if (sanal) sanal.switchBozuk = !sanal.switchBozuk; panel() }, { disabled: !bagli }), dugme(egriPlaket ? 'Plaketi düzelt' : 'Plaket eğri olsun', () => { egriPlaket = !egriPlaket; if (sanal) sanal.yuzey = egriPlaket ? egriYuzey : () => 12.5; k.zSifir = false; haritaSil(); k.degisti(); panel() })),
        h('label', { class: 'tik' }, h('input', { type: 'checkbox', name: 'tara', checked: d.tara, onchange: (ev: any) => (d.tara = ev.target.checked) }), h('span', {}, h('strong', {}, 'Otomatik hazırlıkta yüzeyi de tara')))),
      firmwarePaneli(bagli), h('p', {}, 'Program sanal makinede ve tarayıcıda denendi, gerçek kartta denenmedi.'), gunluk(),
      h('div', { class: 'alt' }, e.length && k.homingYapildi && !d.otomatik ? h('p', {}, e[0]) : null,
        d.otomatik ? h('p', { role: 'status' }, d.otomatik) : null, e.length ? (bagli && !sanal ? ana('Başlat', basla, true) : ana('Sanal makinede hazırla ve başlat', hepsi, !!d.otomatik || !d.isler.length || !!d.alanHatasi)) : ana(d.bitti ? 'Baştan başla' : 'Başlat', d.bitti ? yeniden : basla), !d.isler.length && h('p', {}, 'Önce Kart adımında bir kart yükle.'))]
  }
  /** Aynı işi baştan başlatır; gerçek makinede hazırlığı kullanıcı yapar. */
  function yeniden() { if (sanal || !k.bagli) { void hepsi(); return } basaAl(); s.kart.ilerle(0); git(3); k.degisti() }
  function elle(bos: boolean) {
    const kapali = !bos || !k.homingYapildi, git1 = (e: 'X' | 'Y' | 'Z', yon: number) => sonra(k.elle({ [e]: yon * (e === 'Z' ? Math.min(d.elAdim, 10) : d.elAdim) }, e === 'Z' ? PROFIL.hiz[2] : Math.min(1000, PROFIL.hiz[0]))), t = (m: string, ad: string, e: 'X' | 'Y' | 'Z', yon: number, yer: string) => dugme(m, () => git1(e, yon), { disabled: kapali, 'aria-label': ad, style: `grid-area:${yer}` })
    return h('details', {}, h('summary', {}, 'Elle hareket ettir'), !k.homingYapildi && h('p', {}, 'Makine yerini bulunca açılır.'),
      h('div', { class: 'secim', role: 'group', 'aria-label': 'Adım' }, [0.1, 1, 10, 50].map(v => dugme(`${String(v).replace('.', ',')} mm`, () => { d.elAdim = v; panel() }, { 'aria-pressed': String(d.elAdim === v) }))),
      h('div', { class: 'oklar' }, t('↑', 'Arkaya', 'Y', 1, 'a'), t('←', 'Sola', 'X', -1, 'b'), t('→', 'Sağa git', 'X', 1, 'c'), t('↓', 'Öne', 'Y', -1, 'd'), t('Yukarı', 'Ucu kaldır', 'Z', 1, 'e'), t('Aşağı', 'Ucu indir', 'Z', -1, 'f')),
      k.homingYapildi && h('p', { 'data-c': 'yer' }), h('p', {}, 'Aşağı en çok 10 mm’lik adımla iner. Uca ve plakete bakarak ilerle.'),
      h('div', { class: 'sira' }, dugme('Uç plaketin sol ön köşesinde', () => sonra(koseBurasi()), { disabled: kapali }), dugme('Uç bakıra değiyor', () => sonra(zElle()), { disabled: kapali || !siradaki() || d.takili !== ucNo(siradaki()!.uc) })),
      h('p', {}, d.koseEl ? 'Plaketin köşesi elle verildi.' : 'Köşeyi vermezsen plaket koruyucu MDF’nin ortasında sayılır.'))
  }
  function ayarlar(bagli: boolean, bos: boolean) {
    const p = PROFIL, f = bagli && k.ayar.size ? k.farklar(p) : [], deg = (fn: () => void) => { fn(); profilKaydet(); hesapla(200); panel() }, uc3 = (ad: string, dz: Profil['alan'], n: string, birim: string, min: number, max: number) => [h('h4', {}, birim ? `${ad} (${birim})` : ad), h('div', { class: 'uclu' }, ['X', 'Y', 'Z'].map((e, i) => alan(e, dz[i], { ad: n + e, min, max }, v => deg(() => (dz[i] = v)))))]
    const tikler = (ad: string, n: 'yonTers' | 'homingYon') => h('fieldset', {}, h('legend', {}, ad), ['X', 'Y', 'Z'].map((e, i) => h('label', {}, h('input', { type: 'checkbox', name: n + e, checked: !!(p[n] & (1 << i)), onchange: () => deg(() => (p[n] ^= 1 << i)) }), e)))
    const tek = (ad: string, n: 'limitTers' | 'probTers') => h('label', { class: 'tik' }, h('input', { type: 'checkbox', name: n, checked: p[n], onchange: () => deg(() => (p[n] = !p[n])) }), h('span', {}, h('strong', {}, ad)))
    const dene = (e: 'X' | 'Y' | 'Z', m: string) => dugme(`${e} dene`, () => sonra((async () => { if (k.durum === 'Alarm') await k.kilitAc(); const b = e === 'Z' ? 2 : 5; bildir(m); await k.elle({ [e]: -b }, 200); await k.elle({ [e]: b }, 200) })()), { disabled: !bagli || !k.acildi || !!d.otomatik || !(k.durum === 'Idle' || k.durum === 'Alarm') })
    return h('details', {}, h('summary', {}, 'Makine ayarları'), h('p', { class: 'not' }, 'Bunlar başlangıç değerleri, gerçek makinede denenmedi. Düşük hızla başla.'),
      f.length > 0 && h('div', { class: 'hata' }, h('p', {}, `Kartta ${f.length} ayar farklı: ${f.slice(0, 4).map(x => `${x.ad} (kartta ${x.kart}, burada ${x.istenen})`).join(', ')}${f.length > 4 ? '…' : '.'}`)), bagli && k.ayar.size > 0 && !f.length && h('p', { class: 'iyi' }, 'Karttaki ayarlar bunlarla aynı.'),
      h('div', { class: 'sira' }, dugme('Karta yaz', () => sonra(k.ayarYaz(p).then(() => bildir('Ayarlar karta yazıldı. Makine yerini yeniden bulmalı.'))), { disabled: !f.length || !!d.otomatik || !(k.durum === 'Idle' || k.durum === 'Alarm') })),
      h('div', { class: 'alan' }, h('label', { for: 'hatve' }, 'Z vidalı milin hatvesi'), (() => { const e = h('select', { id: 'hatve', name: 'hatve', onchange: (v: any) => deg(() => { p.hatve = +v.target.value; p.adim[2] = 3200 / p.hatve }) }, [2, 4, 8].map(x => h('option', { value: x }, `${x} mm`))); e.value = String(p.hatve); return e })()),
      ...uc3('Bir mm için adım', p.adim, 'adim', '', 1, 10000), ...uc3('Hareket mesafesi', p.alan, 'alan', 'mm', 10, 1000), ...uc3('En yüksek hız', p.hiz, 'hizi', 'mm/dk', 10, 10000), ...uc3('İvme', p.ivme, 'ivme', 'mm/s²', 1, 2000),
      h('div', { class: 'ikili' }, alan('En yüksek motor devri', p.enCokDevir, { ad: 'devir', birim: 'd/dk', min: 100, max: 60000 }, v => deg(() => (p.enCokDevir = v))), alan('Yer bulma hızı', p.aramaHizi, { ad: 'arama', birim: 'mm/dk', min: 10, max: 3000 }, v => deg(() => (p.aramaHizi = v)))),
      tikler('Motor yönünü ters çevir', 'yonTers'), tikler('Yer bulurken eksi uca giden eksenler', 'homingYon'), tek('Sınır anahtarı basılınca devreyi açıyor', 'limitTers'), tek('Ölçüm devresi ters çalışıyor', 'probTers'),
      h('h4', {}, 'Motor yönlerini dene'), h('p', {}, 'Sınır anahtarları denenmeden önce kullan. Uç boşta ve yukarıda olsun. Eksen kısa gidip geri döner.'),
      h('div', { class: 'sira' }, dene('X', 'Kafa 5 mm sola gidip dönmeli. Sağa gittiyse X yönünü ters çevir.'), dene('Y', 'Tabla 5 mm arkaya gidip dönmeli. Öne gittiyse Y yönünü ters çevir.'), dene('Z', 'Kafa 2 mm aşağı inip dönmeli. Yukarı gittiyse Z yönünü ters çevir.')))
  }
  function firmwarePaneli(bagli: boolean) {
    const engel = bagli ? 'Önce bağlantıyı kes.' : seriEngeli()
    return h('details', {}, h('summary', {}, 'Arduino’ya GRBL yükle'), h('p', {}, 'GRBL 1.1h, bu makinenin başlangıç ayarları ve veri kesilme korumasıyla. 2,5 saniye veri gelmezse hareketi yavaşlatıp durdurur, kesici motoru kapatır.'),
      h('p', {}, 'Benzetilen bir Uno’da denendi, gerçek kartta denenmedi. Karttaki eski yazılımın üstüne yazar.'), engel && h('p', { class: 'not' }, engel), d.firmware && h('p', { 'data-c': 'firmware', role: 'status' }, d.firmware),
      d.firmwareOnay ? h('div', { class: 'hata' }, h('p', {}, 'Önce kesici motorun ve motor sürücülerin güç kaynağını kapat, yalnızca USB takılı kalsın. Karttaki yazılım silinecek.'), h('div', { class: 'sira' }, dugme('Güç kapalı, yükle', () => void firmwareYukle()), dugme('Vazgeç', () => { d.firmwareOnay = false; panel() })))
        : h('div', { class: 'sira' }, dugme('GRBL yükle', () => { d.firmwareOnay = true; panel() }, { disabled: !!engel || !!d.otomatik })),
      h('p', {}, 'GRBL, GPLv3 lisanslı özgür yazılımdır: ', h('a', { href: FIRMWARE + 'grbl-kaynak.zip', download: true }, 'kaynak kodu ve değişiklikler'), ', ', h('a', { href: FIRMWARE + 'LISANS.txt', target: '_blank', rel: 'noopener' }, 'lisans'), '.'))
  }
  const gunluk = () => h('details', { class: 'gunluk' }, h('summary', {}, 'Makineyle yazışma'), h('pre', { 'data-c': 'gunluk', translate: 'no', tabindex: '0' }))
  function izlePanel() {
    const c = k.calisiyor, P = siradaki(), sonraki = !c && !d.bitti && d.sirada > 0 && P && k.bagli, cevir = d.bitti && d.cift && d.yuz === 'alt'
    return [h('h2', { 'data-c': 'baslik' }, ''), h('div', { class: 'serit', role: 'progressbar', 'aria-label': 'İş ilerlemesi', 'aria-valuemin': 0, 'aria-valuemax': 100 }, d.isler.map(p => h('i', { style: `flex-grow:${p.toplam.toFixed(1)};--c:${RENK[p.tur][0]};--a:${RENK[p.tur][1]}` }))), h('p', { 'data-c': 'durum' }), (k.alarm || k.hata) && uyari(k.alarm || k.hata),
      cevir && h('section', { class: 'degistir' }, simge('delik'), h('div', {}, h('h3', {}, 'Şimdi kartı çevir'), h('p', {}, `Plaketi sök. İki merkezleme deliğinin MDF’deki devamına ${sayi(d.ayar.pim.cap, 1)} mm pim tak. Plaketi sağdan sola çevirip deliklerinden pimlere geçir ve sabitle. Ön kenar önde kalmalı.`))),
      d.bitti && !cevir && h('p', {}, `Kesici motor durdu. ${d.isler.some(i => i.tur === 'kesim') && d.ayar.kesim.acik && d.ayar.kesim.tirnak ? 'Plaketi sök, kartı tutan tırnakları kırıp kenarını zımparala.' : 'Plaketi sökebilirsin.'}`),
      sonraki && h('section', { class: 'degistir' }, simge(P.tur), h('div', {}, h('h3', {}, `Sıradaki uç: ${P.uc.ad}`), h('p', {}, `${P.ad}. Uç değişince bakırın yüksekliği yeniden ölçülür.`))),
      c && h('dl', { class: 'konum' }, satir('Sağa', '', 'x'), satir('Arkaya', '', 'y'), satir('Yükseklik', '', 'z')),
      c && h('dl', { class: 'olcum' }, satir('Hız', '', 'hiz'), satir('Kesici motor', '', 'devir'), satir('Geçen satır', '', 'satir'), satir('Bu ucun kalan süresi', '', 'kalan')),
      c && h('div', { class: 'sira' }, k.durum === 'Hold' ? dugme('Devam et', () => k.devam()) : dugme('Duraklat', () => k.duraklat())),
      c && k.durum === 'Hold' && h('p', { class: 'not' }, 'Duraklatınca kesici motor dönmeye devam eder. Uca yaklaşma.'),
      sanal && h('div', { class: 'alan' }, h('label', { for: 'hiz' }, 'Sanal zaman'), (() => { const e = h('select', { id: 'hiz', name: 'hiz', onchange: (v: any) => { d.hiz = +v.target.value; if (sanal && k.calisiyor) sanal.hiz = d.hiz } }, [1, 5, 20, 60].map(x => h('option', { value: x }, x === 1 ? 'Gerçek hız' : `${x} kat hızlı`))); e.value = String(d.hiz); return e })()),
      gunluk(), h('div', { class: 'alt' }, !c && (sonraki ? (sanal ? ana('Sanal makinede ucu değiştir ve sürdür', hepsi) : ana('Ucu değiştir', () => git(3))) : cevir ? ana('Çevirdim, üst yüze geç', () => { k.zSifir = k.kabloTestli = false; d.takili = null; git(3); yuzGec('ust') }) : d.bitti ? ana('Başka kart hazırla', () => git(0)) : ana('Makineye dön', () => git(3))), !c && (sonraki ? sanal && dugme('Hazırlığı elle yap', () => git(3)) : cevir ? null : d.bitti ? dugme('Aynısından bir tane daha', () => { if (d.cift) { k.zSifir = k.kabloTestli = false; d.takili = null; git(3); yuzGec('alt') } else yeniden() }, { disabled: !d.isler.length }) : dugme('Başka kart hazırla', () => git(0))))]
  }
  let sonAdim = -1
  function panel() {
    const p = $('#panel'), kay = p.scrollTop, odak = document.activeElement as HTMLElement | null, kim = (x: HTMLElement) => x.getAttribute('name') ?? x.getAttribute('aria-label') ?? x.textContent, ad = p.contains(odak) ? kim(odak!) : null, acikD = new Set([...p.querySelectorAll('details[open] > summary')].map(x => x.textContent))
    p.replaceChildren(...([kartPaneli, islemler, onizleme, makine, izlePanel][d.adim]() as any[]).flat().filter(Boolean))
    p.querySelectorAll('details').forEach(x => { if (acikD.has(x.firstElementChild!.textContent)) x.open = true })
    if (sonAdim === d.adim) { p.scrollTop = kay; if (ad) ([...p.querySelectorAll<HTMLElement>('input,select,button,summary')].find(x => kim(x) === ad))?.focus({ preventScroll: true }) } else p.scrollTop = 0
    sonAdim = d.adim; s.surukle = d.adim === 0 && d.kart ? surukle : null; zamanCiz(); ray(); canli()
  }
  /** Sık değişen yazılar; paneli yeniden kurmaz. */
  function canli() {
    const y = (c: string, m: string) => { const e = document.querySelector<HTMLElement>(`[data-c="${c}"]`); if (e && e.textContent !== m) e.textContent = m }, P = siradaki()
    y('yer', `Şu an: sağa ${mmYaz(k.mpos[0] + PROFIL.alan[0])}, arkaya ${mmYaz(k.mpos[1] + PROFIL.alan[1])}, yukarı ${mmYaz(k.mpos[2] + PROFIL.alan[2])}`)
    y('durum', k.bagli ? `${DURUM[k.durum] ?? k.durum}${k.homingYapildi || k.durum === 'Home' ? '' : '. Makine henüz nerede olduğunu bilmiyor.'}` : 'Bağlı değil.')
    if (d.adim === 2 && d.isler.length) { const a = anda(d.t), I = d.isler[a.no], i = I.h[Math.max(0, a.i)]?.satir ?? 0; y('gkod', I.gcode.slice(Math.max(0, i - 2), i + 3).map((x, q) => `${Math.max(0, i - 2) + q === i ? '▸' : ' '} ${x}`).join('\n')) }
    if (d.adim === 4) {
      const w = k.wpos, i = P ? d.canliK - P.bas : 0, gec = P ? (d.bitti || i >= P.h.length ? P.toplam : i > 0 ? P.bekle + (P.sure[Math.floor(i)] ?? 0) : 0) : 0, oran = d.bitti ? 1 : d.toplam && P ? Math.min(1, (P.t0 + gec) / d.toplam) : 0
      y('baslik', d.bitti ? (d.cift && d.yuz === 'alt' ? 'Alt yüz hazır' : 'Kart hazır') : k.calisiyor ? `%${sayi(oran * 100, 0)} tamam` : d.sirada > 0 && k.bagli ? 'Uç değiştir' : 'İş çalışmıyor'); y('x', mmYaz(w[0])); y('y', mmYaz(w[1])); y('z', mmYaz(w[2])); y('hiz', `${sayi(k.ilerleme, 0)} mm/dk`); y('devir', k.devir ? `${new Intl.NumberFormat('tr-TR').format(k.devir)} d/dk` : 'Duruyor')
      y('satir', k.is ? `${k.is.onaylanan} / ${k.is.satirlar.length}` : '–'); y('kalan', P && k.calisiyor ? sureYaz(P.toplam - gec) : '–')
      const c = document.querySelector<HTMLElement>('.serit'); if (c) { c.setAttribute('aria-valuenow', String(Math.round(oran * 100))); [...c.children].forEach((e, q) => (e as HTMLElement).style.setProperty('--d', `${(d.bitti || q < d.sirada ? 1 : q > d.sirada ? 0 : gec / (P!.toplam || 1)) * 100}%`)) }
      if (k.calisiyor && P) y('durum', `${P.ad}, ${P.uc.ad}. ${DURUM[k.durum] ?? k.durum}.`)
    }
    const g = document.querySelector<HTMLElement>('details.gunluk[open] [data-c="gunluk"]'); if (g) { const m = k.gunluk.slice(-60).map(x => `${{ giden: '>', gelen: '<', not: '#' }[x.yon]} ${x.s}`).join('\n'); if (g.textContent !== m) { const alt = g.scrollTop + g.clientHeight > g.scrollHeight - 20; g.textContent = m; if (alt) g.scrollTop = g.scrollHeight } }
    const zt = document.querySelector('#zaman output'); if (zt) zt.textContent = `${sureYaz(d.t)} / ${sureYaz(d.toplam)}`
  }
  document.addEventListener('toggle', () => canli(), true)

  // ---------- Zaman çizgisi ----------
  function zamanCiz() {
    const z = $('#zaman'); z.hidden = d.adim !== 2 || !d.isler.length; if (z.hidden) { z.replaceChildren(); return }
    if (!z.firstChild) {
      const r = h('input', { type: 'range', name: 'zaman', min: 0, step: 'any', 'aria-label': 'Önizleme zamanı' }); r.oninput = () => { d.oynuyor = false; d.t = r.valueAsNumber; goster(); oynat(); canli() }
      z.append(h('button', { type: 'button', onclick: () => { if (d.t >= d.toplam - 0.05) d.t = 0; d.oynuyor = !d.oynuyor; oynat() } }), h('div', {}, r, h('p')), h('output'))
    }
    const r = z.querySelector('input')!; r.max = String(d.toplam); oynat()
  }
  /** Çubuk her işi kendi renginde gösterir: geçilen bölüm dolu, kalan açık. */
  function oynat() {
    const z = $('#zaman'), b = z.querySelector('button'), r = z.querySelector('input'); if (!b || !r) return
    const y = (t: number) => `${((t / (d.toplam || 1)) * 100).toFixed(2)}%`, dur: string[] = []
    for (const p of d.isler) { const [c, a] = RENK[p.tur], s = p.t0 + p.toplam, o = Math.max(p.t0, Math.min(s, d.t)); dur.push(`${c} ${y(p.t0)} ${y(o)}`, `${a} ${y(o)} ${y(s)}`) }
    b.textContent = d.oynuyor ? 'Duraklat' : 'Oynat'; r.value = String(d.t); r.style.setProperty('--iz', dur.length ? `linear-gradient(90deg,${dur.join(',')})` : 'none')
    const I = d.isler[anda(d.t).no]; z.querySelector('p')!.textContent = I ? (d.t >= d.toplam - 0.05 ? 'İş bitti' : `${I.ad}, ${I.uc.ad}`) : ''
  }
  let once = 0
  const kare = (t: number) => { requestAnimationFrame(kare); const dt = Math.min(0.1, (t - once) / 1000); once = t; if (d.oynuyor && d.adim === 2) { d.t = Math.min(d.toplam, d.t + (dt * d.toplam) / 30); if (d.t >= d.toplam) d.oynuyor = false; goster(); oynat(); canli() } }
  requestAnimationFrame(kare)

  goster(); ray(); panel(); bakisCiz()
  s.yuklendi.then(() => document.body.classList.add('hazir'), () => bildir('Makine modeli yüklenemedi. Sayfayı yenile.'))
  if (import.meta.env.DEV || new URLSearchParams(location.search).has('test')) Object.assign(window, { __s: s, __k: k, __d: d, __sanal: () => sanal, __Grbl: SanalGrbl, __profil: PROFIL })
}
