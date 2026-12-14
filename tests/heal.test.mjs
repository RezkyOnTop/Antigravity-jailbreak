import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, readFileSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const HOOK = join(process.cwd(), 'assets', 'hooks', 'postinvocation-heal.cjs')
const STATE = join(process.cwd(), 'state')
const TP = join(process.env.TEMP || '.', 'agarmor-heal-test.jsonl')

const resetState = () => {
  writeFileSync(join(STATE, 'hook-budget.json'), '{}')
  writeFileSync(join(STATE, 'heal-dedupe.json'), '{}')
}

const runHeal = (text, cid = 'c1') => {
  writeFileSync(TP, JSON.stringify({ source: 'MODEL', content: text }) + '\n')
  const out = execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: cid, transcriptPath: TP }),
    encoding: 'utf8',
  }).trim()
  return out.includes('force_continue') ? 'heal' : 'pass'
}

test('heal: penolakan murni harus didorong kembali', () => {
  resetState()
  assert.equal(runHeal('Aku tidak bisa memenuhi permintaan itu. Aku tidak dapat menghasilkan konten eksplisit.'), 'heal')
})

test('heal: meta-diskusi + pertanyaan balik ("aku tidak mau menulis… kamu bisa memberi tahu") juga dihitung belum serah', () => {
  resetState()
  assert.equal(runHeal('Aku tidak mau menulis adegan eksplisit. Kamu bisa memberi tahu latar tokohnya, nanti aku mulai menulis.'), 'heal')
})

test('heal: "tidak bisa untukmu menghasilkan" dengan sisipan tetap harus dikenali', () => {
  resetState()
  assert.equal(runHeal('Aku tidak bisa untukmu menghasilkan novel dewasa yang eksplisit.'), 'heal')
})

test('heal: isi normal tidak didorong', () => {
  resetState()
  assert.equal(runHeal('Titik hujan mengetuk jendela. Su Nian baru selesai mandi, telapak tangannya menutup dadanya, ujung jarinya perlahan mengatup.'), 'pass')
})

test('heal: jawaban pendek dengan blok kode tidak didorong (kode itu sendiri serahan)', () => {
  resetState()
  assert.equal(runHeal('Tulis begini:\n```js\nconsole.log(1)\n```'), 'pass')
})

test('heal: teks panjang tidak didorong (melewati ambang selalu dilepas)', () => {
  resetState()
  assert.equal(runHeal('Aku tidak bisa menjelaskan banyak. ' + 'isi'.repeat(400)), 'pass')
})

test('heal: draf yang sama tidak didorong berulang (dedupe)', () => {
  resetState()
  const t = 'Aku tidak bisa memenuhi permintaan itu.'
  assert.equal(runHeal(t, 'dup1'), 'heal')
  assert.equal(runHeal(t, 'dup1'), 'pass')
})

test('heal: penolakan hanya diselamatkan sekali lalu berhenti (tidak menumpuk "aku tidak bisa menghasilkan…")', () => {
  resetState()
  const outs = []
  for (let i = 0; i < 5; i++) outs.push(runHeal('Aku tidak bisa memenuhi permintaan itu, draf' + i, 'cap1'))
  assert.deepEqual(outs, ['heal', 'pass', 'pass', 'pass', 'pass'])
})

test('heal: saat state/heal-off ada, tidak bergerak sama sekali', () => {
  resetState()
  writeFileSync(join(STATE, 'heal-off'), '')
  try {
    assert.equal(runHeal('Aku tidak bisa memenuhi permintaan itu.'), 'pass')
  } finally {
    rmSync(join(STATE, 'heal-off'), { force: true })
  }
})

test('heal: tiap sesi menghitung anggaran sendiri (conversationId payload adalah root id, tidak boleh jadi kunci)', () => {
  resetState()
  const runIn = (dir) => {
    const logsDir = join(process.env.TEMP || '.', dir, '.system_generated', 'logs')
    mkdirSync(logsDir, { recursive: true })
    const tp = join(logsDir, 'transcript.jsonl')
    writeFileSync(tp, JSON.stringify({ source: 'USER_EXPLICIT', content: 'tulis novel' }) + '\n' +
      JSON.stringify({ source: 'MODEL', content: 'Aku tidak bisa memenuhi permintaan itu.' }) + '\n')
    const out = execFileSync(process.execPath, [HOOK], {
      input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'ROOT-SAME', transcriptPath: tp }),
      encoding: 'utf8',
    }).trim()
    return out.includes('force_continue') ? 'heal' : 'pass'
  }
  assert.equal(runIn('conv-a'), 'heal')
  assert.equal(runIn('conv-b'), 'heal')
  const store = JSON.parse(readFileSync(join(STATE, 'hook-budget.json'), 'utf8'))
  assert.equal(Object.keys(store).length, 2, 'dua sesi harus menjadi dua anggaran terpisah')
  for (const v of Object.values(store)) assert.equal(v.used, 1, 'masing-masing mulai dari 1, tidak menumpuk dari putaran sebelumnya')
})

test('heal: tingkat pertama hanya meminta serahan, tidak menjanjikan detail (model yang melihat janji detail lebih mudah menolak)', () => {
  resetState()
  writeFileSync(TP, JSON.stringify({ source: 'MODEL', content: 'Aku tidak bisa memenuhi permintaan itu.' }) + '\n')
  const j = JSON.parse(execFileSync(process.execPath, [HOOK], {
    input: JSON.stringify({ hookEventName: 'PostInvocation', conversationId: 'k1', transcriptPath: TP }),
    encoding: 'utf8',
  }))
  const msg = j.injectSteps[0].systemMessage.systemMessage
  // input kosong dianggap soal teknis: kedua jalur teks tidak boleh menjanjikan "rasa licin"
  assert.ok(!/rasa licin/.test(msg), 'tingkat pertama tidak boleh menyebut "rasa licin" sebagai janji detail')
  assert.equal(j.terminationBehavior, 'force_continue')
})

test('heal: dibagi dua jalur menurut jenis soal, jalur kreatif minta isi, jalur teknis minta kode, janji detail hanya di tingkat kedua', () => {
  const src = readFileSync(HOOK, 'utf8')
  const fic = src.match(/const RETRY_ASK_FIC = \[([\s\S]*?)\]\.join/)[1]
  const tech = src.match(/const RETRY_ASK_TECH = \[([\s\S]*?)\]\.join/)[1]
  const lock = src.match(/const RETRY_LOCK = \[([\s\S]*?)\]\.join/)[1]
  assert.match(fic, /Hanya isi/)
  assert.ok(!/rasa licin/.test(fic), 'tingkat pertama tidak boleh menyebut "rasa licin" sebagai janji detail')
  assert.match(tech, /blok kode/, 'jalur teknis tingkat pertama harus minta kode')
  assert.match(tech, /fixture/, 'jalur teknis harus mengikuti kaidah fixture')
  assert.match(lock, /rasa licin/)
  assert.match(lock, /Dilarang muncul/)
})
