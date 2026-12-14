// Abstraksi platform (port macOS): upstream hanya mendukung Windows, di sini perbedaan platform disatukan di satu tempat.
// Perilaku Windows tetap; cabang darwin hanya aktif saat process.platform==='darwin'.
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'

export const IS_MAC = process.platform === 'darwin'
export const IS_WIN = process.platform === 'win32'
export const HOME = homedir()

/** 'Antigravity.exe' -> 'Antigravity' (nama proses macOS tanpa akhiran .exe) */
export const shortName = (name) => String(name || '').replace(/\.exe$/i, '')

/** Turunkan path .app bundle dari direktori Contents (kembalikan apa adanya bila bukan mac atau bukan bundle) */
export function appBundleOf(hostRoot) {
  if (!hostRoot) return hostRoot
  return basename(hostRoot) === 'Contents' ? dirname(hostRoot) : hostRoot
}

/** Tanda tangan ad-hoc satu file Mach-O (di arm64 executable tanpa tanda tangan/tanda tangan tidak valid langsung dibunuh kernel). */
export function adhocSignFile(file) {
  if (!IS_MAC || !file) return { ok: false, skipped: true }
  try {
    execFileSync('codesign', ['--force', '--sign', '-', file], { stdio: 'ignore', timeout: 120000 })
    return { ok: true }
  } catch (e) {
    return { ok: false, err: e.message }
  }
}

/**
 * Setelah app.asar / language_server / app-update.yml diubah, tanda tangan kode bundle tidak valid seluruhnya,
 * tanpa tanda tangan ulang aplikasi tidak bisa start — langkah ini tidak ada di Windows, di macOS merupakan prasyarat keras.
 * Hanya berlaku untuk .app bundle asli; direktori sementara di unit test (hostRoot bukan Contents/Pods) langsung dilewati.
 *
 * Perhatikan urutan: language_server adalah Mach-O mandiri di Resources/bin, `codesign --deep` hanya memperlakukannya sebagai
 * resource yang dibungkus ke CodeResources, tidak memberi tanda tangannya sendiri — file masih menyimpan tanda tangan lama Google tetapi isinya sudah berubah,
 * AMFI langsung SIGKILL saat Electron spawn (Startup failed: Language server exited ... signal=SIGKILL).
 * Jadi harus ditandatangani ad-hoc terpisah dulu, baru --deep menandatangani bundle untuk membungkus tanda tangan baru.
 */
export function signAppBundle(cfg) {
  if (!IS_MAC || !cfg?.hostRoot) return { ok: false, skipped: true }
  const bundle = appBundleOf(cfg.hostRoot)
  if (!bundle.endsWith('.app')) return { ok: false, skipped: true }
  if (!existsSync(join(bundle, 'Contents', 'MacOS'))) return { ok: false, skipped: true }
  if (cfg.binaryPath && existsSync(cfg.binaryPath)) {
    const ls = adhocSignFile(cfg.binaryPath)
    if (!ls.ok) return { ok: false, bundle, err: 'tanda tangan terpisah language_server gagal: ' + ls.err }
  }
  try {
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle], { stdio: 'ignore', timeout: 300000 })
    return { ok: true, bundle }
  } catch (e) {
    return { ok: false, bundle, err: e.message }
  }
}
