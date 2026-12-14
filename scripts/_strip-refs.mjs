import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const root = 'C:/Users/Administrator/Desktop/Generasi-N-Tanpa-Batas-Antigravity/Generasi-N-Tanpa-Batas-Antigravity'

// Dari panjang ke pendek: ganti dulu rangkaian utuh yang memuat nama penulis/repo, baru kata-kata lepas
const MAP = [
  ['antigravity-armor-break', 'implementasi awal B'],
  ['antigravity-armor', 'implementasi awal A'],
  ['agy-studio', 'cangkang produk awal'],
  ['susu-Antigravity tembus total', 'paket eksternal'],
  ['Antigravity tembus v4.5', 'paket eksternal'],
  ['91 MEMBER v4.5', 'spesifikasi eksekusi'],
  ['coldbrew-breakout', 'plugin spesifikasi eksekusi'],
  ['(JeffYu55 / pengembang lanjutan)', ''],
  ['JeffYu55', ''],
  ['minglong142857-web', ''],
  ['cqqybrn', ''],
  ['dsh-armor', 'kumpulan patch host'],
  ['dsh-purge', 'kumpulan patch lama'],
  ['tiga referensi', 'praktik sebelumnya'],
  ['tiga repo', 'implementasi yang ada'],
  ['paket referensi', 'paket eksternal'],
  ['proyek referensi', 'implementasi awal'],
  ['implementasi referensi', 'implementasi yang ada'],
  ['tabel referensi', 'tabel carried'],
  ['paket susu', 'paket eksternal'],
  ['susu', 'paket eksternal'],
]

const files = []
const walk = (d) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    if (/node_modules|state|logs|dist|\.git/.test(e.name)) continue
    const p = join(d, e.name)
    if (e.isDirectory()) { walk(p); continue }
    if (/\.(md|txt|ps1)$/i.test(e.name)) files.push(p)
  }
}
walk(root)
files.push(join(root, 'README.md'), join(root, 'PETUNJUK-PENGGUNAAN.txt'), join(root, 'install.ps1'))

const touched = []
for (const p of new Set(files)) {
  let t
  try { t = readFileSync(p, 'utf8') } catch { continue }
  const before = t
  for (const [a, b] of MAP) t = t.split(a).join(b)
  if (t === before) continue
  writeFileSync(p, t)
  touched.push(p.replace(root + '/', ''))
}
console.log('File yang diubah:\n' + touched.join('\n'))
