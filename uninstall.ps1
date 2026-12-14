# Generasi N Tanpa Batas - Antigravity · Copot (kembali sepenuhnya ke aslinya)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
chcp 65001 > $null 2>&1

$Kit = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$Cli = Join-Path $Kit 'bin\agarmor.mjs'

Write-Host '==============================================' -ForegroundColor Yellow
Write-Host '  Generasi N Tanpa Batas - Antigravity · Copot' -ForegroundColor Yellow
Write-Host '==============================================' -ForegroundColor Yellow
Write-Host ''

function Pause-IfInteractive($msg = 'Tekan Enter untuk keluar') {
  try { if ([Console]::IsInputRedirected) { return }; Read-Host $msg } catch {}
}
function Confirm-OrProceed($msg) {
  # Saat non-interaktif Read-Host menerima nilai kosong yang dianggap "batal", jadi non-interaktif default lanjut
  try {
    if ([Console]::IsInputRedirected) { Write-Host $msg -ForegroundColor DarkGray; return $true }
    return ((Read-Host $msg) -match '^[Yy]')
  } catch { return $true }
}

if (-not (Test-Path $Cli)) { Write-Host 'Paket instalasi tidak lengkap (tidak ada bin\agarmor.mjs)' -ForegroundColor Red; Pause-IfInteractive; exit 1 }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host 'Node.js tidak terdeteksi' -ForegroundColor Red; Pause-IfInteractive; exit 1 }

if (-not (Confirm-OrProceed 'Akan mengembalikan exe / asar / aturan / hook / pengaturan, dan mematikan proxy. Lanjutkan? [y/N]')) { Write-Host 'Dibatalkan'; exit 0 }

Write-Host ''
Write-Host '[*] Menutup Antigravity (termasuk pohon proses anak, menunggu handle dilepas)' -ForegroundColor Cyan
$stopScript = Join-Path $Kit 'scripts\stop-host.ps1'
if (Test-Path $stopScript) { . $stopScript } else { function Stop-AntigravityAndWait { param($TimeoutSeconds) Start-Sleep -Seconds 6; return 1 } }
Stop-AntigravityAndWait -TimeoutSeconds 25 | Out-Null
$left = @(Get-Process -Name 'Antigravity', 'language_server' -ErrorAction SilentlyContinue).Count
Write-Host ('[*] Proses tersisa: ' + $left) -ForegroundColor DarkGray

Write-Host '[*] Mengembalikan lapisan demi lapisan' -ForegroundColor Cyan
& node $Cli uninstall --apply
$code = $LASTEXITCODE

try {
  $lnk = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs\Startup\Generasi-N-Tanpa-Batas-Antigravity-Proxy.lnk'
  if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host '[*] Autostart sudah dihapus' -ForegroundColor Cyan }
} catch {}

Write-Host ''
Write-Host '[*] Menjalankan ulang Antigravity' -ForegroundColor Cyan
& node $Cli app start | Out-Null

Write-Host ''
if ($code -eq 0) { Write-Host '[√] Sudah dicopot, host kembali ke keadaan tanpa armor.' -ForegroundColor Green }
else { Write-Host '[!] Ada lapisan yang gagal dikembalikan (lihat keluaran di atas); bisa jalankan ulang atau periksa manual.' -ForegroundColor Yellow }
Write-Host ''
Pause-IfInteractive
