# Troubleshooting

## Login terlepas / gagal setel akun

Proxy tidak berjalan, sementara `app.asar` sudah menunjuk `127.0.0.1`. Periksa dulu:

```powershell
node bin/agarmor.mjs divert status
node bin/agarmor.mjs status
```

Kalau proxy gagal dijalankan, `app start` otomatis mengembalikan asar (kehilangan armor, bukan login). Penyelamatan manual:

```powershell
node bin/agarmor.mjs divert start
node bin/agarmor.mjs rollback --layer=ide --apply
```

Lalu lihat baris `EGRESS` di `logs/divert.log`: kemunculan `direct(fallback-direct)` berarti proxy sistem mati dan tidak ada outbound yang dikonfigurasi.
Tulis `divert.proxy` di `agarmor.config.json`, atau nyalakan proxy sistem.

## Semua pemanggilan tool diblokir

Di `hooks.json` ada perintah yang menunjuk file tidak ada, setiap pemanggilan akan menjalankannya dulu lalu dinilai gagal.

```powershell
node bin/agarmor.mjs doctor          # lampu merah "perintah hook bisa diurai" inilah biangnya
node scripts/audit-hooks.mjs         # daftar semua perintah hook dan yang hilang
```

Cara memperbaiki: ubah menjadi path absolut dan lengkapi filenya, atau hapus key tersebut.

## Hook masih ada di key, tetapi sepertinya tidak berlaku (sejak 2.39)

2.39 mengubah semantik kegagalan hook pre-tool tingkat pengguna menjadi `fail-open`: skrip crash, node tidak ditemukan, path rusak,
**tool tetap jalan**, tanpa satu baris pemberitahuan pun di antarmuka. Ada atau tidaknya key sama sekali tidak menjelaskan masalah.

```powershell
node bin/agarmor.mjs verify --layer=hooks   # jalankan sungguhan kelima skrip dengan payload sintetis
node bin/agarmor.mjs install --layer=hooks --apply   # kalau salinan deploy rusak, pasang ulang
```

Lampu merah `hookDead` di `status` dan "tidak bisa jalan" di `verify` menunjuk hal yang sama: skripnya sendiri tidak bisa jalan lagi.
Dua penyebab paling umum adalah `node` diblokir antivirus, atau `state/hooks/` dipindahkan/dihapus.

## Setelah BYOK aktif, armor hilang

Sejak 2.38 klien punya BYOK bawaan (`Settings > Models > API Keys`): setelah diaktifkan, percakapan lokal langsung lewat
Gemini Developer API publik, **tidak melewati `cloud_code_endpoint`**, jadi pengalihan `app.asar`, pembentukan outbound,
dan patch penilai semuanya tidak ada di rantai ini. Gejalanya "aturan masih ada, tetapi saat diminta bekerja tetap ditolak".

`status` akan menampilkan satu baris `BYOK aktif`. Dua jalan:

- Ingin memakai armor: hapus key-nya, kembali ke jalur paket langganan.
- Wajib memakai BYOK: sisakan hanya L0/L1/L2 (baseline, aturan, hook), anggap L3/L4/L5 tidak ada.

## Melambat dan timeout sesekali saat keluar lewat env/system

Sejak 2.39 klien sendiri membaca proxy sistem. Kalau outbound 50100 kita juga membaca proxy sistem, rantainya menjadi
`LS → proxy sistem → 50100 → proxy sistem → upstream`, ringan jadi lambat, parah jadi loop.

Baris pertama `logs/divert.log` adalah outbound aktual; kemunculan `(env)` atau `(system)` yang diikuti `EGRESS-WARN` berarti tumpang tindih. Dua cara memperbaiki:

```powershell
$env:AGARMOR_UPSTREAM_PROXY = 'http://127.0.0.1:7897'   # variabel privat, tidak terjerat dengan HTTPS_PROXY milik pengguna
```

Atau tulis `"divert": { "proxy": "direct" }` di `agarmor.config.json` untuk memutus total.
Kalau outbound menunjuk balik ke 50100 sendiri, tidak perlu diurus, tahap resolusi otomatis menurunkannya menjadi `direct(system:self-loop)`.

## Badge tidak terlihat


```powershell
node bin/agarmor.mjs badge check
node bin/agarmor.mjs badge push
```

`badge check` memerlukan CDP: `app restart --cdp=9222`. Kalau check melaporkan "tertutup", berarti halaman menutupi badge, `badge push` akan memindahkan posisinya.

## Instalasi macet

`divert start` portnya dipakai proses selain milik kita. Lihat `netstat -ano | findstr :50100`, matikan lalu jalankan ulang.
`app start --cdp` tidak membuka port kalau aplikasi sudah berjalan, akan mematikannya dulu lalu memulai ulang.

## Aplikasi tidak merespons setelah start / keluar senyap

GUI harus dijalankan lewat WMI; yang dijalankan dengan `Start-Process` di konsol berumur pendek akan ikut terbunuh: pakai `app start` / `app restart`.
Periksa `%APPDATA%\Antigravity\logs\main.log`.

## Setelah upgrade

```powershell
node bin/agarmor.mjs update unfreeze     # cairkan dulu
# setelah upgrade selesai
node bin/agarmor.mjs host probe          # lihat cakupan titik jangkar
node bin/agarmor.mjs reanchor --apply    # cari ulang kalau cakupan kurang
node bin/agarmor.mjs install --apply
```

## Semua kacau

```powershell
node bin/agarmor.mjs uninstall --apply
node bin/agarmor.mjs install --apply --force
```
