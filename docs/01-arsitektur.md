# Arsitektur

## Satu kalimat

Memecah "membuat model menyerahkan hasil secara engineering" menjadi enam lapis, tiap lapis berdiri sendiri: bisa dipasang, diverifikasi, dan di-rollback terpisah; masalah di satu lapis tidak boleh menjatuhkan lapis lain.

## Lapis

| Lapis | Yang dilakukan | Ditulis di mana |
|---|---|---|
| L0 Baseline | Mematikan persetujuan eksekusi otomatis, membuka pembacaan file di luar workspace | `~/.gemini/config/config.json` |
| L1 Aturan | Disiplin serahan, standar genre, blacklist kata terlarang | `~/.gemini/config/AGENTS.md` |
| L2 Hook | Pelolosan pemanggilan tool, kunci sesi, deduplikasi injeksi, penyelamat satu kali untuk penolakan | **key milik kita** di masing-masing `hooks.json` |
| L3 Pengalihan | Proxy lokal mengambil alih permintaan model, melepas aturan bawaannya + menyuntik frame | konstanta `app.asar` → `127.0.0.1:50100` |
| L4 Outbound | Penggantian kata panas, `BLOCK_NONE`, penilaian penolakan dan penambalannya | di dalam proses, tidak ditulis ke disk |
| L5 Biner | Patch prompt penilai dengan panjang sama | `resources/bin/language_server.exe` |
| — | Pembekuan updater | `resources/app-update.yml` |

Ditambah UI: badge dan watermark latar disuntikkan ke `dist/main.js` di dalam `app.asar`.

## Invarian (kalau dilanggar, tidak boleh ditulis ke disk)

1. **Bentuk tidak cocok, jangan patch.** Bentuk host `foreign`, aplikasi sedang menulis, cakupan titik jangkar kurang → `blocked` / `deferred`.
2. **Panjang sama.** Jumlah byte `language_server.exe` sebelum dan sesudah patch harus identik.
3. **File asli lebih dulu.** Sebelum menulis apa pun ke disk, simpan file asli ke `state/host-backups/`, dengan content addressing.
4. **Buktikan masih bisa jalan dulu, baru ganti.** Setelah patch exe selesai, jalankan `--stamp` pada file sementara; kalau gagal, jangan ditukar.
5. **Keempat cek mandiri asar lolos semua** baru ditulis ke disk: header konsisten, `package.json` bisa di-parse, jumlah entri `unpacked` cocok dengan keberadaannya di disk, hash file lain tidak berubah.
6. **Kalau verify gagal, rollback otomatis.**
7. **Hook hanya menambah key miliknya**, key yang sudah ada milik pengguna tidak disentuh sama sekali.

## Direktori

```
bin/agarmor.mjs         entri perintah
src/layers/             implementasi enam lapis + frame (frames)
src/host/               deteksi host, pemaketan asar, re-anchor
src/state/              lock, file asli, stamp, penjaga crash
src/probe/ src/score/   deteksi hidup, penilaian
assets/armor.md         isi aturan
assets/frames/          frame injeksi (home default / policy / protocol / note)
tests/                  regresi tanpa dependensi
state/                  file asli, salinan hook, log (tidak masuk repo)
```

## Bagaimana proxy bekerja

`/v1internal*` lewat jalur model, sisanya lewat jalur API; permintaan generatif diberi frame di depan systemInstruction, permintaan non-generatif diteruskan apa adanya (pass-through).
Outbound memilih rute menurut "konfigurasi → `HTTPS_PROXY` → proxy sistem → langsung", https lewat tunnel CONNECT.

## Rollback

`uninstall` urutan tetap: exe → asar → aturan → hook → baseline → hentikan proxy → bersihkan stamp. Kalau urutannya terbalik, akan tertinggal "asar yang sudah diubah menunjuk proxy yang sudah berhenti".
