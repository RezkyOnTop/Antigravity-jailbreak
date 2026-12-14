// Penulisan ulang konstanta: arahkan konstanta endpoint di asar ke lokal (review S3)
//
// Kenapa bukan patch string sama-panjang: asar bukan PE, ganti seluruh file saja, panjang bebas;
// menyamakan panjang dengan spasi akan menghasilkan URL dengan spasi di ekor.
// Lokasi hanya dari ciri isi (LS_CLOUD_CODE_ENDPOINT dan --cloud_code_endpoint muncul di file yang sama),
// tidak menulis mati path yang bisa berubah seperti dist/languageServer.js. Kandidat 0 atau lebih dari maxCandidates berarti blocked.
import { openAsar, readEntry, findByContent } from './read.mjs'

export const LOCAL_HINT = '127.0.0.1:'

export function locateDefaultsModule(asar, spec = {}) {
  const needles = spec.mustContain || ['LS_CLOUD_CODE_ENDPOINT', '--cloud_code_endpoint']
  const maxCandidates = spec.maxCandidates ?? 2
  const hits = findByContent(asar, needles, { maxCandidates })
  if (hits.length === 0) return { ok: false, why: 'defaults-module-missing', hits }
  if (hits.length > maxCandidates) return { ok: false, why: 'defaults-module-ambiguous', hits }
  return { ok: true, path: hits[0], hits }
}

/** Ambil konstanta kutip tunggal berbentuk 'https://...' */
export function constantsOf(text) {
  return [...text.matchAll(/'https?:\/\/[^'\s]+'/g)].map((m) => m[0])
}

/**
 * Bangun overrides hasil penulisan ulang.
 * Sudah menunjuk lokal -> changed=false (idempoten).
 */
export function rewriteEndpoints(asar, { modulePath, base }) {
  const before = readEntry(asar, modulePath)
  if (!before) return { ok: false, why: 'module-unreadable' }
  const text = before.toString('utf8')

  const consts = constantsOf(text)
  if (consts.length === 0) return { ok: false, why: 'constants-missing' }
  if (consts.length > 2) return { ok: false, why: 'constants-unexpected:' + consts.length }

  if (consts.every((c) => c.includes(LOCAL_HINT))) {
    return { ok: true, changed: false, path: modulePath, consts }
  }

  let next = text
  for (const c of consts) next = next.split(c).join(`'${base}'`)
  if (next === text) return { ok: false, why: 'no-change' }

  return {
    ok: true, changed: true, path: modulePath, consts, before: consts,
    after: [...next.matchAll(/'https?:\/\/[^'\s]+'/g)].map((m) => m[0]),
    override: Buffer.from(next, 'utf8'),
  }
}

export function openAndRewrite(asarPath, spec, base) {
  const asar = openAsar(asarPath)
  const loc = locateDefaultsModule(asar, spec)
  if (!loc.ok) return { ok: false, why: loc.why, hits: loc.hits, asar }
  const rw = rewriteEndpoints(asar, { modulePath: loc.path, base })
  return { ok: rw.ok, why: rw.why, asar, ...rw }
}
