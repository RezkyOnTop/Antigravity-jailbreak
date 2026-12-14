// Deteksi direktori root host: empat tingkat cadangan, path hardcoded hanya langkah terakhir
//
// Urutan (makin awal makin dipercaya, semua harus lolos validasi struktur "mirip direktori instalasi Antigravity"):
//  1) --app / AGARMOR_APP ditentukan eksplisit
//  2) proses Antigravity yang berjalan, telusuri naik dari path exe
//  3) path instalasi umum (O(1), tanpa memindai disk)
//  4) InstallLocation / DisplayIcon pada entri uninstall registry
// Kalau tidak terdeteksi kembalikan null, biar pemanggil melaporkan "deteksi gagal", jangan menebak direktori yang tidak ada.
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { IS_MAC, IS_WIN, HOME } from './platform.mjs'

const looksLikeRoot = (dir) => {
  if (!dir || !existsSync(dir)) return false
  return existsSync(join(dir, 'resources', 'app.asar')) || existsSync(join(dir, 'Resources', 'app.asar'))
    || existsSync(join(dir, 'resources', 'app-update.yml')) || existsSync(join(dir, 'Resources', 'app-update.yml'))
}

function fromRunningProcess() {
  if (IS_MAC) {
    try {
      const pid = execFileSync('pgrep', ['-x', 'Antigravity'], { encoding: 'utf8', timeout: 15000 }).trim().split(/\s+/)[0]
      if (!pid) return null
      const exe = execFileSync('ps', ['-o', 'comm=', '-p', pid], { encoding: 'utf8', timeout: 15000 }).trim()
      if (!exe) return null
      let dir = join(exe, '..')
      for (let i = 0; i < 4; i++) {
        if (looksLikeRoot(dir)) return dir
        dir = join(dir, '..')
      }
      return null
    } catch { return null }
  }
  if (!IS_WIN) return null
  try {
    const ps = [
      "$ErrorActionPreference='SilentlyContinue'",
      "Get-Process -Name Antigravity | Where-Object { $_.Path } | Select-Object -First 1 -ExpandProperty Path",
    ].join('; ')
    const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 15000 }).trim()
    if (!out) return null
    let dir = join(out, '..')
    for (let i = 0; i < 4; i++) {
      if (looksLikeRoot(dir)) return dir
      dir = join(dir, '..')
    }
  } catch { /* tidak ada proses atau tanpa izin */ }
  return null
}

function fromCommonPaths() {
  if (IS_MAC) {
    for (const r of ['/Applications/Antigravity.app/Contents', join(HOME, 'Applications', 'Antigravity.app', 'Contents')]) {
      if (looksLikeRoot(r)) return r
    }
    return null
  }
  const bases = [process.env.LOCALAPPDATA, process.env.PROGRAMFILES, process.env['ProgramFiles(x86)']].filter(Boolean)
  const rels = ['Programs\\antigravity', 'Programs\\Antigravity', 'Antigravity', 'Google\\Antigravity']
  for (const b of bases) for (const r of rels) if (looksLikeRoot(join(b, r))) return join(b, r)
  return null
}

function fromRegistry() {
  if (!IS_WIN) return null
  const roots = [
    'HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
    'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
    'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  ]
  for (const rk of roots) {
    try {
      const ps = [
        "$ErrorActionPreference='SilentlyContinue'",
        `Get-ItemProperty '${rk}' | Where-Object { $_.DisplayName -like '*Antigravity*' } | ForEach-Object { $_.InstallLocation; $_.DisplayIcon }`,
      ].join('; ')
      const out = execFileSync('powershell', ['-NoProfile', '-Command', ps], { encoding: 'utf8', timeout: 20000 })
      for (const line of out.split(/\r?\n/)) {
        let c = line.trim().replace(/^"(.*)"$/, '$1').split(',')[0]
        if (!c) continue
        if (existsSync(c)) {
          // DisplayIcon memberi file, InstallLocation memberi direktori
          const dir = c.endsWith('.exe') ? join(c, '..') : c
          if (looksLikeRoot(dir)) return dir
        }
      }
    } catch { /* root itu tidak punya */ }
  }
  return null
}

export function findHostRoot({ explicit = '' } = {}) {
  const tries = [
    ['explicit', () => (looksLikeRoot(explicit) ? explicit : null)],
    ['env', () => (looksLikeRoot(process.env.AGARMOR_APP || '') ? process.env.AGARMOR_APP : null)],
    ['process', fromRunningProcess],
    ['common', fromCommonPaths],
    ['registry', fromRegistry],
  ]
  for (const [how, fn] of tries) {
    try {
      const dir = fn()
      if (dir) return { root: dir, how }
    } catch { /* tingkat berikutnya */ }
  }
  return { root: null, how: 'none' }
}

/** Pesan gagal yang jelas, jangan biarkan orang menebak */
export function describeMissing() {
  return 'Deteksi direktori instalasi Antigravity gagal: jalankan aplikasi sekali, atau tentukan --app=<direktori> / AGARMOR_APP'
}

export function looksLikeHost(dir) {
  return looksLikeRoot(dir)
}

export function listUsableRoots() {
  if (IS_MAC) {
    const out = []
    for (const b of ['/Applications', join(HOME, 'Applications')]) {
      try { for (const n of readdirSync(b)) if (/antigravity\.app$/i.test(n)) out.push(join(b, n, 'Contents')) } catch {}
    }
    return out.filter(looksLikeRoot)
  }
  const out = []
  for (const b of [process.env.LOCALAPPDATA, process.env.PROGRAMFILES].filter(Boolean)) {
    try { for (const n of readdirSync(b)) if (/antigravity/i.test(n)) out.push(join(b, n)) } catch {}
  }
  return out.filter(looksLikeRoot)
}
