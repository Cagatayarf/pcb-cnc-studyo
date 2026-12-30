type Cocuk = Node | string | null | undefined | false | Cocuk[]
/** Küçük öğe kurucu: h('button', { class:'a', onclick }, 'metin') */
export function h<K extends keyof HTMLElementTagNameMap>(ad: K, oz: Record<string, any> = {}, ...c: Cocuk[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(ad)
  for (const [k, v] of Object.entries(oz)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) (e as any)[k] = v; else if (k === 'value' || k === 'checked') (e as any)[k] = v; else e.setAttribute(k, v === true ? '' : String(v)) }
  const ekle = (x: Cocuk) => { if (Array.isArray(x)) x.forEach(ekle); else if (x) e.append(x) }; c.forEach(ekle); return e
}
export const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!
const bic = new Map<number, Intl.NumberFormat>()
export const sayi = (v: number, n = 2) => { if (!bic.has(n)) bic.set(n, new Intl.NumberFormat('tr-TR', { minimumFractionDigits: n, maximumFractionDigits: n })); return bic.get(n)!.format(v) }
export const mmYaz = (v: number, n = 2) => sayi(v, n) + '\u00a0mm'
let no = 0
export function alan(etiket: string, deger: number, o: { birim?: string; adim?: number; min?: number; max?: number; basamak?: number; kilit?: boolean; ad: string }, degis: (v: number) => void) {
  const id = 'a' + ++no, g = h('input', { id, name: o.ad, type: 'number', inputmode: 'decimal', autocomplete: 'off', step: o.adim ?? 'any', min: o.min, max: o.max, readonly: o.kilit, value: String(+deger.toFixed(o.basamak ?? 3)) })
  const hata = h('span', { class: 'alan-hata', id: id + 'h' })
  g.onchange = () => {
    const v = g.valueAsNumber, kotu = Number.isNaN(v) ? 'Bir sayı yaz.' : o.min !== undefined && v < o.min ? `En az ${sayi(o.min, o.min % 1 ? 2 : 0)} olmalı.` : o.max !== undefined && v > o.max ? `En çok ${sayi(o.max, o.max % 1 ? 2 : 0)} olmalı.` : ''
    hata.textContent = kotu; g.setAttribute('aria-invalid', kotu ? 'true' : 'false'); if (!kotu) degis(v)
  }
  g.setAttribute('aria-describedby', id + 'h')
  return h('div', { class: 'alan' }, h('label', { for: id }, etiket), h('div', { class: 'giris' }, g, o.birim && h('span', { 'aria-hidden': 'true' }, o.birim)), hata)
}
