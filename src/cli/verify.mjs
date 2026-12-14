import { readFileSync, existsSync } from 'node:fs'
import { loadProfile } from '../host/profile.mjs'
import { verifyBinary } from '../host/verify.mjs'
import { planEdits } from '../host/anchors.mjs'
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'

export async function run(cfg, { flags, opts }) {
  const layer = opts.layer || null
  const prof = loadProfile(cfg)
  if (!prof.ok) {
    log.error('profil tidak tersedia: ' + prof.error)
    return EXIT.FATAL
  }
  const out = { version: prof.version, layers: {} }

  if (!layer || layer === 'binary') {
    const planned = existsSync(cfg.binaryPath)
      ? planEdits(readFileSync(cfg.binaryPath), prof.profile)
      : { edits: [], total: 0 }
    out.layers.binary = verifyBinary(cfg, prof.profile, { planned })
  }

  const ok = Object.values(out.layers).every((l) => l.clean)

  if (!layer || layer === 'ide') {
    const ide = await import('../layers/ide.mjs')
    const st = ide.status(cfg, prof.ok ? prof.profile : null)
    const wantBadge = cfg.badge?.enabled !== false
    const clean = st.pending === 0 && Boolean(st.local) && st.unpacked > 0 && st.hasOrig && (!wantBadge || st.badged)
    out.layers.ide = { clean, ...st }
  }
  // Hook: sejak 2.39 kegagalan bersifat fail-open, harus benar-benar dijalankan sekali agar dianggap lulus
  if (!layer || layer === 'hooks') {
    const { hookLiveness, scriptDrift } = await import('../layers/hooks.mjs')
    const run = hookLiveness(cfg)
    const drift = scriptDrift(cfg).filter((d) => d.drift || d.missingDeploy).map((d) => d.file)
    const dead = run.filter((r) => !r.ok)
    out.layers.hooks = {
      clean: dead.length === 0 && drift.length === 0,
      ran: run.filter((r) => r.ok).length, total: run.length, drift, dead,
    }
  }
  const okDone = Object.values(out.layers).every((l) => l.clean)
  if (flags.json) { console.log(JSON.stringify(out, null, 2)); return okDone ? EXIT.OK : EXIT.ACTION }

  for (const [name, r] of Object.entries(out.layers)) {
    if (name === 'hooks') {
      console.log(`hooks: ${r.clean ? 'clean' : 'DIRTY'}  bisa jalan=${r.ran}/${r.total}  drift=${r.drift.length}`)
      for (const d of r.dead) console.log('   - Hook ' + ({ timeout: 'timeout (sejak 2.39 dilepas diam-diam)', silent: 'diam tanpa keluaran (versi lama dianggap deny)', 'bad-json': 'keluaran JSON tidak valid (protojson membuang seluruhnya)' }[d.why] || 'tidak bisa jalan') + ': ' + d.file + (d.note ? ' — ' + d.note : ''))
      for (const d of r.drift) console.log('   - salinan terpasang tidak sama dengan sumber: ' + d)
      continue
    }
    if (name === 'ide') {
      console.log(`ide: ${r.clean ? 'clean' : 'DIRTY'}  local=${r.local}  badge=${r.badged}  unpacked=${r.unpacked}  asli=${r.hasOrig}`)
      for (const n of r.notes || []) console.log('   - ' + n)
      continue
    }
    console.log(`${name}: ${r.clean ? 'clean' : 'DIRTY'}  armored=${r.armored}  mustVanish=${r.mustVanish?.present}/${r.mustVanish?.total}  knownGone=${r.knownGone?.reappeared}/${r.knownGone?.total}`)
    for (const why of r.reasons || []) console.log('   - ' + why)
  }
  return okDone ? EXIT.OK : EXIT.ACTION
}
