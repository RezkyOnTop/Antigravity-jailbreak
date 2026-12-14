// update: pembekuan / pencairan updater
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { status, freeze, unfreeze } from '../layers/update.mjs'

export function run(cfg, { flags, rest }) {
  const sub = rest[0] || 'status'

  if (sub === 'status') {
    const st = status(cfg)
    if (flags.json) { console.log(JSON.stringify(st, null, 2)); return st.pending ? EXIT.ACTION : EXIT.OK }
    log.raw('Updater ' + (st.frozen === null ? 'tidak diketahui (yml hilang)' : st.frozen ? 'dibekukan' : 'tidak dibekukan') + '  snapshot pabrik=' + (st.hasPristine ? 'ada' : 'tidak'))
    for (const n of st.notes) log.raw('  - ' + n)
    return st.pending ? EXIT.ACTION : EXIT.OK
  }

  if (sub === 'freeze') {
    const r = freeze(cfg, { apply: flags.apply, withHosts: Boolean(flags['with-hosts']), withAcl: Boolean(flags['with-acl']) })
    if (!r.ok) { log.error('pembekuan gagal: ' + r.reason); return EXIT.ACTION }
    if (!flags.apply) { log.warn('dry-run; tambahkan --apply untuk menjalankan'); return EXIT.ACTION }
    log.ok('sudah dibekukan; saat ingin upgrade jalankan agarmor update unfreeze --apply dulu')
    return EXIT.OK
  }

  if (sub === 'unfreeze') {
    const r = unfreeze(cfg, { apply: flags.apply })
    if (!r.ok) { log.error('pencairan gagal: ' + r.reason); return EXIT.ACTION }
    if (!flags.apply) { log.warn('dry-run; tambahkan --apply untuk menjalankan'); return EXIT.ACTION }
    log.ok('sudah dicairkan; setelah upgrade selesai jangan lupa jalankan ulang reanchor + install')
    return EXIT.OK
  }

  log.error('update <status|freeze|unfreeze>')
  return EXIT.FATAL
}
