import { readFileSync } from 'node:fs'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { svgOku } from '../src/yukle/svg'
import { pdfBoyalari } from '../src/yukle/pdf'
import { kartiCikar } from '../src/yukle/ortak'
export const KARTLAR = ['led-555', 'guc-7805', 'ayar-kuponu'] as const
export const svgKart = (k: string) => svgOku(readFileSync(`public/ornekler/${k}.svg`, 'utf8'), k)
export const pdfKart = async (k: string) => kartiCikar(k, await pdfBoyalari(pdfjs, new Uint8Array(readFileSync(`public/ornekler/${k}.pdf`))), true, 'PDF')
export const AYAR = { uc: 0.2, aci: 30, derinlik: 0.1, gecis: 1, ortusme: 0.4, ilerleme: 200, dalma: 60, devir: 10000, guvenliZ: 2 }
