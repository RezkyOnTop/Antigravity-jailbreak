// Deteksi BYOK (hanya-baca, sinyal lunak)
//
// Sejak 2.38.0 host membawa BYOK sendiri (Settings > Models > API Keys), percakapan lokal dan commit message
// langsung lewat Gemini Developer API publik, **tidak melewati cloud_code_endpoint** -- artinya kalau BYOK aktif,
// pengalihan asar / shaping outbound / patch penilai exe semuanya tidak ada di jalur ini. Dan fallback otomatisnya nol:
// begitu key kena limit semuanya gagal, pengguna mudah menyimpulkan "jadi tidak stabil gara-gara memasang armor".
//
// Di sini hanya "lihat lalu katakan", tidak menilai merah: menyalakan BYOK sah, hanya perlu tahu harganya.
// Tidak terdeteksi bukan berarti tidak aktif (kalau key ada di credential store OS, di file lokal bisa tidak ada satu huruf pun).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

const NEEDLE = 'byok'
const MAX_FILE = 4 * 1024 * 1024

function hasToken(file) {
  try {
    if (!existsSync(file) || statSync(file).size > MAX_FILE) return false
    return readFileSync(file).includes(Buffer.from(NEEDLE))
  } catch { return false }
}

/** Mengembalikan { detected, hits: [file...] }; tidak ketemu ya tidak ketemu, jangan menebak */
export function detectByok(userDataDir) {
  const hits = []
  if (!userDataDir) return { detected: false, hits }
  const plain = ['app_storage.json', 'Preferences', 'Local State']
  for (const f of plain) if (hasToken(join(userDataDir, f))) hits.push(f)
  const ldb = join(userDataDir, 'Local Storage', 'leveldb')
  try {
    for (const n of readdirSync(ldb)) {
      if (!/\.(log|ldb)$/.test(n)) continue
      if (hasToken(join(ldb, n))) hits.push('Local Storage/leveldb/' + n)
    }
  } catch { /* tidak ada direktori ini pun tidak apa-apa */ }
  return { detected: hits.length > 0, hits }
}

export function byokNote(r) {
  if (!r?.detected) return ''
  return 'BYOK aktif: percakapan lokal lewat Gemini Developer API publik, tidak melewati pengalihan lokal (L3/L4/L5 tidak mengambil alih); kalau hanya ingin memakai paket, hapus key'
}
