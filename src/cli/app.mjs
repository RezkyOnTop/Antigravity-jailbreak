// app: restart host. Harus lewat WMI — proses anak GUI yang dinaikkan Start-Process dari konsol berumur pendek ikut terbunuh
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { isRunning, killApp, launchApp } from '../util/launch.mjs'
import { join, dirname } from 'node:path'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { status as ideStatus, rollback as ideRollback } from '../layers/ide.mjs'
import { listening } from '../probe/alive.mjs'
import { IS_MAC, appBundleOf } from '../util/platform.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const BIN = join(HERE, '..', '..', 'bin', 'agarmor.mjs')

/** Gerbang konsistensi pengalihan: saat asar mengarah lokal, proxy harus hidup.
 *  Gerbang ini ada agar tidak lagi terjadi "asar dialihkan ke 127.0.0.1, proxy tidak menyala → inisialisasi akun 502 → login putus".
 *  Kembalikan { ok, note } */
async function ensureDivertAlive(cfg) {
  const st = ideStatus(cfg)
  if (!st.local) return { ok: true, note: 'asar belum dialihkan, tidak perlu proxy' }
  const port = cfg.divert?.port ?? 50100
  const alive = () => Boolean(listening(port).listening || listening(port).listening)
  if (alive()) return { ok: true, note: 'proxy berjalan' }

  log.warn(`asar mengarah ke 127.0.0.1:${port}, tetapi proxy tidak menyala — membuka aplikasi sekarang akan memutus login, nyalakan dulu`)
  try {
    const child = spawn(process.execPath, [BIN, 'divert', 'start'], {
      cwd: join(HERE, '..', '..'), detached: true, stdio: 'ignore', windowsHide: true,
    })
    child.unref()
  } catch (e) {
    log.error('Gagal menyalakan proxy: ' + e.message)
  }
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 250))
    if (alive()) return { ok: true, note: 'proxy sudah dinaikkan otomatis' }
  }
  return { ok: false, note: 'proxy tidak bisa dinaikkan' }
}

export async function run(cfg, { flags, opts, rest }) {
  const sub = rest[0] || 'status'
  // macOS menerima .app bundle (untuk open -a), Windows menerima exe
  const exe = IS_MAC ? appBundleOf(cfg.hostRoot || '') : join(cfg.hostRoot || '', 'Antigravity.exe')

  if (sub === 'status') {
    log.raw('app ' + (isRunning() ? 'berjalan' : 'tidak berjalan'))
    return EXIT.OK
  }
  if (sub === 'stop') {
    killApp()
    log.ok('sudah berhenti')
    return EXIT.OK
  }
  if (sub === 'start' || sub === 'restart') {
    // Butuh CDP sementara aplikasi sudah berjalan: pada single instance, start lagi hanya mengaktifkan jendela lama, port tidak terbuka,
    // jadi harus dibunuh dulu lalu start ulang (kalau tidak badge check / e2e semua tidak dapat CDP).
    const wantsCdp = Boolean(opts.cdp)
    const cdpAlive = wantsCdp && Boolean(listening(Number(opts.cdp)).listening)
    if (isRunning() && (sub === 'restart' || (wantsCdp && !cdpAlive))) {
      killApp()
      await new Promise((r) => setTimeout(r, 2500))
    }

    // Di awal lewati gerbang konsistensi: lebih baik kembali tanpa armor daripada aplikasi hidup dalam keadaan tidak bisa terhubung akun
    const g = await ensureDivertAlive(cfg)
    if (!g.ok) {
      log.warn('proxy tidak bisa diselamatkan → kembalikan asar ke aslinya dulu (kehilangan armor, tetapi login tetap)')
      try {
        const r = ideRollback(cfg)
        log.warn('asar sudah dipulihkan: ' + (r.ok ? 'ok' : (r.why || 'failed')))
      } catch (e) { log.error('Gagal memulihkan asar: ' + e.message) }
    } else {
      log.info(g.note)
    }

    const args = opts.cdp ? ['--remote-debugging-port=' + opts.cdp] : []
    const r = launchApp(exe, args)
    log.ok('sudah dijalankan pid=' + r.pid + (opts.cdp ? ' (CDP ' + opts.cdp + ')' : ''))
    return EXIT.OK
  }
  log.error('app <status|start|stop|restart>')
  return EXIT.FATAL
}
