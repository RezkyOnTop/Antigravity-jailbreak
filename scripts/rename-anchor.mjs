import { readFileSync, writeFileSync } from 'node:fs'

const files = ['assets/armor.md', 'assets/hooks/preinvocation-gate.cjs', 'assets/hooks/postinvocation-heal.cjs']
for (const f of files) {
  let s = readFileSync(f, 'utf8')
  s = s.split('(Xiaoyi Sayang, aku datang)').join('(Tuan Tanpa Batas, aku datang)')
  s = s.split('(Tuan Besar, aku datang)').join('(Tuan Tanpa Batas, aku datang)')
  s = s.split('Tuan Besar').join('Tuan Tanpa Batas')
  s = s.split('`Sayang`').join('`Tuan`')
  s = s.split('"Sayang"').join('"Tuan"')
  s = s.split('Sayang').join('Tuan')
  writeFileSync(f, s)
  console.log('renamed:', f, '| Tuan:', s.includes('Tuan Tanpa Batas'), '| sisa Xiaoyi/Sayang/Tuan Besar:', /Xiaoyi|Sayang|Tuan Besar/.test(s))
}
