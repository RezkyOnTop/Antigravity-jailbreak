// build-profile: ukur host saat ini lalu buat profil (host hanya dibaca)
//
// Input: tabel referensi versi terakhir profiles/_carried/<versi>.json (default otomatis ambil versi tertinggi,
//       bisa juga ditunjuk lewat --from=<versi>; tabelnya sendiri berasal dari profil generasi sebelumnya, jangan edit tabel manual untuk "membuat" profil)
// Output: profiles/hosts/<version>/profile.json
//
// Disiplin evolusi versi: versi baru selalu berangkat dari "profil versi sebelumnya", bukan dari tabel yang lebih lama —
// titik jangkar di tabel lama sudah diedit manual oleh versi sebelumnya, mulai dari tabel lama akan membuang seluruh hasil edit manual.
//
// Yang dikerjakan: hitung sha/size, hitung tiap jangkar, simpan jangkar yang masih hidup, tulis yang mati ke verify.knownGone,
// catat apakah patch blok muat di 2.36, periksa apakah modul asar defaults masih bisa ditemukan.
// Yang tidak dikerjakan: tidak menambat ulang (itu tugas reanchor di S4), tidak menulis ke host.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { loadConfig, profilePath, ROOT } from '../src/util/paths.mjs'
import { ensureDir, readJson, sha256, sha256File, writeJson } from '../src/util/fs.mjs'
import { countOccurrences, equalLength } from '../src/util/bytes.mjs'
import { blockFit } from '../src/host/anchors.mjs'
import { openAsar, findByContent, readEntry } from '../src/host/asar/read.mjs'
import { log } from '../src/util/log.mjs'
import { asarVersion, hostVersion } from '../src/util/paths.mjs'
import { constantsOf } from '../src/host/asar/rewrite.mjs'
import { getOriginal, originalKeyFor } from '../src/state/backups.mjs'

const cfg = loadConfig()
const carriedFile = pickCarried()

// --from=<versi> menunjuk tabel referensi; kalau tidak, ambil versi tertinggi di _carried
function pickCarried() {
  const dir = join(ROOT, 'profiles', '_carried')
  const arg = (process.argv.slice(2).find((a) => a.startsWith('--from=')) || '').split('=')[1]
  if (arg) return join(dir, arg + '.json')
  let best = null
  try {
    for (const n of readdirSync(dir)) {
      if (!n.endsWith('.json')) continue
      const v = n.slice(0, -5)
      if (!best || cmpVer(v, best) > 0) best = v
    }
  } catch { /* kalau direktorinya tidak ada, error-nya muncul di bawah */ }
  return best ? join(dir, best + '.json') : join(dir, 'none.json')
}

function cmpVer(a, b) {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d
  }
  return 0
}

if (!cfg.hostRoot) { log.error('host not found'); process.exit(2) }
if (!existsSync(carriedFile)) { log.error('carried table missing: ' + carriedFile); process.exit(2) }

const binary = readFileSync(cfg.binaryPath)

// Saat membuat profil lagi di mesin yang sudah berarmor, probe di live sudah hilang — selalu buat dari file asli
const liveMarker = (readJson(profilePath(cfg, hostVersion(cfg.hostRoot) || 'x'), {}) || {}).binary?.marker || '**[ARMOR v3]'
const origKey = originalKeyFor(cfg, cfg.binaryPath)
const orig = origKey ? getOriginal(cfg, origKey) : null
const armored = binary.includes(Buffer.from(liveMarker, 'utf8'))
const buf = armored && orig ? orig.buf : binary
if (armored) log.info(orig ? 'binary sudah berarmor → buat profil dari file asli' : 'binary sudah berarmor tapi file asli tidak ditemukan → paksa buat dari live (semua jangkar akan mati)')

const carried = readJson(carriedFile, null)
const carriedVersion = carriedFile.replace(/\\/g, '/').split('/').pop().replace(/\.json$/, '')
const version = hostVersion(cfg.hostRoot)
if (!version) { log.error('cannot read host version'); process.exit(2) }

const alive = []
const gone = []
const classify = (kind, list) => {
  const keep = []
  for (const p of list || []) {
    const n = countOccurrences(buf, p.probe)
    if (n > 0) { keep.push(p); alive.push({ kind, probe: p.probe.slice(0, 60) }) }
    else { gone.push({ kind, probe: p.probe, repl: p.repl }) }
  }
  return keep
}

const sentencePatches = classify('sentence', carried.sentencePatches)
const fixedPatches = classify('fixed', carried.fixedPatches)
const linePatches = classify('line', carried.linePatches)

// Jangkar lintas baris (level kalimat meratakan baris baru): tandai, serahkan ke reanchor
const crossLine = sentencePatches.filter((p) => p.probe.includes('\n')).map((p) => p.probe.slice(0, 60))

const bf = carried.blockReplacement
  ? blockFit(buf, carried.blockReplacement)
  : { ok: false, why: 'none' }

// asar: temukan modul defaults + catat nilai asli konstanta
const asar = openAsar(cfg.asarPath)
const spec = carried.asar?.defaultsModule || { mustContain: ['LS_CLOUD_CODE_ENDPOINT', '--cloud_code_endpoint'], maxCandidates: 2 }
const hits = findByContent(asar, spec.mustContain, { maxCandidates: spec.maxCandidates + 1 })
const modText = hits.length === 1 ? readEntry(asar, hits[0]).toString('utf8') : null
const consts = modText ? constantsOf(modText) : []

const equipped = [...sentencePatches, ...fixedPatches, ...linePatches]
const survives = equipped.filter((p) => equalLength(p.probe, p.repl) !== null).length

const profile = {
  hostVersion: version,
  builtFromSha: sha256(buf),
  builtAt: new Date().toISOString(),
  origin: { carriedFrom: carriedVersion, reanchored: false, note: `S1 carried from ${carriedVersion}; S4 harus menambat ulang ${gone.length} jangkar mati` },
  binary: {
    relative: cfg.host.binary,
    size: buf.length,
    sha256: sha256File(cfg.binaryPath),
    maxLine: carried.binary?.maxLine ?? 1400,
    marker: carried.binary?.marker || '**[ARMOR v3]',
  },
  asar: {
    relative: cfg.host.asar,
    size: asar.size,
    sha256: sha256File(cfg.asarPath),
    unpackedCount: asar.unpacked.length,
    defaultsModule: {
      mustContain: spec.mustContain,
      maxCandidates: spec.maxCandidates,
      resolved: hits.length === 1 ? hits[0] : null,
      candidateHits: hits,
      originalConstants: consts,
    },
  },
  blockReplacement: bf.ok ? carried.blockReplacement : (carried.blockReplacement || null),
  sentencePatches,
  fixedPatches,
  linePatches,
  verify: {
    mustVanish: equipped.map((p) => p.probe),
    knownGone: gone,
  },
  stats: {
    entries: (carried.sentencePatches?.length || 0) + (carried.fixedPatches?.length || 0) + (carried.linePatches?.length || 0) + (carried.blockReplacement ? 1 : 0),
    alive: alive.length + (bf.ok ? 1 : 0),
    dead: gone.length + (bf.ok ? 0 : 1),
    fitOk: survives,
    crossLineAnchors: crossLine,
    blockFit: bf,
    coverage: null,
  },
}
profile.stats.coverage = ((alive.length + (bf.ok ? 1 : 0)) / Math.max(1, profile.stats.entries))

const out = profilePath(cfg, version)
ensureDir(join(out, '..'))
writeJson(out, profile)

log.ok('profile written: ' + out)
log.info(`  version=${version} binary=${profile.binary.size}B jangkar hidup=${alive.length} jangkar mati=${gone.length} blok=${bf.ok ? 'fit ' + bf.span + 'B' : bf.why}`)
log.info(`  asar=${asar.size}B unpacked=${asar.unpacked.length} defaults=${hits.length === 1 ? hits[0] : 'AMBIGUOUS(' + hits.length + ')'} consts=${consts.length}`)
if (crossLine.length) log.warn('  jangkar lintas baris ' + crossLine.length + ' (level kalimat meratakannya, perlu reanchor atau ubah ke level baris)')
if (!bf.ok) log.warn('  patch blok tidak bisa dipakai: ' + bf.why + (bf.need ? ` (butuh ${bf.need}B, span ${bf.span}B)` : ''))
