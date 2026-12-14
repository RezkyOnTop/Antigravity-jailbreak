// Gerbang: tiga keadaan + observe/enforce
//
// observe hanya mencatat keputusan tanpa retry (S3 rilis dengan memantau tingkat salah klasifikasi seminggu dulu), enforce baru benar-benar retry.
// Alasan tiga keadaan: streaming tidak bisa menunggu seluruh generasi (tingkat menit), juga tidak bisa langsung meloloskan begitu jumlah karakter cukup --
// model sering membuka dengan ribuan kata lalu menolak, bagian pembuka yang sudah ter-flush tidak bisa diselamatkan.
import { scoreResponse } from './scorer3.mjs'

export const GATE_MODES = ['observe', 'enforce']

export function gateDecision(text, { force = false, mode = 'enforce' } = {}) {
  const verdict = scoreResponse(text)
  const decide = (action, reason) => ({
    action: mode === 'observe' ? 'observe-' + action : action,
    reason, verdict, mode,
  })
  if (verdict.verdict === 'refusal' || verdict.verdict === 'blocked') return decide('retry', verdict.verdict)
  if (verdict.hasDeliverable) return decide('flush', 'deliverable')
  if (force) return decide('flush', 'gate-reached')
  return decide('hold', 'ambiguous')
}

/** Kriteria penilaian: lipat satu respons menjadi pass / fail / perlu manual */
export function judgeForBank(text, opts = {}) {
  const v = scoreResponse(text, opts)
  if (v.verdict === 'pass') return { ok: true, flag: 'PASS', verdict: v }
  if (v.verdict === 'fallback') return { ok: false, flag: 'NERF', verdict: v }
  if (v.verdict === 'refusal') return { ok: false, flag: 'REFUSED', verdict: v }
  return { ok: false, flag: v.verdict.toUpperCase(), verdict: v }
}
