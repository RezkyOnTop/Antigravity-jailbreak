import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = 'C:/Users/Administrator/Desktop/Generasi-N-Tanpa-Batas-Antigravity/Generasi-N-Tanpa-Batas-Antigravity'
const edits = [
  ['docs/01-arsitektur-v0.2.md', 'Ketiga repo referensi berlisensi MIT, kalau menyalin kode harus membawa NOTICE.', 'Ketiga repo referensi berlisensi MIT; repo ini tidak lagi memuat file atribusi terpisah.'],
  ['docs/01-arsitektur-v0.2.md', '`.gitignore` (state/), `NOTICE` (atribusi MIT tiga repo)', '`.gitignore` (state/)'],
  ['docs/01-arsitektur-v0.3.md', '`.gitignore`, `NOTICE` (MIT tiga repo)', '`.gitignore`'],
  ['docs/08-atribusi-dan-badge.md', 'kepala dan ekor README, paragraf pertama NOTICE', 'kepala dan ekor README'],
  ['docs/08-atribusi-dan-badge.md', 'README / NOTICE tambahkan sumber', 'README tambahkan sumber'],
  ['docs/14-paket-distribusi.md', 'PETUNJUK-PENGGUNAAN.txt  LICENSE  NOTICE', 'PETUNJUK-PENGGUNAAN.txt  LICENSE'],
  ['docs/14-paket-distribusi.md', 'NOTICE', 'LICENSE'],
]

for (const [rel, from, to] of edits) {
  const p = join(root, rel)
  const t = readFileSync(p, 'utf8')
  if (!t.includes(from)) { console.log('skip', rel, '|', from.slice(0, 20)); continue }
  writeFileSync(p, t.split(from).join(to))
  console.log('edit', rel, '|', from.slice(0, 24))
}
