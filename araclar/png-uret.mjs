// Örnek SVG'leri 600 dpi PNG'ye çevirir ve ölçüyü (pHYs) dosyaya yazar. Çalıştır: node araclar/png-uret.mjs
import { chromium } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { crc32 } from 'node:zlib'
const b = await chromium.launch({ channel: 'chrome' }), PM = Math.round(600 / 0.0254)
await Promise.all(['led-555', 'guc-7805', 'ayar-kuponu'].map(async k => {
  const s = readFileSync(`public/ornekler/${k}.svg`, 'utf8'), [, w, h] = s.match(/viewBox="[\d.]+ [\d.]+ ([\d.]+) ([\d.]+)"/), W = Math.ceil(w * PM / 1000), H = Math.ceil(h * PM / 1000)
  const p = await b.newPage({ viewport: { width: W, height: H } })
  await p.setContent(`<style>body{margin:0;background:#fff}svg{display:block;width:${w * PM / 1000}px;height:${h * PM / 1000}px}</style>${s.slice(s.indexOf('<svg'))}`)
  const g = await p.screenshot(), c = Buffer.alloc(21); c.writeUInt32BE(9, 0); c.write('pHYs', 4); c.writeUInt32BE(PM, 8); c.writeUInt32BE(PM, 12); c[16] = 1; c.writeUInt32BE(crc32(c.subarray(4, 17)), 17)
  writeFileSync(`public/ornekler/${k}.png`, Buffer.concat([g.subarray(0, 33), c, g.subarray(33)])); console.log(k, W, H)
}))
await b.close()
