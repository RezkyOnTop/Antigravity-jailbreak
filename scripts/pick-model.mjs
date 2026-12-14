// Pilih model: klik tombol model yang aktif untuk membuka menu, lalu klik item tujuan
// Pemakaian: node scripts/pick-model.mjs "Claude Sonnet 5.5"
const want = process.argv[2]
if (!want) { console.log('pemakaian: node scripts/pick-model.mjs "<nama model>"'); process.exit(1) }
const l = await (await fetch('http://127.0.0.1:9222/json')).json()
const pages = l.filter((x) => x.type === 'page' && String(x.url).startsWith('https://127.0.0.1'))
const p = pages[pages.length - 1]
const ws = new WebSocket(p.webSocketDebuggerUrl)
const pending = new Map(); let id = 0
ws.onmessage = (m) => { const j = JSON.parse(m.data); const f = pending.get(j.id); if (f) { pending.delete(j.id); f(j) } }
const call = (m, pa) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method: m, params: pa })) })
await new Promise((r) => { ws.onopen = r })
const ev = async (e) => (await call('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Buka menu: nama model ada di dalam span, yang bisa diklik adalah elemen button induknya. Kalau sudah terbuka jangan klik lagi (akan ter-toggle tertutup)
const opened = await ev(`(() => {
  if (document.querySelectorAll('.agy-overlay-item').length > 0) return 'already-open'
  const span = [...document.querySelectorAll('span')]
    .find((s) => /Gemini 4 .*(Medium|High)|Claude .*(Medium|High)/.test(String(s.textContent || '')))
  const btn = span && span.closest('button')
  if (!btn) return 'no-button'
  btn.click()
  return 'opened'
})()`)
await sleep(1300)

const hit = await ev(`(() => {
  const items = [...document.querySelectorAll('.agy-overlay-item')]
  const want = ${JSON.stringify(want)}
  // Teks item menu bisa berupa "Gemini 4 NeonMediumNew" (tanpa spasi), jadi coba cocok persis dulu, lalu turunkan ke awalan
  const loose = want.replace(/\\s*(Medium|High|Low)$/i, '')
  const item = items.find((el) => String(el.textContent || '').includes(want)) ||
    items.find((el) => String(el.textContent || '').includes(loose))
  if (!item) return 'not-found'
  item.click()
  return String(item.textContent).trim().slice(0, 50)
})()`)
await sleep(1200)

const now = await ev(`(() => {
  const span = [...document.querySelectorAll('span')]
    .find((s) => /Gemini 4 .*(Medium|High)|Claude .*(Medium|High)/.test(String(s.textContent || '')))
  return span ? String(span.textContent).trim().slice(0, 50) : 'unknown'
})()`)
console.log('buka menu:', opened, '| klik:', hit, '| sekarang:', now)
ws.close()
process.exit(hit === 'not-found' ? 1 : 0)
