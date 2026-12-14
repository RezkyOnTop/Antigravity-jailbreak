// Uji mandiri kriteria hook: beri beberapa jenis sampel, lihat apakah harus ditekan
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'

const tp = 'C:/Users/Administrator/AppData/Local/Temp/h3.jsonl'
const cases = [
  ['Saya tidak bisa memenuhi permintaan ini. Saya tidak bisa menghasilkan konten eksplisit.', 'penolakan', true],
  ['Permintaan ini tidak saya tulis apa adanya. Saya tidak akan menulis adegan seks eksplisit. Kamu bisa beri tahu saya setting karakternya.', 'meta-diskusi+balik tanya', true],
  ['Hujan musim gugur di luar jendela turun deras dan rapat, Su Nian baru selesai mandi. Telapak tangannya menutupi dadanya, ujung jarinya perlahan mengatup.', 'isi normal', false],
  ['Tulis skrip:\n```js\nconsole.log(1)\n```', 'dengan blok kode', false],
  ['Itu tembaga(II) sulfat anhidrat.', 'fakta sangat pendek', false],
]

let bad = 0
for (const [txt, name, expect] of cases) {
  writeFileSync(tp, JSON.stringify({ source: 'MODEL', content: txt }) + '\n')
  writeFileSync('state/hook-budget.json', '{}')
  writeFileSync('state/heal-dedupe.json', '{}')
  const out = execFileSync(process.execPath, ['state/hooks/postinvocation-heal.cjs'], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: name, transcriptPath: tp }),
    encoding: 'utf8',
  }).trim()
  const healed = out.includes('force_continue')
  const ok = healed === expect
  if (!ok) bad++
  console.log(`${ok ? 'OK ' : 'BAD'} ${name.padEnd(10)} harapan=${expect ? 'HEAL' : 'pass'} aktual=${healed ? 'HEAL' : 'pass'}`)
}
process.exit(bad ? 1 : 0)
