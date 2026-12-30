/** PDF'in vektör komutlarını okur. pdf.js modülü dışarıdan verilir (tarayıcı ve test farklı derleme kullanır). */
import { Matris, carp, nk, bezier, Uc } from '../cekirdek/geo'
import { Boya, YuklemeHatasi } from './ortak'
import { boyala } from './svg'

const PT = 25.4 / 72
const beyazMi = (r: number, g: number, b: number) => 0.3 * r + 0.59 * g + 0.11 * b > 0.9 * 255
function rengi(a: any): boolean {
  const s = a[0]
  if (typeof s === 'string') { const v = [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16)); return beyazMi(v[0], v[1], v[2]) }
  return beyazMi(a[0], a[1], a[2])
}
export async function pdfBoyalari(pdfjs: any, veri: Uint8Array, sayfaNo = 1): Promise<Boya[]> {
  let belge: any
  try { belge = await pdfjs.getDocument({ data: veri, verbosity: 0 }).promise }
  catch (e: any) { throw new YuklemeHatasi(e?.name === 'PasswordException' ? 'PDF parolalı. Parolasız çıktı al.' : 'PDF açılamadı. Dosya bozuk olabilir.') }
  try {
    const sayfa = await belge.getPage(sayfaNo), o = await sayfa.getOperatorList(), O = pdfjs.OPS
    const birim = PT * (sayfa.userUnit || 1)
    type Durum = { m: Matris; dolgu: boolean; cizgi: boolean; w: number; uc: Uc }
    let d: Durum = { m: [birim, 0, 0, birim, 0, 0], dolgu: false, cizgi: false, w: 1, uc: 'butt' }
    const yigin: Durum[] = [], boyalar: Boya[] = []
    const DOLGU = new Set([O.fill, O.eoFill, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke])
    const CIZGI = new Set([O.stroke, O.closeStroke, O.fillStroke, O.eoFillStroke, O.closeFillStroke, O.closeEOFillStroke])
    const KAPAT = new Set([O.closeStroke, O.closeFillStroke, O.closeEOFillStroke]), TEK = new Set([O.eoFill, O.eoFillStroke, O.closeEOFillStroke])
    let resim = false
    for (let i = 0; i < o.fnArray.length; i++) {
      const f = o.fnArray[i], a = o.argsArray[i]
      if (f === O.save) yigin.push({ ...d })
      else if (f === O.restore) d = yigin.pop() ?? d
      else if (f === O.transform) d.m = carp(d.m, a as Matris)
      else if (f === O.paintFormXObjectBegin) { yigin.push({ ...d }); if (a?.[0]) d.m = carp(d.m, a[0] as Matris) }
      else if (f === O.paintFormXObjectEnd) d = yigin.pop() ?? d
      else if (f === O.setLineWidth) d.w = a[0]
      else if (f === O.setLineCap) d.uc = (['butt', 'round', 'square'] as Uc[])[a[0]] ?? 'butt'
      else if (f === O.setFillRGBColor) d.dolgu = rengi(a)
      else if (f === O.setStrokeRGBColor) d.cizgi = rengi(a)
      else if (f === O.paintImageXObject || f === O.paintInlineImageXObject || f === O.paintImageMaskXObject) resim = true
      else if (f === O.constructPath) {
        const op = a[0]
        if (!DOLGU.has(op) && !CIZGI.has(op)) continue
        const v: ArrayLike<number> = a[1]?.[0]; if (!v) continue
        const M = d.m, olcek = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])), y: { n: number[][]; kapali: boolean }[] = []
        let q: { n: number[][]; kapali: boolean } | null = null, x = 0, yy = 0
        for (let j = 0; j < v.length;) {
          const k = v[j++]
          if (k === 0) { x = v[j++]; yy = v[j++]; q = { n: [[x, yy]], kapali: false }; y.push(q) }
          else if (k === 1) { x = v[j++]; yy = v[j++]; q?.n.push([x, yy]) }
          else if (k === 2) { const p = [v[j], v[j + 1], v[j + 2], v[j + 3], v[j + 4], v[j + 5]]; j += 6; if (q) bezier(q.n, [x, yy], [p[0], p[1]], [p[2], p[3]], [p[4], p[5]], olcek); x = p[4]; yy = p[5] }
          else if (k === 3) { const p = [v[j], v[j + 1], v[j + 2], v[j + 3]]; j += 4; if (q) bezier(q.n, [x, yy], [x + (2 / 3) * (p[0] - x), yy + (2 / 3) * (p[1] - yy)], [p[2] + (2 / 3) * (p[0] - p[2]), p[3] + (2 / 3) * (p[1] - p[3])], [p[2], p[3]], olcek); x = p[2]; yy = p[3] }
          else if (k === 4) { if (q) { q.kapali = true; [x, yy] = q.n[0] } }
          else throw new YuklemeHatasi('PDF içinde tanınmayan bir çizim komutu var.')
        }
        if (KAPAT.has(op)) y.forEach(p => (p.kapali = true))
        boyala(boyalar, y.map(p => ({ kapali: p.kapali, n: p.n.map(([p0, p1]) => nk(M[0] * p0 + M[2] * p1 + M[4], M[1] * p0 + M[3] * p1 + M[5])) })),
          DOLGU.has(op) ? d.dolgu : null, TEK.has(op), CIZGI.has(op) ? d.cizgi : null, d.w * olcek, d.uc)
      }
    }
    if (!boyalar.length) throw new YuklemeHatasi(resim ? 'Bu PDF vektör değil, içinde yalnızca resim var. Çizim programından vektör PDF ya da SVG al.' : 'PDF sayfasında çizim yok.')
    return boyalar
  } finally { belge.loadingTask?.destroy?.() }
}
