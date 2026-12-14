// Pembekuan updater: arahkan app-update.yml ke 127.0.0.1:1 supaya auto-update tidak bisa memasang, armor tidak tersapu upgrade versi
//
// Tiga pelajaran pahit dari paket referensi, semuanya dipertahankan:
//  1) PRISTINE hanya dibuat sekali -- saat pembekuan kedua yml sudah beku, backup ulang berarti menyimpan keadaan beku sebagai pabrik, unfreeze tidak akan pernah berhasil
//  2) Lepas read-only sebelum menulis (kunci dari pembekuan sebelumnya)
//  3) Baca ulang setelah menulis, pembekuan palsu langsung dilaporkan
import { cpSync, existsSync, rmSync, unlinkSync, chmodSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { atomicWrite, copyAtomic, readText } from '../util/fs.mjs'
import { log } from '../util/log.mjs'
import { IS_MAC, IS_WIN, HOME } from '../util/platform.mjs'

export const FROZEN_URL = 'http://127.0.0.1:1/manifest/'
const FROZEN_RE = /^url:\s*http:\/\/127\.0\.0\.1/m
const UPDATE_DOMAIN = 'antigravity-hub-auto-updater-974169037036.us-central1.run.app'
const HOSTS_MARK = '# AG-ARMOR freeze'

/** app-update.yml: Windows di resources/, macOS di Resources/; kedua kapitalisasi diperiksa */
export const ymlPath = (cfg) => {
  const cands = IS_MAC
    ? [join(cfg.hostRoot || '', 'Resources', 'app-update.yml'), join(cfg.hostRoot || '', 'resources', 'app-update.yml')]
    : [join(cfg.hostRoot || '', 'resources', 'app-update.yml')]
  return cands.find((p) => existsSync(p)) || cands[0]
}
const pristinePath = (cfg) => join(cfg.stateDir, 'update-freeze-PRISTINE', 'app-update.yml.orig')
const pendingDir = (cfg) => IS_MAC
  ? join(HOME, 'Library', 'Caches', 'com.google.antigravity.ShipIt', 'pending')
  : join(process.env.LOCALAPPDATA || '', 'antigravity-updater', 'pending')
const hostsPath = () => IS_MAC ? '/etc/hosts' : join(process.env.WINDIR || 'C:\\Windows', 'System32', 'drivers', 'etc', 'hosts')

export function status(cfg) {
  const p = ymlPath(cfg)
  if (!existsSync(p)) return { layer: 'update', pending: 0, frozen: null, notes: ['yml-missing'] }
  const t = readText(p)
  const frozen = FROZEN_RE.test(t)
  const hasPristine = existsSync(pristinePath(cfg))
  const want = cfg.freeze?.enabled !== false
  const notes = []
  if (frozen) notes.push('frozen')
  if (!frozen && want) notes.push('should-freeze')
  if (frozen && !hasPristine) notes.push('missing-pristine')
  return { layer: 'update', pending: FROZEN_RE.test(t) === Boolean(want) ? (hasPristine || !want ? 0 : 1) : 1, frozen, hasPristine, notes }
}

function setReadonly(p, ro) {
  if (IS_MAC) {
    try { chmodSync(p, ro ? 0o444 : 0o644); return true } catch { return false }
  }
  try {
    const fs = require_fs()
    // Windows: pakai saklar atribut (node tidak punya semantik chmod read-only, hanya bisa lewat attrib)
    fs.execFileSync('attrib', [ro ? '+R' : '-R', p], { stdio: 'ignore' })
    return true
  } catch { return false }
}

function require_fs() {
  return { execFileSync: execFileSyncRef }
}
import { execFileSync as execFileSyncRef } from 'node:child_process'

export function freeze(cfg, { apply = false, withHosts = false, withAcl = false } = {}) {
  const p = ymlPath(cfg)
  if (!existsSync(p)) { log.error('update: app-update.yml tidak ada'); return { ok: false, reason: 'yml-missing' } }

  setReadonly(p, false)
  const orig = readText(p)
  const alreadyFrozen = FROZEN_RE.test(orig)

  // PRISTINE: dibuat hanya saat "belum beku" dan belum ada snapshot, sekali dibuat tidak pernah ditimpa
  const pr = pristinePath(cfg)
  if (!existsSync(pr)) {
    if (alreadyFrozen) log.warn('update: yml sudah beku, teks asli pabrik tidak bisa ditentukan, lewati pembuatan PRISTINE')
    else { log.info('update: membuat snapshot pabrik ' + pr); if (apply) copyAtomic(p, pr) }
  } else log.info('update: snapshot pabrik sudah ada (sumber otoritatif unfreeze tidak berubah)')

  const next = orig.replace(/^url:.*$/m, 'url: ' + FROZEN_URL)
  const finalText = next === orig && !/^url:/m.test(orig) ? orig.trimEnd() + '\nurl: ' + FROZEN_URL + '\n' : next
  log.info('update: target pembekuan url=' + FROZEN_URL)
  if (!apply) return { ok: true, planned: true }

  atomicWrite(p, finalText)
  const back = readText(p)
  if (!FROZEN_RE.test(back)) { log.error('update: validasi baca ulang gagal (mungkin sedang dipakai/dipulihkan)'); return { ok: false, reason: 'readback-failed' } }
  log.ok('update: validasi baca ulang lulus')
  setReadonly(p, true)

  // Pindahkan paket instalasi pending, cegah instalasi senyap berikutnya
  const pend = pendingDir(cfg)
  if (existsSync(pend)) {
    const dst = join(cfg.stateDir, 'update-freeze-pending', String(Date.now()))
    try { copyAtomicDir(pend, dst); rmSync(pend, { recursive: true, force: true }); log.ok('update: pending sudah dipindah -> ' + dst) } catch (e) { log.warn('update: gagal memindahkan pending ' + e.message) }
  }

  if (withHosts) blockUpdateHost({ apply })
  if (withAcl) denyWrite(p, { apply })
  return { ok: true, frozen: true }
}

/** Pengerasan opsional: arahkan domain update ke 127.0.0.1 di hosts (butuh admin, tanpa admin hanya peringatan) */
export function blockUpdateHost({ apply = false } = {}) {
  const hosts = hostsPath()
  if (!existsSync(hosts)) { log.warn('update: hosts tidak ada, dilewati'); return { ok: false, reason: 'no-hosts' } }
  const cur = readText(hosts)
  if (cur.includes(UPDATE_DOMAIN)) { log.info('update: hosts sudah diblokir (idempoten)'); return { ok: true, already: true } }
  if (!apply) { log.info('update: akan menulis hosts -> 127.0.0.1 ' + UPDATE_DOMAIN); return { ok: true, planned: true } }
  try {
    atomicWrite(hosts, cur.trimEnd() + '\n127.0.0.1 ' + UPDATE_DOMAIN + ' ' + HOSTS_MARK + '\n')
    log.ok('update: domain update sudah diblokir di hosts')
    return { ok: true, changed: true }
  } catch (e) {
    log.warn('update: gagal menulis hosts (kemungkinan besar bukan admin)' + e.message)
    return { ok: false, reason: 'hosts-denied' }
  }
}

/** Saat unfreeze buang baris hosts yang kita tambahkan (hanya baris bertanda) */
export function unblockUpdateHost({ apply = false } = {}) {
  const hosts = hostsPath()
  if (!existsSync(hosts)) return { ok: false, reason: 'no-hosts' }
  const cur = readText(hosts)
  if (!cur.includes(HOSTS_MARK)) return { ok: true, already: true }
  if (!apply) { log.info('update: akan membuang baris blokir hosts'); return { ok: true, planned: true } }
  try {
    const next = cur.split(/\r?\n/).filter((l) => !l.includes(HOSTS_MARK)).join('\n').trimEnd() + '\n'
    atomicWrite(hosts, next)
    log.ok('update: baris blokir hosts sudah dibuang')
    return { ok: true, changed: true }
  } catch (e) { log.warn('update: gagal membuang baris hosts ' + e.message); return { ok: false, reason: 'hosts-denied' } }
}

/** Pengerasan opsional: ACL tolak-tulis (butuh admin), dilepas saat unfreeze
 *
 * Hanya tolak dua izin "tulis data / append", **jangan tolak seluruh (W)**: W mencakup Synchronize,
 * setelah ditolak, Node membuka dengan readFileSync langsung EPERM (PowerShell justru bisa membaca, mudah disangka aman). */
function denyWrite(file, { apply = false } = {}) {
  if (!IS_WIN) return // icacls adalah semantik ACL Windows, macOS tidak memakai pengerasan ini
  const user = process.env.USERNAME || ''
  if (!apply) { log.info('update: akan menambah ACL tolak-tulis ' + file); return }
  try {
    execFileSync('icacls', [file, '/deny', user + ':(WD)'], { stdio: 'ignore' })
    execFileSync('icacls', [file, '/deny', user + ':(AD)'], { stdio: 'ignore' })
    log.ok('update: ACL tolak-tulis ditambahkan (' + user + ', hanya tulis/append)')
  } catch (e) { log.warn('update: gagal menambah ACL tolak-tulis (kemungkinan besar bukan admin)' + e.message) }
}

function allowWrite(file) {
  if (!IS_WIN) return
  const user = process.env.USERNAME || ''
  try { execFileSync('icacls', [file, '/remove:d', user], { stdio: 'ignore' }); log.ok('update: ACL tolak-tulis dilepas') } catch { /* memang tidak ada */ }
}

export function unfreeze(cfg, { apply = false } = {}) {
  const p = ymlPath(cfg)
  const pr = pristinePath(cfg)
  if (!existsSync(pr)) return { ok: false, reason: 'no-pristine' }
  log.info('update: unfreeze -> restore teks asli pabrik')
  if (!apply) return { ok: true, planned: true }
  setReadonly(p, false)
  allowWrite(p)
  unblockUpdateHost({ apply })
  copyAtomic(pr, p)
  const back = readText(p)
  if (FROZEN_RE.test(back)) { log.error('update: setelah dipulihkan masih beku (pristine mungkin salah catat)'); return { ok: false, reason: 'still-frozen' } }
  log.ok('update: sudah unfreeze')
  return { ok: true, frozen: false }
}

function copyAtomicDir(src, dst) {
  cpSync(src, dst, { recursive: true })
}

export function clearPristine(cfg) {
  try { unlinkSync(pristinePath(cfg)) } catch {}
}
