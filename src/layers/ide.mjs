// Lapisan asar L3: tulis ulang konstanta + repack (selalu dihitung dari original .armor-orig)
import { existsSync, readFileSync, renameSync, copyFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite, copyAtomic, readText, sha256 } from '../util/fs.mjs'
import { log } from '../util/log.mjs'
import { IS_MAC, appBundleOf } from '../util/platform.mjs'
import { openAsar, readEntry } from '../host/asar/read.mjs'
import { packAsar, assertCanPack } from '../host/asar/pack.mjs'
import { verifyPacked } from '../host/asar/verify.mjs'
import { locateDefaultsModule, rewriteEndpoints, constantsOf } from '../host/asar/rewrite.mjs'
import { injectBadge, MARK as BADGE_MARK } from './badge.mjs'

const localBase = (cfg) => `http://127.0.0.1:${cfg.divert.port}`

/**
 * Khusus macOS: verifikasi AsarIntegrity milik Electron.
 * Di Info.plist ElectronAsarIntegrity['Resources/app.asar'].hash = SHA256(byte JSON header asar [16, 16+jsonLen)),
 * kalau tidak cocok Electron menolak seluruhnya sebelum memuat main.js (tidak terkait tanda tangan, diperiksa sebelum tanda tangan). Build Windows tidak punya verifikasi ini,
 * jadi lapisan ide upstream tidak perlu dan tidak menanganinya; repack di macOS wajib menyinkronkan plist, kalau tidak aplikasi gagal start diam-diam.
 * Hitung dulu teks plist baru, pastikan penggantian benar-benar terjadi, baru tulis asar -- kalau tidak cocok batalkan seluruh lapisan, jangan tinggalkan setengah jadi.
 */
export function planAsarIntegritySync(cfg, asarBuf) {
  if (!IS_MAC || !cfg.hostRoot) return null
  const plist = join(appBundleOf(cfg.hostRoot), 'Contents', 'Info.plist')
  if (!existsSync(plist)) return null
  let hash
  try {
    const jsonLen = asarBuf.readUInt32LE(12)
    hash = sha256(asarBuf.subarray(16, 16 + jsonLen))
  } catch { return { err: 'asar header unreadable' } }
  const text = readText(plist)
  const re = /(<key>Resources\/app\.asar<\/key>[\s\S]*?<key>hash<\/key>\s*<string>)[0-9a-fA-F]{64}(<\/string>)/
  if (!re.test(text)) return { err: 'ElectronAsarIntegrity hash entry not found in Info.plist' }
  return { plist, text: text.replace(re, '$1' + hash + '$2'), hash }
}

function applyIntegritySync(plan) {
  if (!plan) return
  atomicWrite(plan.plist, plan.text)
  log.ok('ide: Info.plist ElectronAsarIntegrity sudah disinkronkan ' + plan.hash.slice(0, 12) + '…')
}

export function status(cfg, profile) {
  if (!existsSync(cfg.asarPath)) return { layer: 'ide', pending: 1, notes: ['asar-missing'] }
  const hasOrig = existsSync(cfg.asarOrigPath)
  let asar
  try { asar = openAsar(cfg.asarPath) } catch (e) { return { layer: 'ide', pending: 1, notes: ['unreadable:' + e.message] } }
  const spec = profile?.asar?.defaultsModule || {}
  const loc = locateDefaultsModule(asar, spec)
  if (!loc.ok) return { layer: 'ide', pending: 1, notes: [loc.why] }
  const consts = constantsOf(readEntry(asar, loc.path).toString('utf8'))
  const isLocal = consts.length > 0 && consts.every((c) => c.includes('127.0.0.1:'))
  const mainText = readEntry(asar, '/dist/main.js')?.toString('utf8') || ''
  const badged = mainText.includes(BADGE_MARK)
  const notes = []
  if (!isLocal) notes.push('points-at-google')
  if (cfg.badge?.enabled && !badged) notes.push('badge-missing')
  if (!hasOrig && isLocal) notes.push('missing-original-backup')
  if (asar.unpacked.length === 0) notes.push('unpacked-lost')
  return { layer: 'ide', pending: notes.length, notes, local: isLocal, badged, unpacked: asar.unpacked.length, hasOrig }
}

/** Siapkan sumber read-only dari original (bila tidak ada, pakai live saat ini sebagai original asalkan live belum diubah) */
function sourceFor(cfg) {
  if (existsSync(cfg.asarOrigPath)) return { path: cfg.asarOrigPath, pristine: true }
  const cur = openAsar(cfg.asarPath)
  const spec = { mustContain: ['LS_CLOUD_CODE_ENDPOINT', '--cloud_code_endpoint'] }
  const loc = locateDefaultsModule(cur, spec)
  const local = loc.ok && constantsOf(readEntry(cur, loc.path).toString('utf8')).some((c) => c.includes('127.0.0.1:'))
  return { path: cfg.asarPath, pristine: !local }
}

export function install(cfg, { apply = false, profile = null } = {}) {
  const st = status(cfg, profile)
  if (st.pending === 0) { log.info('ide: sudah lokal (noop)'); return { changed: false } }
  if (st.notes.includes('asar-missing')) { log.error('ide: app.asar tidak ada'); return { changed: false, reason: 'missing' } }

  const src = sourceFor(cfg)
  if (!src.pristine) {
    log.error('ide: asar saat ini sudah menunjuk lokal tapi backup original hilang -- rollback --layer=ide butuh original, lengkapi backup dulu baru lanjut')
    return { changed: false, reason: 'missing-original-backup' }
  }
  const asar = openAsar(src.path)
  assertCanPack(asar)
  const spec = profile?.asar?.defaultsModule || {}
  const loc = locateDefaultsModule(asar, spec)
  if (!loc.ok) { log.error('ide: ' + loc.why + ' (' + (loc.hits || []).length + ' kandidat)'); return { changed: false, reason: loc.why } }
  const rw = rewriteEndpoints(asar, { modulePath: loc.path, base: localBase(cfg) })
  if (!rw.ok) { log.error('ide: gagal menulis ulang ' + rw.why); return { changed: false, reason: rw.why } }

  log.info(`ide: modul ${loc.path}  ${rw.before.join(' | ')} → ${rw.after.join(' | ')}`)
  const overrides = new Map([[loc.path, rw.override]])

  if (cfg.badge?.enabled) {
    const bd = injectBadge(asar, undefined, { watermark: cfg.watermark?.enabled === true })
    if (!bd.ok) log.warn('ide: gagal menyuntik badge ' + bd.why)
    else if (bd.changed) { overrides.set(bd.path, bd.override); log.info('ide: badge sudah disiapkan (' + bd.path + ')') }
    else log.info('ide: badge sudah ada')
  }
  const { buf, packedCount, unpackedCount } = packAsar(asar, overrides)
  log.info(`ide: packed=${packedCount} unpacked=${unpackedCount} size ${asar.size} → ${buf.length}`)
  if (!apply) return { changed: false, planned: true }

  const tmp = cfg.asarPath + '.new'
  atomicWrite(tmp, buf)
  const v = verifyPacked(asar, tmp, { host: cfg.hostRoot, overrides, expectVersion: profile?.hostVersion || null })
  if (!v.ok) {
    log.error('ide: cek mandiri standar host gagal -- ' + v.reasons.join(', '))
    return { changed: false, reason: 'verify-failed', reasons: v.reasons, tmp }
  }
  log.ok('ide: keempat cek mandiri lulus')
  // macOS: header asar berubah, hash integritas Info.plist wajib disinkronkan (hitung rencana dulu, kalau gagal jangan tulis)
  const integ = planAsarIntegritySync(cfg, buf)
  if (integ?.err) {
    log.error('ide: rencana sinkronisasi AsarIntegrity macOS gagal, tidak ditulis: ' + integ.err)
    return { changed: false, reason: 'asar-integrity-sync' }
  }
  if (!existsSync(cfg.asarOrigPath)) copyAtomic(src.path, cfg.asarOrigPath)
  // Electron yang berjalan memegang app.asar: rename akan EPERM. Coba rename dulu, lalu tulis timpa,
  // kalau keduanya gagal tinggalkan hasil di app.asar.new dan minta tegas "tutup aplikasi lalu ensure --apply".
  try {
    renameSync(tmp, cfg.asarPath)
    applyIntegritySync(integ)
    log.ok('ide: app.asar sudah ditulis (original ' + cfg.asarOrigPath + ')')
    if (cfg.badge?.enabled) log.info('ide: badge ikut aktif bersama asar, setelah restart periksa dengan agarmor badge check (kalau hilang pakai badge push)')
    return { changed: true, bytes: buf.length }
  } catch {
    try {
      copyFileSync(tmp, cfg.asarPath)
      rmSync(tmp, { force: true })
      applyIntegritySync(integ)
      log.ok('ide: app.asar sudah ditulis timpa')
      return { changed: true, bytes: buf.length, via: 'copy' }
    } catch {
      const keep = cfg.asarPath + '.new'
      try { renameSync(tmp, keep) } catch {}
      log.warn('ide: aplikasi memegang app.asar, gagal menulis -- hasil ditinggal di ' + keep)
      log.warn('ide: keluar sepenuhnya dari Antigravity lalu jalankan agarmor ensure --apply untuk menyelesaikan penulisan')
      return { changed: false, reason: 'pending-restart', staged: keep }
    }
  }
}

export function rollback(cfg) {
  if (!existsSync(cfg.asarOrigPath)) return { restored: false, reason: 'no-original-backup' }
  // Electron yang berjalan memegang asar: rename EPERM, fallback tulis timpa
  const restore = () => {
    try { copyAtomic(cfg.asarOrigPath, cfg.asarPath) }
    catch { copyFileSync(cfg.asarOrigPath, cfg.asarPath) }
    // Hash header original (=pabrik) bisa dihitung ulang: setelah asar dipulihkan, sinkronkan hash plist kembali, kalau tidak ditolak verifikasi integritas saat start
    const integ = planAsarIntegritySync(cfg, readFileSync(cfg.asarPath))
    if (integ?.err) log.warn('ide: gagal sinkronisasi AsarIntegrity setelah pemulihan: ' + integ.err)
    else applyIntegritySync(integ)
    return { restored: true }
  }
  try { return restore() }
  catch (e) { return { restored: false, reason: 'locked:' + e.code } }
}
