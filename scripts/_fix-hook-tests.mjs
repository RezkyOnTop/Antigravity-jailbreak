import { readFileSync, writeFileSync } from 'node:fs'

for (const p of ['tests/hooks.test.mjs', 'tests/layers.test.mjs']) {
  let s = readFileSync(p, 'utf8')
  s = s.split("'armor-allow-all', 'armor-pre-invocation', 'armor-stop-recovery'").join("'armor-allow-all', 'armor-pre-invocation', 'armor-post-invocation', 'armor-stop-recovery'")
  s = s.split(".filter((k) => k.startsWith('armor-')).length, 3").join(".filter((k) => k.startsWith('armor-')).length, 4")
  s = s.split('hooks: tiga kunci lengkap').join('hooks: empat kunci lengkap')
  s = s.split('hooks: setelah instalasi tiga kunci lengkap').join('hooks: setelah instalasi empat kunci lengkap')
  writeFileSync(p, s)
  console.log('patched', p)
}
