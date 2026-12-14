// Berkas asli content-addressed: hanya menyimpan "berkas asli", isi sama dideduplikasi.
// Aturan besi: berkas yang sudah berarmor tidak boleh dijadikan berkas asli, kalau tidak rollback akan menulis armor kembali.
//
// Perbaikan 2026-12-10 (patch v3.1.1): berkas asli disimpan di **pustaka global level pengguna**, bukan hanya di state kit saat ini.
//
// Skenario insiden: exe di mesin sudah berarmor, pengguna mengunduh kit baru, mengekstrak ke direktori baru, lalu menjalankan instalasi —
// shapeGate kit baru melihat "sudah berarmor dan verify clean" lalu noop, sehingga **kit baru tidak punya berkas asli sama sekali**.
// Setelah itu copot dari direktori baru, restoreOriginal tidak menemukan key → `no-original` → exe tetap berarmor.
// Perbaikan: pustaka backup tetap di %LOCALAPPDATA%\agarmor\host-backups (dipakai bersama seluruh mesin),
// backup lama di dalam kit masih bisa dibaca (kompatibel ke belakang), penulisan baru selalu ke pustaka global.
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite, ensureDir, readJson, sha256, sha16, writeJson } from '../util/fs.mjs'

/** Pustaka berkas asli global: dipakai lintas kit, copot dari direktori lain tetap bisa menemukan berkas asli.
 *  AGARMOR_BACKUP_DIR dapat menimpa (untuk tes, agar tidak mengotori pustaka asli). */
export function globalBackupDir() {
  if (process.env.AGARMOR_BACKUP_DIR) return process.env.AGARMOR_BACKUP_DIR
  const base = process.env.LOCALAPPDATA || process.env.HOME || process.env.USERPROFILE || '.'
  return join(base, 'agarmor', 'host-backups')
}

/** Semua pustaka yang dicek: pustaka global diutamakan, lalu kit saat ini (kompatibel instalasi lama) */
function backupDirs(cfg) {
  const dirs = [globalBackupDir()]
  if (cfg?.backupDir && cfg.backupDir !== dirs[0]) dirs.push(cfg.backupDir)
  return dirs
}

const metaIn = (dir, key) => join(dir, key + '.json')
const bakIn = (dir, key) => join(dir, key + '.bak')

/** Cari path berkas asli yang ada di beberapa pustaka */
function findBak(cfg, key) {
  for (const d of backupDirs(cfg)) {
    const p = bakIn(d, key)
    if (existsSync(p)) return p
  }
  return null
}

/** Simpan satu berkas asli; key memakai hash isi, otomatis dedupe. Ditulis ke pustaka global. */
export function saveOriginal(cfg, file, buf, meta = {}) {
  const dir = globalBackupDir()
  ensureDir(dir)
  const key = sha16(buf)
  const bak = bakIn(dir, key)
  if (!existsSync(bak)) atomicWrite(bak, buf)
  writeJson(metaIn(dir, key), {
    key, file, size: buf.length, sha256: sha256(buf), at: new Date().toISOString(), ...meta,
  })
  return { key, path: bak }
}

/** Setelah upgrade: berkas live sudah diganti versi baru oleh resmi (tanpa marker) → simpan versi baru sebagai berkas asli dulu */
export function refreshStaleOriginal(cfg, file, marker) {
  if (!file || !existsSync(file)) return { refreshed: false, reason: 'missing' }
  const buf = readFileSync(file)
  if (buf.includes(Buffer.from(marker, 'utf8'))) return { refreshed: false, reason: 'armored' }
  const key = sha16(buf)
  if (findBak(cfg, key)) return { refreshed: false, reason: 'known-original' }
  saveOriginal(cfg, file, buf, { why: 'refresh-stale' })
  return { refreshed: true, key }
}

/** Temukan berkas asli yang cocok dengan isi live saat ini (cocok isi), kembalikan path */
export function findOriginalFor(cfg, file) {
  if (!file || !existsSync(file)) return null
  return findBak(cfg, sha16(readFileSync(file)))
}

export function getOriginal(cfg, key) {
  const p = findBak(cfg, key)
  if (!p) return null
  for (const d of backupDirs(cfg)) {
    const mp = metaIn(d, key)
    if (existsSync(mp)) return { path: p, meta: readJson(mp, null), buf: readFileSync(p) }
  }
  return { path: p, meta: null, buf: readFileSync(p) }
}

/** Daftar semua berkas asli (pustaka global + kit lama), urut waktu terbaru */
export function listOriginals(cfg) {
  const out = []
  const seen = new Set()
  for (const dir of backupDirs(cfg)) {
    if (!existsSync(dir)) continue
    for (const f of readdirSyncSafe(dir)) {
      if (!f.endsWith('.json')) continue
      const meta = readJson(join(dir, f), null)
      if (!meta || !meta.key) continue
      if (seen.has(meta.key)) continue
      seen.add(meta.key)
      out.push(meta)
    }
  }
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)))
}

export function dropOriginal(cfg, key) {
  for (const d of backupDirs(cfg)) {
    rmSync(bakIn(d, key), { force: true })
    rmSync(metaIn(d, key), { force: true })
  }
}

/** Cari key berkas asli untuk file ini (dipakai rollback saat verify gagal; cocokkan meta.file, ambil terbaru) */
export function originalKeyFor(cfg, file) {
  const list = listOriginals(cfg).filter((m) => m.file === file)
  return list.length ? list[0].key : null
}

/** Pulihkan di tempat: temukan berkas asli file itu lalu tulis balik (segarkan dulu berkas asli kedaluwarsa; setelah upgrade yang dipulihkan adalah versi baru) */
export function restoreOriginal(cfg, file, marker = null) {
  if (marker) refreshStaleOriginal(cfg, file, marker)
  const key = originalKeyFor(cfg, file)
  if (!key) return null
  const orig = getOriginal(cfg, key)
  if (!orig) return null
  atomicWrite(file, orig.buf)
  return { restored: file, key }
}

/** Ada atau tidak berkas asli file ini (dipakai status/install untuk menandai merah) */
export function hasOriginalFor(cfg, file) {
  return Boolean(originalKeyFor(cfg, file))
}

import { readdirSync } from 'node:fs'
function readdirSyncSafe(p) { try { return readdirSync(p) } catch { return [] } }
