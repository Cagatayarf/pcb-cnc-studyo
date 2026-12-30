import * as T from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import type { Vek } from '../cekirdek/gcode'
import { ag, burgu, elektronik, kaplin, kayis, krokodil, kutu, kutuUV, limitSwitch, malzemeler, nema17, silindir, t8, vUc } from './parcalar'
import { Kart3B } from './kart3b'

export type Bakis = 'makine' | 'kart' | 'ustten'
const YUZEY = 55.5, KAFA_Y = -4.2
const azHareket = matchMedia('(prefers-reduced-motion: reduce)')

export class Sahne {
  r: T.WebGLRenderer; s = new T.Scene(); kam = new T.PerspectiveCamera(30, 1, 5, 6000); or: OrbitControls
  m = malzemeler(); kart = new Kart3B(this.m)
  private kok = new T.Group(); private kafa = new T.Group(); private kopru = new T.Group(); private tabla = new T.Group(); private sabit = new T.Group()
  private vidalar: T.Object3D[] = []; private kasnaklar: { o: T.Object3D; e: 'x' | 'y' }[] = []; private takim!: T.Group; private plaket = new T.Group(); private kablo = new T.Group(); private isik!: T.DirectionalLight
  private olcu = { w: 100, h: 70 }
  konum: Vek = [93, 83.5, 45]; hedef: Vek = [93, 83.5, 45]; spindle = false
  bakis: Bakis = 'makine'; private gecis: { t: number; p0: T.Vector3; h0: T.Vector3; p1: T.Vector3; h1: T.Vector3 } | null = null
  private kirli = 3; yuklendi: Promise<void>
  surukle: ((x: number, y: number, bitti: boolean) => void) | null = null
  kartIcinde: (x: number, y: number) => boolean = () => false
  kareSonu: () => void = () => {}
  bakisDegisti: () => void = () => {}
  constructor(private kap: HTMLElement) {
    this.r = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' }); this.r.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.r.toneMapping = T.NeutralToneMapping; this.r.toneMappingExposure = 1.02; this.r.shadowMap.enabled = true; this.r.shadowMap.type = T.PCFShadowMap
    kap.append(this.r.domElement)
    const pm = new T.PMREMGenerator(this.r); this.s.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; this.s.environmentIntensity = 0.8
    this.isik = new T.DirectionalLight('#fffdf8', 1.9); this.isik.position.set(-420, 760, 420); this.isik.castShadow = true; this.isik.shadow.mapSize.set(2048, 2048); this.isik.shadow.radius = 5; this.isik.shadow.bias = -0.0004; this.isik.shadow.normalBias = 0.6
    const g = this.isik.shadow.camera; g.left = g.bottom = -430; g.right = g.top = 430; g.near = 200; g.far = 1700
    const dolgu = new T.DirectionalLight('#e4ecf4', 0.55); dolgu.position.set(500, 300, 200)
    const zemin = new T.Mesh(new T.PlaneGeometry(6000, 6000), new T.ShadowMaterial({ opacity: 0.2 })); zemin.rotation.x = -Math.PI / 2; zemin.position.y = -78; zemin.receiveShadow = true
    this.kok.rotation.x = -Math.PI / 2; this.kok.add(this.sabit, this.tabla, this.kopru, this.kafa); this.s.add(this.isik, dolgu, zemin, this.kok)
    this.or = new OrbitControls(this.kam, this.r.domElement); this.or.enableDamping = !azHareket.matches; this.or.dampingFactor = 0.12; this.or.maxPolarAngle = Math.PI * 0.495; this.or.minDistance = 25; this.or.maxDistance = 1900; this.or.zoomToCursor = true
    this.or.addEventListener('change', () => this.ciz()); this.or.addEventListener('start', () => (this.gecis = null))
    this.ekler(); this.yuklendi = this.yukle(); this.surukleme()
    new ResizeObserver(() => this.boyut()).observe(kap); this.boyut(); this.bak('makine', true)
    this.uygula(); this.dongu(performance.now())
  }
  private async yukle() {
    const { scene } = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'model/makine.glb')
    const m = this.m, atla = /^(T8_vida|Kaplin|[XYZ]_motoru|Freze)/
    for (const o of [...scene.children] as T.Mesh[]) {
      const n = o.name; if (atla.test(n)) continue
      const mdf = /MDF/.test(n)
      o.material = mdf ? m.mdf : /mili|LM8UU|saplama/.test(n) ? m.celik : /Spindle_200W|ER11/.test(n) ? m.alu : m.pla
      if (mdf) kutuUV(o.geometry); o.castShadow = o.receiveShadow = true
      const g = /^(X_arabasi|X_kayis_pabucu|LM8UU_X|Spindle|ER11)/.test(n) ? this.kafa : /^(X_ucu|X_mili|LM8UU_Z)/.test(n) ? this.kopru : /^(Tabla|Y_rulman|LM8UU_Y|Y_kayis)/.test(n) ? this.tabla : this.sabit
      g.add(o)
    }
    this.ciz()
  }
  private ekler() {
    const m = this.m
    for (const x of [-175, 175]) {
      const z = nema17(m, 40, 12); z.position.set(x, 45, 0); z.rotation.z = x < 0 ? Math.PI / 2 : -Math.PI / 2; this.sabit.add(z)
      const v = t8(m, 245); v.position.set(x, 45, 55); const k = kaplin(m); k.position.set(x, 45, 41); this.sabit.add(v, k); this.vidalar.push(v, k)
    }
    const ym = nema17(m, 40, 24); ym.rotation.y = -Math.PI / 2; ym.position.set(55, 220, 27); this.sabit.add(ym)
    const xm = nema17(m, 40, 22); xm.rotation.x = Math.PI / 2; xm.position.set(-208, 112, 162); this.kopru.add(xm)
    // Y kayışı: motor kasnağından öndeki avaraya, X = 0 düzleminde
    const yk = kayis(m, 385); yk.rotation.z = -Math.PI / 2; yk.position.set(0, 220, 27); this.sabit.add(yk)
    const xk = kayis(m, 416); xk.position.set(-208, 64, 162); this.kopru.add(xk)
    yk.children.filter(c => c.name).forEach(o => this.kasnaklar.push({ o, e: 'y' })); xk.children.filter(c => c.name).forEach(o => this.kasnaklar.push({ o, e: 'x' }))
    // Limit switchler: planlanan yerler (X solda, Y arkada, Z üstte)
    const lx = limitSwitch(m); lx.position.set(-112, 78, 150); lx.rotation.set(0, 0, 0); this.kopru.add(lx)
    const ly = limitSwitch(m); ly.position.set(-32, 214, 20); ly.rotation.set(Math.PI / 2, 0, 0); this.sabit.add(ly, ag(kutu(44, 3, 30), m.pla, -32, 217, 15), ag(kutu(44, 18, 4), m.pla, -32, 225, 2))
    const lz = limitSwitch(m); lz.position.set(-199, 70, 276); lz.rotation.set(0, Math.PI / 2, 0); this.sabit.add(lz)
    const e = elektronik(m); e.position.set(20, 40, -60); this.sabit.add(e)
    // Spindle ayrıntıları: soğutma kapağı ve fişler
    const kap = new T.Group(); kap.position.set(0, KAFA_Y, 0); kap.add(ag(silindir(25.4, 5), m.siyah, 0, 0, 246)); for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * Math.PI, y = ag(kutu(11, 2.4, 0.8), m.kayis, 15 * Math.cos(a), 15 * Math.sin(a), 248.7); y.rotation.z = a; kap.add(y) }
    kap.add(ag(new T.CylinderGeometry(9.4, 9.4, 11, 6).rotateX(Math.PI / 2), m.alu, 0, 0, 100)); this.kafa.add(kap)
    this.takim = vUc(m); this.takim.position.set(0, KAFA_Y, 63); this.kafa.add(this.takim)
    this.tabla.add(ag(kutuUV(kutu(170, 130, 6)), m.mdf, 0, 0, 51), this.plaket, this.kablo)
    for (const x of [-78, 78]) for (const y of [-58, 58]) this.tabla.add(ag(silindir(3.4, 1.4, 20), m.celik, x, y, 54.6))
    this.plaketKur(100, 70)
  }
  plaketKur(w: number, h: number) {
    this.olcu = { w, h }; this.plaket.clear()
    const b = kutuUV(kutu(w, h, 0.12), 0.02); this.plaket.add(ag(kutu(w, h, 1.4), this.m.fr2, 0, 0, YUZEY - 0.8), ag(b, this.m.bakir, 0, 0, YUZEY - 0.06))
    this.kart.position.set(-w / 2, -h / 2, YUZEY); this.plaket.add(this.kart); this.ciz()
  }
  /** Plaketin tabladaki yeri, ortaya göre mm. */
  plaketYeri(dx: number, dy: number) { this.plaket.position.set(dx, dy, 0); this.ciz() }
  private takili = 'V30'
  ucDegistir(u: { tip: string; cap: number; aci: number }) { const n = u.tip + u.cap + '/' + u.aci; if (n === this.takili) return; this.takili = n; const p = this.takim.position.clone(); this.kafa.remove(this.takim); this.takim = u.tip === 'matkap' || u.tip === 'freze' ? burgu(this.m, u.cap, u.tip === 'matkap') : vUc(this.m, Math.max(5, u.aci)); this.takim.position.copy(p); this.kafa.add(this.takim); this.ciz() }
  kablolar(acik: boolean) {
    this.kablo.clear(); this.kafa.getObjectByName('kablo')?.removeFromParent()
    if (acik) {
      const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z), { w, h } = this.olcu
      this.kablo.add(krokodil(this.m, [v(150, 120, 49), v(105, 80, 62), v(w / 2 + 16, h / 2 - 2, 70), v(w / 2 - 3, h / 2 - 7, 56.5)], 'siyah'))
      const k = krokodil(this.m, [v(60, 30, 200), v(52, -10, 150), v(26, -8, 104), v(3, KAFA_Y, 82)], 'kirmizi'); k.name = 'kablo'; this.kafa.add(k)
    }
    this.ciz()
  }
  /** Kinematik: 0 tabanlı makine konumundan parça yerleri. */
  private uygula() {
    const [x, y, z] = this.konum, X = -93 + x, G = 120 + z, dz = G - 140
    this.kafa.position.set(X, 0, dz); this.kopru.position.z = dz
    const ty = 83.5 - y, fark = ty - this.tabla.position.y; this.tabla.position.y = ty
    // Kart bakışında kamera tablayla birlikte gider, kart kadrajdan çıkmaz.
    if (fark && this.bakis !== 'makine') { if (this.gecis) { const g = this.gecis; for (const v of [g.p0, g.h0, g.p1, g.h1]) v.z -= fark } else { this.kam.position.z -= fark; this.or.target.z -= fark } }
    for (const v of this.vidalar) v.rotation.z = (z / 2) * 2 * Math.PI
    for (const k of this.kasnaklar) k.o.rotation.y = (k.e === 'x' ? x : -y) / 6.37
  }
  /** Ucu plaket koordinatında bir noktaya getirir (önizleme). z bakır üstünden. */
  plaketten(px: number, py: number, pz: number): Vek { return [px + 93 - this.olcu.w / 2 + this.plaket.position.x, py + 87.7 - this.olcu.h / 2 + this.plaket.position.y, pz + 12.5] }
  git(v: Vek, hemen = false) { this.hedef = [...v]; if (hemen || azHareket.matches) this.konum = [...v]; this.ciz() }
  ciz() { this.kirli = Math.max(this.kirli, 2) }

  bak(b: Bakis, hemen = false, odak?: { x: number; y: number; en: number }) {
    this.bakis = b; this.bakisDegisti(); const dar = Math.max(1, 1.25 / this.kam.aspect), ty = this.tabla.position.y, { w, h } = this.olcu
    let p: T.Vector3, t: T.Vector3
    const yer = odak ? new T.Vector3(odak.x - w / 2, YUZEY, -(odak.y - h / 2 + ty)) : new T.Vector3(0, YUZEY, -ty)
    const L = odak ? odak.en : Math.max(w, h * this.kam.aspect * 0.9)
    if (b === 'makine') { t = new T.Vector3(0, 84, -10); p = new T.Vector3(520, 470, 960).multiplyScalar(1.12 * dar).add(t) }
    else if (b === 'kart') { t = yer; p = new T.Vector3(0.42, 0.86, 1.2).normalize().multiplyScalar(L * 1.9 * dar).add(yer) }
    else { t = yer; p = yer.clone().add(new T.Vector3(0, L * 2.05 * dar, 0.01)) }
    const gizle = b === 'ustten'; this.kafa.visible = this.kopru.visible = !gizle; this.sabit.visible = !gizle
    this.or.enableRotate = !gizle; this.or.mouseButtons.LEFT = gizle ? T.MOUSE.PAN : T.MOUSE.ROTATE; this.or.touches.ONE = gizle ? T.TOUCH.PAN : T.TOUCH.ROTATE
    if (hemen || azHareket.matches) { this.kam.position.copy(p); this.or.target.copy(t); this.or.update(); this.gecis = null }
    else this.gecis = { t: 0, p0: this.kam.position.clone(), h0: this.or.target.clone(), p1: p, h1: t }
    this.ciz()
  }
  /** Plaket noktasının ekrandaki yeri (etiketler için). */
  ekranda(px: number, py: number) { const v = new T.Vector3(px, py, 0); this.kart.localToWorld(v); v.project(this.kam); const k = this.kap.getBoundingClientRect(); return { x: ((v.x + 1) / 2) * k.width, y: ((1 - v.y) / 2) * k.height, gorunur: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 } }

  private surukleme() {
    const el = this.r.domElement, ray = new T.Raycaster(); let bas: { x: number; y: number } | null = null
    const yer = (e: PointerEvent) => {
      const k = el.getBoundingClientRect(); ray.setFromCamera(new T.Vector2(((e.clientX - k.left) / k.width) * 2 - 1, 1 - ((e.clientY - k.top) / k.height) * 2), this.kam)
      const d = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -YUZEY), new T.Vector3()); return d ? this.kart.worldToLocal(d) : null
    }
    el.addEventListener('pointerdown', e => { const p = this.surukle && e.button === 0 && yer(e); if (p && this.kartIcinde(p.x, p.y)) { bas = p; this.or.enabled = false; el.setPointerCapture(e.pointerId) } }, { capture: true })
    el.addEventListener('pointermove', e => {
      if (!this.surukle) { el.style.cursor = ''; return }
      const p = yer(e); if (!p) return
      if (bas) { this.surukle(p.x - bas.x, p.y - bas.y, false); bas = p } else el.style.cursor = this.kartIcinde(p.x, p.y) ? 'grab' : ''
    })
    const bitir = () => { if (bas) { bas = null; this.or.enabled = true; this.surukle?.(0, 0, true) } }
    el.addEventListener('pointerup', bitir); el.addEventListener('pointercancel', bitir)
  }
  private boyut() { const w = this.kap.clientWidth || 1, h = this.kap.clientHeight || 1; this.kam.aspect = w / h; this.kam.updateProjectionMatrix(); this.r.setSize(w, h); this.ciz() }
  private once = 0
  private dongu = (t: number) => {
    requestAnimationFrame(this.dongu); const dt = Math.min(0.1, (t - this.once) / 1000 || 0); this.once = t
    if (this.gecis) {
      const g = this.gecis; g.t = Math.min(1, g.t + dt / 0.75); const e = 1 - (1 - g.t) ** 3
      this.kam.position.lerpVectors(g.p0, g.p1, e); this.or.target.lerpVectors(g.h0, g.h1, e); if (g.t === 1) this.gecis = null; this.ciz()
    }
    let fark = 0; const a = 1 - Math.exp(-dt * 16)
    for (let i = 0; i < 3; i++) { const d = this.hedef[i] - this.konum[i]; fark = Math.max(fark, Math.abs(d)); this.konum[i] = Math.abs(d) < 0.002 ? this.hedef[i] : this.konum[i] + d * a }
    if (fark > 0) this.ciz()
    if (this.spindle && !azHareket.matches) { this.takim.rotation.z += dt * 40; this.ciz() }
    this.or.update()
    if (this.kirli > 0) { this.kirli--; this.uygula(); this.r.render(this.s, this.kam); this.kareSonu() }
  }
}
