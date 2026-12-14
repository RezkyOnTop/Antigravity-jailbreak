// Reanchor · normalisasi: pecah jangkar lama menjadi "kerangka stabil"
//
// Tanda baca dan kata sambung adalah bagian yang paling sering berubah antar versi (", " di 2.34 menjadi " . " di 2.36),
// jadi kerangka hanya menyimpan huruf/angka/spasi/CJK.
// Strategi jendela: **prefiks diutamakan** -- kalimat penilai hampir selalu dimulai dari frasa tetap, separuh akhir paling sering ditulis ulang.
export const MIN_SKELETON = 40

const PUNCT = /[`*_~"'“”‘’]+/g
const SEP = /[,.;:!?()[\]{}<>|\\/—–-]+/g

export function skeletonOf(probe) {
  const base = String(probe || '').replace(PUNCT, '').replace(SEP, ' ').replace(/\s+/g, ' ').trim()
  return base
}

/** Jendela prefiks (panjang -> pendek) + cadangan bagian tengah */
export function windows(skeleton, { maxLen = 120, minLen = MIN_SKELETON } = {}) {
  const s = String(skeleton || '').trim()
  if (!s) return []
  const out = []
  const cap = Math.min(s.length, maxLen)
  // Prefiks: dari panjang penuh turun sampai minLen, langkah 8, supaya stabil tapi tidak terlalu pendek
  for (let n = cap; n >= minLen; n -= 8) out.push(s.slice(0, n))
  if (cap >= minLen) out.push(s.slice(0, cap))
  // Cadangan bagian tengah: dipakai saat seluruh kalimat ditulis ulang tapi bagian tengah masih ada
  if (s.length > maxLen) {
    const words = s.split(' ')
    for (let i = 2; i + 6 < words.length; i += 4) {
      const mid = words.slice(i, i + 10).join(' ')
      if (mid.length >= minLen && mid.length <= maxLen) out.push(mid)
    }
  }
  return [...new Set(out)].filter((w) => w.length >= minLen || w === s)
}

export { PUNCT, SEP }

/**
 * Jendela prefiks teks asli: **tanda baca dipertahankan**, menurut batas kata dari panjang ke pendek.
 * Versi kerangka hanya menjadi cadangan saat teks asli benar-benar tidak kena -- karena teks host sendiri bertanda baca,
 * mencari "agent its machine" dengan kerangka tanpa tanda baca tidak akan ketemu (aslinya "agent, its machine").
 */
export function rawWindows(probe, { maxLen = 140, minLen = 20 } = {}) {
  const s = String(probe || '').replace(/^\**|\**$/g, '').replace(/\s+/g, ' ').trim()
  if (!s) return []
  const words = s.split(' ')
  const out = []
  // Semua prefiks dulu (terpanjang diutamakan)
  for (let n = words.length; n >= 2; n--) {
    const w = words.slice(0, n).join(' ')
    if (w.length < minLen) break
    out.push(w.slice(0, maxLen))
  }
  // Lalu semua potongan bergeser (untuk melewati awal/akhir yang ditulis ulang), yang panjang diutamakan
  for (let len = Math.min(words.length, 12); len >= 3; len--) {
    for (let i = 1; i + len <= words.length; i++) {
      const w = words.slice(i, i + len).join(' ')
      if (w.length < minLen) continue
      out.push(w.slice(0, maxLen))
    }
  }
  return [...new Set(out)].slice(0, 160)
}
