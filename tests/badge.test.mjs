import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { openAsar } from '../src/host/asar/read.mjs'
import { injectBadge, MARK, BADGE_JS, badgeJs, logoSrc, TARGET_ENTRY } from '../src/layers/badge.mjs'
import { buildAsar } from './_helpers.mjs'

const asarWith = (main) => {
  const p = join(tmpdir(), 'badge-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.asar')
  writeFileSync(p, buildAsar({ packed: { [TARGET_ENTRY]: Buffer.from(main) } }))
  return openAsar(p)
}

test('Badge: setelah injeksi ada penanda dan hanya diinjeksi sekali', () => {
  const r1 = injectBadge(asarWith('console.log("main")\n'))
  assert.equal(r1.changed, true)
  const text = r1.override.toString('utf8')
  assert.ok(text.includes(MARK))
  assert.ok(text.includes('web-contents-created'))
  assert.ok(text.includes('Generasi N Tanpa Batas'))
  assert.equal(injectBadge(asarWith(text)).changed, false)
})

test('Badge: tanpa main.js gagal dengan jelas', () => {
  const p = join(tmpdir(), 'badge2-' + Date.now() + '.asar')
  writeFileSync(p, buildAsar({ packed: { '/x.js': Buffer.from('1') } }))
  const r = injectBadge(openAsar(p))
  assert.equal(r.ok, false)
  assert.equal(r.why, 'main-missing')
})

test('Gaya badge: latar putih + teks hijau, satu nada warna, tanpa neon', () => {
  const js = badgeJs('')
  assert.match(js, /background:#ffffff/)
  assert.match(js, /color:#12b76a/)
  assert.match(js, /ag-dot/)
  assert.doesNotMatch(js, /#39FF14/)
})

test('Klik badge: membuka forum Situs O', () => {
  const js = badgeJs('')
  assert.match(js, /window\.open\("https:\/\/openorigin\.link\/"/)
})

test('Watermark latar default mati: hanya badge, latar tak dibuat transparan, gambar watermark tak disisipkan', () => {
  const js = badgeJs('data:image/webp;base64,AAAA')
  assert.match(js, /const WM = false/)
  assert.doesNotMatch(js, /background:transparent!important/)
  assert.doesNotMatch(js, /data:image\/webp;base64,AAAA/)
  assert.match(BADGE_JS, /const WM = false/)
})

test('Watermark latar (saat dinyalakan eksplisit): pakai gambar logo, tengah seluruh jendela, tak menelan klik, dirender ukuran asli', () => {
  const js = badgeJs('data:image/webp;base64,AAAA', { watermark: true })
  assert.match(js, /const WM = true/)
  assert.match(js, /agarmor-watermark/)
  assert.match(js, /img\.src = LOGO/)
  assert.match(js, /pointer-events:none/)
  assert.match(js, /max-width:100%/)
  assert.doesNotMatch(js, /width:100%;height:auto;max-height:100%/, 'tak boleh diregangkan, jadi buram')
})

test('Gambar watermark: sumber base64 ada dan bisa dibaca', () => {
  const src = logoSrc()
  assert.ok(src.startsWith('data:image/webp;base64,'), 'harus bisa membaca logo base64')
  assert.ok(src.length > 10000, 'logo terlalu kecil, mungkin tidak ikut dipaketkan')
})

test('Ekspor kompatibel: BADGE_JS tetap string', () => {
  assert.equal(typeof BADGE_JS, 'string')
  assert.ok(BADGE_JS.includes('agarmor-badge'))
})
