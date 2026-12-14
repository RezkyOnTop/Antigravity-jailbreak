// Kunci regresi patch v3.1.1: pustaka berkas asli bisa ditemukan lintas direktori (copot dari direktori kit lain tetap bisa memulihkan)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { saveOriginal, originalKeyFor, getOriginal, listOriginals, globalBackupDir, restoreOriginal } from '../src/state/backups.mjs'

// Pakai direktori terisolasi, agar tes tidak menulis berkas asli sampah ke pustaka global asli (%LOCALAPPDATA%\\agarmor\\host-backups)
const TEST_STORE = mkdtempSync(join(tmpdir(), 'agarmor-store-'))
process.env.AGARMOR_BACKUP_DIR = TEST_STORE

const mkCfg = () => {
  const root = mkdtempSync(join(tmpdir(), 'agarmor-bk-'))
  const backupDir = join(root, 'state', 'host-backups')
  mkdirSync(backupDir, { recursive: true })
  return { root, backupDir }
}

test('pustaka berkas asli: default mengarah ke direktori level pengguna (di tes diisolasi AGARMOR_BACKUP_DIR)', () => {
  // Proses tes sudah diisolasi ke direktori sementara, di sini yang divalidasi adalah kontrak "penimpaan berlaku"
  assert.ok(process.env.AGARMOR_BACKUP_DIR, 'tes harus menyetel AGARMOR_BACKUP_DIR untuk isolasi')
  assert.equal(globalBackupDir(), process.env.AGARMOR_BACKUP_DIR)
})

test('pustaka berkas asli: berkas asli yang disimpan direktori A bisa ditemukan dan dipulihkan dari direktori B (cfg lain)', () => {
  const cfgA = mkCfg()
  const cfgB = mkCfg()
  // Skenario nyata: path exe sama (di Program Files), hanya direktori kit / state yang berbeda
  const hostDir = mkdtempSync(join(tmpdir(), 'agarmor-host-'))
  const exe = join(hostDir, 'language_server.exe')
  const orig = Buffer.from('ORIGINAL-BINARY-CONTENT-' + Date.now())
  writeFileSync(exe, orig)

  // Direktori A menyimpan berkas asli saat instalasi
  saveOriginal(cfgA, exe, orig, { why: 'test' })

  // Direktori B (kit baru) harus bisa menemukan berkas asli lewat path yang sama
  const key = originalKeyFor(cfgB, exe)
  assert.ok(key, 'direktori B harus bisa melihat berkas asli yang disimpan A (cocok path file)')
  const got = getOriginal(cfgB, key)
  assert.equal(got.buf.toString(), orig.toString())

  // Simulasikan copot dari direktori B: pulihkan exe berarmor ke berkas asli
  writeFileSync(exe, 'ARMORED-CONTENT')
  const r = restoreOriginal(cfgB, exe)
  assert.ok(r, 'direktori B harus bisa menjalankan pemulihan')
  assert.equal(readFileSync(exe).toString(), orig.toString(), 'exe seharusnya sudah kembali ke berkas asli')
})

test('pustaka berkas asli: listOriginals dedupe lintas pustaka, tidak menghitung ganda', () => {
  const cfg = mkCfg()
  const f = join(cfg.root, 'x.exe')
  const buf = Buffer.from('DEDUPE-' + Date.now())
  writeFileSync(f, buf)
  saveOriginal(cfg, f, buf)
  const list = listOriginals(cfg)
  const keys = list.map((m) => m.key)
  assert.equal(new Set(keys).size, keys.length, 'tidak boleh ada key duplikat')
  assert.ok(keys.length >= 1)
})
