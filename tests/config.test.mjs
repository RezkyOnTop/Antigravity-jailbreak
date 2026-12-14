import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mergeDeep, DEFAULTS } from '../src/util/paths.mjs'

test('mergeDeep: objek bersarang digabung dalam, array diganti utuh', () => {
  const base = { a: 1, n: { x: 1, y: 2 }, arr: [1, 2] }
  const over = { n: { y: 9, z: 3 }, arr: [7] }
  const out = mergeDeep(base, over)
  assert.equal(out.a, 1)
  assert.deepEqual(out.n, { x: 1, y: 9, z: 3 }, 'key default tidak boleh dimakan konfigurasi pengguna')
  assert.deepEqual(out.arr, [7], 'array diganti utuh')
})

test('mergeDeep: bila over bukan objek, kembalikan base apa adanya', () => {
  assert.deepEqual(mergeDeep({ a: 1 }, null), { a: 1 })
  assert.deepEqual(mergeDeep({ a: 1 }, [1]), { a: 1 })
})

test('Konfigurasi: menulis divert.port saja pun wajib mempertahankan upstream / apiUpstream', () => {
  // Ini reproduksi minimal bug "login hilang": shallow merge mengganti seluruh divert,
  // sehingga upstream=undefined, proxy menyusun tiap request jadi undefined/path -> Invalid URL -> 502.
  const out = mergeDeep(DEFAULTS, { divert: { port: 50999 } })
  assert.equal(out.divert.port, 50999)
  assert.equal(out.divert.upstream, DEFAULTS.divert.upstream)
  assert.equal(out.divert.apiUpstream, DEFAULTS.divert.apiUpstream)
  assert.ok(/^https:\/\//.test(out.divert.upstream))
})

test('Konfigurasi: endpoint di agarmor.config.json repo ini harus URL yang valid', () => {
  const raw = JSON.parse(readFileSync('agarmor.config.json', 'utf8'))
  const out = mergeDeep(DEFAULTS, raw)
  for (const key of ['upstream', 'apiUpstream']) {
    assert.ok(/^https?:\/\/[^/]+/.test(String(out.divert[key])), key + ' harus URL valid, aktual: ' + out.divert[key])
    assert.ok(!/undefined/.test(String(out.divert[key])), key + ' tidak boleh berisi undefined')
  }
})
