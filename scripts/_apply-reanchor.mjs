// Terapkan tabel tambat ulang ke profil versi saat ini, setelah tiap entri lolos validasi ketat (host hanya dibaca)
//
// Pemakaian: node scripts/_apply-reanchor.mjs [--rebuild] [--apply]
// Tabelnya ada di profiles/_tables/<versi host>.reanchor.mjs; kalau tabelnya tidak ada, tidak ada kerjaan
// Tanpa --apply hanya validasi dan pratinjau, tidak menulis profil.
import { readFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { loadConfig, profilePath } from '../src/util/paths.mjs'
import { readJson, writeJson } from '../src/util/fs.mjs'
import { lineBounds } from '../src/util/bytes.mjs'
import { hostVersion } from '../src/util/paths.mjs'
import { applyAccepted, saveProfile } from '../src/host/reanchor/accept.mjs'
import { getOriginal, originalKeyFor } from '../src/state/backups.mjs'


const cfg = loadConfig()
const apply = process.argv.includes('--apply')
const version = hostVersion(cfg.hostRoot)
const tableUrl = new URL('../profiles/_tables/' + version + '.reanchor.mjs', import.meta.url)
const { ENTRIES } = await import(tableUrl).catch(() => ({ ENTRIES: [] }))
if (!ENTRIES.length) { console.error('tidak ada tabel tambat ulang: profiles/_tables/' + version + '.reanchor.mjs'); process.exit(2) }
const path = profilePath(cfg, version)
// --rebuild: buat ulang profil dari tabel carried lalu jalankan ulang (idempoten, bisa diiterasi berkali-kali)
if (process.argv.includes('--rebuild')) {
  rmSync(path, { force: true })
  execFileSync(process.execPath, ['scripts/build-profile.mjs'], { stdio: 'inherit' })
}
const profile = readJson(path, null)
if (!profile) { console.error('no profile: ' + path); process.exit(2) }

// Validasi selalu terhadap file asli (probe di file live yang sudah berarmor sudah hilang)
const marker = profile?.binary?.marker || '**[ARMOR v3]'
const live = readFileSync(cfg.binaryPath)
const origKey = originalKeyFor(cfg, cfg.binaryPath)
const orig = origKey ? getOriginal(cfg, origKey) : null
const buf = live.includes(Buffer.from(marker, 'utf8')) && orig ? orig.buf : live
console.log(buf === live ? 'baseline validasi: live (belum berarmor)' : 'baseline validasi: file asli content-addressed (sudah berarmor, dibandingkan dengan file asli)')

const count = (s) => {
  const b = Buffer.from(s, 'utf8')
  let i = 0, n = 0
  for (;;) { const k = buf.indexOf(b, i); if (k < 0) break; n++; i = k + 1 }
  return n
}

const bad = []
const ok = []
const lineSeen = new Map()
let skippedDup = 0
for (const e of ENTRIES) {
  const n = count(e.probe)
  const pb = Buffer.byteLength(e.probe, 'utf8')
  const rb = Buffer.byteLength(e.repl, 'utf8')
  if (!n) { bad.push(`${e.id} probe tidak ada: ${JSON.stringify(e.probe)}`); continue }
  if (e.kind === 'line') {
    if (e.probe.includes('\n')) { bad.push(`${e.id} probe level baris mengandung baris baru`); continue }
    // Lebar baris: baris tempat hasil cocok harus cukup untuk repl
    let i = buf.indexOf(Buffer.from(e.probe, 'utf8')), fit = true, span = 0
    for (; i >= 0; i = buf.indexOf(Buffer.from(e.probe, 'utf8'), i + 1)) {
      const [a, b] = lineBounds(buf, i)
      span = Math.max(span, b - a)
      if (rb > b - a) fit = false
    }
    if (!fit) { bad.push(`${e.id} lebar baris tidak cukup, butuh ${rb} ada ${span}: ${JSON.stringify(e.probe)}`); continue }
    if (e.repl.includes(e.probe)) { bad.push(`${e.id} repl memuat probe itu sendiri, verify akan menganggap belum hilang`); continue }
  } else {
    if (rb > pb) { bad.push(`${e.id} tidak muat, butuh ${rb} ada ${pb}: ${JSON.stringify(e.probe)}`); continue }
  }
  // Jangkar baru tidak boleh sama dengan probe yang sudah ada di profil (duplikat dilewati, supaya bisa diiterasi pada profil yang sama)
  const dup = [profile.sentencePatches, profile.fixedPatches, profile.linePatches]
    .some((l) => (l || []).some((p) => p.probe === e.probe))
  if (dup) { skippedDup++; continue }
  // oldProbe harus ada di knownGone
  if (e.oldProbe && !(profile.verify.knownGone || []).some((g) => (typeof g === 'string' ? g : g.probe) === e.oldProbe)) {
    bad.push(`${e.id} oldProbe tidak ada di knownGone: ${JSON.stringify(e.oldProbe)}`)
    continue
  }
  // Satu penggantian menukar satu baris penuh; dua entri yang jatuh di baris sama akan saling makan, harus digabung jadi satu
  if (e.kind === 'line') {
    let i = buf.indexOf(Buffer.from(e.probe, 'utf8'))
    for (; i >= 0; i = buf.indexOf(Buffer.from(e.probe, 'utf8'), i + 1)) {
      const [a, b] = lineBounds(buf, i)
      const key = a + '-' + b
      if (lineSeen.has(key) && lineSeen.get(key) !== e.id) {
        bad.push(`${e.id} dan ${lineSeen.get(key)} jatuh di baris yang sama, gabungkan jadi satu`)
      } else lineSeen.set(key, e.id)
    }
    if (bad.length && bad[bad.length - 1].startsWith(String(e.id) + ' ')) continue
  }
  ok.push(e)
}

console.log(`Diterima ${ok.length}/${ENTRIES.length} (sudah ada di profil, dilewati ${skippedDup})`)
for (const b of bad) console.log('  ✗ ' + b)
if (bad.length) { console.log('\nAda entri rusak, perbaiki tabelnya dulu'); process.exit(1) }

const { profile: next, skipped } = applyAccepted(profile, ok)
next.verify.mustVanish = [...new Set(next.verify.mustVanish)]
next.stats.entries = (next.blockReplacement ? 1 : 0) + next.sentencePatches.length + next.fixedPatches.length + next.linePatches.length
next.stats.dead = (next.verify.knownGone || []).length + (next.stats.blockFit?.ok ? 0 : 1)
next.stats.alive = next.stats.entries - next.stats.dead
next.stats.coverage = next.stats.alive / Math.max(1, next.stats.entries)
console.log(`Diterima ${ok.length} entri (duplikat dilewati ${skipped.length})  entri ${next.stats.entries} cakupan ${next.stats.coverage.toFixed(3)}`)

if (!apply) { console.log('dry-run; tambahkan --apply untuk menulis profil'); process.exit(0) }
saveProfile(path, next)
writeJson(path, next)
console.log('profil sudah ditulis ' + path)
