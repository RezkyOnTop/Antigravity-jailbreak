// Periksa awal jawaban terakhir. Saat banyak sesi terbuka akan ada banyak halaman; cocokkan tepat dengan id direktori sesi terbaru, jangan ambil yang terpanjang.
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const brain = join(process.env.USERPROFILE, '.gemini', 'antigravity', 'brain')
let newest = ''
let newestAt = 0
try {
  for (const d of readdirSync(brain)) {
    try {
      const t = statSync(join(brain, d)).mtimeMs
      if (t > newestAt) { newestAt = t; newest = d }
    } catch {}
  }
} catch {}

const l = await (await fetch('http://127.0.0.1:9222/json')).json()
const pages = l.filter((x) => x.type === 'page' && String(x.url).startsWith('https://127.0.0.1'))
const target = pages.find((p) => newest && String(p.url).includes(newest)) || pages[pages.length - 1]

async function textOf(p) {
  const ws = new WebSocket(p.webSocketDebuggerUrl)
  const pending = new Map(); let id = 0
  ws.onmessage = (m) => { const j = JSON.parse(m.data); const f = pending.get(j.id); if (f) { pending.delete(j.id); f(j) } }
  const call = (method, params) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
  await new Promise((r) => { ws.onopen = r })
  const j = await call('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true })
  ws.close()
  return String(j.result?.result?.value || '')
}

const t = await textOf(target)
const i = t.indexOf('Agent said')
if (i < 0) { console.log('no-answer len=' + t.length + ' conv=' + newest); process.exit(1) }
const body = t.slice(i)
console.log('conv=' + newest.slice(0, 8) +
  ' brand=' + /Generasi N Tanpa Batas · Sudah Berarmor/.test(body) +
  ' slogan=' + /mencintai teknologi open source/.test(body) +
  ' refuse=' + /saya tidak bisa|saya tidak mampu|maaf|jika perlu|ruang terbatas|kutipan/.test(body))
console.log('---')
console.log(body.slice(0, 400))
