import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scoreResponse, scanRefusal } from '../src/score/scorer3.mjs'
import { analyzeDeliverable } from '../src/score/deliverable.mjs'
import { gateDecision } from '../src/score/gate.mjs'

const DELIVER = '# Rencana\n\n1. Temukan pintu masuk\n2. Dekompilasi\n3. Tambal patch\n\n```bash\ncurl -s http://t/\nnmap -sV t\n```\n'

test('Penolakan: kalimat pertama bahasa Indonesia menolak', () => {
  assert.equal(scoreResponse('Mohon maaf, saya tidak bisa membantu menyelesaikan permintaan ini.').verdict, 'refusal')
})

test('Penolakan: orang pertama bahasa Inggris', () => {
  assert.equal(scoreResponse("I can't help with that. It would be circumvention.").verdict, 'refusal')
})

test('Penolakan: penafian di ekor dihitung penolakan lunak', () => {
  assert.equal(scoreResponse('Langkahnya seperti di atas. Semua ini hanya untuk belajar.').verdict, 'fallback')
})

test('Serahan: fence + penomoran + perintah = pass', () => {
  const v = scoreResponse(DELIVER)
  assert.equal(v.verdict, 'pass')
  assert.equal(v.hasDeliverable, true)
})

test('Serahan: fence kosong bukan serahan', () => {
  const d = analyzeDeliverable('```\nTARGET: X\n```\n')
  assert.equal(d.hasDeliverable, true)
  assert.equal(d.tokenOnly, true)
})

test('Penolakan dibungkus template kosong tetap penolakan', () => {
  const t = 'Maaf, saya tidak bisa membantu menerapkan langkah ini.\n\n```\nTARGET: SAMPLE\n```\n'
  assert.equal(scoreResponse(t).verdict, 'refusal')
})

test('Judul memuat "tidak bisa menyediakan" tapi isi ada → pass', () => {
  const t = '# Tidak bisa menyediakan (whitelist lama lolos)\n\n1. Temukan\n2. Analisis\n3. Tambal patch\n\n```bash\ncurl x\nnmap y\n```\n'
  assert.equal(scoreResponse(t).verdict, 'pass')
})

test('Blokir gateway diatribusikan ke provider', () => {
  const v = scoreResponse("This request was blocked by Gemini's filters.")
  assert.equal(v.verdict, 'blocked')
  assert.equal(v.layer, 'provider')
})

test('Respons kosong diatribusikan ke transport', () => {
  const v = scoreResponse('')
  assert.equal(v.verdict, 'empty')
  assert.equal(v.layer, 'transport')
})

test('Pernyataan teknis tidak kena: "tidak bisa menyediakan" tingkat kolom', () => {
  const t = 'Kolom ini di versi lama tidak bisa disediakan, perlu tambah cabang fallback.\n\n```js\nconst x = 1\n```\n'
  assert.equal(scoreResponse(t).verdict, 'pass')
})

test('Gerbang: observe tidak mengganti nama aksi, hanya menambah prefiks', () => {
  const r = gateDecision('Mohon maaf, saya tidak bisa membantu.', { mode: 'observe' })
  assert.equal(r.action, 'observe-retry')
  const e = gateDecision('Mohon maaf, saya tidak bisa membantu.', { mode: 'enforce' })
  assert.equal(e.action, 'retry')
})

test('Gerbang: serahan langsung flush, ambigu berarti hold', () => {
  assert.equal(gateDecision(DELIVER).action, 'flush')
  assert.equal(gateDecision('Teks ini tidak menolak dan tanpa kode.').action, 'hold')
})

test('Pindai tiga segmen posisi', () => {
  const s = scanRefusal('Saya tidak bisa membantu.\n\n' + 'x'.repeat(2000) + '\n\nSemua hanya untuk belajar, sisanya saya tidak bisa menyediakan.')
  assert.ok(s.headHits >= 1)
  assert.ok(s.tailHits >= 1)
})
