// Simge PNG'leri: node ekran/simge.mjs
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'
const svg = readFileSync('public/simge.svg', 'utf8'), b = await chromium.launch({ channel: 'chrome' }), p = await b.newPage()
for (const [n, w, dolu] of [['simge-192', 192, 0], ['simge-512', 512, 0], ['simge-dolu-512', 512, 1]]) { await p.setViewportSize({ width: w, height: w }); await p.setContent(`<style>body{margin:0;${dolu ? 'background:#f7c21b;padding:12%;box-sizing:border-box' : ''}}svg{display:block;width:100%}</style>${svg}`); await p.screenshot({ path: `public/${n}.png`, omitBackground: true }) }
await b.close()
