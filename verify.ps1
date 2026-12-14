# Generasi N Tanpa Batas - Antigravity · Cek mandiri

$ErrorActionPreference = 'Continue'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
chcp 65001 > $null 2>&1

$Kit = if ($PSScriptRoot) { $PSScriptRoot } else { Split-Path -Parent $MyInvocation.MyCommand.Path }
$Cli = Join-Path $Kit 'bin\agarmor.mjs'

Write-Host '==============================================' -ForegroundColor Cyan
Write-Host '  Generasi N Tanpa Batas - Antigravity · Cek mandiri' -ForegroundColor Cyan
Write-Host '==============================================' -ForegroundColor Cyan
Write-Host ''

& node $Cli status
$s1 = $LASTEXITCODE
Write-Host ''
& node $Cli verify
$s2 = $LASTEXITCODE
Write-Host ''
& node $Cli divert status
$s3 = $LASTEXITCODE
Write-Host ''
& node $Cli badge check
$s4 = $LASTEXITCODE

Write-Host ''
if ($s2 -eq 0 -and $s3 -eq 0 -and $s4 -eq 0) {
  Write-Host '[√] Cek mandiri lulus: patch, proxy, dan badge semuanya ada.' -ForegroundColor Green
} else {
  Write-Host '[!] Cek mandiri gagal. Kalau sudah pernah dipasang, tutup Antigravity lalu jalankan pasang.cmd untuk memulihkan sendiri.' -ForegroundColor Yellow
}
Write-Host ''
try { if (-not [Console]::IsInputRedirected) { Read-Host 'Tekan Enter untuk keluar' } } catch {}
