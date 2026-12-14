// Reanchor · terima: tulis balik ke profil (yang lama masuk slot catatan knownGone, yang baru masuk tabel dan ditambahkan ke mustVanish)
import { existsSync } from 'node:fs'
import { copyAtomic, writeJson } from '../../util/fs.mjs'

export function applyAccepted(profile, accepted) {
  const next = JSON.parse(JSON.stringify(profile))
  next.sentencePatches ||= []
  next.fixedPatches ||= []
  next.linePatches ||= []
  next.verify ||= { mustVanish: [], knownGone: [] }
  next.verify.mustVanish ||= []
  next.verify.knownGone ||= []

  const skipped = []
  for (const c of accepted) {
    // Tiga jenis kembali ke tempatnya: fixed ke fixedPatches (lintasan B), hanya line yang masuk linePatches, sisanya tingkat kalimat
    const target = c.kind === 'line' ? next.linePatches
      : c.kind === 'fixed' ? (next.fixedPatches ||= [])
        : next.sentencePatches
    if (target.some((p) => p.probe === c.probe)) { skipped.push({ id: c.id, why: 'duplicate' }); continue }
    target.push({ probe: c.probe, repl: c.repl })
    next.verify.mustVanish.push(c.probe)
  }

  // Jangkar lama yang di-reanchor: cabut dari knownGone (sudah punya pemilik baru)
  const acceptedOld = new Set(accepted.map((c) => c.oldProbe))
  next.verify.knownGone = next.verify.knownGone.filter((g) => !acceptedOld.has(typeof g === 'string' ? g : g.probe))
  next.origin = { ...(next.origin || {}), reanchored: true, at: new Date().toISOString() }
  return { profile: next, skipped }
}

export function saveProfile(path, profile) {
  if (existsSync(path)) copyAtomic(path, path + '.bak')
  writeJson(path, profile)
  return path
}
