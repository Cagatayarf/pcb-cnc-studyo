/** Proje dosyası: düz JSON. Çift yüzlü kartta iki katman da doludur. */
import type { Kart } from '../yukle/ortak'
import type { Yerlesim } from './takimyolu'
import { Ayarlar, Parca, VARSAYILAN } from './isler'
export type Plaket = { w: number; h: number; k: number }
export type Proje = { bicim: 'pcb-cnc-studyosu'; surum: 1; ad: string; katmanlar: { alt: Kart | null; ust: Kart | null }; yuz: 'alt' | 'ust'; yer: Yerlesim; plaket: Plaket; ayarlar: Ayarlar; hazir: { ad: string; parcalar: Parca[] } | null }
export const projeYaz = (p: Omit<Proje, 'bicim' | 'surum'>) => JSON.stringify({ bicim: 'pcb-cnc-studyosu', surum: 1, ...p })
const sayiMi = (v: unknown, a = -1e6, b = 1e6): v is number => typeof v === 'number' && Number.isFinite(v) && v >= a && v <= b
const yolMu = (p: any) => Array.isArray(p) && p.every(n => sayiMi(n?.X, -1e9, 1e9) && sayiMi(n?.Y, -1e9, 1e9))
const yollarMi = (a: any) => Array.isArray(a) && a.every(yolMu)
const kartMi = (k: any) => k === null || (typeof k?.ad === 'string' && yollarMi(k.bakir) && yolMu(k.kenar) && k.kenar.length > 2 && yollarMi(k.icKesim) && sayiMi(k.en, 0.1, 1000) && sayiMi(k.boy, 0.1, 1000) && Array.isArray(k.delikler) && k.delikler.every((d: any) => sayiMi(d?.x) && sayiMi(d?.y) && sayiMi(d?.cap, 0.01, 100)))
/** Ayarları varsayılanla aynı biçime zorlar: eksik ya da bozuk değer varsayılana döner. */
function suz<T extends object>(v: any, o: T, enAz: Partial<Record<string, number>> = {}): T { const s: any = {}; for (const [k, d] of Object.entries(o)) s[k] = typeof d === 'number' ? (sayiMi(v?.[k], enAz[k] ?? 0) ? v[k] : d) : typeof d === 'boolean' ? (typeof v?.[k] === 'boolean' ? v[k] : d) : d; return s }
export function projeOku(metin: string): Proje {
  let j: any; try { j = JSON.parse(metin) } catch { throw new Error('Proje dosyası bozuk, okunamadı.') }
  if (j?.bicim !== 'pcb-cnc-studyosu') throw new Error('Bu dosya bir PCB CNC Stüdyosu projesi değil.')
  if (j.surum !== 1) throw new Error('Bu proje programın daha yeni bir sürümüyle kaydedilmiş.')
  const yer = j.yer, p = j.plaket
  if (!kartMi(j.katmanlar?.alt) || !kartMi(j.katmanlar?.ust) || !sayiMi(yer?.x) || !sayiMi(yer?.y) || ![0, 90, 180, 270].includes(yer?.aci) || typeof yer?.ayna !== 'boolean' || !sayiMi(p?.w, 10, 400) || !sayiMi(p?.h, 10, 400) || !sayiMi(p?.k, 0.2, 5)) throw new Error('Proje dosyası eksik ya da bozuk.')
  const h = j.hazir; if (h && !(typeof h.ad === 'string' && Array.isArray(h.parcalar) && h.parcalar.every((x: any) => typeof x?.ad === 'string' && Array.isArray(x.gcode) && x.gcode.every((s: any) => typeof s === 'string')))) throw new Error('Projedeki hazır G-code okunamadı.')
  const uclar: Record<string, number> = {}; for (const [k, v] of Object.entries(j.ayarlar?.delik?.uclar ?? {})) if (/^\d+\.\d$/.test(k) && sayiMi(v, 0.2, 7)) uclar[k] = v
  const enAz = { uc: 0.01, derinlik: 0.01, gecis: 1, ilerleme: 1, dalma: 1, devir: 1, guvenliZ: 0.5, gaga: 0.05, paso: 0.05 }
  return { bicim: j.bicim, surum: 1, ad: String(j.ad ?? 'proje'), katmanlar: j.katmanlar, yuz: j.yuz === 'ust' ? 'ust' : 'alt', yer: { x: yer.x, y: yer.y, aci: yer.aci, ayna: yer.ayna }, plaket: { w: p.w, h: p.h, k: p.k },
    ayarlar: { kazima: suz(j.ayarlar?.kazima, VARSAYILAN.kazima, enAz), delik: { ...suz(j.ayarlar?.delik, VARSAYILAN.delik, enAz), uclar }, kesim: suz(j.ayarlar?.kesim, VARSAYILAN.kesim, enAz), pim: suz(j.ayarlar?.pim, VARSAYILAN.pim, { cap: 0.5, derinlik: 0.5 }) }, hazir: h ?? null }
}
