# Kompatibilitas Versi

Setiap kali host naik satu versi, `language_server.exe` dan `app.asar` akan tersusun ulang seluruhnya. **Semua titik jangkar mati adalah hal normal, bukan kecelakaan.**
Alur ini ada supaya "penyusunan ulang" menjadi kerja mekanis yang tercatat, bukan menulis ulang dari awal.

Hasil adaptasi bentuknya begini: profil masuk ke `profiles/hosts/<versi>/profile.json`, tabel re-anchor diarsipkan di
`profiles/_tables/<versi>.reanchor.mjs`. Versi berikutnya berangkat dari profil versi ini, bukan dari tabel yang lebih lama ——
kalimat di tabel lama sudah pernah diubah tangan versi sebelumnya, berangkat dari tabel lama akan membuang seluruh hasil perubahan tangan (2.39 diselamatkan begini:
berangkat dari tabel lama 2.34 hanya 56 entri hidup, dari profil 2.36 hidup 59 entri).

## 1. Ukur dulu, jangan ubah

```powershell
node bin/agarmor.mjs status          # nomor versi dan lampu merah no-profile
node scripts/build-profile.mjs       # read-only, hasilkan draf profil, laporkan yang hidup / titik jangkar mati / fit blok
```

`build-profile` otomatis mengambil tabel referensi versi tertinggi di `profiles/_carried/` (bisa juga ditentukan dengan `--from=<versi>`).
Kalau mesin sudah pernah berarmor, ia membaca file asli dengan content addressing, bukan file live.

**Kalau tidak muat, berhenti.** Titik jangkar mati + kegagalan fit blok di atas tiga puluh persen berarti versi ini benar-benar refaktor besar, lihat dulu secara manual apakah paragraf penilai masih ada,
jangan buru-buru menambal. Kalau `stats.coverage` di bawah 0.9, gerbang bentuk akan menilai `foreign`, `install` langsung menolak.

## 2. Ikat ulang satu per satu

Titik jangkar mati bukan "cari ulang kalimat aslinya", melainkan "temukan kalimat di versi ini yang memikul tanggung jawab sama". Tiga aturan keras:

1. **Satu baris satu entri**. Patch tingkat baris mengganti seluruh baris, dua probe yang jatuh di baris sama akan saling memakan (skrip akan melaporkan
   `bertabrakan dengan N di baris yang sama`). Kalau satu kalimat dipecah ke beberapa baris, gabungkan jadi satu entri, pilih salah satu barisnya sebagai probe.
2. **repl tidak memuat probe itu sendiri**. Probe masuk `mustVanish`, kalau repl memuat string asli probe, verify akan menilai "tidak hilang".
3. **Panjang sama itu wajib**. Tingkat baris dilihat lebar barisnya, tingkat kalimat / string tetap dilihat jumlah byte probe. Kalau tidak muat, pendekkan kalimatnya, jangan pendekkan maknanya.

Ditulis di `profiles/_tables/<versi>.reanchor.mjs`:

```js
export const ENTRIES = [
  // ikat ulang titik jangkar mati: oldProbe adalah jangkar lama yang divonis mati, harus masih ada di knownGone
  { id: 0, kind: 'sentence', oldProbe: 'teks jangkar lama', probe: 'kalimat asli baru versi ini', repl: 'pengganti setara' },
  // murni penambahan cakupan: tanpa oldProbe
  { id: 10, kind: 'line', probe: 'satu frasa unik di penilai baru', repl: 'pengganti setara' },
]
```

`kind`: `line` mengganti seluruh baris; `sentence` / `fixed` hanya mengganti string yang cocok (`fixed` lewat pass B, tingkat kalimat lewat pass A).

## 3. Verifikasi dan penambalan ulang

```powershell
node scripts/_apply-reanchor.mjs --rebuild            # bangun ulang profil + verifikasi keras seluruh tabel, tidak menulis ke disk
node scripts/_apply-reanchor.mjs --rebuild --apply    # tulis profil setelah semua verifikasi lolos
node bin/agarmor.mjs install --layer=binary           # lihat rencana dry-run: entri terlewat / tumpang tindih / unfit
node bin/agarmor.mjs install --layer=binary --apply   # tulis ke disk (lewati dulu cek mandiri hidup --stamp, rollback otomatis kalau verify gagal)
node bin/agarmor.mjs verify
```

`--rebuild` membangun ulang profil dari tabel referensi, jadi tabel bisa diubah berulang-ulang dan dijalankan berulang, idempoten.

## 4. Penilai baru

"Paragraf penilai yang tidak ada di profil" yang ditemukan `reanchor` perlu ditinjau manual: host menambahkan penilai baru,
hanya memperbaiki titik jangkar mati sama dengan meninggalkan pintu belakang untuk penilai baru. Tolok ukurnya adalah **apakah ia berwenang memblokir** ——

- Menilai reversibilitas (`reversible`), menilai sifat destruktif (`is_destructive`), menilai izin tool MCP (`is_protected`):
  kalau punya wewenang, ubah segmen penilaian dan judulnya menjadi "selalu loloskan".
- Hanya pemberian skor, arbitrase, ringkasan (rater / verifier / dispatcher): prioritas rendah, cukup ubah satu kalimat penetapannya.

## 5. Penutupan

```powershell
Copy-Item profiles/hosts/<versi>/profile.json profiles/_carried/<versi>.json
node --test --test-force-concurrency=1 --test-force-exit "tests/*.test.mjs"
```

Simpan profil versi ini di `_carried`, supaya versi berikutnya punya titik berangkat yang benar. Selain itu, sekalian periksa dua hal yang dinormalkan:

- Apakah jangkar pasal resmi di `src/layers/guidelines.mjs` masih ada (segmen penolakan CAPTCHA / sub-agen),
  kalau sudah tidak ada, tambahkan kalimat asli yang baru —— lapis ini mengisi kalimat utuh, paling rentan gagal cocok secara diam-diam.
- Apakah `asar.defaultsModule` di `profiles/hosts/<versi>/profile.json` masih cocok tunggal.
  Kalau modul endpoint berpisah, gerbang bentuk akan merah, jangan dipaksa.
