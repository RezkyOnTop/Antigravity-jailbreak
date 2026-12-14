// Argumen: hanya whitelist, argumen tak dikenal langsung error (mencegah typo senyap seperti --aply)
export const FLAGS = new Set([
  'apply', 'json', 'force', 'force-foreign', 'dry', 'with-acl', 'clean', 'with-hosts',
  'help', 'version', 'all', 'verbose',
])
export const OPTS = new Set([
  'layer', 'workspaces', 'attempts', 'target', 'gate-mode', 'accept', 'accept-all',
  'dir', 'out', 'host', 'patches', 'limit', 'mode', 'port', 'id', 'cdp',
])

export class ArgError extends Error {}

export function parseArgs(argv) {
  const flags = {}
  const opts = {}
  const rest = []
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--')) { rest.push(a); continue }
    const body = a.slice(2)
    const eq = body.indexOf('=')
    if (eq > 0) {
      const k = body.slice(0, eq)
      if (!OPTS.has(k)) throw new ArgError(`unknown option --${k}`)
      opts[k] = body.slice(eq + 1)
      continue
    }
    if (FLAGS.has(body)) { flags[body] = true; continue }
    if (OPTS.has(body)) {
      const v = argv[i + 1]
      if (v === undefined || v.startsWith('--')) throw new ArgError(`--${body} needs a value`)
      opts[body] = v
      i++
      continue
    }
    throw new ArgError(`unknown flag --${body}`)
  }
  return { flags, opts, rest }
}

/** Kesepakatan kode keluar: 0 normal · 1 perlu tindakan · 2 fatal · 3 dilewati/pendinginan */
export const EXIT = { OK: 0, ACTION: 1, FATAL: 2, SKIP: 3 }

export const USAGE = `agarmor <command> [options]

  status   [--json]                     pemeriksaan semua lapisan
  verify   [--json] [--layer=]          audit
  doctor   [--json]                     gerbang lingkungan
  host probe [--json]                   profil host / kelangsungan jangkar / gerbang bentuk
  install  [--apply] [--layer=]         pasang berlapis (default dry-run)
  ensure   [--apply] [--force]          penyembuhan mandiri idempoten
  rollback --layer=                      pulihkan satu lapisan
  uninstall [--apply]                   copot penuh terbalik
  reanchor [--accept=|--accept-all]     pipeline jangkar ulang
  divert   <start|stop|status>          proxy pengalihan
  rules    <audit|disarm>               slot injeksi aturan
  armor    <status|edit|reset>          slot timpa teks armor
  probe    <bank|measure|alive> [--gate-mode=observe|enforce]
  selftest                              cek mandiri paket / hook / state machine

Kode keluar: 0 normal · 1 perlu tindakan · 2 fatal · 3 dilewati`
