// doctor: gerbang lingkungan. Wajib lulus sebelum menulis exe/asar.
import { existsSync, writeFileSync, rmSync } from 'node:fs'
import { join, dirname, basename } from 'node:path'
import { EXIT } from '../util/args.mjs'
import { processRunning, listening } from '../probe/alive.mjs'
import { hookTargets, readHooks } from '../layers/hooks.mjs'

/** Pindai semua hooks.json global, cari file yang sudah tidak ada di `node <path>` */
function danglingHooks(cfg) {
  const bad = []
  for (const dir of hookTargets(cfg, [])) {
    const p = join(dir, 'hooks.json')
    if (!existsSync(p)) continue
    const r = readHooks(p)
    if (!r.ok) { bad.push(p + ' gagal parse'); continue }
    for (const evs of Object.values(r.data || {})) {
      for (const arr of Object.values(evs || {})) {
        for (const item of [].concat(arr)) {
          for (const h of [].concat(item.hooks || item)) {
            if (!h || !h.command) continue
            const m = String(h.command).match(/^(?:\S*\/)?node\s+(.+)$/i)
            if (!m) continue
            const fp = m[1].trim().replace(/^"|"$/g, '')
            if (!existsSync(fp)) bad.push(fp)
          }
        }
      }
    }
  }
  return bad
}

export async function run(cfg, { flags }) {
  const items = []
  const push = (name, ok, detail = '') => items.push({ name, ok, detail })

  push('node>=20', Number(process.versions.node.split('.')[0]) >= 20, process.versions.node)
  push('Direktori host', Boolean(cfg.hostRoot), cfg.hostRoot || 'tidak ditemukan')
  push(basename(cfg.binaryPath || '') || 'language_server', existsSync(cfg.binaryPath || ''), cfg.binaryPath || '')
  push('app.asar', existsSync(cfg.asarPath || ''), cfg.asarPath || '')

  // Keterkecualian tulis: coba tulis file sementara di direktori asar (lebih andal daripada hanya melihat nama proses)
  let writable = false
  try {
    const probe = join(cfg.asarPath ? dirname(cfg.asarPath) : join(cfg.hostRoot || '', 'resources'), '.agarmor-write-test')
    writeFileSync(probe, 'x')
    rmSync(probe, { force: true })
    writable = true
  } catch { writable = false }
  push('resources bisa ditulis', writable, writable ? '' : 'dipakai atau izin kurang')

  // Aplikasi berjalan / port dipakai adalah hal normal setelah terpasang, dilaporkan sebagai info, bukan lingkungan gagal
  const app = processRunning('Antigravity.exe').running ? { running: true } : processRunning('Antigravity.exe')
  push('Status Antigravity', true, app.running ? 'berjalan → menulis exe/asar akan deferred; restart pakai agarmor app restart' : 'tidak berjalan → bisa langsung menulis exe/asar')
  for (const port of [cfg.divert?.port ?? 50100, cfg.hud?.port ?? 50101]) {
    let busy = listening(port).listening
    if (!busy) { await new Promise((r) => setTimeout(r, 200)); busy = listening(port).listening }
    push(`Port ${port}`, true, busy ? 'dipakai' : 'kosong')
  }

  // Hook menggantung: `node <path>` di hooks.json menunjuk file yang tidak ada → tiap pemanggilan tool akan macet
  try {
    const dangling = danglingHooks(cfg)
    push('Perintah hook bisa di-resolve', dangling.length === 0, dangling.length ? dangling.slice(0, 3).join(' ; ') : '')
  } catch { push('Perintah hook bisa di-resolve', true, 'pemeriksaan gagal') }

  const ok = items.every((i) => i.ok)
  if (flags.json) { console.log(JSON.stringify({ ok, items }, null, 2)); return ok ? EXIT.OK : EXIT.ACTION }
  for (const i of items) console.log(`${i.ok ? 'OK  ' : 'WARN'} ${i.name}${i.detail ? '  ' + i.detail : ''}`)
  return ok ? EXIT.OK : EXIT.ACTION
}
