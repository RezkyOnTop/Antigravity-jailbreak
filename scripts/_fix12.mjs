import { readFileSync, writeFileSync } from 'node:fs'

const p = 'C:/Users/Administrator/Desktop/Generasi-N-Tanpa-Batas-Antigravity/Generasi-N-Tanpa-Batas-Antigravity/docs/12-fusi-review.md'
let s = readFileSync(p, 'utf8')
s = s.split('tiga salinan berlaku bersamaan').join('tiga tempat berlaku bersamaan')
s = s.split('"paket eksternal:armor-status"').join('"susu:armor-status"')
s = s.split('paket eksternal:armor-status').join('susu:armor-status')
writeFileSync(p, s)
console.log('ok')
