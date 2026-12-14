// Lapisan biner L5: patch sama panjang (marker idempoten, original content-addressed, auto-restore bila verify gagal)
import { existsSync, readFileSync, renameSync, copyFileSync, rmSync, chmodSync, openSync, readSync, closeSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { atomicWrite, sha256, writeJson } from '../util/fs.mjs'
import { log } from '../util/log.mjs'
import { applyEdits, diffRanges, changesWithin, resolveOverlaps } from '../util/bytes.mjs'
import { planEdits } from '../host/anchors.mjs'
import { guidelineEdits, renameEdits, scanGuidelines, rollbackTable } from './guidelines.mjs'
import { verifyBinary } from '../host/verify.mjs'
import { shapeGate, OWN_MARKER_DEFAULT } from '../host/profile.mjs'
import { saveOriginal, restoreOriginal, refreshStaleOriginal, getOriginal, originalKeyFor } from '../state/backups.mjs'
import { clearStamp, writeStamp } from '../state/stamp.mjs'
import { IS_MAC, adhocSignFile } from '../util/platform.mjs'
export const BINARY_LAYER = true

export function status(cfg, profile) {
  if (!existsSync(cfg.binaryPath)) return { layer: 'binary', pending: 1, notes: ['binary-missing'] }
  const buf = readFileSync(cfg.binaryPath)
  const g = shapeGate(cfg, profile, buf)
  const v = verifyBinary(cfg, profile)
  const notes = [...g.problems]
  if (g.shape === 'foreign') notes.push('need-reanchor')
  if (g.shape === 'foreign-armor') notes.push('foreign-armor')
  if (g.shape === 'armored-residual' && !v.clean) notes.push('residual:' + g.pending)
  // Belum berarmor juga berarti pending: reasons dari verify adalah celahnya (marker hilang / titik jangkar masih ada)
  if (!v.clean && !['foreign', 'foreign-armor'].includes(g.shape)) notes.push(...v.reasons.slice(0, 3))
  // Sudah berarmor tapi pustaka original tidak punya original -> copot tidak akan bisa restore, wajib dilaporkan
  if (g.armored && !originalKeyFor(cfg, cfg.binaryPath)) notes.push('no-original')
  return { layer: 'binary', pending: notes.length, notes, shape: g.shape, covered: g.pending, total: g.total }
}

/** Cek mandiri hidup: file hasil patch dijalankan dulu dengan `--stamp`, rc!=0 berarti patch rusak */
export function stampCheck(exePath, { timeoutMs = 15000 } = {}) {
  let target = exePath
  let cleanupPath = null
  if (IS_MAC) {
    // Salinan hasil atomicWrite tidak punya bit eksekusi, tambahkan dulu (tmp ini nanti di-rename ke bundle, tetap 755).
    try { chmodSync(exePath, 0o755) } catch {}
    // Di arm64, Mach-O dengan tanda tangan tidak valid langsung dibunuh kernel, jadi cek mandiri harus menjalankan salinan yang sudah ditandatangani;
    // tapi menandatangani tmp langsung membuat file bertambah panjang (ukuran blob tanda tangan beda) dan merusak invarian sama panjang seluruh repo, verify langsung rollback.
    // Cara benar: tandatangani salinan sekali pakai untuk menjalankan --stamp, tmp sendiri tetap tidak bertanda tangan dan sama panjang, lalu codesign --deep tingkat bundle menandatangani semuanya.
    if (isMachO(exePath)) {
      cleanupPath = exePath + '.stamptest'
      try {
        copyFileSync(exePath, cleanupPath)
        chmodSync(cleanupPath, 0o755)
        adhocSignFile(cleanupPath)
        target = cleanupPath
      } catch { cleanupPath = null; target = exePath }
    }
  }
  try {
    const out = execFileSync(target, ['--stamp'], { timeout: timeoutMs, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
    return { ok: true, out: String(out).trim().split('\n')[0] || 'ok' }
  } catch (e) {
    return { ok: false, err: (e.stderr || e.message || '').toString().slice(0, 200) }
  } finally {
    if (cleanupPath) { try { rmSync(cleanupPath, { force: true }) } catch {} }
  }
}

function isMachO(p) {
  let fd
  try {
    fd = openSync(p, 'r')
    const b = Buffer.alloc(4)
    readSync(fd, b, 0, 4, 0)
    const magics = ['feedfacf', 'cffaedfe', 'cafebabe', 'bebafeca']
    return magics.includes(b.toString('hex'))
  } catch { return false } finally { if (fd !== undefined) { try { closeSync(fd) } catch {} } }
}

function swapInto(cfg, tmp, { force = false } = {}) {
  // exe yang sedang berjalan mengunci file: coba rename berulang (cara paket referensi), lalu tulis timpa, terakhir tinggalkan .new menunggu restart.
  // 2026-12-10: retry dinaikkan dari 8x400ms ke 20x700ms (sekitar 14 detik). Pohon proses anak Electron sering
  // baru melepas handle exe beberapa detik setelah proses induk; jendela 3.2 detik yang lama tidak cukup di mesin lambat,
  // hasilnya kena locked dan meninggalkan "language_server.exe belum berarmor". Saat --force, bunuh dulu proses sisa lalu ulangi.
  // Di macOS rename juga bisa EPERM saat file dipakai, ditangani oleh retry yang sama.
  for (let i = 0; i < 20; i++) {
    try { renameSync(tmp, cfg.binaryPath); return 'renamed' } catch { sleepSync(700) }
    if (force && i === 6) killHostTree()
  }
  for (let i = 0; i < 8; i++) {
    try { copyFileSync(tmp, cfg.binaryPath); rmSync(tmp, { force: true }); return 'copied' } catch { sleepSync(700) }
  }
  return 'locked'
}

/** Jaring --force: bunuh proses host sisa termasuk pohon proses anak (per platform) */
function killHostTree() {
  if (process.platform === 'darwin') {
    for (const n of ['Antigravity', 'language_server']) {
      try { execFileSync('pkill', ['-9', '-f', n], { stdio: 'ignore', timeout: 15000 }) } catch { /* prosesnya tidak ada (pkill balik 1 bila tak ada yang cocok) */ }
    }
    return
  }
  for (const n of ['Antigravity.exe', 'language_server.exe']) {
    try { execFileSync('taskkill', ['/F', '/T', '/IM', n], { stdio: 'ignore', timeout: 15000 }) } catch { /* prosesnya tidak ada */ }
  }
}

function sleepSync(ms) {
  try { execFileSync(process.execPath, ['-e', `Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,${ms})`], { stdio: 'ignore' }) } catch { /* sebisanya */ }
}

export function install(cfg, { apply = false, profile, force = false } = {}) {
  const marker = profile?.binary?.marker || OWN_MARKER_DEFAULT
  let buf = readFileSync(cfg.binaryPath)
  let g = shapeGate(cfg, profile, buf)

  if (g.shape === 'foreign' && !force) { log.error('binary: bentuk foreign, jalankan reanchor dulu'); return { changed: false, reason: 'need-reanchor' } }
  if (g.shape === 'foreign-armor' && !force) { log.error('binary: terdeteksi armor asing, butuh --force-foreign'); return { changed: false, reason: 'foreign-armor' } }
  if (g.shape === 'armored' && verifyBinary(cfg, profile).clean) {
    // Sudah berarmor dan utuh -> tidak ada yang perlu dilakukan. Tapi pastikan **pustaka original punya original exe untuk mesin ini**,
    // kalau tidak, copot dari direktori hasil ekstrak baru akan melaporkan no-original dan exe tertinggal dalam keadaan berarmor (terbukti di v3.1.1).
    const hasOrig = Boolean(originalKeyFor(cfg, cfg.binaryPath))
    if (!hasOrig) {
      log.warn('binary: sudah berarmor tapi pustaka original tidak punya original yang cocok -- copot tidak akan bisa restore exe')
      log.warn('        Tindakan: pakai copot.cmd untuk kembali ke versi resmi, lalu pasang ulang; atau taruh language_server.exe resmi kembali ke resources\\bin')
      return { changed: false, reason: 'no-original', warning: true }
    }
    log.info('binary: sudah berarmor & bersih (noop)')
    return { changed: false }
  }

  // Keadaan setengah patch: restore original dulu lalu patch ulang (kalau tidak, spasi terisi dua kali)
  let origKey = originalKeyFor(cfg, cfg.binaryPath)
  if (g.armored && !verifyBinary(cfg, profile).clean) {
    log.warn('binary: sudah berarmor tapi ada residual, restore original dulu lalu patch ulang')
    const orig = origKey ? getOriginal(cfg, origKey) : null
    if (!orig) { log.error('binary: original tidak ditemukan, jalankan rollback --layer=binary dulu'); return { changed: false, reason: 'no-original' } }
    if (apply) { atomicWrite(cfg.binaryPath, orig.buf); buf = orig.buf; g = shapeGate(cfg, profile, buf) }
    else buf = orig.buf
  }

  const plan = planEdits(buf, profile)
  const r = plan.report

  // Klausul batasan resmi: seluruh kalimat diisi spasi + template system prompt resmi dinonaktifkan.
  // Digabung dengan edit titik jangkar lalu selesaikan tumpang tindih sekali, tulis sekali (hindari mengisi ulang tempat yang sudah berisi spasi).
  const gd = guidelineEdits(buf)
  const rn = renameEdits(buf)
  const merged = resolveOverlaps([...plan.edits, ...gd.edits, ...rn.edits])
  plan.edits = merged.edits
  plan.report.overlapsDropped += merged.dropped
  plan.report.overlapsClipped += merged.clipped
  log.info(`binary: klausul kalimat=${gd.edits.length}(lewati ${gd.report.misses.length}) rename=${rn.edits.length}(lewati ${rn.report.misses.length})`)
  log.info(`binary: shape=${g.shape} block=${r.block.ok ? 'fit ' + r.block.span + 'B' : r.block.why}`)
  log.info(`binary: tingkat kalimat ${r.sentences}(lewati ${r.sentenceSkipped})  string tetap ${r.fixed}(lewati ${r.fixedSkipped})  tingkat baris ${r.line}(lewati ${r.lineSkipped})`)
  log.info(`binary: overlap dropped=${r.overlapsDropped} clipped=${r.overlapsClipped}  total edit ${plan.edits.length}`)
  if (r.misses.length) { log.warn('binary: terlewat ' + r.misses.length + ' entri: ' + r.misses.slice(0, 5).join(' / ')); }
  if (!plan.edits.length) { log.error('binary: tidak ada edit yang bisa dipatch'); return { changed: false, reason: 'no-edits' } }
  if (!apply) return { changed: false, planned: true, edits: plan.edits.length }

  const { out, applied, unfit } = applyEdits(buf, plan.edits)
  if (unfit) log.warn('binary: setelah pemangkasan ' + unfit + ' entri tidak muat')

  // Tabel rollback: catat tiap rentang yang diisi spasi, saat restore isi ulang teks asli sesuai tabel
  const gdRollback = rollbackTable(buf, plan.edits.filter((e) => e.label))
  try {
    writeJson(join(cfg.stateDir, 'guidelines-rollback.json'), {
      at: new Date().toISOString(), source: cfg.binaryPath, edits: gdRollback,
    })
  } catch (e) { log.warn('binary: gagal menulis tabel rollback ' + e.message) }

  const gdScan = scanGuidelines(out)
  if (!gdScan.clean) log.warn('binary: residual klausul ' + JSON.stringify(gdScan.sentencesLeft) + ' template=' + gdScan.templatesLeft)
  const d = diffRanges(buf, out)
  if (!d.sameLength) { log.error('binary: panjang berubah (invarian sama panjang rusak)'); return { changed: false, reason: 'length-changed' } }
  const outside = changesWithin(d, plan.edits)
  if (outside.length) { log.warn('binary: mengubah ' + outside.length + ' rentang di luar rencana') }

  // Original: simpan dulu saat belum berarmor (content-addressed); kalau sudah berarmor pertahankan original lama
  if (!g.armored) {
    refreshStaleOriginal(cfg, cfg.binaryPath, marker)
    origKey = saveOriginal(cfg, cfg.binaryPath, buf, { why: 'pre-binary' }).key
  }

  const tmp = cfg.binaryPath + '.new'
  atomicWrite(tmp, out)

  // Sebelum menulis, buktikan exe ini masih bisa jalan (--stamp adalah saklar info build bawaan host)
  const st = stampCheck(tmp)
  if (!st.ok) {
    log.error('binary: cek mandiri --stamp gagal, tidak diganti. ' + (st.err || ''))
    try { rmSync(tmp, { force: true }) } catch {}
    return { changed: false, reason: 'stamp-failed' }
  }
  log.ok('binary: cek mandiri --stamp lulus (' + st.out + ')')

  const how = swapInto(cfg, tmp, { force })
  if (how === 'locked') {
    log.error('binary: tidak bisa menulis (language_server memegang exe) -- keluar dari Antigravity lalu jalankan ensure --apply')
    return { changed: false, reason: 'locked', staged: tmp }
  }
  log.ok(`binary: sudah ditulis (${how}), ${applied} entri / ${d.bytes} byte`)

  const v = verifyBinary(cfg, profile, { planned: { edits: plan.edits, original: buf } })
  if (!v.clean) {
    log.error('binary: verify gagal -- restore otomatis. ' + v.reasons.join(', '))
    const orig = origKey ? getOriginal(cfg, origKey) : null
    if (orig) { atomicWrite(cfg.binaryPath, orig.buf); log.warn('binary: sudah rollback ke original') }
    return { changed: true, reason: 'verify-failed', reasons: v.reasons }
  }
  writeStamp(cfg, { layers: { binary: { hash: sha256(out), version: profile.hostVersion } } })
  log.ok('binary: verify bersih')
  log.warn('binary: perlu restart Antigravity agar berlaku')
  return { changed: true, edits: applied }
}

export function rollback(cfg, profile) {
  const marker = profile?.binary?.marker || OWN_MARKER_DEFAULT
  const hit = restoreOriginal(cfg, cfg.binaryPath, marker)
  if (!hit) return { restored: false, reason: 'no-original' }
  // restoreOriginal memakai atomicWrite: di macOS bit eksekusi hilang, kembalikan (tanda tangan ulang bundle dilakukan di lapisan CLI)
  if (IS_MAC) { try { chmodSync(cfg.binaryPath, 0o755) } catch {} }
  clearStamp(cfg)
  return { restored: true }
}

function sha256OriginalKey(cfg) {
  const buf = existsSync(cfg.binaryPath) ? readFileSync(cfg.binaryPath) : null
  return buf ? sha256(buf).slice(0, 16) : ''
}
