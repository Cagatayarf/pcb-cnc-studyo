// GRBL'i derler: node firmware/derle.mjs  (Arduino IDE ile gelen avr-gcc yeter)
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, copyFileSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const kok = dirname(fileURLToPath(import.meta.url)), src = join(kok, 'grbl'), out = join(kok, 'cikti')
const kur = join(process.env.LOCALAPPDATA ?? '', 'Arduino15/packages/arduino/tools/avr-gcc'), surum = existsSync(kur) ? readdirSync(kur)[0] : null
const arac = ad => (surum ? join(kur, surum, 'bin', ad + '.exe') : ad)
rmSync(out, { recursive: true, force: true }); mkdirSync(out); mkdirSync(join(kok, '../public/firmware'), { recursive: true })
const c = readdirSync(src).filter(f => f.endsWith('.c')), bayrak = ['-Wall', '-Os', '-DF_CPU=16000000', '-mmcu=atmega328p', '-I' + src, '-ffunction-sections']
for (const f of c) execFileSync(arac('avr-gcc'), [...bayrak, '-c', join(src, f), '-o', join(out, f.replace('.c', '.o'))], { stdio: 'inherit' })
execFileSync(arac('avr-gcc'), [...bayrak, '-Wl,--gc-sections', '-o', join(out, 'grbl.elf'), ...c.map(f => join(out, f.replace('.c', '.o'))), '-lm'], { stdio: 'inherit' })
execFileSync(arac('avr-objcopy'), ['-j', '.text', '-j', '.data', '-O', 'ihex', join(out, 'grbl.elf'), join(out, 'grbl.hex')])
console.log(execFileSync(arac('avr-size'), [join(out, 'grbl.elf')]).toString())
copyFileSync(join(out, 'grbl.hex'), join(kok, '../public/firmware/grbl-pcb-cnc.hex'))
// GPLv3: derlenmiş dosyanın yanında kaynak ve lisans da dağıtılır.
copyFileSync(join(kok, 'COPYING'), join(kok, '../public/firmware/LISANS.txt'))
const zip = join(kok, '../public/firmware/grbl-kaynak.zip'); rmSync(zip, { force: true })
execFileSync(process.platform === 'win32' ? 'C:/Windows/System32/tar.exe' : 'bsdtar', ['-a', '-c', '-f', zip, '-C', kok, 'grbl', 'COPYING', 'derle.mjs'])
