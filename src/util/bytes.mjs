// Utilitas byte: satu-satunya implementasi patch sama-panjang.
//
// Tiga aturan keras (titik mendarat review A1/A2/A5):
//  - panjang pengganti harus <= aslinya, selisih diisi spasi, panjang file dan struktur PE tidak berubah
//  - jangkar tingkat kalimat **tidak boleh mengandung newline** (jangkar ber-newline meratakan paragraf), yang ber-newline selalu lewat tingkat baris
//  - semua edit setelah diurutkan harus tanpa tumpang tindih; yang tumpang tindih dibuang (tercakup penuh) atau dipangkas (berpotongan sebagian), dan dihitung lalu dilaporkan
export const SPACE = 0x20
export const NL = 0x0a

/** Bangun pengganti sama-panjang; kalau tidak muat kembalikan null */
export function equalLength(find, repl) {
  const f = Buffer.from(find, 'utf8')
  const r = Buffer.from(repl, 'utf8')
  if (r.length > f.length) return null
  return Buffer.concat([r, Buffer.alloc(f.length - r.length, SPACE)])
}

export function lineBounds(buf, at) {
  let a = at
  while (a > 0 && buf[a - 1] !== NL) a--
  let b = at
  while (b < buf.length && buf[b] !== NL) b++
  return [a, b]
}

export function countOccurrences(buf, needle) {
  const b = Buffer.from(needle, 'utf8')
  let i = 0, n = 0
  for (;;) { const k = buf.indexOf(b, i); if (k < 0) break; n++; i = k + 1 }
  return n
}

/**
 * Kumpulkan edit (tanpa menulis).
 * mode: 'substring' hanya mengganti string yang cocok; 'line' meluas ke seluruh baris (dalam baris tidak boleh melebihi maxLine)
 * Kembalikan { edits, skipped, reasons }
 */
export function collectEdits(buf, entries, { mode = 'substring', maxLine = 1400 } = {}) {
  const edits = []
  const reasons = []
  let skipped = 0
  for (const [idx, e] of (entries || []).entries()) {
    const probe = String(e.probe ?? '')
    if (!probe) { skipped++; reasons.push('empty-probe'); continue }
    const repl = String(e.repl ?? '')
    const hasNewline = probe.includes('\n')
    if (mode === 'substring' && hasNewline) {
      // A2: jangkar tingkat kalimat memuat newline → pengisian spasi akan memakan \n, langsung lewati agar terlihat
      skipped++
      reasons.push('probe-has-newline:' + probe.slice(0, 24))
      continue
    }
    const pbuf = Buffer.from(probe, 'utf8')
    const rbytes = Buffer.byteLength(repl, 'utf8')
    let i = 0
    for (;;) {
      const k = buf.indexOf(pbuf, i)
      if (k < 0) break
      i = k + 1
      if (mode === 'line') {
        const [a, b] = lineBounds(buf, k)
        if (b - a > maxLine) {
          if (rbytes > pbuf.length) { skipped++; reasons.push('line-too-long'); continue }
          edits.push({ from: k, to: k + pbuf.length, repl, entry: idx })
        } else {
          if (rbytes > b - a) { skipped++; reasons.push('line-fit'); continue }
          edits.push({ from: a, to: b, repl, entry: idx })
        }
      } else {
        if (rbytes > pbuf.length) { skipped++; reasons.push('fit'); continue }
        edits.push({ from: k, to: k + pbuf.length, repl, entry: idx })
      }
    }
  }
  return { edits, skipped, reasons }
}

/**
 * Penyelesaian tumpang tindih (A1). Input harus sudah urut naik menurut from.
 * Tercakup penuh → buang yang kecil; berpotongan sebagian → yang pertama dipangkas sampai titik awal yang kedua; sisanya dipertahankan.
 * Kembalikan { edits, dropped, clipped }
 */
export function resolveOverlaps(edits) {
  const sorted = [...edits].sort((a, b) => a.from - b.from || a.to - b.to)
  const out = []
  let dropped = 0
  let clipped = 0
  for (const e of sorted) {
    const prev = out[out.length - 1]
    if (!prev) { out.push({ ...e }); continue }
    if (e.from >= prev.to) { out.push({ ...e }); continue }
    // Berpotongan
    if (e.to <= prev.to) { dropped++; continue }        // sepenuhnya di dalam yang sebelumnya
    prev.to = e.from                                  // pangkas rata
    clipped++
    if (prev.to - prev.from < 1) { out.pop(); dropped++ }
    out.push({ ...e })
    // Setelah dipangkas mungkin tidak muat, serahkan ke penilaian sama-panjang saat apply
  }
  return { edits: out, dropped, clipped }
}

/** Terapkan edit (tanpa mengubah input); edit yang tidak muat dibiarkan apa adanya dan dihitung */
export function applyEdits(buf, edits) {
  const out = Buffer.from(buf)
  let applied = 0
  let unfit = 0
  for (const e of edits) {
    const span = e.to - e.from
    const r = Buffer.from(e.repl, 'utf8')
    if (r.length > span) { unfit++; continue }
    Buffer.concat([r, Buffer.alloc(span - r.length, SPACE)]).copy(out, e.from)
    applied++
  }
  return { out, applied, unfit }
}

export function diffRanges(a, b) {
  if (a.length !== b.length) return { sameLength: false, ranges: [], bytes: 0, span: null }
  const ranges = []
  let i = 0
  while (i < a.length) {
    if (a[i] !== b[i]) {
      const s = i
      while (i < a.length && a[i] !== b[i]) i++
      ranges.push([s, i])
    } else i++
  }
  const bytes = ranges.reduce((n, [s, e]) => n + (e - s), 0)
  return { sameLength: true, ranges, bytes, span: ranges.length ? [ranges[0][0], ranges[ranges.length - 1][1]] : null }
}

/** Apakah seluruh rentang perubahan tercakup rentang rencana */
export function changesWithin(diff, edits) {
  const outside = []
  for (const [s, e] of diff.ranges) {
    const covered = edits.some((ed) => s >= ed.from && e <= ed.to)
    if (!covered) outside.push([s, e])
  }
  return outside
}
