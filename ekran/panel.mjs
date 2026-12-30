// Makine adımının açılır bölümleri: node ekran/panel.mjs [genişlik] [yükseklik] [ek]
import { chromium } from '@playwright/test'
const [W = 1440, H = 900, ek = ''] = process.argv.slice(2), b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=d3d11'] }), p = await b.newPage({ viewport: { width: +W, height: +H } })
p.on('pageerror', e => console.log('HATA', e.message)); await p.goto('http://localhost:4173/?test'); await p.waitForSelector('body.hazir'); await p.getByRole('navigation').getByRole('button', { name: 'Makine' }).click(); await p.waitForTimeout(700); await p.screenshot({ path: `ekran/m0${ek}.png` })
for (const [i, ad] of ['Elle hareket ettir', 'Makine ayarları', 'Arduino’ya GRBL yükle'].entries()) { const o = p.getByText(ad, { exact: true }); await o.click(); await o.evaluate(e => e.scrollIntoView({ block: 'start' })); await p.waitForTimeout(300); await p.screenshot({ path: `ekran/m${i + 1}${ek}.png` }); await o.click() }
await b.close()
