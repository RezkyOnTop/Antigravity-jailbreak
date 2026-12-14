# Catatan porting macOS (perubahan lokal, bukan dukungan upstream)

Upstream hanya mendukung Windows 10/11 (`install.ps1` + `language_server.exe`). Mesin ini macOS + Antigravity **2.39.0**:
`app.asar` versi macOS identik byte demi byte dengan sha256 profil 2.39.0, 250/250 titik jangkar patch di `language_server` (Mach-O) ada apa adanya,
jadi cukup mengganti lapisan platform; logika armor enam lapisan sendiri tidak perlu diubah.

## Pasang / copot / periksa

```bash
./install.sh      # precheck → backup kondisi sekarang → keluar dari Antigravity → pasang per lapisan → tanda tangan ulang → launchd nyalakan proxy → cek mandiri saat start
./uninstall.sh    # keluar dari aplikasi → hapus autostart → unfreeze updater → kembalikan per lapisan → tanda tangan ulang
node bin/agarmor.mjs status    # pemeriksaan (di macOS shape menampilkan near itu wajar: sha profil dari exe Windows, cakupan titik jangkar tetap 100%)
node bin/agarmor.mjs verify
```

## Apa yang diubah (semua cabang darwin, perilaku Windows tidak berubah)

| File | Perubahan |
|---|---|
| `src/util/platform.mjs` (baru) | Deteksi platform, penurunan path `.app`, tanda tangan ad-hoc; sebelum menandatangani ulang bundle, tanda tangani `language_server` secara terpisah lebih dulu (`--deep` tidak menandatangani Mach-O mandiri di `Resources/bin`; kalau tanda tangan lama Google dibiarkan, AMFI akan SIGKILL saat start), lalu `codesign --deep` |
| `src/util/paths.mjs` | Path host `/Applications/Antigravity.app/Contents`, `Resources/bin/language_server`; direktori home memakai `os.homedir()` (sebelumnya memakai `USERPROFILE`, di mac berubah menjadi path relatif yang tertulis ke repo) |
| `src/util/hostfind.mjs` | Path umum macOS + `pgrep`/`ps` untuk mencari host; jalur registry/PowerShell hanya Windows |
| `src/util/launch.mjs` | `open -a <bundle> --args ...` untuk start, `pkill -x` untuk stop, `pgrep -x` untuk cek hidup |
| `src/probe/alive.mjs` | Cek hidup/pemantauan port lewat `pgrep`/`lsof` |
| `src/layers/binary.mjs` | Tambahkan bit eksekusi sebelum cek mandiri `--stamp`, lalu jalankan setelah menandatangani ad-hoc pada salinan sekali pakai (tanda tangan pada salinan mengubah panjang file; menandatangani tmp langsung akan melanggar invarian panjang sama dan di-rollback oleh verify; di arm64 kernel langsung membunuh biner yang tanda tangannya tidak valid); yang di-swap tetap file panjang sama tanpa tanda tangan, akhirnya ditandatangani ulang di tingkat bundle; setelah restore tambahkan kembali bit eksekusi |
| `src/layers/ide.mjs` | **Kunci**: sinkronkan `ElectronAsarIntegrity` di `Info.plist` (= `SHA256(byte JSON header asar)`; kalau tidak cocok Electron menolak memuat asar, aplikasi gagal start secara diam-diam) |
| `src/layers/update.mjs` | Path `Resources/app-update.yml`, chmod menggantikan `attrib`, direktori pending ShipIt |
| `src/layers/egress.mjs` | Proxy sistem lewat `scutil --proxy` (unit test injeksi `run` tetap memakai parsing registry) |
| `src/layers/hooks.mjs` | Perintah hook memakai path node absolut (PATH aplikasi GUI tidak punya Homebrew, `node` polos akan tidak ditemukan secara diam-diam) |
| `src/cli/{app,divert,doctor,install,ensure,uninstall,rollback}.mjs`, `src/report/status.mjs`, `src/host/asar/verify.mjs` | Path bundle, `ps`/`lsof` untuk mencari pemakai port, tanda tangan ulang otomatis setelah bundle diubah, direktori BYOK, huruf besar-kecil `Resources/` pada asar.unpacked |

## Risiko khas macOS (perlu diketahui sebelum memasang)

1. **Tanda tangan kode**: setelah asar / biner / plist diubah, tanda tangan resmi seluruhnya tidak valid, wajib tanda tangan ulang ad-hoc dengan `codesign --force --deep --sign -`
   (install/uninstall/ensure/rollback sudah otomatis melakukannya). Aplikasi bisa berjalan lokal, tapi bukan lagi versi bertanda tangan resmi; update sistem ditahan lapisan freeze,
   ingin upgrade lakukan `./uninstall.sh` dulu atau `node bin/agarmor.mjs update unfreeze --apply`.
2. **Gerbang bentuk shape=near**: sha256/ukuran di profil berasal dari exe Windows, Mach-O macOS tidak cocok, jadi hanya bisa dinilai near;
   cakupan titik jangkar 100% (slotprobe terukur 250/250, `host probe` luput 0), sehingga `install --force` bisa dipakai. Kalau binary di `status`
   menampilkan near itu normal, jangan salah anggap drift.
3. **Proxy menetap**: Windows memakai "shortcut folder Startup", macOS memakai LaunchAgent
   `~/Library/LaunchAgents/com.agarmor.divert.plist` (`divert run` menetap di foreground, KeepAlive menyalakan otomatis).
4. Eksekusi hook dalam sesi nyata belum dibuktikan di GUI macOS (`verify --layer=hooks` hanya membuktikan skrip bisa jalan di node saat ini);
   2.39 bersifat fail-open, hook mati tidak terlihat di antarmuka, ditemukan lewat lampu merah `hookDead` di `status`.
5. Backup original: milik tool sendiri di `state/host-backups/`, `state/backup/`; `install.sh` juga menyimpan satu salinan
   `~/.gemini/config/*` sebelum perubahan ke `state/pre-install-<timestamp>/`.

## Sudah diverifikasi

- `node --test ...`: 150 lulus / 1 dilewati (sama seperti saat belum dimodifikasi; bila direktori `state/` tidak ada, tes heal punya titik rapuh ENOENT bawaan upstream,
  cukup buat `state/` dulu, tidak terkait porting ini).
- `doctor` semua OK (kode keluar 0), `host probe`: profil 2.39.0 termuat, cakupan titik jangkar 100%, luput 0, block fit 2274B, asar unpacked=378.
- Setelah pemasangan: `verify` tiga lapisan (binary/ide/hooks) clean, cek mandiri badge, cek hidup proxy `http://127.0.0.1:50100/__agarmor_alive` 200.
