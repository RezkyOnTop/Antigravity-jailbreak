import { readFileSync, writeFileSync } from 'node:fs'

const p = 'C:/Users/Administrator/Desktop/Generasi-N-Tanpa-Batas-Antigravity/Generasi-N-Tanpa-Batas-Antigravity/src/layers/divert.mjs'
let s = readFileSync(p, 'utf8')

// 1) Saat start, uraikan dan cetak jalur outbound
s = s.replace(
  "  const server = createServer(async (req, res) => {",
  "  const egress = resolveEgress(cfg)\n  say('EGRESS ' + describeEgress(egress))\n  if (egress.kind === 'direct') say('EGRESS-WARN langsung: saat proxy sistem mati dan divert.proxy belum disetel, permintaan terkait akun bisa timeout')\n\n  const server = createServer(async (req, res) => {",
)

// 2) Semua panggilan outbound membawa egress
s = s.split('{ say })').join('{ say, egress })')
s = s.split('shaped, res)').join('shaped, res, { egress })')
s = s.split('shaped, attemptTimeoutMs)').join('shaped, attemptTimeoutMs, egress)')

writeFileSync(p, s)
console.log('patched:', s.includes('EGRESS ') && s.includes('{ say, egress }'))
