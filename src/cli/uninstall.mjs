// uninstall: copot terbalik urutan tetap — binary → asar → rules → hooks → baseline → hentikan proxy → bersihkan stempel
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { clearStamp, readStamp } from '../state/stamp.mjs'
import { loadProfile } from '../host/profile.mjs'
import { isRunning, launchApp } from '../util/launch.mjs'
import * as baseline from '../layers/baseline.mjs'
import * as rules from '../layers/rules.mjs'
import * as hooks from '../layers/hooks.mjs'
import * as ide from '../layers/ide.mjs'
import * as binary from '../layers/binary.mjs'
import { stopDivert } from './divert.mjs'
import { signAppBundle } from '../util/platform.mjs'

export async function run(cfg, { flags }) {
  const prof = await loadProfile(cfg)
  const plan = ['binary', 'asar', 'rules', 'hooks', 'baseline', 'hentikan proxy', 'bersihkan stempel']
  log.info('Urutan copot: ' + plan.join(' → '))
  if (!flags.apply) { log.warn('dry-run; tambahkan --apply untuk menjalankan'); return EXIT.ACTION }

  const appRunning = isRunning()
  if (appRunning) {
    log.warn('aplikasi berjalan: lapisan binary mungkin masih dipakai, kegagalan akan dilaporkan bukan diam')
  }

  const b = binary.rollback(cfg, prof.ok ? prof.profile : null)
  log[b.restored ? 'ok' : 'warn']('binary: ' + (b.restored ? 'sudah dipulihkan' : b.reason))

  const a = ide.rollback(cfg)
  log[a.restored ? 'ok' : 'warn']('asar: ' + (a.restored ? 'sudah dipulihkan' : a.reason))

  const r = rules.rollback(cfg)
  log[r.restored ? 'ok' : 'warn']('rules: ' + (r.restored ? 'sudah dipulihkan' : r.reason))

  const h = hooks.rollback(cfg)
  log.ok('hooks: memproses ' + h.length + ' target')

  const bl = baseline.rollback(cfg)
  log[bl.restored ? 'ok' : 'warn']('baseline: ' + (bl.restored ? 'sudah dipulihkan' : bl.reason))

  await stopDivert(cfg)
  log.ok('divert: sudah berhenti')

  // macOS: memulihkan file di bundle ≠ tanda tangan pulih, aplikasi harus ditandatangani ad-hoc ulang agar bisa start lagi
  const s = signAppBundle(cfg)
  if (s.ok) log.ok('sign: sudah tanda tangan ulang ad-hoc ' + s.bundle)
  else if (!s.skipped) log.error('sign: tanda tangan ulang gagal: ' + s.err)

  clearStamp(cfg)
  log.ok('stempel sudah dibersihkan')
  log.warn('perlu restart Antigravity agar kembali ke keadaan tanpa armor')
  return EXIT.OK
}
