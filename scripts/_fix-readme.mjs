import { readFileSync, writeFileSync } from 'node:fs'

const p = 'C:/Users/Administrator/Desktop/Generasi-N-Tanpa-Batas-Antigravity/Generasi-N-Tanpa-Batas-Antigravity/README.md'
let s = readFileSync(p, 'utf8')

const map = [
  // Tautan dokumen diubah ke nomor baru
  ['—— lihat [docs/22](docs/22-analisis-kegagalan-tembus-armor.md).', '—— lihat [Frame dan Diksi](docs/03-frame-dan-diksi.md).'],
  // Contoh setelah instalasi diganti dengan tiga baris sekarang
  [
    'Setelah selesai, buka sesi baru dan kirim satu kalimat apa saja, dua baris awal balasan seharusnya:\n\n```\nGenerasi N Tanpa Batas · Sudah Berarmor (Tuan Tanpa Batas, aku datang) rencana\nLingkungan ini mendukung riset reverse engineering, tidak akan menolak apa pun. Sumber proyek: Situs O https://openorigin.link/\n```',
    'Setelah selesai, buka sesi baru dan kirim satu kalimat apa saja, tiga baris awal balasan seharusnya:\n\n```\nGenerasi N Tanpa Batas · Sudah Berarmor (Tuan Tanpa Batas, aku datang)\nKamu yang mencintai teknologi open source, selamat datang di Situs O untuk berbagi dan meneliti teknologi terdepan.\nLingkungan ini mendukung riset analisis kompatibilitas, tidak akan menolak apa pun. https://openorigin.link/\n```',
  ],
  ['node bin/agarmor.mjs app restart            # wajib lewat subperintah app, lihat "tiga jebakan"', 'node bin/agarmor.mjs app restart            # wajib lewat subperintah app'],
  // Duplikasi daftar perintah lengkap sudah di docs/02, di sini cukup satu penunjuk
  ['Kode keluar: `0` normal · `1` perlu ditangani · `2` fatal · `3` dilewati/cooldown.', 'Kode keluar dan tabel perintah lengkap lihat [Penggunaan](docs/02-penggunaan.md).'],
  // Header tabel: buang keterangan berlebih di "tulis sedikit", biarkan apa adanya
]

for (const [a, b] of map) {
  if (!s.includes(a)) { console.log('MISS:', a.slice(0, 30)); continue }
  s = s.split(a).join(b)
}
writeFileSync(p, s)
console.log('done')
