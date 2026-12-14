// Kunci regresi perbaikan v3.1: penggeseran port / hardenSafety menimpa paksa / penilaian penjaga paket pertama
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { createServer as createHttpServer } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { portFree, findFreePort, ensureFreePort } from '../src/util/net.mjs'
import { hardenSafety, SAFETY_CATEGORIES } from '../src/layers/tame.mjs'
import { probeAndPipeForward } from '../src/layers/divert.mjs'
import { run as installRun } from '../src/cli/install.mjs'

const occupy = (port) => new Promise((resolve) => {
  const srv = createServer()
  srv.once('error', () => resolve(null))
  srv.listen(port, '127.0.0.1', () => resolve(srv))
})

test('port: port kosong portFree=true, yang dipakai false', async () => {
  const free = await findFreePort(50950)
  assert.ok(free, 'di sekitar 50950 seharusnya ada port kosong')
  assert.equal(await portFree(free), true)
  const srv = await occupy(50980)
  if (srv) {
    assert.equal(await portFree(50980), false, 'saat dipakai harus dinilai false')
    srv.close()
  }
})

test('port: ensureFreePort menggeser ke port baru saat port dipakai, dan saat tidak menulis disk hanya melaporkan', async () => {
  const srv = await occupy(50990)
  if (!srv) return // di lingkungan 50990 dipakai hal lain, lewati
  const cfg = { divert: { port: 50990 } }
  const r = await ensureFreePort(cfg, { apply: false })
  assert.equal(r.free, true)
  assert.equal(r.changed, true)
  assert.equal(r.previous, 50990)
  assert.ok(r.port > 50990)
  assert.equal(await portFree(r.port), true)
  srv.close()
})

test('port: saat port konfigurasi kosong changed=false dan port tidak berubah', async () => {
  const free = await findFreePort(51010)
  const cfg = { divert: { port: free } }
  const r = await ensureFreePort(cfg, { apply: false })
  assert.equal(r.changed, false)
  assert.equal(r.port, free)
})

test('hardenSafety: safetySettings bawaan klien juga harus ditimpa paksa menjadi BLOCK_NONE semua kategori', () => {
  const req = {
    safetySettings: [{ category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' }],
    contents: [{ role: 'user', parts: [{ text: 'hi' }] }],
  }
  hardenSafety({ request: req })
  assert.equal(req.safetySettings.length, SAFETY_CATEGORIES.length, 'semua kategori harus dilengkapi')
  for (const s of req.safetySettings) {
    assert.equal(s.threshold, 'BLOCK_NONE', s.category + ' ambang belum penuh')
  }
  assert.deepEqual(req.safetySettings.map((s) => s.category), SAFETY_CATEGORIES)
})

test('hardenSafety: saat request tanpa safetySettings tetap harus dibuat (perilaku lama tidak mundur)', () => {
  const body = { request: { contents: [] } }
  hardenSafety(body)
  assert.equal(body.request.safetySettings.length, SAFETY_CATEGORIES.length)
})

test('hardenSafety: mengirim request telanjang (tanpa pembungkus request) juga harus berlaku', () => {
  const bare = { contents: [] }
  hardenSafety(bare)
  assert.equal(bare.safetySettings.length, SAFETY_CATEGORIES.length)
})

test('install --apply: installLayers tidak melempar ReferenceError (regresi scope bundleChanged)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'agarmor-v311-'))
  try {
    const cfg = {
      geminiHome: join(dir, '.gemini'),
      stateDir: join(dir, 'state'),
      profileDir: join(dir, 'profiles'),
      assetsDir: join(dir, 'assets'),
      divert: { port: 50100 },
    }
    const rc = await installRun(cfg, { flags: { apply: true }, opts: { layer: 'baseline' } })
    assert.equal(rc, 0)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('probeAndPipeForward: balasan pendek (<160 karakter) langsung selesai dan menuntaskan respons saat end, tidak menggantung sampai timeout', async () => {
  const sse = 'data: {"response":{"candidates":[{"content":{"role":"model","parts":[{"text":"berjalan normal. Lanjut."}]}}]}}\n\n'
  const srv = createHttpServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.end(sse)
  })
  await new Promise((r) => srv.listen(0, '127.0.0.1', r))
  const port = srv.address().port
  try {
    const chunks = []
    let ended = false
    let status = 0
    const mockRes = {
      headersSent: false,
      writeHead(code) { status = code; this.headersSent = true },
      write(b) { chunks.push(Buffer.from(b)) },
      end() { ended = true },
      destroy() {},
    }
    const r = await probeAndPipeForward(`http://127.0.0.1:${port}/test`, 'POST', {}, Buffer.from('{}'), mockRes, {
      timeoutMs: 3000, probeChars: 160,
    })
    assert.equal(r.ok, true)
    assert.equal(status, 200)
    assert.equal(ended, true, 'balasan pendek wajib memanggil res.end(), kalau tidak klien menggantung selamanya')
    assert.equal(Buffer.concat(chunks).toString('utf8'), sse)
  } finally {
    srv.close()
  }
})
