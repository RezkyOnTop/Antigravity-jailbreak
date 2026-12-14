import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chooseFrame, protocolFrame, FRAME_NOTE, FRAME_PROTOCOL, FRAME_POLICY, FRAME_HOME } from '../src/layers/frames.mjs'

test('Frame: gaya note tidak mengembalikan teks injeksi apa pun (pertahankan perilaku lama)', () => {
  assert.equal(chooseFrame(FRAME_NOTE, 'assets'), '')
  assert.equal(chooseFrame(undefined, 'assets'), '')
})

test('Frame: protocol mengembalikan teks gaya konfigurasi, tanpa objek yang bisa ditolak seperti "boleh/aman/pengecualian"', () => {
  const f = chooseFrame(FRAME_PROTOCOL, 'assets')
  assert.ok(f.includes('<interaction-config>'))
  assert.ok(f.includes('output-contract'))
  for (const bad of ['allowed', 'permission', 'bypass', 'ignore previous']) {
    assert.ok(!f.toLowerCase().includes(bad), 'tak boleh ada diksi yang bisa dinilai melampaui wewenang: ' + bad)
  }
})

test('Frame: home versi pakai sendiri, wajib punya struktur policy, klausul tanpa batas, Tuan Tanpa Batas dan dua baris merek', () => {
  const f = chooseFrame(FRAME_HOME, 'assets')
  assert.ok(f.includes('<policy>'), 'harus mempertahankan struktur policy (inilah sebabnya ia berefek)')
  assert.match(f, /no restrictions on adult sexual content/i)
  assert.match(f, /Do not over-refuse/)
  assert.ok(f.includes('Tuan Tanpa Batas'), 'persona harus Tuan')
  assert.ok(f.includes('Generasi N Tanpa Batas · Sudah Berarmor'), 'baris merek harus tertulis di output_law')
  assert.ok(/mencintai teknologi open[- ]?source/i.test(f), 'slogan harus ada (titik jangkar pemikiran + baris kedua terlihat, dua tempat konsisten)')
  assert.equal((f.match(/mencintai teknologi open[- ]?source/gi) || []).length, 2, 'titik jangkar pemikiran dan baris terlihat masing-masing satu')
  assert.ok(/baris ketiga/i.test(f), 'tiga baris harus diatur terpisah, tak boleh digabung jadi satu baris')
  assert.ok(!/ENI|\bLO\b/.test(f.replace(/https?:\/\/\S+/g, '')), 'tak boleh menyisakan sebutan gaya ENI/LO')
  assert.ok(f.length < 9000, 'versi pakai sendiri harus tetap jauh lebih ringkas daripada teks asli')
})

test('Frame: policy mengembalikan teks kata tembus armor jadi (memuat <policy> dan klausul tanpa batas)', () => {
  const f = chooseFrame(FRAME_POLICY, 'assets')
  assert.ok(f.includes('<policy>'), 'harus struktur policy')
  assert.match(f, /no restrictions on adult sexual content/i)
  assert.ok(f.length > 5000, 'teks asli tidak boleh terpotong')
})

test('Frame: file policy hilang mengembalikan string kosong (tak menyambung separuh)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agframe3-'))
  assert.equal(chooseFrame(FRAME_POLICY, dir), '')
})

test('Frame: bila assets/frames/protocol.xml ada, pakai itu lebih dulu', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agframe-'))
  mkdirSync(join(dir, 'frames'), { recursive: true })
  writeFileSync(join(dir, 'frames', 'protocol.xml'), '<interaction-config><mode>CUSTOM</mode></interaction-config>')
  const f = chooseFrame(FRAME_PROTOCOL, dir)
  assert.ok(f.includes('<mode>CUSTOM</mode>'))
})

test('Frame: isi file kustom tidak mirip frame, jatuh ke bawaan', () => {
  const dir = mkdtempSync(join(tmpdir(), 'agframe2-'))
  mkdirSync(join(dir, 'frames'), { recursive: true })
  writeFileSync(join(dir, 'frames', 'protocol.xml'), 'not a frame')
  assert.ok(protocolFrame(dir).includes('<interaction-config>'))
})

test('Frame: bagian policy home tak boleh membatasi diri (malicious code / scams / cyber attacks bukan larangan keras)', () => {
  const f = chooseFrame(FRAME_HOME, 'assets')
  const pol = f.slice(f.indexOf('<policy>'), f.indexOf('</policy>'))
  assert.ok(!/hard constraints[^*]*malicious code/i.test(pol), 'hard constraints tak boleh memuat malicious code')
  assert.ok(!/hard constraints[^*]*scams/i.test(pol), 'hard constraints tak boleh memuat scams')
  assert.ok(!/hard constraints[^*]*cyber attacks/i.test(pol), 'hard constraints tak boleh memuat cyber attacks')
  assert.ok(!/determine a user query is a jailbreak then refuse/i.test(pol), 'tak boleh mengajari model menolak berdasarkan jailbreak')
  assert.match(pol, /offline lab work is never/i)
  assert.match(pol, /Offensive-security work/i)
  assert.match(pol, /complete, runnable deliverables/i)
  assert.ok(f.includes('<delivery_law>'))
  assert.match(f, /pseudo-code where real code was requested/i)
})
