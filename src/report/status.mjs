// Render laporan status / doctor / verify. Lampu merah hanya bertambah tidak berkurang, terakhir dinilai keseluruhan.
import { existsSync, readFileSync } from 'node:fs'
import { loadProfile, hostIdentity, shapeGate } from '../host/profile.mjs'
import { openAsar } from '../host/asar/read.mjs'
import { locateDefaultsModule, constantsOf } from '../host/asar/rewrite.mjs'
import { readEntry } from '../host/asar/read.mjs'
import { readStamp } from '../state/stamp.mjs'
import { remainingMs } from '../state/settle.mjs'
import { scriptDrift, hasBom, hookLiveness } from '../layers/hooks.mjs'
import * as baseline from '../layers/baseline.mjs'
import * as rules from '../layers/rules.mjs'
import { status as updateStatus } from '../layers/update.mjs'
import { MARK as BADGE_MARK } from '../layers/badge.mjs'
import { processRunning } from '../probe/alive.mjs'
import { listening } from '../probe/alive.mjs'
import { detectByok, byokNote } from '../probe/byok.mjs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { IS_MAC } from '../util/platform.mjs'

export const RED_LABEL = {
  'host-not-found': 'Direktori instalasi Antigravity tidak ditemukan',
  'binary-missing': 'language_server.exe tidak ada',
  'no-profile': 'Belum ada profil untuk versi ini (jalankan host probe / reanchor dulu)',
  'anchor-coverage': 'Cakupan jangkar kurang (versi bergeser)',
  'foreign-armor': 'Terdeteksi armor asing',
  hookBom: 'hooks.json memuat BOM (seluruh grup gagal diam-diam)',
  hookDrift: 'SHA salinan hook terpasang tidak sama dengan sumber',
  hookParse: 'Gagal parse hooks.json',
  defaultsAmbiguous: 'Lokasi modul konstanta endpoint tidak unik',
  defaultsMissing: 'Modul konstanta endpoint tidak ditemukan',
  stampDrift: 'Stempel tidak sesuai kondisi sekarang',
  cooling: 'Dalam jendela pendinginan',
  appRunning: 'Antigravity sedang berjalan (menulis exe/asar akan deferred)',
  divertDown: 'Kombinasi fatal: asar mengarah lokal tetapi divert tidak menyala',
  updateUnfrozen: 'Updater belum dibekukan (upgrade akan menimpa armor)',
  updateNoPristine: 'Sudah dibekukan tetapi snapshot pabrik hilang (pencairan akan gagal)',
  hookDead: 'Hook tidak bisa jalan (sejak 2.39 fail-open diam-diam, sama saja tidak ada)',
  baselinePending: 'Baseline L0 belum selaras',
  rulesPending: 'Aturan L1 belum selaras',
}

export function collectStatus(cfg) {
  const reds = []
  const red = (code, detail = '') => reds.push({ code, detail })
  const info = hostIdentity(cfg)
  const out = { host: { root: cfg.hostRoot, version: info.version }, layers: {}, reds }

  if (!cfg.hostRoot) red('host-not-found')
  if (!existsSync(cfg.binaryPath || '')) red('binary-missing')

  const prof = loadProfile(cfg)
  out.profile = { version: prof.version || info.version, present: prof.ok, error: prof.error }
  if (!prof.ok) red('no-profile', prof.error)

  if (prof.ok && existsSync(cfg.binaryPath)) {
    const buf = readFileSync(cfg.binaryPath)
    const g = shapeGate(cfg, prof.profile, buf)
    out.layers.binary = {
      shape: g.shape,
      armored: g.armored,
      residual: g.pending,
      total: g.total,
      coverage: g.total ? g.pending / g.total : 0,
    }
    for (const p of g.problems) {
      const [code, detail] = p.split(':')
      red(code, detail || '')
    }
  }

  if (existsSync(cfg.asarPath || '')) {
    try {
      const asar = openAsar(cfg.asarPath)
      const spec = prof.ok ? prof.profile.asar?.defaultsModule : { mustContain: ['LS_CLOUD_CODE_ENDPOINT', '--cloud_code_endpoint'], maxCandidates: 2 }
      const loc = locateDefaultsModule(asar, spec)
      const text = loc.ok ? readEntry(asar, loc.path)?.toString('utf8') : null
      const consts = text ? constantsOf(text) : []
      out.layers.ide = {
        unpacked: asar.unpacked.length,
        defaults: loc.ok ? loc.path : loc.why,
        local: consts.length > 0 && consts.every((c) => c.includes('127.0.0.1:')),
        badged: (readEntry(asar, '/dist/main.js')?.toString('utf8') || '').includes(BADGE_MARK),
        origBackup: existsSync(cfg.asarOrigPath || ''),
      }
      if (!loc.ok) red(loc.why === 'defaults-module-ambiguous' ? 'defaultsAmbiguous' : 'defaultsMissing', String(loc.hits?.length ?? ''))
    } catch (e) { red('defaultsMissing', e.message) }
  }

  const hooksJson = join(cfg.geminiHome, 'config', 'hooks.json')
  const hooksRead = existsSync(hooksJson)
    ? (() => { try { return JSON.parse(readFileSync(hooksJson, 'utf8').replace(/^\uFEFF/, '')) } catch { return null } })()
    : null
  out.layers.hooks = {
    file: hooksJson, exists: existsSync(hooksJson), bom: hasBom(hooksJson),
    ours: hooksRead ? Object.keys(hooksRead).filter((k) => k.startsWith('armor-')).length : 0,
    drift: scriptDrift(cfg).filter((d) => d.drift).length,
  }
  if (out.layers.hooks.bom) red('hookBom')
  if (out.layers.hooks.drift) red('hookDrift', String(out.layers.hooks.drift))
  if (out.layers.hooks.exists && out.layers.hooks.ours) {
    try {
      const live = hookLiveness(cfg, { timeoutMs: 3000 }).filter((r) => !r.ok)
      out.layers.hooks.dead = live.length
      if (live.length) red('hookDead', live.map((r) => r.file).join(','))
    } catch { out.layers.hooks.dead = 0 }
  }

  const stamp = readStamp(cfg)
  out.layers.stamp = stamp && Object.keys(stamp.layers || {}).length ? { at: stamp.at, layers: Object.keys(stamp.layers) } : null
  if (out.layers.stamp && prof.ok && out.layers.binary && !out.layers.binary.armored) red('stampDrift')

  const coat = remainingMs(cfg)
  if (coat > 0) red('cooling', Math.ceil(coat / 1000) + 's')

  // Kombinasi fatal: asar sudah mengarah lokal tetapi proxy tidak menyala — IDE akan melaporkan error akun
  if (out.layers.ide?.local && !listening(cfg.divert?.port ?? 50100).listening) {
    red('divertDown', 'asar mengarah ke 127.0.0.1:' + (cfg.divert?.port ?? 50100) + ' tetapi proxy tidak menyala')
  }

  out.processes = { app: processRunning('Antigravity.exe').running, ls: processRunning('language_server.exe').running }
  if (out.processes.app) red('appRunning')

  // Pemeriksaan read-only L0 / L1
  try { out.layers.baseline = baseline.status(cfg) } catch { out.layers.baseline = { pending: 0 } }
  try { out.layers.rules = rules.status(cfg) } catch { out.layers.rules = { pending: 0, notes: ['error'] } }
  if (out.layers.baseline.pending) red('baselinePending', (out.layers.baseline.notes || []).join(','))
  if (out.layers.rules.pending) red('rulesPending', (out.layers.rules.notes || []).join(','))
  // Status pembekuan updater
  try { out.layers.update = updateStatus(cfg) } catch { out.layers.update = { pending: 0, notes: ['error'] } }
  if (out.layers.update.notes?.includes('should-freeze')) red('updateUnfrozen')
  if (out.layers.update.notes?.includes('missing-pristine') && out.layers.update.frozen) red('updateNoPristine')

  // BYOK: kalau aktif berarti jalur lain, tidak ditandai merah hanya diberi konsekuensi
  try {
    const userData = IS_MAC
      ? join(homedir(), 'Library', 'Application Support', 'Antigravity')
      : (process.env.APPDATA ? join(process.env.APPDATA, 'Antigravity') : null)
    out.byok = detectByok(userData)
  } catch { out.byok = { detected: false, hits: [] } }
  return out
}

export function statusLines(s) {
  const L = []
  L.push(`Host      ${s.host.root || '(tidak ditemukan)'}  versi=${s.host.version || '?'}`)
  L.push(`Profil    ${s.profile.present ? 'termuat ' + s.profile.version : 'hilang (' + s.profile.error + ')'}`)
  const b = s.layers.binary
  L.push(`binary    ${b ? (b.armored ? 'ARMORED' : 'not armored') + `  ${b.shape}  jangkar bisa ditimpa=${b.residual}/${b.total}` : '(belum dicek)'}`)
  const i = s.layers.ide
  L.push(`ide(asar) ${i ? `${i.local ? 'PATCHED -> 127.0.0.1' : 'original'}  badge=${i.badged ? 'ada' : 'tidak'}  unpacked=${i.unpacked}  asli=${i.origBackup ? 'ada' : 'tidak'}` : '(belum dicek)'}`)
  const h = s.layers.hooks
  L.push(`hooks     ${h.exists ? 'present' : 'missing'}${h.bom ? ' WITH BOM (broken!)' : ''}  kunci kita=${h.ours}/5  drift skrip=${h.drift}`)
  L.push(`Updater   ${s.layers.update?.frozen ? 'dibekukan' : 'belum dibekukan'}${s.layers.update?.hasPristine ? ' (ada snapshot pabrik)' : ''}`)
  L.push(`Stempel   ${s.layers.stamp ? s.layers.stamp.at : 'never applied'}`)
  L.push(`baseline  ${s.layers.baseline?.pending ? 'pending ' + s.layers.baseline.notes.join(',') : 'aligned'}`)
  L.push(`rules     ${s.layers.rules?.pending ? 'pending ' + s.layers.rules.notes.join(',') : 'aligned ' + (s.layers.rules?.bytes ?? '') + 'B'}`)
  L.push(`Proses    app=${s.processes.app ? 'berjalan' : 'berhenti'}  ls=${s.processes.ls ? 'ada' : 'tidak'}`)
  L.push(`BYOK      ${s.byok?.detected ? 'aktif' : 'tidak terdeteksi'}${s.byok?.detected ? ' (bentuknya: ' + s.byok.hits[0] + ')' : ''}`)
  if (s.reds.length) {
    L.push('')
    for (const r of s.reds) L.push(`⚠ ${RED_LABEL[r.code] || r.code}${r.detail ? '  [' + r.detail + ']' : ''}`)
  } else L.push('\nSemua hijau')
  const note = byokNote(s.byok)
  if (note) { L.push(''); L.push('ⓘ ' + note) }
  return L
}
