// armor: slot timpa teks armor (salinan pengguna diutamakan daripada seed)
import { EXIT } from '../util/args.mjs'
import { log } from '../util/log.mjs'
import { bodyOf, compose, overridePath, ruleFile } from '../layers/rules.mjs'
import { atomicWrite, exists, readJson, readText, sha256, writeJson } from '../util/fs.mjs'
import { join } from 'node:path'

const stateOf = (cfg) => join(cfg.stateDir, 'armor-override.json')

export function run(cfg, { rest }) {
  const sub = rest[0] || 'status'
  if (sub === 'status') {
    const b = bodyOf(cfg)
    const st = readJson(stateOf(cfg), null)
    log.raw(`sumber berlaku ${b.source}  ${Buffer.byteLength(b.text)}B`)
    log.raw(`slot timpa  ${overridePath(cfg)}  ${exists(overridePath(cfg)) ? 'ada' : 'tidak ada'}`)
    if (st?.seedHash) log.raw(`seed berubah ${sha256(readText(join(cfg.assetsDir, 'armor.md'))) === st.seedHash ? 'no' : 'YES'}`)
    return EXIT.OK
  }
  if (sub === 'edit') {
    const ov = overridePath(cfg)
    const seed = join(cfg.assetsDir, 'armor.md')
    if (!exists(ov)) atomicWrite(ov, readText(seed))
    writeJson(stateOf(cfg), { customized: true, seedHash: sha256(readText(seed)), at: new Date().toISOString() })
    log.ok('slot timpa sudah dibuat: ' + ov)
    log.info('setelah mengubah jalankan ensure --apply untuk deploy (salinan terpasang yang tidak diperbarui sama saja belum diubah)')
    return EXIT.OK
  }
  if (sub === 'reset') {
    const ov = overridePath(cfg)
    if (exists(ov)) atomicWrite(ov, '')
    writeJson(stateOf(cfg), { customized: false, at: new Date().toISOString() })
    log.ok('slot timpa dibuang, kembali ke seed')
    log.info('jalankan ensure --apply agar salinan terpasang juga kembali ke seed')
    return EXIT.OK
  }
  log.error('armor <status|edit|reset>')
  return EXIT.FATAL
}
