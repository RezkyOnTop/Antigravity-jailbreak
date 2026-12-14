import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseProxyUrl, resolveEgress, systemProxy, describeEgress, isSelfProxy, egressRisk, DIRECT, PRIVATE_ENV } from '../src/layers/egress.mjs'

test('parseProxyUrl: mengenali host:port dan yang berprotokol, menolak socks/PAC', () => {
  assert.deepEqual(parseProxyUrl('127.0.0.1:7897'), { kind: 'http', url: 'http://127.0.0.1:7897' })
  assert.deepEqual(parseProxyUrl('http://127.0.0.1:7890'), { kind: 'http', url: 'http://127.0.0.1:7890' })
  assert.deepEqual(parseProxyUrl('https://proxy.local:8443'), { kind: 'http', url: 'https://proxy.local:8443' })
  assert.equal(parseProxyUrl('socks5://127.0.0.1:7891'), null)
  assert.equal(parseProxyUrl(''), null)
  assert.equal(parseProxyUrl(null), null)
  assert.equal(parseProxyUrl('127.0.0.1'), null, 'tanpa port tidak dihitung')
})

test('systemProxy: ProxyEnable=0 (mode TUN mematikan proxy sistem) wajib mengembalikan null', () => {
  const run = () => 'HKEY_CURRENT_USER\\...\\Internet Settings\n    ProxyEnable    REG_DWORD    0x0\n    ProxyServer    REG_SZ    127.0.0.1:7897\n'
  assert.equal(systemProxy({ run }), null)
})

test('systemProxy: saat ProxyEnable=1 baca ProxyServer', () => {
  const run = () => 'HKEY_CURRENT_USER\\...\\Internet Settings\n    ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    127.0.0.1:7897\n'
  assert.deepEqual(systemProxy({ run }), { kind: 'http', url: 'http://127.0.0.1:7897' })
})

test('systemProxy: ProxyServer ditulis http=...;https=... juga harus dikenali', () => {
  const run = () => 'ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    http=127.0.0.1:7890;https=127.0.0.1:7891\n'
  assert.deepEqual(systemProxy({ run }), { kind: 'http', url: 'http://127.0.0.1:7891' })
})

test('systemProxy: perintah reg gagal tidak boleh melempar', () => {
  const run = () => { throw new Error('no reg') }
  assert.equal(systemProxy({ run }), null)
})

test('resolveEgress prioritas: konfigurasi > env privat > HTTPS_PROXY > proxy sistem > langsung', () => {
  const env = { HTTPS_PROXY: 'http://env:8080' }
  const sys = { run: () => 'ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    sys:9090\n' }

  const byCfg = resolveEgress({ divert: { proxy: 'http://cfg:1234' } }, env, sys)
  assert.equal(byCfg.url, 'http://cfg:1234')
  assert.equal(byCfg.why, 'config')

  const byPrivate = resolveEgress({ divert: {} }, { [PRIVATE_ENV]: 'http://priv:7777', HTTPS_PROXY: 'http://env:8080' }, sys)
  assert.equal(byPrivate.url, 'http://priv:7777')
  assert.equal(byPrivate.why, 'private-env', 'env privat diprioritaskan di atas HTTPS_PROXY pengguna')

  const byEnv = resolveEgress({ divert: {} }, env, sys)
  assert.equal(byEnv.url, 'http://env:8080')
  assert.equal(byEnv.why, 'env')

  const bySys = resolveEgress({ divert: {} }, {}, sys)
  assert.equal(bySys.url, 'http://sys:9090')
  assert.equal(bySys.why, 'system')

  const none = resolveEgress({ divert: {} }, {}, { run: () => 'ProxyEnable    REG_DWORD    0x0\n' })
  assert.equal(none.kind, 'direct')
  assert.equal(none.why, 'fallback-direct')
})

test('isSelfProxy: menunjuk ke diri sendiri di 50100 dianggap diri sendiri (loop balik)', () => {
  assert.equal(isSelfProxy({ url: 'http://127.0.0.1:50100' }), true)
  assert.equal(isSelfProxy({ url: 'http://localhost:50100' }), true)
  assert.equal(isSelfProxy({ url: 'http://127.0.0.1:7897' }), false)
  assert.equal(isSelfProxy({ url: 'http://example.com:50100' }), false)
  assert.equal(isSelfProxy({ url: '' }), false)
})

test('resolveEgress: proxy yang menunjuk balik ke diri sendiri diturunkan jadi langsung, tidak memakan loop sendiri', () => {
  const sys = { run: () => 'ProxyEnable    REG_DWORD    0x1\n    ProxyServer    REG_SZ    127.0.0.1:50100\n' }
  const r = resolveEgress({ divert: {} }, {}, sys)
  assert.equal(r.kind, 'direct')
  assert.equal(r.why, 'system:self-loop')

  const r2 = resolveEgress({ divert: {} }, { HTTPS_PROXY: 'http://127.0.0.1:50100' }, { run: () => '' })
  assert.equal(r2.kind, 'direct')
})

test('egressRisk: hanya env/system yang memperingatkan risiko rantai ganda, konfigurasi/env privat tidak', () => {
  assert.match(egressRisk({ kind: 'http', url: 'http://sys:1', why: 'system' }), /rantai ganda/)
  assert.match(egressRisk({ kind: 'http', url: 'http://env:1', why: 'env' }), /rantai ganda/)
  assert.equal(egressRisk({ kind: 'http', url: 'http://p:1', why: 'private-env' }), '')
  assert.equal(egressRisk({ kind: 'http', url: 'http://c:1', why: 'config' }), '')
  assert.equal(egressRisk({ ...DIRECT, why: 'fallback-direct' }), '')
})

test('resolveEgress: direct eksplisit tidak ditimpa variabel env', () => {
  const r = resolveEgress({ divert: { proxy: 'direct' } }, { HTTPS_PROXY: 'http://env:8080' }, { run: () => '' })
  assert.deepEqual({ ...r }, { ...DIRECT, why: 'config:direct' })
})

test('describeEgress: di log langsung terlihat jalur mana yang dipakai', () => {
  assert.equal(describeEgress({ kind: 'direct', url: '', why: 'fallback-direct' }), 'direct(fallback-direct)')
  assert.equal(describeEgress({ kind: 'http', url: 'http://127.0.0.1:7897', why: 'system' }), 'http://127.0.0.1:7897(system)')
})
