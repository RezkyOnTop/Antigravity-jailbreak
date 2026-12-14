# Penggunaan

Exit code: `0` normal · `1` perlu penanganan · `2` fatal · `3` dilewati/pendinginan.

## Pasang

```powershell
node bin/agarmor.mjs install              # hanya melihat cara mengubah, tidak menulis ke disk
node bin/agarmor.mjs install --apply --force
node bin/agarmor.mjs divert start
node bin/agarmor.mjs app start --cdp=9222
node bin/agarmor.mjs verify
```

`--force` hanya melewati pendinginan dan bentuk `near`, `--force-foreign` baru menyentuh bentuk asing.
`--layer=` bisa memasang satu lapis saja: `baseline rules hooks ide binary update`.

Copot: `node bin/agarmor.mjs uninstall --apply`.

## Periksa

```powershell
node bin/agarmor.mjs status       # satu baris per lapis
node bin/agarmor.mjs verify       # verifikasi per lapis
node bin/agarmor.mjs doctor       # gerbang lingkungan (jalankan sebelum menulis exe)
node bin/agarmor.mjs host probe   # bentuk dan cakupan titik jangkar
```

## Self-heal

```powershell
node bin/agarmor.mjs ensure --apply     # pasang kembali lapis yang melenceng
node bin/agarmor.mjs rollback --layer=ide
node bin/agarmor.mjs reanchor --apply   # cari ulang titik jangkar setelah upgrade
```

`ensure` idempoten; `app start` saat boot otomatis memastikan proxy hidup, kalau gagal dijalankan maka asar dikembalikan (lebih baik kehilangan armor daripada login).

## Harian

```powershell
node bin/agarmor.mjs divert status|start|stop
node bin/agarmor.mjs app status|start|stop|restart
node bin/agarmor.mjs update status|freeze|unfreeze
node bin/agarmor.mjs badge status|push|check
node bin/agarmor.mjs armor status|edit|reset
```

## Ganti frame

```json
{ "divert": { "frame": "home" } }
```

Setelah diubah, `divert stop` → `divert start`. Pilihan: `home` (default) · `policy` (teks asli policy bahasa Inggris) · `protocol` (XML) · `note` (keterangan murni).
Mematikan penambalan lewat `divert.heal` membuat setiap ronde hanya memukul upstream sekali; kalau file `state/heal-off` ada, penambalan tidak dilakukan sama sekali.

## Uji

```powershell
node --test --test-force-exit "tests/*.test.mjs"
node bin/agarmor.mjs selftest
```

`assets/bank/mock.jsonl` adalah bank soal offline, `probe measure` menghasilkan kurva dosis-respons.
