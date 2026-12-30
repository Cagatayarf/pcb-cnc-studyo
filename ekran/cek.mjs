// Ekran görüntüleri: node ekran/cek.mjs [genişlik] [yükseklik] [ek]
import { chromium } from '@playwright/test'
const [W = 1440, H = 900, ek = ''] = process.argv.slice(2), b = await chromium.launch({ channel: 'chrome', args: ['--enable-gpu', '--use-angle=d3d11'] }), p = await b.newPage({ deviceScaleFactor: 1, viewport: { width: +W, height: +H } })
p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 200))); p.on('pageerror', e => console.log('HATA', e.message))
const c = n => p.screenshot({ path: `ekran/${n}${ek}.png` }), bekle = f => p.waitForFunction(f, null, { timeout: 40000 })
await p.goto('http://localhost:4173/?test'); await p.waitForSelector('body.hazir'); await p.waitForTimeout(900); await c('0-acilis')
await p.getByRole('button', { name: /555/ }).click(); await bekle('__d.isler.length'); await p.waitForTimeout(900); await c('1-hazirla')
await p.getByRole('button', { name: 'İşlemlere geç' }).click(); await p.waitForTimeout(900); await c('2-yol')
await p.getByRole('button', { name: 'Önizlemeye geç' }).click(); await p.locator('#zaman input').evaluate(e => { e.value = e.max * 0.55; e.dispatchEvent(new Event('input')) }); await p.waitForTimeout(900); await c('3-onizleme')
await p.getByRole('button', { name: 'Makineye geç' }).click(); await p.waitForTimeout(900); await c('4-makine')
await p.getByRole('button', { name: /hazırla ve başlat/ }).click(); await bekle('__k.kabloTestli'); await p.waitForTimeout(800); await c('5-prob')
await bekle('__k.calisiyor && __d.canliK > 400'); await c('6-izle'); await p.getByRole('button', { name: 'Makine', exact: true }).last().click(); await p.waitForTimeout(900); await c('7-izle-makine')
await b.close()
