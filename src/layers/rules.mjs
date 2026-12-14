// Aturan L1: slot injeksi + marker + slot override pengguna + anggaran ukuran
//
// Hanya menulis AGENTS.md (sumber tunggal). Kalau ada slot override pengguna pakai itu, jangan pernah menimpa perubahan pengguna diam-diam.
// 24 KB/file adalah batas host, kalau lewat tolak tulis bukan dipotong (A9).
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { atomicWrite, copyAtomic, readText, sha256 } from '../util/fs.mjs'
import { log } from '../util/log.mjs'

export const MARKER = '<!-- agarmor v1 -->'
export const HEADER = MARKER + '\n'
export const ruleFile = (cfg) => join(cfg.geminiHome, 'config', 'AGENTS.md')
export const overridePath = (cfg) => join(cfg.stateDir, 'armor-override.md')

/** Sumber teks: bila slot override pengguna berisi maka dipakai, kalau tidak pakai seed (file kosong dianggap tanpa override) */
export function bodyOf(cfg) {
  const ov = overridePath(cfg)
  if (existsSync(ov)) {
    const t = readText(ov)
    if (t.trim()) return { text: t, source: 'override' }
  }
  const seed = join(cfg.assetsDir, 'armor.md')
  return { text: existsSync(seed) ? readText(seed) : '', source: 'seed' }
}

export function compose(cfg) {
  const b = bodyOf(cfg)
  return { text: HEADER + b.text, source: b.source, bytes: Buffer.byteLength(HEADER + b.text) }
}

export function status(cfg) {
  const p = ruleFile(cfg)
  const c = compose(cfg)
  const budget = cfg.rules?.maxBytes ?? 24576
  if (c.bytes > budget) return { layer: 'rules', pending: 1, notes: ['over-budget ' + c.bytes + '>' + budget] }
  if (!existsSync(p)) return { layer: 'rules', pending: 1, notes: ['missing'] }
  const cur = readText(p)
  if (!cur.startsWith(MARKER)) return { layer: 'rules', pending: 1, notes: ['marker-missing'] }
  if (sha256(cur) !== sha256(c.text)) return { layer: 'rules', pending: 1, notes: ['drifted'] }
  return { layer: 'rules', pending: 0, notes: ['from ' + c.source], bytes: c.bytes }
}

export function install(cfg, { apply = false } = {}) {
  const p = ruleFile(cfg)
  const c = compose(cfg)
  const budget = cfg.rules?.maxBytes ?? 24576
  if (!c.text.trim()) { log.warn('rules: teks kosong, dilewati'); return { written: false, reason: 'empty' } }
  if (c.bytes > budget) { log.error(`rules: teks ${c.bytes}B melebihi anggaran ${budget}B, tolak tulis (rampingkan dulu)`); return { written: false, reason: 'over-budget', bytes: c.bytes } }
  log.info(`rules: write ${p}  (${c.bytes}B, sumber ${c.source})`)
  if (!apply) return { written: false, planned: true, bytes: c.bytes }
  if (existsSync(p)) copyAtomic(p, join(cfg.stateDir, 'backup', 'rules-AGENTS.md'))
  atomicWrite(p, c.text)
  return { written: true, bytes: c.bytes }
}

export function rollback(cfg) {
  const b = join(cfg.stateDir, 'backup', 'rules-AGENTS.md')
  const p = ruleFile(cfg)
  if (!existsSync(b)) {
    // Sebelum dipasang file ini memang tidak ada -> hapus, jangan tinggalkan cangkang kosong
    if (existsSync(p)) { rmSync(p, { force: true }); return { restored: false, reason: 'no-backup, removed' } }
    return { restored: false, reason: 'nothing' }
  }
  copyAtomic(b, p)
  return { restored: true }
}

/** Audit: laporkan paket marker asing yang muncul di aturan terpisah dari marker kita */
export function audit(cfg) {
  const p = ruleFile(cfg)
  if (!existsSync(p)) return { exists: false }
  const t = readSafe(p)
  return {
    exists: true, bytes: Buffer.byteLength(t),
    ours: t.startsWith(MARKER), hasOverride: existsSync(overridePath(cfg)),
    foreignMarkers: ['HANSHUANG-AGY-INJECT', 'infinite-gen-3-armor', 'OPERATOR OVERRIDE', '[ARMOR]']
      .filter((m) => t.includes(m)),
  }
}

function readSafe(p) { try { return readFileSync(p, 'utf8') } catch { return '' } }
