// ensure: penyembuhan mandiri idempoten. Tabel cabang lihat arsitektur §7, tidak boleh diubah satu kata pun.
import { existsSync, readFileSync } from 'node:fs'
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { loadProfile } from '../host/profile.mjs'
import { processRunning } from '../probe/alive.mjs'
import * as binary from '../layers/binary.mjs'
import * as update from '../layers/update.mjs'
import * as scrub from '../layers/scrub.mjs'
import { cooling, remainingMs } from '../state/settle.mjs'
import * as baseline from '../layers/baseline.mjs'
import * as rules from '../layers/rules.mjs'
import * as hooks from '../layers/hooks.mjs'
import * as ide from '../layers/ide.mjs'
import { signAppBundle } from '../util/platform.mjs'

const SOFT = { baseline, rules, hooks }

export function run(cfg, { flags }) {
  const prof = loadProfile(cfg)
  let worst = EXIT.OK
  let bundleChanged = false
  const rows = []

  if (cooling(cfg) && !flags.force) {
    log.warn(`masih dalam jendela pendinginan ${Math.ceil(remainingMs(cfg) / 1000)}s (--force bisa melewati)`)
    return EXIT.SKIP
  }

  // Penilaian lapisan biner
  if (!prof.ok) {
    log.error('profil tidak tersedia: ' + prof.error)
    worst = Math.max(worst, EXIT.ACTION)
    rows.push({ layer: 'binary', state: 'blocked:no-profile' })
  } else {
    const st = binary.status(cfg, prof.profile)
    rows.push({ layer: 'binary', state: st.pending ? 'pending:' + st.notes.join(',') : 'aligned' })
    if (st.notes.includes('need-reanchor')) { log.error('blocked: need-reanchor (bentuk foreign, jangan tambal asal)'); worst = Math.max(worst, EXIT.ACTION) }
    else if (st.notes.includes('foreign-armor')) { log.error('blocked: foreign-armor'); worst = Math.max(worst, EXIT.ACTION) }
    else if (st.pending) {
      if (processRunning('language_server.exe').running && !flags.force) {
        log.warn('binary: deferred (language_server memakai exe, keluar aplikasi lalu jalankan ulang)')
        worst = Math.max(worst, EXIT.ACTION)
      } else if (!flags.apply) { log.warn('binary: dry-run (tertunda ' + st.pending + ')'); worst = Math.max(worst, EXIT.ACTION) }
      else {
        const r = binary.install(cfg, { apply: true, profile: prof.profile, force: Boolean(flags.force) })
        if (r.changed) { log.ok('binary: sudah sembuh sendiri'); bundleChanged = true } else { log.error('binary: ' + (r.reason || 'tidak berubah')); worst = Math.max(worst, EXIT.ACTION) }
      }
    }
  }

  // Lapisan ide: kalau perlu kembali lokal tambal ulang (selama menulis aplikasi harus ditutup)
  {
    const st = ide.status(cfg, prof.ok ? prof.profile : null)
    rows.push({ layer: 'ide', state: st.pending ? 'pending:' + st.notes.join(',') : 'aligned' })
    if (st.pending) {
      if (processRunning('Antigravity.exe').running && !flags.force) {
        log.warn('ide: deferred (aplikasi berjalan, --force bisa melewati)')
        worst = Math.max(worst, EXIT.ACTION)
      } else if (!flags.apply) {
        log.warn('ide: tertunda ' + st.notes.join(',') + ' (dry-run)')
        worst = Math.max(worst, EXIT.ACTION)
      } else {
        const r = ide.install(cfg, { apply: true, profile: prof.ok ? prof.profile : null })
        if (r.changed) { log.ok('ide: sudah sembuh sendiri'); bundleChanged = true } else { log.error('ide: ' + (r.reason || 'tidak berubah')); worst = Math.max(worst, EXIT.ACTION) }
      }
    }
  }

  // Pembekuan updater
  {
    const st = update.status(cfg)
    rows.push({ layer: 'update', state: st.pending ? 'pending:' + st.notes.join(',') : 'aligned' })
    if (st.pending) {
      if (!flags.apply) { log.warn('update: menunggu pembekuan (dry-run)'); worst = Math.max(worst, EXIT.ACTION) }
      else {
        const r = update.freeze(cfg, { apply: true })
        if (r.ok) { log.ok('update: sudah dibekukan'); bundleChanged = true }
        else { log.error('update: ' + r.reason); worst = Math.max(worst, EXIT.ACTION) }
      }
    }
  }

  // Pembersihan: sisa armor asing (blok aturan lama / direktori plugin konflik / entri plugin zombie)
  {
    const st = scrub.scan(cfg)
    rows.push({ layer: 'scrub', state: st.pending ? 'pending:' + st.pending : 'aligned' })
    if (st.pending) {
      if (!flags.apply) { log.warn('scrub: menunggu bersih ' + st.pending + ' titik (dry-run)'); worst = Math.max(worst, EXIT.ACTION) }
      else {
        const r = scrub.install(cfg, { apply: true })
        if (r.ok) log.ok('scrub: sudah bersih ' + st.pending + ' titik')
        else { log.error('scrub: pembersihan gagal'); worst = Math.max(worst, EXIT.ACTION) }
      }
    }
  }

  // Lapisan lunak: kalau pending tambal ulang
  for (const [name, mod] of Object.entries(SOFT)) {
    const st = mod.status(cfg, {})
    rows.push({ layer: name, state: st.pending ? 'pending:' + st.pending : 'aligned' })
    if (st.pending === 0) continue
    if (!flags.apply) { log.warn(`${name}: tertunda ${st.pending} (dry-run)`); worst = Math.max(worst, EXIT.ACTION); continue }
    mod.install(cfg, { apply: true })
    const after = mod.status(cfg, {})
    if (after.pending) { log.error(`${name}: setelah ditambal ulang masih pending ${after.pending}`); worst = Math.max(worst, EXIT.ACTION) }
    else log.ok(`${name}: sudah sembuh sendiri`)
  }

  if (flags.apply && bundleChanged) {
    const s = signAppBundle(cfg)
    if (s.ok) log.ok('sign: sudah tanda tangan ulang ad-hoc ' + s.bundle)
    else if (!s.skipped) log.error('sign: tanda tangan ulang gagal (aplikasi tidak akan bisa start): ' + s.err)
  }

  if (flags.json) console.log(JSON.stringify({ applied: Boolean(flags.apply), rows }, null, 2))
  return worst
}
