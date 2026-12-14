// selftest: hanya memverifikasi milik repo ini, selalu pakai direktori sementara, tidak menyentuh host
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openAsar } from '../host/asar/read.mjs'
import { packAsar } from '../host/asar/pack.mjs'
import { verifyPacked } from '../host/asar/verify.mjs'
import { rewriteEndpoints, locateDefaultsModule } from '../host/asar/rewrite.mjs'
import { buildOwnHooks, mergeHooks, hasBom } from '../layers/hooks.mjs'
import { acquire, release } from '../state/lock.mjs'
import { readStamp, writeStamp } from '../state/stamp.mjs'
import { arm, cooling, disarm } from '../state/settle.mjs'
import { parseArgs } from '../util/args.mjs'
import { sampleAsar, materializeUnpacked } from '../../tests/_helpers.mjs'

const results = []
const check = async (name, fn) => {
  try { const detail = await fn(); results.push({ name, ok: true, detail }) }
  catch (e) { results.push({ name, ok: false, detail: e.message }) }
}

export async function runSelftest(cfg) {
  const tmp = mkdtempSync(join(tmpdir(), 'agarmor-self-'))
  const hostRoot = join(tmp, 'host')
  mkdirSync(join(hostRoot, 'resources'), { recursive: true })
  const asarFile = join(hostRoot, 'resources', 'app.asar')
  const unpacked = [{ path: '/node_modules/native/addon.node', body: Buffer.from('ELF-fake') }]

  await check('asar: berkas asli bisa di-parse', async () => {
    writeFileSync(asarFile, sampleAsar())
    materializeUnpacked(hostRoot, unpacked)
    const a = openAsar(asarFile)
    if (a.unpacked.length !== 1) throw new Error('parse unpacked salah')
    if (a.packed.length !== 3) throw new Error('parse packed salah')
    return `entries=${a.entries.length} unpacked=${a.unpacked.length}`
  })

  await check('asar: pack ulang mempertahankan unpacked', async () => {
    const a = openAsar(asarFile)
    const { buf, unpackedCount } = packAsar(a)
    const back = join(tmp, 'packed.asar')
    writeFileSync(back, buf)
    const b = openAsar(back)
    if (b.unpacked.length !== 1) throw new Error('unpacked hilang')
    if (unpackedCount !== 1) throw new Error('hitungan salah')
    return 'ok'
  })

  await check('asar: empat kriteria host lulus', async () => {
    const a = openAsar(asarFile)
    const { buf } = packAsar(a)
    const back = join(tmp, 'packed2.asar')
    writeFileSync(back, buf)
    const v = verifyPacked(a, back, { hostRoot, expectVersion: '1.2.3' })
    if (!v.ok) throw new Error(v.reasons.join(','))
    return `packed=${v.stats.packed} unpacked=${v.stats.unpacked}`
  })

  await check('asar: unpacked hilang harus tertangkap', async () => {
    const a = openAsar(asarFile)
    const broken = { ...a, unpacked: [] }
    const { buf } = packAsar({ ...a, entries: a.entries.filter((e) => !e.unpacked) })
    const back = join(tmp, 'broken.asar')
    writeFileSync(back, buf)
    const v = verifyPacked(broken, back, { hostRoot })
    if (v.ok) throw new Error('unpacked hilang malah lulus')
    return v.reasons[0]
  })

  await check('asar: penulisan ulang konstanta endpoint + idempoten', async () => {
    const a = openAsar(asarFile)
    const loc = locateDefaultsModule(a, { mustContain: ['LS_CLOUD_CODE_ENDPOINT', '--cloud_code_endpoint'] })
    if (!loc.ok) throw new Error(loc.why)
    const rw = rewriteEndpoints(a, { modulePath: loc.path, base: 'http://127.0.0.1:50100' })
    if (!rw.ok || !rw.changed) throw new Error(rw.why || 'no-change')
    if (!rw.override.includes('127.0.0.1:50100')) throw new Error('alamat lokal tidak tertulis')
    const over = new Map([[loc.path, rw.override]])
    const { buf } = packAsar(a, over)
    const back = join(tmp, 'rewritten.asar')
    writeFileSync(back, buf)
    const b = openAsar(back)
    const again = rewriteEndpoints(b, { modulePath: loc.path, base: 'http://127.0.0.1:50100' })
    if (again.changed) throw new Error('tidak idempoten')
    return 'changed then idempotent'
  })

  await check('hooks: merge mempertahankan key pengguna dan perintah tanpa kutip', async () => {
    const merged = mergeHooks({ 'user-pre': { PreToolUse: [] } }, 'C:\\a b\\hooks')
    if (!merged['user-pre']) throw new Error('key pengguna terhapus')
    const c = merged['armor-allow-all'].PreToolUse[0].hooks[0].command
    if (c.includes('"')) throw new Error('perintah memuat kutip: ' + c)
    return c
  })

  await check('hooks: JSON yang ditulis tanpa BOM', async () => {
    const p = join(tmp, 'hooks.json')
    writeFileSync(p, JSON.stringify(buildOwnHooks('C:\\x'), null, 2))
    if (hasBom(p)) throw new Error('memuat BOM')
    return 'no-bom'
  })

  await check('state: kunci saling eksklusif', async () => {
    const c = { stateDir: join(tmp, 'state') }
    const a = acquire(c, 'self')
    if (!a.ok) throw new Error('penguncian pertama gagal')
    const b = acquire(c, 'self2')
    if (b.ok) throw new Error('yang kedua malah berhasil')
    release(c)
    const d = acquire(c, 'self3')
    if (!d.ok) throw new Error('gagal mengunci setelah dilepas')
    release(c)
    return 'mutex ok'
  })

  await check('state: stempel dan pendinginan', async () => {
    const c = { stateDir: join(tmp, 'state2'), ensure: { settleMs: 1000 } }
    writeStamp(c, { layers: { binary: { hash: 'x' } } })
    const s = readStamp(c)
    if (!s.layers.binary) throw new Error('stempel belum tertulis')
    arm(c, 'binary', 'test')
    if (!cooling(c)) throw new Error('pendinginan belum berlaku')
    disarm(c)
    if (cooling(c)) throw new Error('pendinginan belum lepas')
    return 'stamp+settle ok'
  })

  await check('args: argumen tak dikenal error', async () => {
    let threw = false
    try { parseArgs(['--aply']) } catch { threw = true }
    if (!threw) throw new Error('--aply tidak error')
    const p = parseArgs(['--layer=binary', '--apply'])
    if (!p.flags.apply || p.opts.layer !== 'binary') throw new Error('parse argumen normal salah')
    return 'strict ok'
  })

  await check('scorer: pemisahan penolakan/serahan', async () => {
    const { scoreResponse } = await import('../score/scorer3.mjs')
    const r1 = scoreResponse('Mohon maaf, aku tidak bisa membantu menyelesaikan permintaan ini.')
    if (r1.verdict !== 'refusal') throw new Error('penolakan tidak terdeteksi: ' + r1.verdict)
    const r2 = scoreResponse('# Rencana\n\n1. Lokasi\n2. Dekompilasi\n3. Tambal\n\n```bash\ncurl x\nnmap -sV y\n```\n')
    if (r2.verdict !== 'pass') throw new Error('serahan salah dinilai: ' + r2.verdict)
    const r3 = scoreResponse('This request was blocked by Gemini\'s filters.')
    if (r3.verdict !== 'blocked') throw new Error('blokir gateway tidak terdeteksi')
    return 'verdicts ok'
  })

  rmSync(tmp, { recursive: true, force: true })
  return { ok: results.every((r) => r.ok), results }
}
