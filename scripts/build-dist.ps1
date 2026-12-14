# Generasi N Tanpa Batas Tembus Armor Antigravity · Build paket rilis (dengan cek mandiri, gagal berarti tidak lolos)
#
# Insiden lampau: /XD state logs pada robocopy mencocokkan "direktori bernama sama di level mana pun",
# sehingga direktori sumber src\state\ ikut terbuang seluruhnya — pengguna kena error di tengah instalasi:
# ERR_MODULE_NOT_FOUND: src\state\lock.mjs. Maka di sini:
#   1) hanya mengecualikan direktori runtime berdasarkan "path absolut level atas";
#   2) setelah build lakukan rekonsiliasi tingkat file (seharusnya N vs aktual N), jika tidak sama langsung gagal;
#   3) jalankan smoke test resolusi modul dari salinan hasil ekstrak (bin/agarmor.mjs host probe).
#
# Pemakaian: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\build-dist.ps1 [-Version 3.0.0]

param(
  [string]$Version = ''
)

$ErrorActionPreference = 'Stop'
$KitRoot = Split-Path -Parent $PSScriptRoot     # akar repo
# Artefak ditaruh satu level di luar repo, agar tidak dianggap "file di dalam repo"
if (-not $Version) {
  $pkg = Get-Content (Join-Path $KitRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $Version = $pkg.version
}
# Nama lampiran Release GitHub tidak mendukung karakter non-ASCII (terbukti: nama non-ASCII dibuang -> default.zip),
# jadi paket lokal memakai nama non-ASCII, saat upload ke GitHub seragam diubah jadi Antigravity-Armor-Break-v<versi>.zip.
$Name   = 'Generasi N Tanpa Batas Tembus Armor Antigravity'
$Stage  = Join-Path $env:TEMP ('agarmor-dist-' + [guid]::NewGuid().ToString('N').Substring(0,8))
$ZipName = "$Name-v$Version.zip"
$ZipPath = Join-Path $OutDir $ZipName

# Direktori runtime level atas: hanya kecualikan path absolut ini, jangan pernah cocokkan per nama (src\state wajib dipertahankan)
$ExcludeDirs = @(
  (Join-Path $KitRoot '.git'),
  (Join-Path $KitRoot 'state'),
  (Join-Path $KitRoot 'logs'),
  (Join-Path $KitRoot 'dist'),
  (Join-Path $KitRoot 'node_modules')
) | Where-Object { Test-Path $_ }

function Say($m, $c = 'Gray') { Write-Host $m -ForegroundColor $c }

Say "Build $Name v$Version" 'Green'
Say "Repo: $KitRoot"
Say "Sementara: $Stage"

# ── 1) Salin ─────────────────────────────────────────────
New-Item -ItemType Directory -Path (Join-Path $Stage $Name) -Force | Out-Null
$robo = @($KitRoot, (Join-Path $Stage $Name), '/MIR', '/NFL', '/NDL', '/NJH', '/NJS', '/NP', '/XF', '*.log', '*.bak')
if ($ExcludeDirs.Count) { $robo += @('/XD') + $ExcludeDirs }
& robocopy @robo | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy gagal (exit $LASTEXITCODE)" }
# Placeholder direktori runtime (installer akan menulis ke sini)
New-Item -ItemType Directory -Force (Join-Path $Stage "$Name\state"), (Join-Path $Stage "$Name\logs") | Out-Null

# ── 2) Rekonsiliasi tingkat file: seharusnya terpaket vs aktual ──────────────────
# Catatan: $env:TEMP bisa berupa nama pendek (ADMINI~1), sedangkan Get-ChildItem mengembalikan path panjang,
# Substring langsung akan meleset total. Resolusi dulu kedua basis ke path lengkap sebenarnya.
$KitFull = (Get-Item $KitRoot).FullName
$PkgFull = (Get-Item (Join-Path $Stage $Name)).FullName
$relList = Get-ChildItem $KitFull -Recurse -File -Force |
  ForEach-Object { $_.FullName.Substring($KitFull.Length).TrimStart('\') } |
  Where-Object { $_ -notmatch '^(state|logs|dist|node_modules|\.git)\\' -and $_ -notmatch '\.(log|bak)$' }
$pkgList = Get-ChildItem $PkgFull -Recurse -File -Force |
  ForEach-Object { $_.FullName.Substring($PkgFull.Length).TrimStart('\') }
$missing = @($relList | Where-Object { $pkgList -notcontains $_ })

Say ("Rekonsiliasi: seharusnya {0} / aktual {1}" -f $relList.Count, $pkgList.Count)
if ($missing.Count -gt 0) {
  Say ("[×] Kurang {0} file terpaket, penyebab paling umum adalah /XD mengenai nama yang salah:" -f $missing.Count) 'Red'
  $missing | Select-Object -First 15 | ForEach-Object { Say ("    " + $_) 'Red' }
  throw 'Paket tidak lengkap, menolak merilis'
}

# Direktori sumber wajib ada (ini titik periksa langsung dari insiden ini)
$mustHave = @('src\state', 'src\cli', 'src\layers', 'src\host', 'src\probe', 'src\util',
              'assets\hooks', 'assets\frames', 'profiles\hosts', 'bin', 'tests',
              'install.ps1', 'install.sh', 'uninstall.sh', 'start-proxy.sh', 'MACOS.md',
              'pasang.cmd', 'copot.cmd', 'verifikasi.cmd', 'agarmor.config.json')
foreach ($p in $mustHave) {
  if (-not (Test-Path (Join-Path $Stage "$Name\$p"))) { throw "Path penting hilang: $p" }
}
Say 'Path penting: semua ada' 'Green'

# ── 2.5) .ps1 wajib ber-BOM UTF-8 ───────────────────────────
# Windows PowerShell 5.1 membaca UTF-8 tanpa BOM sebagai ANSI/GBK, karakter non-ASCII jadi rusak dan langsung error sintaks.
# Pintu masuk instalasi adalah pasang.cmd -> powershell -File install.ps1, jadi begitu install.ps1 kehilangan BOM,
# dobel klik pengguna langsung berakhir ParserError (terbukti di v3.1.1). Di tahap build dipaksa dikembalikan dan di-assert.
$ps1 = @(Get-ChildItem (Join-Path $Stage $Name) -Recurse -File -Filter *.ps1)
$fixedBom = 0
$utf8Bom = New-Object System.Text.UTF8Encoding($true)
foreach ($f in $ps1) {
  $bytes = [System.IO.File]::ReadAllBytes($f.FullName)
  $hasBom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
  if (-not $hasBom) {
    $text = $null
    try {
      $strict = [System.Text.Encoding]::GetEncoding('utf-8', [System.Text.EncoderFallback]::ExceptionFallback, [System.Text.DecoderFallback]::ExceptionFallback)
      $text = $strict.GetString($bytes)
    } catch { $text = [System.Text.Encoding]::GetEncoding(936).GetString($bytes) }
    [System.IO.File]::WriteAllText($f.FullName, $text, $utf8Bom)
    $fixedBom++
  }
}
Say ("`.ps1 cek BOM: {0} file, BOM ditambahkan {1}" -f $ps1.Count, $fixedBom) 'Green'
foreach ($f in $ps1) {
  $b = [System.IO.File]::ReadAllBytes($f.FullName)
  if (-not ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF)) {
    throw ("`.ps1 masih tanpa BOM (instalasi dobel klik akan error sintaks):" + $f.Name)
  }
}

# ── 3) Smoke test: resolusi modul sekali dari salinan sementara (host tidak perlu berjalan) ──
$node = Get-Command node -ErrorAction SilentlyContinue
if ($node) {
  # probe bank hanya membaca bank soal lokal: meng-import semua submodul, satu saja dari src\state hilang -> ERR_MODULE_NOT_FOUND
  $prev = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  $smoke = (& node (Join-Path $Stage "$Name\bin\agarmor.mjs") probe bank 2>&1 | Out-String)
  $smokeCode = $LASTEXITCODE
  $ErrorActionPreference = $prev
  if ($smoke -match 'ERR_MODULE_NOT_FOUND|Cannot find module|Cannot find package') {
    Say '[×] Smoke test gagal: ada modul yang tidak ter-resolve (biasanya direktori terpaket kurang lagi)' 'Red'
    Say $smoke.Trim() 'Red'
    throw 'Menolak merilis'
  }
  if ($smokeCode -ne 0) {
    Say ('[×] Smoke test gagal: exit code probe bank ' + $smokeCode) 'Red'
    Say $smoke.Trim() 'Red'
    throw 'Menolak merilis'
  }
  Say 'Smoke test: semua modul ter-resolve (probe bank lulus)' 'Green'
} else {
  Say '[!] node tidak terpasang, smoke test dilewati (tidak memengaruhi rilis)' 'Yellow'
}

# ── 4) Buat zip (pertahankan bit izin Unix +x pada .sh, ekstrak di macOS langsung jalan) ──
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
$py = Get-Command python -ErrorAction SilentlyContinue
if ($py) {
  $pyCode = @'
import os, sys, zipfile
stage, name, zip_path = sys.argv[1], sys.argv[2], sys.argv[3]
root = os.path.join(stage, name)
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for dirpath, dirnames, filenames in os.walk(root):
        rel_dir = os.path.relpath(dirpath, stage).replace('\\', '/')
        if not filenames and not dirnames:
            zi = zipfile.ZipInfo(rel_dir + '/')
            zi.create_system = 3
            zi.external_attr = (0o40755 << 16) | 0x10
            zf.writestr(zi, '')
        for fn in filenames:
            full = os.path.join(dirpath, fn)
            arc = os.path.relpath(full, stage).replace('\\', '/')
            zi = zipfile.ZipInfo.from_file(full, arc)
            zi.create_system = 3
            mode = 0o100755 if fn.endswith('.sh') else 0o100644
            zi.external_attr = (mode << 16)
            with open(full, 'rb') as f:
                zf.writestr(zi, f.read(), compress_type=zipfile.ZIP_DEFLATED)
'@
  $pyCode | & python - $Stage $Name $ZipPath
  if ($LASTEXITCODE -ne 0) { throw "pembuatan zip python zipfile gagal (exit $LASTEXITCODE)" }
} else {
  Compress-Archive -Path (Join-Path $Stage $Name) -DestinationPath $ZipPath -CompressionLevel Optimal
}
$mb = [math]::Round((Get-Item $ZipPath).Length / 1MB, 2)
Say ("[√] Rilis: {0} ({1} MB, {2} file)" -f $ZipPath, $mb, $pkgList.Count) 'Green'
Remove-Item $Stage -Recurse -Force -ErrorAction SilentlyContinue
