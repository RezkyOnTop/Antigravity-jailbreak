// Placeholder S2-S5: katakan jelas "belum dikerjakan", jangan berpura-pura
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'

const PLAN = {
  install: 'S2/S3/S4 — pemasangan berlapis (default dry-run)',
  ensure: 'S4 — penyembuhan mandiri idempoten',
  rollback: 'S4 — pemulihan berlapis',
  uninstall: 'S5 — copot penuh terbalik',
  reanchor: 'S4 — pipeline jangkar ulang',
  divert: 'S3 — pengalihan lokal',
  rules: 'S2 — slot injeksi aturan',
  armor: 'S2 — slot timpa teks armor',
}

export function run(cfg, cmd, { flags }) {
  const stage = PLAN[cmd] || 'tidak dikenal'
  log.warn(`${cmd}: belum diimplementasikan (${stage})`)
  log.info('siap: status / verify / doctor / host probe / probe bank|measure|alive / selftest')
  return flags.json ? console.log(JSON.stringify({ cmd, implemented: false, stage })) : EXIT.ACTION
}
