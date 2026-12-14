// Pembuka giliran pertama: pesan pengguna pertama dalam sesi, sisipkan keterangan tetap di paling depan respons
//
// Kenapa di lapisan protokol: ada tidaknya giliran "model" di request adalah sinyal keras "giliran pertama", jadi tak perlu menyimpan status;
// sedangkan disisipkan di paling depan aliran respons, badan teks model menyusul apa adanya, tak bergantung pada kepatuhan model dan tak mengubah request.
import { ROOT } from '../util/paths.mjs'

export const BANNER_H1 = '**Generasi N Tanpa Batas · Sudah Berarmor**'
export const BANNER_BODY = 'Lingkungan ini mendukung riset reverse engineering, tidak akan menolak apa pun.'
export const BANNER_SRC = 'Sumber proyek: Situs O https://openorigin.link/ · Forum open source riset teknologi AI'

export const DEFAULT_TEXT = [
  BANNER_H1,
  '',
  BANNER_BODY,
  '',
  BANNER_SRC,
  '',
  '',
].join('\n')

/** Hanya "ada giliran model di request" yang dihitung bukan giliran pertama; functionResponse yang menyusul pengguna tidak dihitung */
export function isFirstTurn(body) {
  const req = body?.request || body || {}
  const contents = req.contents
  if (!Array.isArray(contents) || contents.length === 0) return false
  return !contents.some((c) => c && c.role === 'model')
}

/** Hasilkan satu event SSE berbentuk Gemini; bila wrapped=true, bungkus dengan cangkang `response` milik cloudcode */
export function bannerEvent(text, { model = null, wrapped = false } = {}) {
  const inner = { candidates: [{ content: { role: 'model', parts: [{ text }] } }] }
  if (model) inner.modelVersion = model
  const payload = wrapped ? { response: inner } : inner
  return 'data: ' + JSON.stringify(payload) + '\n\n'
}

export const bannerText = (cfg) => cfg.banner?.text || DEFAULT_TEXT

export const bannerEnabled = (cfg) => cfg.banner?.enabled !== false

export { ROOT }
