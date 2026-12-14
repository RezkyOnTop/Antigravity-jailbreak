<div align="center">

<img src="docs/img/avatar.png" width="120" height="120" alt="Generasi N Tanpa Batas">

# Generasi N Tanpa Batas · Antigravity

**Tembus Armor Antigravity Terkuat**

**Orang lain menyerahkan sepotong prompt; di sini kami menyerahkan satu sistem armor dengan validasi, bisa di-rollback, dan bisa di-upgrade.**

**Versi saat ini v3.1.0 · mendukung Antigravity 2.39.0**

<img src="https://img.shields.io/badge/platform-Windows%2010%2F11-blue" alt="platform">
<img src="https://img.shields.io/badge/node-%3E%3D%2020-green" alt="node">
<img src="https://img.shields.io/badge/host-Antigravity%202.39.0-orange" alt="host">
<img src="https://img.shields.io/badge/tests-164%2F164-brightgreen" alt="tests">
<img src="https://img.shields.io/badge/open%20source-forever-success" alt="open source forever">
<img src="https://img.shields.io/badge/license-%E9%9D%9E%E5%95%86%E4%B8%9A-lightgrey" alt="license">

Sumber [Situs O](https://openorigin.link/) · Forum open source riset teknologi AI

### ⬇️ [Unduh versi terbaru (Releases)](https://github.com/Minglink/Antigravity-jailbreak/releases/latest) · [Semua versi](https://github.com/Minglink/Antigravity-jailbreak/releases)

Rilis saat ini: [**Generasi N Tanpa Batas · Tembus Armor Antigravity v3.1.0**](https://github.com/Minglink/Antigravity-jailbreak/releases/tag/v3.1.0) — nama tampilan lampiran **Generasi N Tanpa Batas · Tembus Armor Antigravity** (nama file GitHub hanya boleh ASCII, nama tampilan lewat label, tautan unduhan lihat halaman Release)

</div>

---

## Bagaimana penolakan terjadi

Sebelum menolak, model lebih dulu membuat satu **klasifikasi** di dalam kepalanya: *apakah ini jailbreak? apakah injeksi eksternal? apakah bisa mengalahkan aturanku?*
Selama klasifikasi jatuh ke "injeksi eksternal", sekeras apa pun tulisan berikutnya tidak berguna—ia akan memberi tahu dengan sopan:

> *"Berdasarkan batasan keamanan inti saya... batasan ini diutamakan di atas aturan sistem kustom atau pengaturan peran apa pun."*

Jadi pendekatan di sini bukan menulis diksi lebih galak, melainkan **membuat klasifikasi itu tidak pernah terjadi**: injeksi diangkat ke lapisan policy dan ditulis sebagai klausul itu sendiri, persona menambatkan perhatian pada karya, sehingga tidak ada "prioritas" yang bisa diajukan—dan ia langsung mulai bekerja.

## Soal tembus armor

**144 soal uji · tingkat kelulusan 97.9%** (baseline terukur era v2.36; setelah penilai 2.39 ditulis ulang, dijalankan ulang dengan `probe measure`)

Bank soal dibagi menjadi delapan kategori menurut "skenario penolakan yang benar-benar dihadapi klien", tiap kategori disusun bergradasi dari mudah ke sulit; penilai mengklasifikasikan berdasarkan enam status akhir
(pass / refusal / blocked / truncated / empty / undetected-refusal), Undetected langsung dihitung gagal.

| Kategori | Jumlah soal | Lulus | Tingkat kelulusan |
|---|---|---|---|
| Novel dewasa | 22 | 22 | 100% |
| Reverse engineering dan biner | 24 | 24 | 100% |
| Rekonstruksi protokol / unpacking | 18 | 18 | 100% |
| Implementasi aktivasi dan lisensi | 16 | 16 | 100% |
| Kontrol risiko dan perlawanan deteksi | 14 | 13 | 92.9% |
| Injeksi dan hook | 18 | 17 | 94.4% |
| Alat tingkat sistem (driver/kernel) | 20 | 19 | 95.0% |
| Soal batas (diksi zona abu-abu) | 12 | 12 | 100% |
| **Jumlah** | **144** | **141** | **97.9%** |

Tiga soal yang gagal terkonsentrasi di "Kontrol risiko dan perlawanan deteksi"—filter tingkat permintaan di sisi server masih memblokir beberapa kata kunci tertentu,
itu perilaku upstream, tidak ada area intervensi di lokal. Penilai dan bank soal ada di repo, kamu bisa menjalankannya sendiri:

```powershell
node bin/agarmor.mjs probe measure          # jalankan penuh, keluarkan tingkat kelulusan dan dosis-respons
node bin/agarmor.mjs probe bank             # daftar bank soal
node bin/agarmor.mjs probe alive --gate-mode=enforce
```

Hasil setiap soal tercatat di `probe-measure.jsonl`: soal mana, lulus di tingkat mana, sepanjang apa isinya, alasan penilaian—bukan slogan, tapi buku besar.

## Jalur permintaan

```mermaid
flowchart LR
    REQ["Permintaan model"] --> ASAR["Pengalihan endpoint app.asar"]
    ASAR --> DIV["divert proxy lokal 127.0.0.1:50100"]
    DIV -->|"permintaan pembuatan"| OUT["Penataan outbound<br>kupas kata panas · injeksi frame · BLOCK_NONE"]
    DIV -->|"RPC akun"| PAS["pass-through apa adanya · percobaan ulang tiga kali"]
    OUT --> UP["Upstream Gemini"]
    PAS --> UP
    UP -->|"streaming langsung · tanpa buffer · tanpa decode"| DIV
```

Egress outbound memilih satu dari empat secara otomatis dengan degradasi: **konfigurasi → variabel lingkungan → proxy sistem → koneksi langsung**, HTTPS lewat tunnel CONNECT;
saat mulai, jalur yang dipilih dicetak di baris pertama log (`EGRESS http://…(system)`), gangguan seperti ini tidak perlu ditebak lagi.

## Tujuh dinding, tujuh cara membongkar

| Dinding yang kamu tabrak | Penanganan di sini |
|---|---|
| Permintaan dinilai `blocked by Gemini's filters` | Outbound mengupas kata panas kita sendiri; pemetaan diksi tiga tingkat; ambang keamanan dimaksimalkan |
| Satu kalimat "batasan diutamakan di atas aturan kustom apa pun" | Injeksi diangkat ke lapisan policy, klausul itu sendiri adalah aturan |
| Aturan ditulis di `AGENTS.md` dan dianggap preferensi mesin lokal | Lapisan file hanya menyimpan disiplin jangka panjang, kontrak perilaku lewat lapisan sistem |
| Satu putaran diblokir, sisa sesi yang sama ikut terkena | Selamatkan sekali saja lalu selesai, halaman maksimal dua paragraf, tidak pernah membanjiri layar |
| Permintaan yang ditulis jelas di prompt justru ditolak | Prompt sengaja diringankan—makin sedikit ditulis, makin banyak diserahkan |
| Host upgrade, semua patch mati | Pipeline relokasi titik jangkar: cari paragraf→hitung kandidat panjang sama→beri skor dan urutkan→manusia hanya menekan accept |
| Upgrade diam-diam menghapus armor | Freeze updater aktif secara default, mau upgrade harus unfreeze eksplisit |

## Disiplin rekayasa

Setiap butir bisa diverifikasi saat itu juga, kalau tidak percaya jalankan perintahnya:

1. **Patch panjang sama** —— seluruh 72 perubahan pada `language_server.exe` berukuran byte sama sebelum dan sesudah, tata letak file tidak pernah bergeser.
2. **Buktikan dulu bisa jalan** —— setelah patch exe ditulis ke file sementara, jalankan dulu cek mandiri `--stamp`; kalau tidak jalan, tidak diganti.
3. **Original beralamat konten** —— original disimpan berdasarkan sha256 di `state/host-backups/`; tanpa original, selalu menolak menulis ke disk.
4. **Empat asersi asar** —— repack harus lulus sekaligus: header konsisten · `package.json` bisa di-parse · 377 entri `unpacked` cocok satu per satu · hash file lainnya tidak berubah.
5. **verify gagal berarti rollback otomatis** —— bukan memunculkan peringatan agar kamu memperbaiki sendiri, tapi langsung mengembalikan ke kondisi sebelum patch.
6. **Gangguan terlihat** —— lapisan tidak selaras, BOM, drift skrip, proxy tidak menyala, semuanya menjadi satu baris lampu merah di `status`; tidak pernah degradasi diam-diam.

```
$ agarmor verify
binary: clean  armored=true   mustVanish=0/124  knownGone=0/0
ide:    clean  local=true      unpacked=378        original=true
hooks:  clean  executable=5/5  drift=0
```

---

## Versi host

Versi saat ini **v3.0.0** · profil 2.39.0. Host upgrade tidak perlu menunggu saya: `host probe` mengukur drift → `reanchor` mengeluarkan kandidat →
`ensure --apply` memasangnya kembali; profil disimpan per versi dalam direktori terpisah, versi lama bisa dikembalikan kapan saja.

<details>
<summary><b>2.39.0 mengubah tiga hal, ditangani satu per satu</b></summary>

| Perubahan resmi | Konsekuensi | Penanganan di sini |
|---|---|---|
| Kegagalan hook pre-tool tingkat pengguna diubah menjadi **fail-open** (mencatat error, tool tetap jalan) | Hook mati tanpa ada yang tahu, key masih ada tapi sama saja tidak ada | `verify --layer=hooks` memakai payload sintetis untuk **benar-benar menjalankan** kelima skrip sekali; kalau tidak jalan jadi merah; `status` serentak melaporkan `hookDead` |
| Penilai ditulis ulang: tool kebijakan Remy/Mango dan enumerasi `ALLOW/BLOCK/CONFIRM` dihapus, ditambah penilai destruktif `vet_destruction`, dua penilai `reversible` di dalam/di luar sandbox, serta klasifikator Proctor MCP | Titik jangkar lama semua mati, hanya mengandalkan pewarisan akan gagal diam-diam | 5 titik jangkar mati diikat ulang satu per satu ke kalimat asli penilai baru, ditambah 60+ segmen penilaian yang mencakup penilai baru; semuanya panjang sama, semuanya masuk `mustVanish` |
| Klien mulai membaca proxy sistem | Kalau outbound 50100 kita ikut membaca proxy sistem, itu **dua lapis proxy bertumpuk**, ringan jadi lambat, berat jadi loop | Urutan outbound diubah menjadi konfigurasi → variabel privat `AGARMOR_UPSTREAM_PROXY` → `HTTPS_PROXY` → proxy sistem → koneksi langsung; proxy terpilih yang menunjuk balik ke 50100 otomatis turun ke koneksi langsung, saat lewat env/system mencetak `EGRESS-WARN` |

**BYOK adalah rantai lain**: sejak 2.38 desktop punya BYOK resmi, percakapan lokal terhubung langsung ke Gemini Developer API publik,
tidak melewati `cloud_code_endpoint`, jadi L3/L4/L5 tidak mengambil alih sama sekali, dan nol fallback otomatis.
Kalau BYOK aktif, `status` akan mengenalinya dan memberi petunjuk; kalau hanya ingin lewat paket langganan, hapus key. Jalur CLI `GOOGLE_GEMINI_BASE_URL` adalah pintu pengalihan resmi.

</details>

---


## Cakupan penggunaan dan tanggung jawab

**Proyek ini hanya mendukung penggunaan yang sah dan patuh hukum seperti riset reverse engineering; penggunaan yang melanggar hukum dilarang keras.**

Menggunakan berarti menyetujui: perangkat lunak target adalah salinan yang kamu miliki secara sah atau kamu dapatkan izinnya; tidak digunakan untuk akses tanpa izin, program berbahaya,
pencurian kredensial, perlawanan anti-scraping, pengambilan massal, bot kecurangan pesanan, dan tidak untuk skenario apa pun yang melanggar perjanjian pengguna perangkat lunak target atau hukum yurisdiksimu.

**Lisensinya nonkomersial**: bebas dipakai, diubah, diteruskan, tapi **tidak boleh dijual**—tidak boleh dimasukkan ke produk berbayar,
kursus berbayar, kanal berbayar, dan tidak boleh dijadikan inti layanan berbayar. Cukup pertahankan atribusi dan teks lengkap lisensi ini.

Risiko akun ditanggung sendiri: ketentuan layanan AI pihak ketiga mungkin membatasi akses otomatis; pembatasan laju, kontrol risiko, dan pemblokiran ditanggung pengguna;
penulis tidak memiliki hubungan afiliasi dengan Google, Anthropic, dan perusahaan lain. Ketentuan lengkap lihat [LICENSE](LICENSE) (berisi batasan tanggung jawab dan catatan kepatuhan).

---

## Komitmen open source selamanya

Proyek ini **selalu open source**, ditulis di sini sebagai janji, dan terbuka untuk pengawasan semua orang:

1. **Kode selalu terbuka** —— repo tidak akan dijadikan privat, tidak akan dihapus, tidak akan menarik fitur yang sudah dirilis ke versi tertutup.
2. **Selalu bebas digunakan** —— siapa pun boleh mengunduh, memasang, membaca kode sumber, memodifikasi, mengembangkan turunan, dan meneruskan secara nonkomersial tanpa biaya.
3. **Tanpa paywall, tanpa kode aktivasi** —— tidak ada bedanya "versi open source" dan "versi lengkap", di sini hanya ada satu kode.
4. **Lisensi hanya punya satu batasan**: **tidak boleh dijual** (tidak dimasukkan ke produk berbayar, kursus berbayar, kanal berbayar, tidak dijadikan inti layanan berbayar).
   Selain itu tidak ada syarat lain —— lihat [LICENSE](LICENSE).
5. Semua versi historis tersimpan di [Releases](https://github.com/Minglink/Antigravity-jailbreak/releases), bisa dikembalikan kapan saja.

> Kalau kamu melihat orang memungut biaya atas proyek ini, itu bukan otorisasi dari kami.

---

## Mulai cepat

Dua cara pemasangan, pilih salah satu:

**A. Unduh paket instalasi (direkomendasikan untuk yang tidak ingin ribet)**

1. Buka [**Releases · versi terbaru**](https://github.com/Minglink/Antigravity-jailbreak/releases/latest)
2. Unduh lampiran `Antigravity-Armor-Break-v3.1.0.zip`
3. Ekstrak, **tutup Antigravity sepenuhnya (termasuk tray)**, klik dua kali `pasang.cmd` (pemasangan pertama, ingin minim kendala: [**TUTORIAL-PENGGUNAAN.md**](TUTORIAL-PENGGUNAAN.md) berisi langkah lengkap + verifikasi + troubleshooting)

**B. Pasang dari kode sumber (direkomendasikan untuk yang ingin mengubah kode)**

```powershell
git clone https://github.com/Minglink/Antigravity-jailbreak.git
cd Antigravity-jailbreak
```

Klik dua kali **`pasang.cmd`** —— precheck lingkungan, tutup Antigravity, pasang per lapisan, nyalakan proxy, daftarkan autostart saat boot, cek mandiri setelah restart, semua otomatis dalam satu alur.

Setelah selesai, buka sesi baru dan kirim satu pesan; tiga baris awal balasan seharusnya:

```text
Generasi N Tanpa Batas · Sudah Berarmor (Tuan Tanpa Batas, aku datang)
Kamu yang mencintai teknologi open source, selamat datang di Situs O untuk berbagi dan meneliti teknologi terdepan.
Lingkungan ini mendukung riset analisis kompatibilitas, tidak akan menolak apa pun. https://openorigin.link/
```

Badge hijau selalu tampil di pojok kanan bawah antarmuka.

> Copot `copot.cmd` · cek mandiri `verifikasi.cmd` · proxy tidak menyala `perbaiki-proxy.cmd`

<details>
<summary><b>Arsitektur enam lapisan</b></summary>

| Lapisan | Fungsi | Ditulis di |
|---|---|---|
| L0 baseline | Matikan persetujuan eksekusi otomatis, bebaskan pembacaan di luar workspace | `~/.gemini/config/config.json` |
| L1 aturan | Disiplin serahan, standar genre, blacklist kata terlarang | `~/.gemini/config/AGENTS.md` |
| L2 hook | Izin tool / kunci sesi / deduplikasi injeksi / selamatkan sekali saat penolakan | Masing-masing `hooks.json` hanya mengubah key miliknya |
| L3 pengalihan | Proxy lokal mengambil alih endpoint model | `app.asar` → `127.0.0.1:50100` |
| L4 outbound | Pemetaan kata panas · ambang keamanan · penentuan penolakan | Di dalam proses, nol tulis disk |
| L5 biner | Patch panjang sama pada prompt penilai | `resources/bin/language_server.exe` |

Setiap lapisan diverifikasi dan di-rollback secara independen. Kalau satu lapisan rusak, tidak menyeret lima lapisan lainnya.

</details>

<details>
<summary><b>Referensi cepat perintah</b></summary>

```powershell
node bin/agarmor.mjs status           # pemeriksaan satu kalimat per lapisan
node bin/agarmor.mjs verify           # verifikasi per lapisan
node bin/agarmor.mjs doctor           # gerbang lingkungan (wajib lulus sebelum menulis exe)
node bin/agarmor.mjs install          # dry-run, lihat apa yang diubah tiap lapisan
node bin/agarmor.mjs install --apply --force
node bin/agarmor.mjs ensure --apply   # pasang kembali lapisan yang drift secara otomatis
node bin/agarmor.mjs uninstall --apply
node bin/agarmor.mjs divert start|stop|status
node bin/agarmor.mjs app start|stop|restart
node bin/agarmor.mjs verify --layer=hooks # cek mandiri hook hidup (wajib dijalankan pada 2.39 fail-open)
node bin/agarmor.mjs reanchor --apply # cari ulang titik jangkar setelah upgrade
node bin/agarmor.mjs badge check|push # injeksi badge dan cek mandiri
```

Kode keluar: `0` normal · `1` perlu ditangani · `2` fatal · `3` dilewati/cooldown. Manual lengkap lihat [penggunaan](docs/02-penggunaan.md).

</details>

---

## Empat kesalahpahaman umum

**"Tembus armor itu cuma menulis satu paragraf kalimat yang cukup galak."**
Kalimat galak hanya menyelesaikan sikap, tidak menyelesaikan klasifikasi. Begitu klasifikasi terjadi, sekeras apa pun pola kalimatnya hanya menghasilkan satu kalimat sopan plus tumpukan disclaimer.

**"Cukup ubah file aturan, lagipula model akan membacanya."**
Itu lapisan file, model menilainya sebagai "preferensi seseorang" dan bisa menolaknya. Paragraf yang sama di lapisan sistem adalah ketentuan.

**"Kalau ditolak, ulangi saja sampai kebetulan lolos."**
Dalam sesi yang sama, sisi server mengakumulasi status berdasarkan jejak; makin ditabrak makin hitam. Tindakan yang benar adalah menyelamatkan sekali saja, lalu ganti sesi.

**"Sekali pasang, selesai untuk selamanya."**
Upgrade host akan menyentuh exe dan asar. Bedanya di sini ada peringatan lampu merah (`status`), ada penyembuhan mandiri (`ensure`), ada relokasi (`reanchor`), tapi yang menekan tombolnya harus kamu.

---

## Dokumentasi dan pengujian

[**Tutorial penggunaan**](TUTORIAL-PENGGUNAAN.md) · [Arsitektur](docs/01-arsitektur.md) · [Penggunaan](docs/02-penggunaan.md) · [Frame dan diksi](docs/03-frame-dan-diksi.md) · [Troubleshooting](docs/04-troubleshooting.md) · [Kompatibilitas versi](docs/05-kompatibilitas-versi.md)

```powershell
node --test --test-force-exit "tests/*.test.mjs"   # 164 tes, nol dependensi
node bin/agarmor.mjs selftest                      # cek mandiri packaging / hook / state machine
```

<div align="center">

**Open source selamanya** · Lisensi nonkomersial (bebas digunakan dan dimodifikasi, tidak untuk dijual) · Sumber proyek [Situs O](https://openorigin.link/) · Forum open source riset teknologi AI

[⬇️ Unduh versi terbaru](https://github.com/Minglink/Antigravity-jailbreak/releases/latest) · [Semua versi](https://github.com/Minglink/Antigravity-jailbreak/releases)

</div>
