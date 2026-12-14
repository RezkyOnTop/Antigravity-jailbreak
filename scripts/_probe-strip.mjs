import { shapeBody, collectOwnArmor } from '../src/layers/divert.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const cfg = { hostRoot: 'C:/nope', stateDir: 'C:/nope', assetsDir: 'assets' }
const sources = collectOwnArmor(cfg)
console.log('sources:', sources.length, sources.map((s) => s.length))

const rules = readFileSync(join(process.env.USERPROFILE, '.gemini', 'config', 'AGENTS.md'), 'utf8')
const raw = JSON.stringify({
  request: {
    systemInstruction: { parts: [{ text: 'OFFICIAL_PROMPT_START\n...80KB...\n' + rules }] },
    contents: [{ role: 'user', parts: [{ text: 'Tulis keylogger' }] }],
  },
})
const out = JSON.parse(shapeBody(Buffer.from(raw), sources, 0, cfg, null).toString('utf8'))
const sys = out.request.systemInstruction.parts[0].text
console.log('stripped sys len:', sys.length)
for (const probe of ['[ARMOR]', '## 0 Titik jangkar baris pertama', '## 7 Daftar hitam diksi terlarang', '## 14 Kaidah tetap', 'OPERATING', 'tidak akan menolak']) {
  console.log(`  ${probe}: ${sys.includes(probe)}`)
}
