import { expect, test, Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
const DELIK = readFileSync('public/ornekler/gerber/guc-7805/guc-7805.drl', 'utf8').split('\n').filter(s => s[0] === 'X').length
const hatalar: string[] = []
test.beforeEach(async ({ page }) => { hatalar.length = 0; page.on('pageerror', e => hatalar.push(e.message)); page.on('console', m => m.type() === 'error' && hatalar.push(m.text())); await page.goto('/?test'); await page.waitForSelector('body.hazir') })
test.afterEach(() => expect(hatalar).toEqual([]))
const ornek = async (p: Page, ad: RegExp) => { await p.getByRole('button', { name: ad }).click(); await p.waitForFunction('__d.isler.length && !__d.hesap') }
const adim = (p: Page, ad: string) => p.getByRole('navigation').getByRole('button', { name: ad })
const baslat = async (p: Page) => { await adim(p, 'Makine').click(); await p.getByRole('button', { name: 'Sanal makinede hazırla ve başlat' }).click(); await p.waitForFunction('__k.calisiyor && __d.canliK > 20', null, { timeout: 40000 }) }
const sec = (p: Page) => p.locator('input[type=file]')
const g = (k: string) => ['B_Cu.gbl', 'Edge_Cuts.gm1'].map(x => `public/ornekler/gerber/${k}/${k}-${x}`).concat(`public/ornekler/gerber/${k}/${k}.drl`)

test('555: kazı, uç değiştir, del, kesip çıkar; sanal makinede sonuna kadar', async ({ page }) => {
  test.setTimeout(110000); await ornek(page, /555/); await page.getByRole('button', { name: 'İşlemlere geç' }).click(); await expect(page.getByText('7 ayrı bakır')).toBeVisible()
  await page.getByRole('button', { name: 'Önizlemeye geç' }).click(); await expect(page.getByRole('heading', { name: /sürer/ })).toBeVisible()
  await baslat(page); await page.getByLabel('Sanal zaman').selectOption('60'); const n = await page.evaluate('__d.isler.length') as number; expect(n).toBeGreaterThanOrEqual(3)
  for (let i = 1; i < n; i++) {
    const b = page.getByRole('button', { name: 'Sanal makinede ucu değiştir ve sürdür' }); await expect(b).toBeVisible({ timeout: 40000 }); expect(await page.evaluate('__sanal().spindle')).toBe(false)
    if (i === 1) { await page.waitForTimeout(400); await page.screenshot({ path: 'ekran/uc-degistir.png' }) }
    expect(await page.evaluate('__k.zSifir && __d.takili === null')).toBe(false); await b.click(); await page.waitForFunction(`__d.sirada === ${i} && __k.calisiyor`, null, { timeout: 40000 })
  }
  await expect(page.getByRole('heading', { name: 'Kart hazır' })).toBeVisible({ timeout: 60000 }); expect(await page.evaluate('__sanal().spindle || __sanal().tasma')).toBe(false); await page.waitForTimeout(500); await page.screenshot({ path: 'ekran/bitti.png' })
})
test('Esc iş sırasında durdurur; konum korunur', async ({ page }) => {
  await ornek(page, /7805/); await baslat(page); await page.getByLabel('Sanal zaman').focus(); await page.keyboard.press('Escape')
  await page.waitForFunction('!__k.calisiyor && !__sanal().spindle && __k.durum === "Idle"', null, { timeout: 3000 }); expect(await page.evaluate('__k.homingYapildi')).toBe(true)
})
test('USB çekilince uyarır, yer bulma yeniden istenir', async ({ page }) => {
  await ornek(page, /555/); await baslat(page); await page.evaluate('__sanal().kopar("usb")'); await expect(page.getByRole('alert')).toContainText('motor hâlâ dönüyor olabilir')
  await page.getByRole('button', { name: 'Makineye dön' }).click(); await expect(page.locator('.denetim .tamam')).toHaveCount(0)
})
test('yanlış uçla ya da ölçmeden başlanamaz; elle hazırlık', async ({ page }) => {
  await ornek(page, /555/); await adim(page, 'Makine').click(); await page.getByRole('button', { name: 'Sanal makine', exact: true }).click(); await page.getByRole('button', { name: 'Yerini bul' }).click()
  await expect(page.getByText('Uç takılmadı: 30° V uç.')).toBeVisible({ timeout: 15000 }); await expect(page.getByRole('button', { name: 'Ölç' })).toBeDisabled(); await page.getByRole('button', { name: 'Taktım' }).click()
  await expect(page.getByText('Bakırın yüksekliği ölçülmedi.')).toBeVisible(); await page.getByRole('button', { name: 'Tak ve dene' }).click(); await page.getByRole('button', { name: 'Ölç' }).click({ timeout: 8000 })
  await expect(page.getByText('Krokodil kablolar hâlâ takılı')).toBeVisible({ timeout: 25000 }); await page.getByRole('button', { name: 'Söktüm' }).click(); await expect(page.getByRole('button', { name: 'Başlat', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'delik: buna geç' }).first().click(); await expect(page.getByText(/Uç takılmadı: .* matkap/)).toBeVisible()
})
test('kupon: üç dar aralık yazılır ve işaretlenir, ince uçla düzelir', async ({ page }) => {
  await ornek(page, /kuponu/); await page.getByRole('button', { name: 'İşlemlere geç' }).click(); await expect(page.getByText('3 aralık kazınamaz')).toBeVisible(); await expect(page.locator('#etiketler span')).toHaveText([/0,15/, /0,20/, /0,25/])
  await page.getByRole('button', { name: /0,15.*göster/ }).click(); await page.waitForTimeout(900); await page.screenshot({ path: 'ekran/kupon.png' })
  await page.getByText('Kazıma ayarları').click(); await page.getByLabel('Uç', { exact: true }).selectOption('1'); await expect(page.getByText('Bütün aralıklar uca yetiyor')).toBeVisible()
})
test('işler kapatılır, matkap birleştirilir, G-code iner', async ({ page }) => {
  await ornek(page, /7805/); await adim(page, 'İşlemler').click(); const n = await page.evaluate('__d.isler.length') as number
  await page.getByText('Delik ayarları').click(); await page.getByLabel(/^0,9 mm/).fill('0.8'); await page.getByLabel(/^0,9 mm/).press('Tab'); await page.waitForFunction(`__d.isler.length === ${n - 1}`); await page.waitForTimeout(500); await page.screenshot({ path: 'ekran/islem-ayar.png' })
  await page.getByRole('switch', { name: 'Kartı kesip çıkar' }).uncheck(); await page.waitForFunction(`__d.isler.length === ${n - 2}`); await adim(page, 'Önizleme').click()
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /G-code indir/ }).first().click()]); expect(d.suggestedFilename()).toBe('7805-guc-kaynagi-1-kazima.nc'); expect(readFileSync((await d.path())!, 'utf8')).toContain('G21 G90')
})
test('Gerber birlikte açılır, proje kaydedilip geri açılır', async ({ page }) => {
  await sec(page).setInputFiles(g('guc-7805')); await expect(page.getByText(`Gerber dosyasından okundu, kart kenarı bulundu. ${DELIK} delik`)).toBeVisible(); await expect(page.getByLabel('Aynala')).toBeChecked(); await page.getByLabel('Sağa').fill('45'); await page.getByLabel('Sağa').press('Tab'); await page.waitForFunction('__d.isler.length && !__d.hesap')
  const [d] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Projeyi kaydet' }).click()]), once = await page.evaluate('JSON.stringify(__d.isler.map(i => i.gcode))'); expect(d.suggestedFilename()).toBe('guc-7805.pcbcnc')
  const buffer = readFileSync((await d.path())!); await page.reload(); await page.waitForSelector('body.hazir'); await sec(page).setInputFiles({ name: 'guc-7805.pcbcnc', mimeType: 'application/json', buffer }); await page.waitForFunction('__d.isler.length && !__d.hesap'); expect(await page.evaluate('JSON.stringify(__d.isler.map(i => i.gcode))')).toBe(once)
})
test('hazır G-code açılır, iki uca bölünür ve çalışır', async ({ page }) => {
  const kod = 'G21 G90\nM3 S9000\nG0 Z3\nG0 X10 Y10\nG1 Z-0.1 F200\nG1 X40\nG2 X50 Y20 I0 J10\nG0 Z3\nM5\nM0\nM3 S9000\nG0 X30\nG1 Z-1\nG0 Z3\nM5\nM30'
  await sec(page).setInputFiles({ name: 'is.nc', mimeType: 'text/plain', buffer: Buffer.from(kod) }); await expect(page.getByText('Dosya 2 ayrı uç istiyor')).toBeVisible(); await page.waitForFunction('__d.isler.length === 2'); await adim(page, 'Makine').click(); await page.getByRole('button', { name: 'Sanal makinede hazırla ve başlat' }).click(); await expect(page.getByRole('heading', { name: 'Uç değiştir' })).toBeVisible({ timeout: 40000 })
})
test('SVG ve PNG yükleme, bozuk ve desteklenmeyen dosya', async ({ page }) => {
  for (const u of ['svg', 'png']) { await sec(page).setInputFiles(`public/ornekler/guc-7805.${u}`); await expect(page.getByText(`${u.toUpperCase()} dosyasından okundu, kart kenarı bulundu. ${DELIK} delik`)).toBeVisible(); expect(+(await page.getByLabel('Kart eni').inputValue())).toBeCloseTo(60, 0) }
  const dene = async (name: string, icerik: string, m: string) => { await sec(page).setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(icerik) }); await expect(page.getByRole('alert')).toContainText(m) }
  await dene('bozuk.pdf', 'bozuk', 'PDF açılamadı'); await dene('k.drl', 'M48\n%\nM30', 'Bakır katmanı bulunamadı'); await dene('k.docx', 'x', 'açılamıyor'); await dene('k.nc', 'G28 X0', '1. satır'); await dene('k.pcbcnc', '{}', 'projesi değil')
})
test('kart taşınca ilerlemeye izin yok; sürükleme yerini değiştirir', async ({ page }) => {
  await ornek(page, /555/); await page.waitForTimeout(900); const k = await page.locator('#tuval').boundingBox(); await page.mouse.move(k!.x + k!.width / 2, k!.y + k!.height / 2); await page.mouse.down(); await page.mouse.move(k!.x + k!.width / 2 + 90, k!.y + k!.height / 2, { steps: 4 }); await page.mouse.up()
  expect(await page.evaluate('__d.yer.x')).toBeGreaterThan(53)
  await page.getByLabel('Sağa').fill('90'); await page.getByLabel('Sağa').press('Tab'); await expect(page.getByRole('alert')).toContainText('taşıyor'); await expect(page.getByRole('button', { name: 'İşlemlere geç' })).toBeDisabled()
  await page.getByRole('button', { name: 'Ortala' }).click(); await expect(page.getByRole('button', { name: 'İşlemlere geç' })).toBeEnabled()
})
for (const [w, h] of [[390, 844], [900, 700], [1920, 1080]]) test(`${w}×${h}: yatay taşma yok`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await ornek(page, /555/); await page.waitForTimeout(900); expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(w); await page.screenshot({ path: `ekran/boy-${w}.png` })
})
