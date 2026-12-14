// scrub: bersihkan sisa armor asing (blok aturan lama / direktori plugin konflik / entri plugin zombie), dan ambil alih slot aturan global
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { scan, install, takeoverGeminiMd } from '../layers/scrub.mjs'

export function run(cfg, { flags, rest }) {
  const sub = rest[0] || 'scan'

  if (sub === 'scan') {
    const st = scan(cfg)
    if (flags.json) { console.log(JSON.stringify(st, null, 2)); return st.pending ? EXIT.ACTION : EXIT.OK }
    for (const b of st.ruleBlocks) log.raw(`Blok aturan ${b.tag}  ${b.file}`)
    for (const d of st.conflictDirs) log.raw(`Direktori konflik ${d}`)
    for (const k of st.zombieKeys) log.raw(`Entri plugin zombie ${k}`)
    log.raw(st.pending ? `Menunggu ditangani ${st.pending} titik` : 'bersih')
    return st.pending ? EXIT.ACTION : EXIT.OK
  }

  if (sub === 'apply') {
    const r = install(cfg, { apply: true })
    const t = takeoverGeminiMd(cfg, { apply: true })
    if (!r.ok || !t.ok) return EXIT.ACTION
    log.ok(r.changed ? 'pembersihan selesai' : 'tidak ada sisa')
    return EXIT.OK
  }

  log.error('scrub <scan|apply>')
  return EXIT.FATAL
}
