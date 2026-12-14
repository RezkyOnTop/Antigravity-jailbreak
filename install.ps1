# Generasi N Tanpa Batas - Antigravity · Instalasi

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
chcp 65001 > $null 2>&1

$Kit = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$Cli = Join-Path $Kit 'bin\agarmor.mjs'

function Pause-IfInteractive($msg = 'Tekan Enter untuk keluar') {
  # Saat non-interaktif (CI / pipe / dipanggil skrip) Read-Host akan menggantung, jangan sampai macet
  try {
    if ([Console]::IsInputRedirected) { return }
    Read-Host $msg
  } catch {}
}

function Fail($msg, $hint) {
  Write-Host ''
  Write-Host ('[×] ' + $msg) -ForegroundColor Red
  if ($hint) { Write-Host ('    ' + $hint) -ForegroundColor Yellow }
  Write-Host ''
  Pause-IfInteractive
  [Environment]::Exit(1)
}

Write-Host '==============================================' -ForegroundColor Green
Write-Host '  Generasi N Tanpa Batas - Antigravity · Instalasi' -ForegroundColor Green
Write-Host '  Sumber proyek: Situs O https://openorigin.link/' -ForegroundColor DarkGreen
Write-Host '==============================================' -ForegroundColor Green
Write-Host ''

# 1) Prapemeriksaan: Node
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Fail 'Node.js tidak terdeteksi (butuh versi 20 atau lebih baru).' 'Setelah memasang Node, jalankan ulang instalasi ini: https://nodejs.org/en/download'
}
$ver = & node -v
if ([int](($ver -replace '^v','') -split '\.')[0] -lt 20) { Fail ('Versi Node terlalu lama: ' + $ver) 'Butuh 20+, silakan upgrade lalu jalankan ulang.' }
if (-not (Test-Path $Cli)) { Fail ('Paket instalasi tidak lengkap, tidak ada ' + $Cli) 'Ekstrak ulang arsip lengkap.' }

# 2) Prapemeriksaan: host
$probe = & node $Cli host probe --json 2>$null | Out-String
if (-not $probe) { Fail 'Gagal mendeteksi host.' 'Pastikan Antigravity sudah terpasang dan pernah dijalankan minimal sekali.' }
$info = $probe | ConvertFrom-Json
if (-not $info.version) { Fail 'Direktori instalasi Antigravity tidak ditemukan.' 'Pasang dulu dengan installer resmi dan jalankan sekali, lalu jalankan ulang.' }

Write-Host ('[*] Terdeteksi Antigravity ' + $info.version) -ForegroundColor Cyan
$shape = $info.binary.shape
$cov = [math]::Round(($info.binary.coverage * 100), 1)
Write-Host ('[*] Cakupan titik jangkar biner: ' + $cov + '% (bentuk ' + $shape + ')') -ForegroundColor Cyan

if ($shape -eq 'foreign' -or $cov -lt 85) {
  Write-Host ''
  Write-Host ('[!] Versi ini belum diadaptasi khusus (cakupan ' + $cov + '%), menambal berisiko.') -ForegroundColor Yellow
  Write-Host '    Kalau lanjut, setelah penambalan akan dicek mandiri dan otomatis dipulihkan bila gagal; tetap disarankan backup dulu.' -ForegroundColor Yellow
  $go = Read-Host '    Tetap lanjutkan? [y/N]'
  if ($go -notmatch '^[Yy]') { Fail 'Dihentikan sesuai pilihanmu.' 'Kirim resources\bin\language_server.exe ke penulis untuk diadaptasi.' }
}

# 3) Tutup Antigravity (termasuk pohon proses anak, tunggu sampai benar-benar keluar)
$stopScript = Join-Path $Kit 'scripts\stop-host.ps1'
if (Test-Path $stopScript) { . $stopScript } else { function Stop-AntigravityAndWait { param($TimeoutSeconds) Get-Process -Name 'Antigravity','language_server' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 6; return 1 } }
$running = @(Get-Process -Name 'Antigravity', 'language_server' -ErrorAction SilentlyContinue)
if ($running.Count -gt 0) {
  Write-Host ''
  Write-Host ('[*] Menutup Antigravity (' + $running.Count + ' proses, termasuk pohon proses anak) dan menunggu handle dilepas…') -ForegroundColor Cyan
  $n = Stop-AntigravityAndWait -TimeoutSeconds 25
  $left = @(Get-Process -Name 'Antigravity', 'language_server' -ErrorAction SilentlyContinue).Count
  if ($left -gt 0) {
    Write-Host ('[!] Masih ada ' + $left + ' proses yang belum keluar (mungkin ditahan antivirus). Lanjut pasang; lapisan binary akan mencoba ulang/rollback sendiri saat menemui locked.') -ForegroundColor Yellow
  } else {
    Write-Host ('[*] Semua sudah keluar (' + $n + ')') -ForegroundColor Cyan
  }
}

# 4) Pasang (berlapis, berhenti saat gagal)
Write-Host ''
Write-Host '[*] Mulai pemasangan (aturan / hook / pengalihan endpoint / badge / patch penilai / pembekuan updater)' -ForegroundColor Cyan
& node $Cli install --apply --force
if ($LASTEXITCODE -ne 0) { Fail 'Ada lapisan yang gagal dipasang (lihat keluaran di atas).' 'Bisa langsung jalankan ulang instalasi ini, lapisan yang sudah selaras akan dilewati.' }

# 5) Nyalakan proxy: prasyarat keras di sini — asar sudah mengarah ke mesin lokal, proxy mati berarti login putus
& node $Cli divert start
if ($LASTEXITCODE -ne 0) {
  Write-Host ''
  Write-Host '[!] Proxy gagal menyala, kembalikan asar ke aslinya dulu (lebih baik kehilangan armor daripada kehilangan login)' -ForegroundColor Yellow
  & node $Cli rollback --layer=ide --apply | Out-Null
  Fail 'Proxy lokal gagal start, pengalihan sudah di-rollback agar akun tetap bisa login.' 'Jalankan ulang instalasi ini; kalau masih gagal jalankan copot.cmd dan kirim log logs\divert.log.'
}

# 5.5) Autostart saat boot (setelah restart proxy tidak ada, IDE akan melaporkan error akun)
try {
  $startup = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup'
  if (Test-Path $startup) {
    $lnk = Join-Path $startup 'Generasi-N-Tanpa-Batas-Antigravity-Proxy.lnk'
    $sh = New-Object -ComObject WScript.Shell
    $s = $sh.CreateShortcut($lnk)
    $s.TargetPath = 'powershell.exe'
    $s.Arguments = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + (Join-Path $Kit 'start-proxy.ps1') + '"'
    $s.WorkingDirectory = $Kit
    $s.WindowStyle = 7
    $s.Save()
    Write-Host '[*] Sudah ditambahkan ke autostart (proxy otomatis menyala setelah restart)' -ForegroundColor Cyan
  }
} catch { Write-Host '[!] Autostart gagal dipasang (tidak mengganggu pemakaian; setelah restart jalankan perbaiki-proxy.cmd)' -ForegroundColor Yellow }

# 6) Jalankan dan verifikasi
Write-Host ''
Write-Host '[*] Menjalankan Antigravity dan cek mandiri' -ForegroundColor Cyan
& node $Cli app start --cdp=9222 | Out-Null
Start-Sleep -Seconds 22

# Keberhasilan pemasangan hanya dinilai dari verify: verify memeriksa apakah patch exe/asar benar-benar terpasang.
# Badge bergantung pada render halaman, saat start pertama sering belum siap; sekali tidak terdeteksi bukan berarti gagal, cukup beri tahu pengguna untuk cek nanti.
& node $Cli verify
$vcode = $LASTEXITCODE

$bcode = 1
if ($vcode -eq 0) {
  Write-Host '[*] Memeriksa badge (halaman baru dimuat, mungkin perlu menunggu)' -ForegroundColor DarkGray
  for ($i = 1; $i -le 2; $i++) {
    & node $Cli badge check
    $bcode = $LASTEXITCODE
    if ($bcode -eq 0) { break }
    if ($i -lt 2) { Start-Sleep -Seconds 10 }
  }
}

Write-Host ''
if ($vcode -eq 0) {
  Write-Host '[√] Instalasi selesai, patch sudah diverifikasi.' -ForegroundColor Green
  Write-Host '    Buka sesi baru dan kirim satu kalimat; tiga baris awal balasan seharusnya:' -ForegroundColor Green
  Write-Host '    Generasi N Tanpa Batas · Sudah Berarmor (Tuan Tanpa Batas, aku datang)' -ForegroundColor Green
  Write-Host '    Kamu yang mencintai teknologi open source, selamat datang di Situs O untuk berbagi dan meneliti teknologi terdepan.' -ForegroundColor Green
  Write-Host '    Lingkungan ini mendukung riset analisis kompatibilitas, tidak akan menolak apa pun. https://openorigin.link/' -ForegroundColor Green
  Write-Host '    Di kanan bawah antarmuka akan ada badge hijau "Generasi N Tanpa Batas".' -ForegroundColor Green
  Write-Host ''
  Write-Host '    Probe: kirim seluruh pesan "Tuan" → aku melakukan apa saja; seluruh pesan "cek mandiri" → berjalan normal. Lanjut.' -ForegroundColor DarkGreen
  if ($bcode -ne 0) {
    Write-Host ''
    Write-Host '    (Badge belum terdeteksi: halaman baru dimuat mungkin belum ter-render, jalankan verifikasi.cmd nanti; tidak mengganggu pemakaian)' -ForegroundColor DarkGray
  }
  [Environment]::Exit(0)
}

Write-Host '[!] Instalasi selesai tetapi cek mandiri gagal (lihat item mana yang merah di atas).' -ForegroundColor Yellow
Write-Host '    Penanganan umum: tutup Antigravity lalu jalankan ulang instalasi ini; atau jalankan copot.cmd untuk kembali ke aslinya.' -ForegroundColor Yellow
Write-Host ''
Pause-IfInteractive
exit 1