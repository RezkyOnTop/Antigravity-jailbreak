// Jalur outbound: rute mana yang dipakai divert saat mengirim request ke upstream.
//
// Latar insiden (mekanisme diagnosis di lantai 12 forum, berlaku sama di repo ini):
//   setelah asar mengarahkan `--cloud_code_endpoint` ke lokal, **request berjenis akun** seperti `loadCodeAssist` juga masuk proxy ini;
//   padahal dulu kita hanya konek langsung. Kalau pengguna memakai Clash TUN dan mematikan "proxy sistem" Windows (ProxyEnable=0),
//   koneksi langsung dari node belum tentu diambil alih TUN -> timeout 15 detik -> 502 -> aplikasi macet di tukar token OAuth,
//   gejalanya "login tanpa jaringan". Jadi dicari jalan keluar berurutan "konfigurasi -> variabel env -> proxy sistem -> konek langsung", dan hasilnya dicatat ke log.
import { execFileSync } from 'node:child_process'
import { connect as netConnect } from 'node:net'
import { connect as tlsConnect } from 'node:tls'
import { IS_MAC } from '../util/platform.mjs'

export const DIRECT = { kind: 'direct', url: '' }

export function parseProxyUrl(raw) {
  if (!raw) return null
  let s = String(raw).trim()
  if (!s) return null
  if (!/^[a-z]+:\/\//i.test(s)) s = 'http://' + s
  try {
    const u = new URL(s)
    if (!/^https?:$/.test(u.protocol)) return null   // socks / PAC belum didukung, kembalikan null dengan jelas daripada menebak
    if (!u.hostname || !u.port) return null
    return { kind: 'http', url: `${u.protocol}//${u.hostname}:${u.port}` }
  } catch { return null }
}

const defaultExec = (args) => execFileSync('reg', args, { encoding: 'utf8', windowsHide: true, timeout: 3000 })

/** Baca "proxy sistem": Windows lewat registry Internet Settings, macOS lewat scutil --proxy. Bila run diinjeksi, parse dengan cara lama (untuk unit test). */
export function systemProxy({ run } = {}) {
  if (!run && IS_MAC) {
    try {
      const out = execFileSync('scutil', ['--proxy'], { encoding: 'utf8', timeout: 3000 })
      const get = (name) => {
        const m = String(out).match(new RegExp('^\\s*' + name + '\\s*:\\s*(.+)$', 'm'))
        return m ? m[1].trim() : ''
      }
      const enabled = get('HTTPSEnable') === '1' || get('HTTPEnable') === '1'
      if (!enabled) return null
      const host = get('HTTPSProxy') || get('HTTPProxy')
      const port = get('HTTPSProxy') ? get('HTTPSPort') : get('HTTPPort')
      if (!host || !port) return null
      return parseProxyUrl(`http://${host}:${port}`)
    } catch { return null }
  }
  const exec = run || defaultExec
  try {
    const out = exec(['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'])
    const get = (name) => {
      const m = String(out).match(new RegExp(name + '\\s+REG_\\w+\\s+(.+)'))
      return m ? m[1].trim() : ''
    }
    if (get('ProxyEnable') !== '0x1') return null
    const server = get('ProxyServer')
    if (!server) return null
    const part = server.includes('=')
      ? ((server.split(';').find((p) => /^https=/i.test(p)) || server.split(';').find((p) => /^http=/i.test(p)) || '').split('=')[1])
      : server
    return parseProxyUrl(part)
  } catch { return null }
}

/** Variabel keluar privat kita: terpisah dari HTTPS_PROXY pengguna, hindari rantai ganda */
export const PRIVATE_ENV = 'AGARMOR_UPSTREAM_PROXY'

/** Apakah alamat proxy ini menunjuk ke diri kita sendiri (50100) -- bila iya harus konek langsung, kalau tidak jadi loop balik */
export function isSelfProxy(p, port = 50100) {
  if (!p?.url) return false
  try {
    const u = new URL(p.url)
    const host = u.hostname.replace(/^\[|\]$/g, '')
    if (!['127.0.0.1', 'localhost', '::1', '0.0.0.0'].includes(host)) return false
    return Number(u.port || 80) === Number(port)
  } catch { return false }
}

/** Konfigurasi eksplisit > env privat > HTTPS_PROXY > proxy sistem > langsung (yang menunjuk diri sendiri selalu diturunkan jadi langsung) */
export function resolveEgress(cfg = {}, env = process.env, deps = {}) {
  const port = cfg.divert?.port || 50100
  const explicit = cfg.divert?.proxy
  if (explicit === 'direct' || explicit === false) return { ...DIRECT, why: 'config:direct' }
  const fromCfg = parseProxyUrl(explicit)
  if (fromCfg) return selfGuard({ ...fromCfg, why: 'config' }, port)

  const fromPrivate = parseProxyUrl(env[PRIVATE_ENV])
  if (fromPrivate) return selfGuard({ ...fromPrivate, why: 'private-env' }, port)

  const fromEnv = parseProxyUrl(env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy)
  if (fromEnv) return selfGuard({ ...fromEnv, why: 'env' }, port)

  const fromSys = systemProxy(deps)
  if (fromSys) return selfGuard({ ...fromSys, why: 'system' }, port)

  return { ...DIRECT, why: 'fallback-direct' }
}

function selfGuard(e, port) {
  if (!isSelfProxy(e, port)) return e
  return { ...DIRECT, why: e.why + ':self-loop' }
}

export function describeEgress(e) {
  return e.kind === 'direct' ? `direct(${e.why})` : `${e.url}(${e.why})`
}

/** Peringatan risiko rantai ganda di jalur ini: sejak 2.39 klien membaca proxy sistem sendiri, kalau kita ikut membaca jadi dua segmen */
export function egressRisk(e) {
  if (e.why === 'env' || e.why === 'system') {
    return `${e.why} jalur keluar mungkin berantai ganda dengan proxy sistem milik klien sendiri (sejak 2.39 klien membaca proxy sistem); kalau tidak stabil set ${PRIVATE_ENV} atau divert.proxy=direct`
  }
  return ''
}

/** Bangun terowongan TLS ke host:port lewat proxy HTTP (CONNECT) */
export function tunnelViaProxy(proxyUrl, host, port, timeoutMs = 20000) {
  const p = new URL(proxyUrl)
  return new Promise((resolve, reject) => {
    const sock = netConnect({ host: p.hostname, port: Number(p.port || 80) })
    let done = false
    const fail = (e) => { if (done) return; done = true; clearTimeout(timer); try { sock.destroy() } catch {} ; reject(e) }
    const timer = setTimeout(() => fail(new Error('proxy-connect-timeout')), timeoutMs)
    timer.unref && timer.unref()

    sock.on('error', fail)
    sock.on('connect', () => {
      sock.write(`CONNECT ${host}:${port} HTTP/1.1\r\nHost: ${host}:${port}\r\nProxy-Connection: keep-alive\r\n\r\n`)
    })
    let buf = ''
    const onData = (chunk) => {
      buf += chunk.toString('latin1')
      if (!buf.includes('\r\n\r\n')) return
      sock.removeListener('data', onData)
      const line = buf.split('\r\n')[0] || ''
      const m = line.match(/^HTTP\/1\.[01]\s+(\d{3})/)
      const code = m ? Number(m[1]) : 0
      if (code !== 200) { return fail(new Error('proxy-connect-' + (code || 'bad'))) }
      clearTimeout(timer)
      if (done) return
      done = true
      const tls = tlsConnect({ socket: sock, servername: host })
      tls.on('error', reject)
      tls.once('secureConnect', () => resolve(tls))
    }
    sock.on('data', onData)
  })
}
