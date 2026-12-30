/** Plaket üstündeki her şey: bakır çizim, kazınan oluklar, bekleyen yol, uyarı işaretleri. */
import * as T from 'three'
import { Yollar, adalar, mm } from '../cekirdek/geo'
import type { Hareket } from '../cekirdek/gcode'
import type { DarAralik } from '../cekirdek/takimyolu'
import { Harita, uclar } from '../cekirdek/yuzey'
import type { Tur } from '../cekirdek/isler'
import type { Malzeme } from './parcalar'

export const ISLEM_RENGI: Record<Tur, string> = { kazima: '#7a3214', delik: '#1668b0', kesim: '#14804f', hazir: '#7a3214' }
const BEKLEYEN_RENGI: Record<Tur, string> = { kazima: '#fff3dc', delik: '#9fd6ff', kesim: '#8ff0bd', hazir: '#fff3dc' }
const govde = new T.Color('#d8b27c'), YAY = Array.from({ length: 7 }, (_, i) => [Math.cos(((i + 1) * Math.PI) / 8), Math.sin(((i + 1) * Math.PI) / 8)])
/** Son katta düz giden kesimlerden en derini kat, daha sığı tırnağın üstüdür. */
function tirnakUstu(h: Hareket[]): number | null { const son = Math.min(...h.map(x => x.b[2])); let i = h.findIndex(x => x.b[2] === son); const z = h.slice(Math.max(0, i)).filter(x => x.tur !== 'bos' && x.a[2] === x.b[2] && x.b[2] > son + 1e-4 && x.b[2] < 0 && (x.a[0] !== x.b[0] || x.a[1] !== x.b[1])).map(x => x.b[2]); return z.length ? Math.max(...z) : null }
const at = (g: T.BufferGeometry | undefined) => g?.dispose()
/** Yaklaşırken bile z-kavgası olmasın diye kademeli yükseklik */
const Z = { cizim: 0.02, oluk: 0.035, bekleyen: 0.05, bos: 0, isaret: 0.07 }

export class Kart3B extends T.Group {
  cizim = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ color: '#86401f', metalness: 0.55, roughness: 0.5, transparent: true, opacity: 0.9, polygonOffset: true, polygonOffsetFactor: -1 }))
  oluk: T.Mesh; bekleyen: T.LineSegments; bos: T.LineSegments; dar = new T.Group()
  cerceve = new T.LineLoop(new T.BufferGeometry(), new T.LineBasicMaterial({ color: '#23221f' }))
  delikler: T.InstancedMesh | null = null
  private acik: T.InstancedMesh | null = null; private acilacak: T.InstancedMesh | null = null
  private renkler: T.BufferAttribute[] | null = null; private planda = false; private olukRenk = new T.Color()
  private olukMal: T.Material; private planMal = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })
  private delikMal = new T.MeshBasicMaterial({ color: '#1b120b', polygonOffset: true, polygonOffsetFactor: -3 }); private delikPlan = new T.MeshBasicMaterial({ color: ISLEM_RENGI.delik, polygonOffset: true, polygonOffsetFactor: -3 }); private halkaMal = new T.MeshBasicMaterial({ color: BEKLEYEN_RENGI.delik, polygonOffset: true, polygonOffsetFactor: -3 })
  private delikAnahtar = new Float64Array(); private anahtar = new Float64Array(); private bosAnahtar = new Float64Array()
  constructor(private m: Malzeme) {
    super()
    this.oluk = new T.Mesh(new T.BufferGeometry(), new T.MeshStandardMaterial({ color: '#33200f', roughness: 0.95, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }))
    const om = this.oluk.material as T.MeshStandardMaterial; this.olukMal = om; this.olukRenk.copy(om.color); om.color.set('#fff'); om.vertexColors = true
    this.bekleyen = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ vertexColors: true }))
    this.bos = new T.LineSegments(new T.BufferGeometry(), new T.LineBasicMaterial({ color: '#4c6272', transparent: true, opacity: 0.55 }))
    this.cizim.receiveShadow = this.oluk.receiveShadow = true
    for (const o of [this.cizim, this.oluk, this.bekleyen, this.bos]) o.frustumCulled = false
    this.add(this.cizim, this.oluk, this.bekleyen, this.bos, this.cerceve, this.dar)
  }
  /** Bakır çizimi plaket koordinatında verilir. */
  kart(bakir: Yollar, kose: number[][], delik: { x: number; y: number; cap: number }[]) {
    const s = adalar(bakir).map(([dis, ...ic]) => { const v = (p: any[]) => p.map(n => new T.Vector2(mm(n.X), mm(n.Y))), h = new T.Shape(v(dis)); h.holes.push(...ic.map(p => new T.Path(v(p)))); return h })
    at(this.cizim.geometry); this.cizim.geometry = new T.ShapeGeometry(s); this.cizim.position.z = Z.cizim
    at(this.cerceve.geometry); this.cerceve.geometry = new T.BufferGeometry().setFromPoints(kose.map(([x, y]) => new T.Vector3(x, y, Z.cizim + 0.01)))
    if (this.delikler) { this.remove(this.delikler); this.delikler.dispose() }
    this.delikler = new T.InstancedMesh(new T.CircleGeometry(0.5, 24), new T.MeshBasicMaterial({ color: '#e9c5a6', transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -3 }), delik.length)
    delik.forEach((d, i) => this.delikler!.setMatrixAt(i, new T.Matrix4().makeScale(d.cap, d.cap, 1).setPosition(d.x, d.y, Z.cizim + 0.012)))
    this.delikler.frustumCulled = false; this.add(this.delikler)
  }
  temizle() { this.yol([]); this.darlar([]); this.kart([], [], []) }
  /** Kesimler gerçek genişlikte şerit, delikler daire olur. anahtar[k] = bütün iş içindeki hareket sırası + o harekette biten oran. */
  yol(isler: { h: Hareket[]; genislik: number; tur: Tur; bas: number }[]) {
    const p: number[] = [], ix: number[] = [], an: number[] = [], b: number[] = [], bp: number[] = [], ba: number[] = [], pr: number[] = [], gr: number[] = [], br: number[] = [], del: { x: number; y: number; cap: number; an: number }[] = []
    for (const is of isler) {
      const w = is.genislik, r = new T.Color(ISLEM_RENGI[is.tur]), k = new T.Color(BEKLEYEN_RENGI[is.tur]), tirnakZ = is.tur === 'kesim' ? tirnakUstu(is.h) : null
      is.h.forEach((x, no) => {
        const i = is.bas + no, dx = x.b[0] - x.a[0], dy = x.b[1] - x.a[1], L = Math.hypot(dx, dy)
        if (x.tur === 'bos') { if (L > 1e-6) { bp.push(...x.a, ...x.b); ba.push(i + 1) } return }
        if (L < 1e-6) { if (is.tur === 'delik' && x.b[2] < 0) { const o = del[del.length - 1]; if (o && o.x === x.b[0] && o.y === x.b[1]) o.an = i + 1; else del.push({ x: x.b[0], y: x.b[1], cap: w, an: i + 1 }) } return }
        if (Math.min(x.a[2], x.b[2]) >= 0) return
        const nx = (-dy / L) * w / 2, ny = (dx / L) * w / 2, n = Math.max(1, Math.ceil(L / 0.8)), ex = (dx / L) * w / 2, ey = (dy / L) * w / 2
        for (let q = 0; q < n; q++) {
          const t0 = q / n, t1 = (q + 1) / n, x0 = x.a[0] + dx * t0, y0 = x.a[1] + dy * t0, x1 = x.a[0] + dx * t1, y1 = x.a[1] + dy * t1, v = p.length / 3
          // Yuvarlak uç, köşelerde boşluk ve tırtık bırakmaz. Tırnakta kesim sığ kalır, orada plaketin gövde rengi görünür.
          const tirnak = is.tur === 'kesim' && tirnakZ !== null && Math.abs(x.a[2] - tirnakZ) < 1e-4 && Math.abs(x.b[2] - tirnakZ) < 1e-4, z = Z.oluk + (tirnak ? 0.012 : 0), c = tirnak ? govde : r
          p.push(x0 + nx, y0 + ny, z, x0 - nx, y0 - ny, z, x1 + nx, y1 + ny, z)
          if (tirnak) for (let q = 0; q < 7; q++) p.push(x1 + nx, y1 + ny, z)
          else for (const [co, si] of YAY) p.push(x1 + nx * co + ex * si, y1 + ny * co + ey * si, z)
          p.push(x1 - nx, y1 - ny, z)
          for (let q = 0; q < 11; q++) { pr.push(c.r, c.g, c.b); const o = tirnak ? govde : this.olukRenk; gr.push(o.r, o.g, o.b) }
          ix.push(v, v + 1, v + 2, v + 1, v + 10, v + 2); for (let q = 3; q < 10; q++) ix.push(v + 2, v + q + 1, v + q)
          b.push(x0, y0, Z.bekleyen, x1, y1, Z.bekleyen); br.push(k.r, k.g, k.b, k.r, k.g, k.b); an.push(i + t1)
        }
      })
    }
    const kur = (o: T.Mesh | T.LineSegments, v: number[], c?: number[], i?: number[]) => { at(o.geometry); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); if (c) g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); if (i) { g.setIndex(i); const n = new Float32Array(v.length); for (let k = 2; k < n.length; k += 3) n[k] = 1; g.setAttribute('normal', new T.BufferAttribute(n, 3)) } o.geometry = g }
    kur(this.oluk, p, pr, ix); this.renkler = [this.oluk.geometry.getAttribute('color') as T.BufferAttribute, new T.Float32BufferAttribute(gr, 3)]; kur(this.bekleyen, b, br); kur(this.bos, bp)
    for (const o of [this.acik, this.acilacak]) if (o) { this.remove(o); at(o.geometry); o.dispose() }
    const dizi = (g: T.BufferGeometry, m: T.Material, l: typeof del, z: number, olcek = 1) => { const o = new T.InstancedMesh(g, m, l.length), M = new T.Matrix4(); l.forEach((d, i) => o.setMatrixAt(i, M.makeScale(d.cap * olcek, d.cap * olcek, 1).setPosition(d.x, d.y, z))); o.frustumCulled = false; this.add(o); return o }
    this.acik = dizi(new T.CircleGeometry(0.5, 28), this.delikMal, del, Z.oluk + 0.012); this.acilacak = dizi(new T.RingGeometry(0.5, 0.68, 28), this.halkaMal, [...del].reverse(), Z.bekleyen + 0.01)
    this.plan(this.planda); this.anahtar = Float64Array.from(an); this.bosAnahtar = Float64Array.from(ba); this.delikAnahtar = Float64Array.from(del.map(d => d.an)); this.ilerle(0)
  }
  /** Taranan yükseklikler renkli örtü olur: mavi alçak, kırmızımsı yüksek. */
  private ortu: T.Mesh | null = null
  yuzey(h: Harita | null) {
    if (this.ortu) { this.remove(this.ortu); this.ortu.geometry.dispose(); this.ortu = null } if (!h) return
    const { enAz, enCok } = uclar(h), p: number[] = [], c: number[] = [], ix: number[] = [], n = h.x.length, a = new T.Color('#1668b0'), o = new T.Color('#fff3dc'), b = new T.Color('#b4532a'), r = new T.Color()
    h.y.forEach((y, j) => h.x.forEach((x, i) => { const t = (h.z[j][i] - enAz) / (enCok - enAz || 1); p.push(x, y, Z.oluk + 0.03); t < 0.5 ? r.lerpColors(a, o, t * 2) : r.lerpColors(o, b, t * 2 - 1); c.push(r.r, r.g, r.b); if (i && j) { const v = j * n + i; ix.push(v - n - 1, v - n, v, v - n - 1, v, v - 1) } }))
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('color', new T.Float32BufferAttribute(c, 3)); g.setIndex(ix)
    this.ortu = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, side: T.DoubleSide })); this.ortu.renderOrder = 3; this.add(this.ortu)
  }
  /** Plan görünümünde her iş kendi renginde, gerçek görünümde kazınmış kart gibi koyu. */
  plan(evet: boolean) { this.planda = evet; if (this.renkler) this.oluk.geometry.setAttribute('color', this.renkler[evet ? 0 : 1]); this.oluk.material = evet ? this.planMal : this.olukMal; if (this.acik) this.acik.material = evet ? this.delikPlan : this.delikMal }
  ilerle(k: number) {
    const bul = (a: Float64Array) => { let i = 0, j = a.length; while (i < j) { const o = (i + j) >> 1; a[o] <= k + 1e-9 ? (i = o + 1) : (j = o) } return i }
    const n = bul(this.anahtar), m = bul(this.bosAnahtar), q = bul(this.delikAnahtar)
    this.oluk.geometry.setDrawRange(0, n * 27); this.bekleyen.geometry.setDrawRange(n * 2, (this.anahtar.length - n) * 2); this.bos.geometry.setDrawRange(m * 2, (this.bosAnahtar.length - m) * 2)
    if (this.acik && this.acilacak) { this.acik.count = q; this.acilacak.count = this.delikAnahtar.length - q }
  }
  gorunum(o: { is: boolean; bekleyen: boolean; bos: boolean }) { this.oluk.visible = o.is; this.bekleyen.visible = o.bekleyen; this.bos.visible = o.bos; if (this.acik) this.acik.visible = o.is; if (this.acilacak) this.acilacak.visible = o.bekleyen }
  darlar(d: DarAralik[]) {
    this.dar.children.forEach(o => at((o as T.Mesh).geometry)); this.dar.clear()
    const mal = new T.MeshBasicMaterial({ color: '#c8281e', side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4 })
    for (const x of d) { const g = new T.Mesh(new T.ShapeGeometry(new T.Shape(x.bolge.map(([a, b]) => new T.Vector2(a, b)))), mal); g.position.z = Z.isaret; this.dar.add(g) }
    void this.m
  }
}
