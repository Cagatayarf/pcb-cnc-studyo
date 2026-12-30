/** Gerçek bağlantı kodu, sahte bir Web Serial portunun arkasındaki GRBL benzetimiyle denenir. */
import { expect, test, Page } from '@playwright/test'
const hatalar: string[] = []
const ac = async (page: Page) => { hatalar.length = 0; page.on('pageerror', e => hatalar.push(e.message)); page.on('console', m => m.type() === 'error' && hatalar.push(m.text())); await page.goto('/?test'); await page.waitForSelector('body.hazir') }
test.afterEach(() => expect(hatalar).toEqual([]))
const ornek = async (p: Page, ad: RegExp) => { await p.getByRole('button', { name: ad }).click(); await p.waitForFunction('__d.isler.length && !__d.hesap') }
const makine = (p: Page) => p.getByRole('navigation').getByRole('button', { name: 'Makine' }).click()
/** Arduino'yu taklit eden port: açılınca GRBL açılış satırını yollar. Hız çarpanı testi kısaltır. */
const sahtePort = (p: Page, koruma = true, kur = '') => p.addInitScript(`
  const T = new EventTarget(); let g, saat, akis; window.__port = null
  const port = { get readable() { return akis }, writable: null, acik: false, sinyal: [],
    addEventListener: (...a) => T.addEventListener(...a), removeEventListener: (...a) => T.removeEventListener(...a),
    async setSignals(s) { this.sinyal.push(s) },
    async open(o) { if (this.acik) throw new DOMException('already open', 'InvalidStateError'); this.acik = true; this.hiz = o.baudRate
      let c; akis = new ReadableStream({ start(x) { c = x } }); this.c = () => c; const yolla = s => { try { c.enqueue(Uint8Array.from(s, h => h.charCodeAt(0))) } catch {} }
      g = window.__grbl = new __Grbl(structuredClone(__profil)); g.koruma = ${koruma}; g.hiz = 25; ${kur}; g.veri = yolla; g.ac(); let t = performance.now(); saat = setInterval(() => { const n = performance.now(); g.ilerlet(Math.min(2, (n - t) / 1000)); t = n }, 20)
      this.writable = new WritableStream({ write(b) { g.yaz(String.fromCharCode(...b)) } }) },
    async close() { this.acik = false; clearInterval(saat); akis = null },
    cek() { clearInterval(saat); const c = this.c(); akis = null; T.dispatchEvent(new Event('disconnect')); try { c.close() } catch {} } }
  window.__port = port; Object.defineProperty(navigator, 'serial', { configurable: true, value: { requestPort: async () => { window.__istek = (window.__istek ?? 0) + 1; return port }, getPorts: async () => [port] } })`)
const bas = (p: Page, ad: string | RegExp) => p.getByRole('button', { name: ad, exact: typeof ad === 'string' }).click()

test('USB: bağlan, yer bul, ölç, tara, kazı; kopunca hazırlık baştan', async ({ page }) => {
  test.setTimeout(100000); await sahtePort(page); await ac(page); await ornek(page, /555/); await makine(page)
  expect(await page.evaluate('window.__istek')).toBeUndefined(); await bas(page, 'USB ile bağlan'); await expect(page.getByText('GRBL 1.1h yanıt veriyor.')).toBeVisible({ timeout: 8000 }); expect(await page.evaluate('__sanal() === null && __port.hiz === 115200')).toBe(true)
  await expect(page.getByRole('button', { name: 'Başlat', exact: true })).toBeDisabled(); await expect(page.getByRole('button', { name: /Sanal makinede/ })).toHaveCount(0)
  await bas(page, 'Yerini bul'); await bas(page, 'Taktım'); await bas(page, 'Tak ve dene'); await expect(page.getByText('Şimdi krokodilleri birbirine değdir')).toBeVisible()
  await page.evaluate('__grbl.kabloTakili = true, __grbl.elleDegdir = true'); await page.waitForFunction('__k.temas'); await page.evaluate('__grbl.elleDegdir = false')
  await bas(page, 'Ölç'); await expect(page.getByRole('button', { name: 'Tara', exact: true })).toBeEnabled({ timeout: 25000 }); await bas(page, 'Tara'); await expect(page.getByText(/Kazıma derinliği buna uyduruldu/)).toBeVisible({ timeout: 40000 })
  await page.evaluate('__grbl.kabloTakili = false'); await bas(page, 'Söktüm'); await bas(page, 'Başlat'); await page.waitForFunction('__k.calisiyor && __d.canliK > 20', null, { timeout: 30000 }); expect(await page.evaluate('__grbl.spindle')).toBe(true)
  await page.evaluate('__port.cek()'); await expect(page.getByRole('alert')).toContainText('USB bağlantısı kesildi'); await bas(page, 'Makineye dön'); await expect(page.locator('.denetim .tamam')).toHaveCount(0)
  await bas(page, 'USB ile bağlan'); await expect(page.getByText('GRBL 1.1h yanıt veriyor.')).toBeVisible({ timeout: 8000 }); expect(await page.evaluate('__k.calisiyor || __k.homingYapildi || __k.zSifir || !!__d.harita')).toBe(false)
})
test('USB: Esc durdurur, motor kapanır; koruması olmayan GRBL uyarılır', async ({ page }) => {
  test.setTimeout(80000); await sahtePort(page, false); await ac(page); await ornek(page, /555/); await makine(page); await bas(page, 'USB ile bağlan'); await expect(page.getByText(/veri kesilme koruması yok/)).toBeVisible({ timeout: 8000 })
  await bas(page, 'Yerini bul'); await bas(page, 'Taktım'); await bas(page, 'Tak ve dene'); await page.evaluate('__grbl.kabloTakili = true, __grbl.elleDegdir = true'); await page.waitForFunction('__k.temas'); await page.evaluate('__grbl.elleDegdir = false'); await bas(page, 'Ölç')
  await expect(page.getByText('Krokodil kablolar hâlâ takılı')).toBeVisible({ timeout: 25000 }); await page.evaluate('__grbl.kabloTakili = false'); await bas(page, 'Söktüm'); await bas(page, 'Başlat'); await page.waitForFunction('__k.calisiyor && __grbl.spindle && __d.canliK > 5', null, { timeout: 30000 })
  await page.keyboard.press('Escape'); await page.waitForFunction('!__k.calisiyor && !__grbl.spindle && __k.durum === "Idle"', null, { timeout: 4000 })
})
test('USB: elle hareket, köşe ve karta ayar yazma', async ({ page }) => {
  await sahtePort(page, true, 'g.ayarlar.set(110, 700)'); await ac(page); await ornek(page, /555/); await makine(page); await bas(page, 'USB ile bağlan'); await expect(page.getByText('GRBL 1.1h yanıt veriyor.')).toBeVisible({ timeout: 8000 })
  await page.getByText('Makine ayarları', { exact: true }).click(); await expect(page.getByText(/Kartta 1 ayar farklı/)).toBeVisible(); await bas(page, 'Karta yaz'); await expect(page.getByText('Karttaki ayarlar bunlarla aynı.')).toBeVisible({ timeout: 8000 }); expect(await page.evaluate('__grbl.ayarlar.get(110)')).toBe(await page.evaluate('__profil.hiz[0]'))
  await page.getByText('Elle hareket ettir', { exact: true }).click(); await expect(page.getByRole('button', { name: 'Sağa git' })).toBeDisabled(); await bas(page, 'Yerini bul'); await expect(page.getByRole('button', { name: 'Sağa git' })).toBeEnabled({ timeout: 15000 }); await bas(page, '10 mm')
  for (const e of ['Sağa git', 'Sağa git', 'Arkaya']) { await bas(page, e); await expect(page.getByRole('button', { name: 'Sağa git' })).toBeEnabled() } await page.waitForFunction('Math.abs(__k.mpos[0] + 165) < .02 && Math.abs(__k.mpos[1] + 156) < .02'); await expect(page.getByText(/^Şu an: sağa 21/)).toBeVisible()
  await bas(page, 'Uç plaketin sol ön köşesinde'); await expect(page.getByText('Plaketin köşesi elle verildi.')).toBeVisible(); await page.waitForFunction('__d.koseEl && Math.abs(__k.wpos[0]) < .02'); await page.screenshot({ path: 'ekran/elle.png' })
})
test('makine ayarı saklanır; hatve Z adımını değiştirir', async ({ page }) => {
  await ac(page); await makine(page); await page.getByText('Makine ayarları', { exact: true }).click(); await page.getByLabel('Z vidalı milin hatvesi').selectOption('8'); expect(await page.evaluate('__profil.adim[2]')).toBe(400); await page.reload(); await page.waitForSelector('body.hazir'); expect(await page.evaluate('__profil.hatve + "/" + __profil.adim[2]')).toBe('8/400')
})
test('Web Serial yoksa yalnızca USB düğmesi kapalı ve nedeni yazılı', async ({ page }) => {
  await page.addInitScript('delete Navigator.prototype.serial'); await ac(page); await makine(page); await expect(page.getByRole('button', { name: 'USB ile bağlan' })).toBeDisabled(); await expect(page.getByText(/Bu tarayıcı USB bağlantısını desteklemiyor/).first()).toBeVisible(); await expect(page.getByRole('button', { name: 'Sanal makine', exact: true })).toBeEnabled()
})
test('GRBL yükleme: yazar, geri okuyup doğrular, bozuk yazmayı yakalar', async ({ page }) => {
  test.setTimeout(80000)
  await page.addInitScript(`let c, akis, adr = 0, b = []; const F = window.__flash = new Uint8Array(32768).fill(255), al = n => b.splice(0, n)
    const isle = () => { for (;;) { if (!b.length) return; const k = b[0], n = { 0x30: 2, 0x20: 2, 0x41: 3, 0x42: 22, 0x45: 7, 0x50: 2, 0x51: 2, 0x75: 2, 0x55: 4, 0x74: 5, 0x56: 6 }[k]; let u = n; if (k === 0x64) { if (b.length < 4) return; u = 5 + b[1] * 256 + b[2] } if (!u) { b.shift(); continue } if (b.length < u) return; const m = al(u); let y = []
      if (k === 0x55) adr = (m[1] | m[2] << 8) * 2; if (k === 0x64) F.set(m.slice(4, -1), adr); if (k === 0x75) y = [0x1e, 0x95, 0x0f]; if (k === 0x41) y = [4]; if (k === 0x56) y = [0]; if (k === 0x74) { y = [...F.slice(adr, adr + m[1] * 256 + m[2])]; if (window.__boz) y[0] ^= 1 } c.enqueue(Uint8Array.from([0x14, ...y, 0x10])) } }
    const port = { get readable() { return akis }, writable: null, addEventListener() {}, removeEventListener() {}, async setSignals(s) { window.__dtr = (window.__dtr ?? '') + +!!s.dataTerminalReady }, async open() { akis = new ReadableStream({ start(x) { c = x } }); this.writable = new WritableStream({ write(x) { b.push(...x); isle() } }) }, async close() { akis = null } }
    Object.defineProperty(navigator, 'serial', { configurable: true, value: { requestPort: async () => port } })`)
  await ac(page); await makine(page); await page.getByText('Arduino’ya GRBL yükle', { exact: true }).click(); await bas(page, 'GRBL yükle'); await expect(page.getByText(/güç kaynağını kapat/)).toBeVisible(); await bas(page, 'Güç kapalı, yükle'); await expect(page.getByText(/yüklendi ve geri okunarak doğrulandı/)).toBeVisible({ timeout: 30000 }); expect(await page.evaluate('window.__dtr')).toMatch(/01/)
  expect(await page.evaluate(`fetch('firmware/grbl-pcb-cnc.hex').then(r => r.text()).then(t => { let n = 0; for (const s of t.trim().split(/\\r?\\n/)) { if (s.slice(7, 9) !== '00') continue; const a = parseInt(s.slice(3, 7), 16), l = parseInt(s.slice(1, 3), 16); for (let i = 0; i < l; i++, n++) if (__flash[a + i] !== parseInt(s.substr(9 + 2 * i, 2), 16)) return -1 } return n })`)).toBeGreaterThan(30000)
  await page.evaluate('window.__boz = true'); await bas(page, 'GRBL yükle'); await bas(page, 'Güç kapalı, yükle'); await expect(page.getByText(/^Yüklenemedi/)).toBeVisible({ timeout: 40000 })
  for (const x of ['grbl-kaynak.zip', 'LISANS.txt']) expect((await page.request.get('/firmware/' + x)).ok()).toBe(true)
})
test('internet kesilince açılır; örnek kart hesaplanır', async ({ page, context }) => {
  await ac(page); await page.evaluate('navigator.serviceWorker.ready'); await page.waitForFunction('navigator.serviceWorker.controller'); await context.setOffline(true); await page.reload(); await page.waitForSelector('body.hazir'); await ornek(page, /555/); await ornek2(page); await context.setOffline(false)
})
const ornek2 = async (p: Page) => { await p.locator('input[type=file]').setInputFiles('public/ornekler/guc-7805.pdf'); await expect(p.getByText(/PDF dosyasından okundu/)).toBeVisible() }
test('çift yüz: alt yüz, kartı çevir, üst yüz; proje iki yüzü saklar', async ({ page }) => {
  test.setTimeout(150000); await ac(page); await ornek(page, /555/); const sec = page.waitForEvent('filechooser'); await bas(page, 'Üst yüzü ekle'); await (await sec).setFiles('public/ornekler/led-555.svg'); await expect(page.getByText(/^Çift yüzlü kart\./)).toBeVisible(); await page.waitForFunction('__d.isler.length && !__d.hesap'); expect(await page.evaluate('__d.yuz + __d.isler.map(i => i.tur)')).toBe('altdelik,kazima'); await page.waitForTimeout(800); await page.screenshot({ path: 'ekran/cift.png' })
  await makine(page); await bas(page, 'Sanal makinede hazırla ve başlat'); await page.getByLabel('Sanal zaman').selectOption('60'); const uc = page.getByRole('button', { name: 'Sanal makinede ucu değiştir ve sürdür' }); await uc.click({ timeout: 60000 })
  await expect(page.getByRole('heading', { name: 'Şimdi kartı çevir' })).toBeVisible({ timeout: 80000 }); await page.waitForTimeout(500); await page.screenshot({ path: 'ekran/cevir.png' }); await bas(page, 'Çevirdim, üst yüze geç'); await page.waitForFunction('__d.isler.length && !__d.hesap'); expect(await page.evaluate('__d.yuz + "/" + __d.yer.ayna + "/" + __d.isler[0].tur + "/" + __d.isler.at(-1).tur + "/" + __k.zSifir')).toBe('ust/false/kazima/kesim/false')
  const [d] = await Promise.all([page.waitForEvent('download'), bas(page, 'Projeyi kaydet')]), yol = (await d.path())!, { readFileSync } = await import('node:fs'); await page.reload(); await page.waitForSelector('body.hazir'); await page.locator('input[type=file]').setInputFiles({ name: 'x.pcbcnc', mimeType: 'application/json', buffer: readFileSync(yol) }); await page.waitForFunction('__d.isler.length && !__d.hesap'); expect(await page.evaluate('__d.cift')).toBe(true)
})
test('eğri plaket taranır, kazıma yüzeye uyar', async ({ page }) => {
  test.setTimeout(90000); await ac(page); await ornek(page, /555/); await makine(page); await page.getByText('Arıza dene', { exact: true }).click(); await bas(page, 'Plaket eğri olsun'); await page.getByLabel('Otomatik hazırlıkta yüzeyi de tara').check(); await bas(page, 'Sanal makinede hazırla ve başlat'); await page.waitForFunction('__k.calisiyor && __d.canliK > 60 && __d.harita', null, { timeout: 70000 })
  const sapma = await page.evaluate(`new Promise(c => { let m = 0, n = 0; const o = __sanal(), t = setInterval(() => { const [x, y, z] = o.pos, yuk = o.yuzey(x + 186, y + 167) - 60; if (z < yuk + .01) { m = Math.max(m, Math.abs(yuk - z - .1)); n++ } if (n > 150) { clearInterval(t); c(m) } }, 10) })`); expect(sapma).toBeLessThan(0.04); await page.screenshot({ path: 'ekran/tarama.png' })
})
