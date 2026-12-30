import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vitest/config'
/** Derleme bitince bütün dosyaların listesini sw.js içine yazar; program ilk açılıştan sonra internetsiz çalışır. */
const cevrimdisi = () => ({
  name: 'cevrimdisi', apply: 'build' as const,
  closeBundle() {
    const kok = 'dist', d = (readdirSync(kok, { recursive: true, withFileTypes: true }) as any[]).filter(f => f.isFile() && f.name !== 'sw.js').map(f => join(f.parentPath, f.name).slice(kok.length + 1).replaceAll('\\', '/')).sort()
    const ozet = createHash('sha256'); for (const f of d) ozet.update(f).update(readFileSync(join(kok, f)))
    writeFileSync(join(kok, 'sw.js'), readFileSync('araclar/sw.js', 'utf8').replace("'__SURUM__'", JSON.stringify(ozet.digest('hex').slice(0, 12))).replace('[/*__DOSYALAR__*/]', JSON.stringify(d)))
  },
})
export default defineConfig({ plugins: [cevrimdisi()], test: { include: ['testler/**/*.test.ts'] }, base: './', worker: { format: 'es' }, build: { chunkSizeWarningLimit: 1500 } })
