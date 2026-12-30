/** STEP modelinde olmayan ya da kutu olarak duran parçalar. Eksenler model ile aynı: Z yukarı, mm. */
import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

function gurultu(w: number, h: number, ciz: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const k = document.createElement('canvas'); k.width = w; k.height = h; ciz(k.getContext('2d')!)
  const t = new T.CanvasTexture(k); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace
  return t
}
const mdfDoku = () => gurultu(512, 512, c => {
  c.fillStyle = '#94785c'; c.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 15000; i++) { const v = Math.random(); c.fillStyle = v < 0.5 ? `rgba(84,58,36,${0.05 + v * 0.14})` : `rgba(226,200,166,${v * 0.15})`; c.fillRect(Math.random() * 512, Math.random() * 512, 1 + Math.random() * 2.4, 1 + Math.random() * 1.4) }
})
const firca = () => gurultu(512, 512, c => {
  c.fillStyle = '#8a8a8a'; c.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 2600; i++) { const v = 100 + Math.random() * 90; c.fillStyle = `rgba(${v},${v},${v},.3)`; c.fillRect(Math.random() * 512 - 90, Math.random() * 512, 90 + Math.random() * 300, 1) }
}, false)

export function malzemeler() {
  const std = (o: T.MeshStandardMaterialParameters) => new T.MeshStandardMaterial(o)
  const m = {
    pla: std({ color: '#dcae08', roughness: 0.55 }), mdf: std({ map: mdfDoku(), roughness: 0.94 }), celik: std({ color: '#d5d8da', metalness: 1, roughness: 0.24 }),
    vida: std({ color: '#b9bcbd', metalness: 1, roughness: 0.34 }), alu: std({ color: '#d3d5d6', metalness: 0.6, roughness: 0.36 }), siyah: std({ color: '#1f2021', roughness: 0.5 }),
    kayis: std({ color: '#2a2b2c', roughness: 0.85 }), pirinc: std({ color: '#c79a45', metalness: 0.9, roughness: 0.35 }), kirmizi: std({ color: '#a8231c', roughness: 0.45 }), beyaz: std({ color: '#e9e7e1', roughness: 0.6 }),
    bakir: std({ color: '#cf8459', metalness: 0.75, roughness: 0.42, roughnessMap: firca() }), fr2: std({ color: '#7d5430', roughness: 0.8 }), pcbMavi: std({ color: '#1d5d86', roughness: 0.5 }), yesil: std({ color: '#14804f', roughness: 0.45 }), karbur: std({ color: '#8f9496', metalness: 1, roughness: 0.22 }),
  }
  return m
}
export type Malzeme = ReturnType<typeof malzemeler>
const ag = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o }
const silindir = (r: number, h: number, n = 32, r2 = r) => new T.CylinderGeometry(r2, r, h, n).rotateX(Math.PI / 2) // Z ekseni
const kutu = (x: number, y: number, z: number) => new T.BoxGeometry(x, y, z)

/** Adına göre doku koordinatı: kutu izdüşümü. */
export function kutuUV(g: T.BufferGeometry, o = 0.009) {
  const p = g.attributes.position, n = g.attributes.normal, u = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) {
    const X = Math.abs(n.getX(i)), Y = Math.abs(n.getY(i)), Z = Math.abs(n.getZ(i))
    const [a, b] = Z > X && Z > Y ? [p.getX(i), p.getY(i)] : X > Y ? [p.getY(i), p.getZ(i)] : [p.getX(i), p.getZ(i)]
    u[2 * i] = a * o; u[2 * i + 1] = b * o
  }
  g.setAttribute('uv', new T.BufferAttribute(u, 2)); return g
}

/** NEMA 17: pahlı gövde, alüminyum kapaklar, mil ve soket. Mil +Z yönünde, gövde 0…L. */
export function nema17(m: Malzeme, L = 40, mil = 22): T.Group {
  const g = new T.Group(), kesit = (y: number, pah: number) => { const s = new T.Shape(), a = y / 2; s.moveTo(-a + pah, -a); s.lineTo(a - pah, -a); s.lineTo(a, -a + pah); s.lineTo(a, a - pah); s.lineTo(a - pah, a); s.lineTo(-a + pah, a); s.lineTo(-a, a - pah); s.lineTo(-a, -a + pah); return s }
  const e = (s: T.Shape, h: number) => new T.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.35, bevelSegments: 1 })
  g.add(ag(e(kesit(41.6, 4), 7), m.alu, 0, 0, 0.4), ag(e(kesit(40.6, 6), L - 17), m.siyah, 0, 0, 8.3), ag(e(kesit(41.6, 4), 7.2), m.alu, 0, 0, L - 8))
  g.add(ag(silindir(11, 2), m.alu, 0, 0, L + 1), ag(silindir(2.5, mil), m.celik, 0, 0, L + mil / 2))
  for (const x of [-15.5, 15.5]) for (const y of [-15.5, 15.5]) g.add(ag(silindir(2.6, 1), m.siyah, x, y, L + 0.1))
  g.add(ag(kutu(16, 6, 6), m.beyaz, 0, -22.5, 6))
  return g
}
/** T8 trapez vida, tek ağızlı ve 2 mm hatve: gerçek sarmal yüzey. */
export function t8(m: Malzeme, h: number, hatve = 2): T.Mesh {
  const n = 20, tur = h / hatve, sat = Math.round(tur * 8), p: number[] = [], q: number[] = []
  for (let j = 0; j <= sat; j++) for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI, z = (j / sat) * h, f = (((z / hatve - i / n) % 1) + 1) % 1
    const r = 4 - 1.1 * (f < 0.3 ? 0 : f < 0.45 ? (f - 0.3) / 0.15 : f < 0.85 ? 1 : (1 - f) / 0.15)
    p.push(r * Math.cos(a), r * Math.sin(a), z)
  }
  for (let j = 0; j < sat; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + n + 1; q.push(a, a + 1, b, a + 1, b + 1, b) }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(q); g.computeVertexNormals()
  return ag(g, m.vida)
}
/** Esnek alüminyum kaplin: gövde, yarıklar, sıkma vidaları. */
export function kaplin(m: Malzeme): T.Group {
  const g = new T.Group(); g.add(ag(silindir(9.5, 7), m.alu, 0, 0, 3.5), ag(silindir(9.5, 7), m.alu, 0, 0, 21.5), ag(silindir(7.6, 12), m.siyah, 0, 0, 12.5))
  for (let i = 0; i < 5; i++) g.add(ag(silindir(9.5, 1.35), m.alu, 0, 0, 8.1 + i * 2.2))
  for (const z of [3.5, 21.5]) { const v = ag(silindir(1.8, 1.2), m.siyah, 9.3, 0, z); v.rotation.y = Math.PI / 2; g.add(v) }
  return g
}
/** V gravür ucu: 3,175 mm sap, kırmızı bilezik, yarım kesik koni. Uç noktası 0,0,0. */
export function vUc(m: Malzeme, aci = 30): T.Group {
  const g = new T.Group(), r = 1.5875, k = Math.min(16, r / Math.tan((aci * Math.PI) / 360))
  const s = ag(silindir(r, 32 - k), m.karbur, 0, 0, k + (32 - k) / 2), u = ag(new T.CylinderGeometry(r, 0.1, k, 24, 1, false, 0, Math.PI * 1.15).rotateX(Math.PI / 2), m.karbur, 0, 0, k / 2)
  ;(u.material as T.Material) = m.karbur.clone(); (u.material as T.Material).side = T.DoubleSide
  g.add(s, u, ag(silindir(3.4, 3.4), m.kirmizi, 0, 0, 23)); return g
}
/** Matkap ve parmak freze: iki ağızlı burgu, 3,175 mm sap. Uç noktası 0,0,0. */
export function burgu(m: Malzeme, cap: number, matkap: boolean): T.Group {
  const g = new T.Group(), r = 1.5875, L = matkap ? 10 : 12, b = new T.BoxGeometry(cap, cap * 0.42, L, 1, 1, 40).translate(0, 0, L / 2), p = b.attributes.position, tur = matkap ? 2.6 : 2
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i), a = (z / L) * tur * 2 * Math.PI, k = matkap ? Math.min(1, z / (cap * 0.35) + 0.05) : 1, x = p.getX(i) * k, y = p.getY(i) * k; p.setXY(i, x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)) }
  b.computeVertexNormals(); const gec = Math.abs(cap / 2 - r) < 0.05 ? 0.01 : 2
  g.add(ag(b, m.karbur), ag(new T.CylinderGeometry(r, cap / 2, gec, 28).rotateX(Math.PI / 2), m.karbur, 0, 0, L + gec / 2), ag(silindir(r, 32 - L - gec), m.karbur, 0, 0, (32 + L + gec) / 2), ag(silindir(3.4, 3.4), matkap ? m.pcbMavi : m.yesil, 0, 0, 23)); return g
}
/** Kapalı GT2 kayış: iki kasnak arası, dişli iç yüz. Kayış XZ düzleminde kurulur, genişlik Y. */
export function kayis(m: Malzeme, L: number, r = 6.4, en = 6): T.Group {
  const g = new T.Group(), s = new T.Shape(), d = new T.Path(), R = r + 1.4
  s.moveTo(0, -R); s.lineTo(L, -R); s.absarc(L, 0, R, -Math.PI / 2, Math.PI / 2, false); s.lineTo(0, R); s.absarc(0, 0, R, Math.PI / 2, Math.PI * 1.5, false)
  d.moveTo(0, -r); d.lineTo(L, -r); d.absarc(L, 0, r, -Math.PI / 2, Math.PI / 2, false); d.lineTo(0, r); d.absarc(0, 0, r, Math.PI / 2, Math.PI * 1.5, false); s.holes.push(d)
  g.add(ag(new T.ExtrudeGeometry(s, { depth: en, bevelEnabled: false, curveSegments: 20 }).rotateX(Math.PI / 2).translate(0, en / 2, 0), m.kayis))
  const dis = new T.InstancedMesh(kutu(1, en, 0.8), m.kayis, Math.floor(L / 2) * 2), M = new T.Matrix4()
  for (let i = 0; i < dis.count / 2; i++) { dis.setMatrixAt(2 * i, M.makeTranslation(i * 2 + 1, 0, r - 0.3)); dis.setMatrixAt(2 * i + 1, M.makeTranslation(i * 2 + 1, 0, -r + 0.3)) }
  g.add(dis)
  for (const x of [0, L]) { const k = new T.Group(); k.position.x = x; k.name = 'kasnak'; const c = (R: number, h: number, y: number) => ag(new T.CylinderGeometry(R, R, h, 28), m.alu, 0, y, 0); k.add(c(r - 0.2, en + 1, 0), c(r + 2, 1, en / 2 + 1), c(r + 2, 1, -en / 2 - 1)); g.add(k) }
  return g
}
/** Mekanik limit switch modülü: kırmızı kart, siyah gövde, metal kol, soket. */
export function limitSwitch(m: Malzeme): T.Group {
  const g = new T.Group(); g.add(ag(kutu(40, 16, 1.6), m.kirmizi), ag(kutu(20, 6.4, 10), m.siyah, 6, 3, 5.8), ag(kutu(8, 9, 6), m.beyaz, -14, 0, 3.8))
  const k = ag(kutu(18, 4, 0.4), m.celik, 7, 3, 12.4); k.rotation.y = -0.16; g.add(k); return g
}
/** Arduino Uno + CNC Shield + 4 sürücü; iki MDF arasındaki tepside. */
export function elektronik(m: Malzeme): T.Group {
  const g = new T.Group(); g.add(ag(kutu(76, 62, 3), m.pla, 0, 0, 1.5), ag(kutu(68.6, 53.4, 1.6), m.pcbMavi, 0, 0, 7), ag(kutu(12, 16, 10.8), m.alu, -34, 14, 13), ag(kutu(68.6, 53.4, 1.6), m.kirmizi, 0, 0, 19))
  for (let i = 0; i < 4; i++) { const x = -18 + (i % 2) * 26, y = 10 - Math.floor(i / 2) * 22; g.add(ag(kutu(20, 15, 1.4), m.siyah, x, y, 27), ag(kutu(9, 9, 6), m.alu, x, y, 31), ag(kutu(20, 2.4, 7), m.siyah, x, y + 6.5, 23), ag(kutu(20, 2.4, 7), m.siyah, x, y - 6.5, 23)) }
  g.add(ag(kutu(10, 8, 9), m.pcbMavi, 28, 18, 24)); return g
}
/** Krokodil kablolar: biri plakete, biri uca. */
export function krokodil(m: Malzeme, noktalar: T.Vector3[], renk: 'kirmizi' | 'siyah'): T.Group {
  const g = new T.Group(), c = new T.CatmullRomCurve3(noktalar); g.add(ag(new T.TubeGeometry(c, 60, 0.9, 8), m[renk]))
  const son = noktalar[noktalar.length - 1], yon = c.getTangent(1), k = new T.Group(); k.add(ag(silindir(2.4, 14, 14, 1.7), m[renk], 0, 0, -9), ag(kutu(1.6, 4.4, 12), m.alu, 0, 0, 0))
  k.position.copy(son); k.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), yon); g.add(k); return g
}
export { ag, kutu, silindir, mergeGeometries }
