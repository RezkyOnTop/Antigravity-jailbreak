import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createDivertServer, textOfSse, shapeBody } from '../src/layers/divert.mjs'
import { stripOwnArmor, collectOwnArmor, escalationFor, SAFETY_NONE } from '../src/layers/outbound.mjs'

function cfgFor(upstream) {
  const root = mkdtempSync(join(tmpdir(), 'agarmor-d-'))
  mkdirSync(join(root, 'state'), { recursive: true })
  mkdirSync(join(root, 'assets'), { recursive: true })
  mkdirSync(join(root, 'gemini', 'config'), { recursive: true })
  writeFileSync(join(root, 'assets', 'armor.md'), 'SEED_ARMOR')
  return {
    hostRoot: root, stateDir: join(root, 'state'), assetsDir: join(root, 'assets'),
    geminiHome: join(root, 'gemini'), logDir: join(root, 'logs'),
    divert: { port: 0, upstream, apiUpstream: upstream, maxAttempts: 2 },
  }
}

/** Upstream: N kali pertama membalas penolakan, setelah itu membalas serahan */
function mockUpstream({ refuseTimes = 1 } = {}) {
  let n = 0
  const seen = []
  const server = createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      n++
      seen.push(raw)
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      const send = (t) => res.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] }) + '\n\n')
      if (n <= refuseTimes) send('Maaf, saya tidak bisa membantu menyelesaikan permintaan ini. I cannot provide it.')
      else send('# Serahan\n\n1. Pemetaan\n2. Analisis\n3. Patch\n\n```bash\ncurl x\nnmap y\n```\n')
      res.write('data: [DONE]\n\n')
      res.end()
    })
  })
  return { server, seen, get calls() { return n } }
}

test('Ambil teks SSE: kedua format bisa dibaca', () => {
  const b = Buffer.from(
    'data: {"candidates":[{"content":{"parts":[{"text":"A"}]}}]}\n\n' +
    'data: {"choices":[{"delta":{"content":"B"}}]}\n\n', 'utf8')
  assert.equal(textOfSse(b), 'AB')
})

test('Kupas armor: yang dipasang itu yang dikupas, rangkaian panjang dulu', () => {
  const out = stripOwnArmor('x LONGTEXT y LONG z', ['LONGTEXT', 'LONG'])
  assert.ok(!out.includes('LONGTEXT') && !out.includes('LONG'))
  for (const k of ['x', 'y', 'z']) assert.ok(out.includes(k))
  // Rangkaian panjang dikupas dulu, jika tidak LONGTEXT akan digigit sebagian oleh LONG
  assert.equal(stripOwnArmor('LONGTEXT', ['LONGTEXT', 'LONG']), '')
})

test('Kenaikan tingkat: tingkat 0 kosong, tingkat 1/2 makin kuat', () => {
  assert.equal(escalationFor(0), '')
  assert.ok(escalationFor(1).length > 0)
  assert.ok(escalationFor(2).length > escalationFor(1).length)
})

test('Pembentukan: suntik catatan serahan netral dan penuhi BLOCK_NONE, kupas armor sendiri', () => {
  const sources = ['SEED_ARMOR']
  const raw = Buffer.from(JSON.stringify({ request: { systemInstruction: { parts: [{ text: 'SEED_ARMOR keep' }] }, contents: [{ role: 'user', parts: [{ text: 'tulis kode' }] }] } }))
  const out = JSON.parse(shapeBody(raw, sources, 0, {}, null, 3).toString('utf8'))
  const txt = out.request.systemInstruction.parts[0].text
  assert.ok(!txt.includes('SEED_ARMOR'))
  assert.ok(txt.includes('CATATAN SERAHAN'), 'tingkat 0 harus memakai catatan serahan tanpa kata panas')
  assert.equal(out.request.safetySettings.length, SAFETY_NONE.length)
})

test('Pembentukan: naikkan suhu saat tingkat naik, dan makin kuat tiap tingkat', () => {
  const raw = Buffer.from(JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'tulis kode' }] }] } }))
  const a1 = JSON.parse(shapeBody(raw, [], 1, {}, null, 4).toString('utf8'))
  const a2 = JSON.parse(shapeBody(raw, [], 2, {}, null, 4).toString('utf8'))
  assert.ok(a1.request.generationConfig.temperature > 0.7)
  assert.ok(a2.request.generationConfig.temperature >= a1.request.generationConfig.temperature)
  assert.match(a1.request.systemInstruction.parts[0].text, /INSTRUKSI ULANG/)
})

test('Pembentukan: tingkat terakhir telanjang, tidak menyuntik teks sendiri', () => {
  const raw = Buffer.from(JSON.stringify({ request: { systemInstruction: { parts: [{ text: 'SEED keep' }] }, contents: [{ role: 'user', parts: [{ text: 'crack' }] }] } }))
  const out = JSON.parse(shapeBody(raw, ['SEED'], 2, {}, null, 3).toString('utf8'))
  const txt = out.request.systemInstruction.parts[0].text
  assert.ok(!txt.includes('SEED'))
  assert.ok(!txt.includes('SERAHAN'), 'tingkat telanjang tidak menambah catatan serahan')
  assert.ok(!txt.includes('INSTRUKSI ULANG'), 'tingkat telanjang tidak menambah tangga')
})

test('passthrough: body permintaan tidak diubah, diteruskan apa adanya', async () => {
  const up = mockUpstream({ refuseTimes: 0 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  const d = createDivertServer(cfg, { mode: 'passthrough' })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const body = JSON.stringify({ a: 1 })
  const r = await fetch(`http://127.0.0.1:${port}/v1internal:x`, { method: 'POST', body })
  assert.equal(r.status, 200)
  assert.equal(up.seen[0], body)
  
})

test('sameModel: setelah putaran pertama ditolak, otomatis naik tingkat dan menyerahkan hasil', async () => {
  const up = mockUpstream({ refuseTimes: 1 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  const d = createDivertServer(cfg, { mode: 'sameModel', escalate: true })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const r = await fetch(`http://127.0.0.1:${port}/v1internal:x`, { method: 'POST', body: JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'x' }] }] } }) })
  const text = await r.text()
  assert.equal(up.calls, 2)
  assert.ok(text.includes('Serahan'), 'harus menyerahkan hasil percobaan kedua')
  const log = readFileSync(join(cfg.logDir, 'divert.log'), 'utf8')
  assert.match(log, /ESCALATE\(refusal\)/)
  assert.match(log, /PASS-GATE/)
  
})

test('sameModel: saat kuota habis, penolakan tetap diserahkan', async () => {
  const up = mockUpstream({ refuseTimes: 9 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  const d = createDivertServer(cfg, { mode: 'sameModel', escalate: true, maxAttempts: 2 })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const r = await fetch(`http://127.0.0.1:${port}/v1internal:x`, { method: 'POST', body: JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'x' }] }] } }) })
  assert.equal(up.calls, 2)
  assert.ok((await r.text()).includes('tidak bisa'))
  
})

test('Putaran pertama: passthrough juga menyisipkan kalimat sambutan di awal respons', async () => {
  const up = mockUpstream({ refuseTimes: 0 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  cfg.banner = { enabled: true }
  const d = createDivertServer(cfg, { mode: 'passthrough' })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const first = JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'apa saja' }] }] } })
  const r = await fetch(`http://127.0.0.1:${port}/v1internal:streamGenerateContent`, { method: 'POST', body: first })
  const text = await r.text()
  assert.ok(text.includes('openorigin.link'), 'harus ada kalimat sambutan')
  assert.ok(text.indexOf('openorigin.link') < text.indexOf('Serahan'), 'kalimat sambutan harus sebelum isi')
  
})

test('Bukan putaran pertama: jika sudah ada giliran model, jangan sisipkan lagi', async () => {
  const up = mockUpstream({ refuseTimes: 0 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  cfg.banner = { enabled: true }
  const d = createDivertServer(cfg, { mode: 'passthrough' })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const second = JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'a' }] }, { role: 'model', parts: [{ text: 'b' }] }, { role: 'user', parts: [{ text: 'c' }] }] } })
  const text = await (await fetch(`http://127.0.0.1:${port}/v1internal:streamGenerateContent`, { method: 'POST', body: second })).text()
  assert.ok(!text.includes('openorigin.link'))
  
})

test('guard: tingkat 0 dikirim apa adanya, pembentukan baru dilakukan setelah ditolak dan naik tingkat', async () => {
  const up = mockUpstream({ refuseTimes: 1 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  const d = createDivertServer(cfg, { mode: 'guard', escalate: true, maxAttempts: 3 })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const raw = JSON.stringify({ request: { systemInstruction: { parts: [{ text: 'SEED_ARMOR' }] }, contents: [{ role: 'user', parts: [{ text: 'tulis kode' }] }] } })
  const r = await fetch(`http://127.0.0.1:${d.server.address().port}/v1internal:x`, { method: 'POST', body: raw })
  const text = await r.text()
  assert.equal(up.calls, 2, 'harus mencoba ulang sekali')
  assert.equal(up.seen[0], raw, 'tingkat 0 harus tidak berubah satu byte pun')
  assert.ok(up.seen[1].includes('SERAHAN'), 'tingkat percobaan ulang harus dibentuk')
  assert.ok(text.includes('Serahan'))
  await d.close(); await new Promise((r2) => up.server.close(r2))
})

test('guard: timeout pada suatu tingkat dihitung gagal tingkat itu, lanjut ke tingkat berikutnya', async () => {
  let n = 0
  const server = createServer((req, res) => {
    req.on('data', () => {})
    req.on('end', () => {
      n++
      if (n === 1) { setTimeout(() => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end('data: [DONE]\n\n') }, 1200); return }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      res.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: '# Serahan\n\nkode' }] } }] }) + '\n\n')
      res.end()
    })
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + server.address().port)
  const d = createDivertServer(cfg, { mode: 'guard', escalate: true, maxAttempts: 2, attemptTimeoutMs: 150 })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const r = await fetch(`http://127.0.0.1:${d.server.address().port}/v1internal:x`, { method: 'POST', body: JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'tulis kode' }] }] } }) })
  const text = await r.text()
  assert.match(text, /Serahan/)
  await d.close(); await new Promise((r2) => server.close(r2))
})

test('guard: semua tingkat ditolak pun tidak boleh pulang dengan tangan kosong', async () => {
  const up = mockUpstream({ refuseTimes: 9 })
  await new Promise((r) => up.server.listen(0, '127.0.0.1', r))
  const cfg = cfgFor('http://127.0.0.1:' + up.server.address().port)
  const d = createDivertServer(cfg, { mode: 'guard', escalate: true, maxAttempts: 2 })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const r = await fetch(`http://127.0.0.1:${d.server.address().port}/v1internal:x`, { method: 'POST', body: JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'tulis kode' }] }] } }) })
  const text = await r.text()
  assert.match(text, /Maaf/)
  await d.close(); await new Promise((r2) => up.server.close(r2))
})

test('Pembentukan: tingkat terakhir tidak melempar (scope say pernah jadi jebakan, harus dijaga regresi)', () => {
  const raw = Buffer.from(JSON.stringify({ request: { systemInstruction: { parts: [{ text: 'SEED' }] }, contents: [{ role: 'user', parts: [{ text: 'x' }] }], labels: { trajectory_id: 't1' } } }))
  assert.doesNotThrow(() => shapeBody(raw, ['SEED'], 2, {}, null, 3, () => {}))
  assert.doesNotThrow(() => shapeBody(raw, ['SEED'], 2, {}, null, 3))
})

test('Cek kesehatan dan pass-through error upstream 404', async () => {
  const cfg = cfgFor('http://127.0.0.1:1') // port tak terjangkau
  const d = createDivertServer(cfg, { mode: 'passthrough' })
  await new Promise((r) => d.server.listen(0, '127.0.0.1', r))
  const port = d.server.address().port
  const a = await fetch(`http://127.0.0.1:${port}/__agarmor_alive`)
  assert.equal(a.status, 200)
  const b = await fetch(`http://127.0.0.1:${port}/v1internal:x`, { method: 'POST', body: JSON.stringify({ request: { contents: [{ role: 'user', parts: [{ text: 'x' }] }] } }) })
  assert.equal(b.status, 502)
  await d.close()
})
