// reanchor: pipeline ikat ulang jangkar mati. Default dry-run hanya mengeluarkan kandidat, accept baru menulis balik profil.
import { readFileSync } from 'node:fs'
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { loadProfile } from '../host/profile.mjs'
import { planEdits } from '../host/anchors.mjs'
import { candidateFor } from '../host/reanchor/candidate.mjs'
import { scoreCandidate, MIN_SCORE } from '../host/reanchor/score.mjs'
import { applyAccepted, saveProfile } from '../host/reanchor/accept.mjs'
import { scanNewJudges } from '../host/reanchor/scan.mjs'
import { skeletonOf } from '../host/reanchor/normalize.mjs'

export function run(cfg, { flags, opts }) {
  const prof = loadProfile(cfg)
  if (!prof.ok) { log.error('profil tidak tersedia: ' + prof.error); return EXIT.FATAL }
  const buf = readFileSync(cfg.binaryPath)
  const profile = prof.profile

  // Penilai baru keluarkan daftar dulu (hanya pemberitahuan)
  const covered = [
    ...(profile.sentencePatches || []), ...(profile.fixedPatches || []), ...(profile.linePatches || []),
  ].map((p) => skeletonOf(p.probe))
  const fresh = scanNewJudges(buf, covered)
  if (fresh.length) {
    log.warn(`ditemukan ${fresh.length} paragraf penilai yang tidak ada di profil (hanya info, tidak ditambal otomatis):`)
    for (const f of fresh.slice(0, 8)) log.raw('   + ' + f.probe.slice(0, 90))
  }

  const gone = (profile.verify?.knownGone || []).map((g) => (typeof g === 'string' ? { probe: g, repl: '', kind: 'sentence' } : g))
  if (!gone.length) { log.ok('tidak ada jangkar mati yang perlu diikat ulang'); return EXIT.OK }

  const cands = []
  const coveredProbes = [
    ...(profile.sentencePatches || []), ...(profile.fixedPatches || []), ...(profile.linePatches || []),
  ].map((p) => p.probe)
  gone.forEach((entry, idx) => {
    const kind = entry.kind || 'sentence'
    const c = candidateFor(buf, { probe: entry.probe, repl: entry.repl }, { maxLine: profile.binary?.maxLine ?? 1400, covered: coveredProbes })
    if (!c.ok) { cands.push({ id: idx, kind, oldProbe: entry.probe, ok: false, why: c.why }); return }
    const s = scoreCandidate(c, { maxLine: profile.binary?.maxLine ?? 1400 })
    // Kandidat sendiri dihitung "sudah terpakai", agar dua entri tidak berebut baris yang sama dalam satu putaran
    coveredProbes.push(c.probe)
    cands.push({ id: idx, kind, ...c, ...s })
  })

  if (!flags.json) {
    log.raw('id  band    score  keluarga          sisa  jangkar baru (60 pertama)')
    for (const c of cands) {
      if (!c.ok) { log.raw(`${String(c.id).padEnd(3)} MANUAL  -      -                 -     ${c.why}  ← ${c.oldProbe.slice(0, 44)}`); continue }
      const room = Buffer.byteLength(c.probe, 'utf8') - Buffer.byteLength(c.repl, 'utf8')
      log.raw(`${String(c.id).padEnd(3)} ${c.band.padEnd(7)} ${String(c.score).padEnd(6)} ${String(c.family).padEnd(17)} ${String(room).padEnd(5)} ${c.probe.slice(0, 60)}`)
    }
  } else {
    console.log(JSON.stringify(cands.map(({ id, band, score, family, probe, repl, why }) => ({ id, band, score, family, probe, repl, why })), null, 2))
  }

  const acceptIds = opts.accept ? String(opts.accept).split(',').map(Number) : []
  const allOk = cands.every((c) => c.ok)
  if (opts['accept-all'] && !allOk) { log.warn('masih ada kandidat manual, --accept-all menolak dieksekusi'); return EXIT.ACTION }

  const chosen = opts['accept-all'] ? cands.filter((c) => c.ok) : cands.filter((c) => acceptIds.includes(c.id))
  if (!chosen.length) {
    log.info(`accept belum ditentukan. Kandidat ${cands.filter((c) => c.ok).length}/${cands.length} bisa diterima (ambang ${MIN_SCORE}), pakai --accept=ID,ID atau --accept-all setelah semua lulus`)
    return EXIT.OK
  }

  const lowScore = chosen.filter((c) => c.score < MIN_SCORE)
  if (lowScore.length) { log.error('ada kandidat skor rendah: ' + lowScore.map((c) => c.id).join(',')); return EXIT.ACTION }

  const before = planEdits(buf, profile)
  const { profile: next, skipped } = applyAccepted(profile, chosen)
  const after = planEdits(buf, next)
  log.info(`menerima ${chosen.length} entri (melewati duplikat ${skipped.length})`)
  log.info(`edits ${before.edits.length} → ${after.edits.length}   cakupan ${before.accomplished}/${before.total} → ${after.accomplished}/${after.total}`)
  if (after.edits.length < before.edits.length) { log.error('setelah accept edits justru berkurang, jangan tulis dulu'); return EXIT.ACTION }
  if (!flags.apply) { log.warn('dry-run; tambahkan --apply untuk menulis balik profil'); return EXIT.ACTION }

  saveProfile(prof.path, next)
  log.ok('profil sudah diperbarui: ' + prof.path + ' (berkas lama .bak)')
  log.info('langkah berikutnya: agarmor install --layer=binary untuk melihat rencana dry-run')
  return EXIT.OK
}
