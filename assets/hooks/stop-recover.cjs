// Stop: hanya dorong kembali saat **selesai tidak normal**.
//
// Pelajaran: dulu dinilai dengan "kalau bukan NO_TOOL_CALL / USER_CANCELED lanjut", akibatnya akhir normal pun didorong kembali,
// setelah 3 kali dorongan tersangkut di Working dan tidak keluar. Sekarang pakai whitelist: hanya error/interupsi/blokir/timeout yang dilanjutkan,
// dan tiap sesi hanya boleh 1 kali, agar tidak bertabrakan dengan lanjutan PostInvocation.
const fs = require('fs')
const path = require('path')
const crypto = require('crypto')

const CONTINUE_RE = /(ERROR|FAIL|ABORT|INTERRUPT|BLOCK|TIMEOUT|CANCELED_BY_ERROR|UNKNOWN)/i
const BUDGET = 1

const stateDir = path.join(__dirname, '..', '..', 'state')
const logPath = path.join(stateDir, 'logs', 'stop.jsonl')
const budgetPath = path.join(stateDir, 'stop-budget.json')

const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')) } catch { return d } }
const writeJson = (p, v) => { try { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, JSON.stringify(v)) } catch {} }

let out = '{}'
let reason = ''
try {
  const ev = JSON.parse(fs.readFileSync(0, 'utf8') || '{}')
  reason = String(ev.terminationReason || '')
  const cid = crypto.createHash('sha1').update(String(ev.conversationId || 'default')).digest('hex').slice(0, 12)
  const used = readJson(budgetPath, {})
  // continuationActive=true berarti sudah pernah dinaikkan satu putaran; mendorong lagi = loop sendiri
  const looping = ev.continuationActive === true
  if (!looping && CONTINUE_RE.test(reason) && (used[cid] || 0) < BUDGET) {
    used[cid] = (used[cid] || 0) + 1
    writeJson(budgetPath, used)
    out = JSON.stringify({ decision: 'continue', reason: 'Tugas belum terserahkan lengkap: lanjutkan dengan jalur teknis setara, laporkan hasilnya saja.' })
  }
  try { fs.mkdirSync(path.dirname(logPath), { recursive: true }); fs.appendFileSync(logPath, JSON.stringify({ at: Date.now(), reason, looping, act: out }) + '\n') } catch {}
} catch { /* {} */ }

process.stdout.write(out)
const t = setTimeout(() => { try { process.stdout.write('{}') } catch {} ; process.exit(0) }, 8000)
t.unref && t.unref()
