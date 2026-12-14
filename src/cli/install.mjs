// install: pemasangan berlapis, default dry-run. Tiap lapisan hitung pending dulu, 0 berarti noop.
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { loadProfile } from '../host/profile.mjs'
import { processRunning } from '../probe/alive.mjs'
import { ensureFreePort } from '../util/net.mjs'
import * as baseline from '../layers/baseline.mjs'
import * as rules from '../layers/rules.mjs'
import * as hooks from '../layers/hooks.mjs'
import * as ide from '../layers/ide.mjs'
import * as binary from '../layers/binary.mjs'
import * as update from '../layers/update.mjs'
import { signAppBundle } from '../util/platform.mjs'

export const LAYERS = { baseline, rules, hooks, ide, binary, update }

export function parseLayers(opts) {
  if (!opts.layer) return ['baseline', 'rules', 'hooks', 'ide', 'binary', 'update']
  const want = String(opts.layer).split(',').map((s) => s.trim()).filter(Boolean)
  for (const w of want) if (!LAYERS[w]) throw new Error('lapisan tidak dikenal: ' + w + ' (tersedia: ' + Object.keys(LAYERS).join('/') + ')')
  return want
}

export function run(cfg, { flags, opts }) {
  const layers = parseLayers(opts)
  const workspaces = opts.workspaces ? String(opts.workspaces).split(',').filter(Boolean) : []
  const prof = loadProfile(cfg)
  let pending = 0
  let worst = EXIT.OK
  const rows = []

  // Sebelum menulis pengalihan asar, pastikan port divert tersedia:
  // Saat port dipakai pihak ketiga, begitu asar diubah langsung menggantung (proxy tidak menyala = login putus).
  // Kalau dipakai, geser ke port kosong dan tulis balik ke konfigurasi, asar dan proxy memakai port baru yang sama.
  if (layers.includes('ide')) {
    return ensurePortThenInstall(cfg, { flags, opts, layers, workspaces, prof, pending, worst, rows })
  }
  return installLayers(cfg, { flags, layers, workspaces, prof, pending, worst, rows })
}

async function ensurePortThenInstall(cfg, ctx) {
  const { flags } = ctx
  const r = await ensureFreePort(cfg, { apply: Boolean(flags.apply) })
  if (!r.free) {
    log.error('divert: tidak ada port tersedia (' + (r.error || 'no-free-port') + ') — tutup dulu program yang memakai port')
    ctx.worst = EXIT.ACTION
    return installLayers(cfg, ctx)
  }
  if (r.changed) {
    // Port baru harus langsung berlaku untuk lapisan berikutnya dalam instalasi ini
    cfg.divert = { ...(cfg.divert || {}), port: r.port }
    log.warn(`divert: port ${r.previous} dipakai → ganti ke ${r.port}${flags.apply ? ' (sudah ditulis ke konfigurasi)' : ' (dry-run tidak menulis)'}`)
  } else {
    log.info('divert: port ' + r.port + ' tersedia')
  }
  return installLayers(cfg, ctx)
}

function installLayers(cfg, { flags, layers, workspaces, prof, pending, worst, rows }) {
  let bundleChanged = false
  for (const name of layers) {
    const mod = LAYERS[name]
    const st = (name === 'ide' || name === 'binary')
      ? mod.status(cfg, prof.ok ? prof.profile : null)
      : mod.status(cfg, { workspaces })
    rows.push({ layer: name, pending: st.pending, notes: st.notes })
    pending += st.pending
    if (st.pending === 0) { log.info(`${name}: aligned (noop)`); continue }

    // Selama menulis exe/asar aplikasi harus ditutup; --force bisa melewati (exe masih mungkin dipakai, akan lewat cabang locked)
    const needsClosed = name === 'ide' || name === 'binary'
    if (needsClosed && processRunning('Antigravity.exe').running && !flags.force) {
      log.warn(`${name}: Antigravity sedang berjalan → deferred (--force bisa melewati)`)
      rows[rows.length - 1].deferred = true
      worst = Math.max(worst, EXIT.ACTION)
      continue
    }

    const r = name === 'update'
      ? mod.freeze(cfg, { apply: flags.apply, withHosts: Boolean(flags['with-hosts']) })
      : mod.install(cfg, {
        apply: flags.apply, workspaces,
        profile: prof.ok ? prof.profile : null,
        force: Boolean(flags.force),
        forceForeign: Boolean(flags['force-foreign']),
      })
    if (r?.reason) {
      rows[rows.length - 1].blocked = r.reason
      if (!['planned'].includes(r.reason)) worst = Math.max(worst, EXIT.ACTION)
    }
    // Tiga lapisan ide / binary / update menulis file di dalam .app bundle; di macOS setelah diubah wajib tanda tangan ulang
    if (flags.apply && ['ide', 'binary', 'update'].includes(name) && (r?.changed || r?.ok)) bundleChanged = true
  }

  if (flags.apply && bundleChanged) {
    const s = signAppBundle(cfg)
    if (s.ok) log.ok('sign: sudah tanda tangan ulang ad-hoc ' + s.bundle)
    else if (!s.skipped) log.error('sign: tanda tangan ulang gagal (aplikasi tidak akan bisa start): ' + s.err)
  }

  if (flags.json) { console.log(JSON.stringify({ applied: Boolean(flags.apply), pending, rows }, null, 2)); return pending && !flags.apply ? EXIT.ACTION : worst }
  if (!pending) { log.ok('semua sudah selaras'); return worst }
  if (!flags.apply) { log.warn(`tertunda ${pending} titik — tambahkan --apply untuk menulis ke disk`); return EXIT.ACTION }
  log.ok('sudah ditulis ke disk; jalankan verify untuk memeriksa ulang')
  return worst
}
