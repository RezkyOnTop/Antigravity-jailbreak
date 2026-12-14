# Tutup Antigravity dan **tunggu proses benar-benar keluar** (termasuk pohon subproses)
#
# Latar insiden: dulu hanya `Stop-Process -Force` + tidur 3 detik. Pohon subproses Electron
# (language_server.exe dll.) sering baru melepas handle file exe beberapa detik setelah proses utama,
# sehingga penulisan lapisan binary sesudahnya menabrak "locked", meninggalkan "language_server.exe tanpa armor".
# Sekarang: taskkill /F /T membunuh sekaligus subtree, lalu polling sampai benar-benar tidak ada di tabel proses (maksimal 25 detik).

function Stop-AntigravityAndWait {
  param(
    [int]$TimeoutSeconds = 25,
    [string[]]$Names = @('Antigravity', 'language_server')
  )
  $killed = 0
  foreach ($n in $Names) {
    $procs = @(Get-Process -Name $n -ErrorAction SilentlyContinue)
    if ($procs.Count -eq 0) { continue }
    $killed += $procs.Count
    foreach ($p in $procs) {
      # /T = ikut pohon subproses; /F = paksa
      & taskkill.exe /F /T /PID $p.Id 2>$null | Out-Null
    }
  }
  if ($killed -eq 0) { return 0 }

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  while ((Get-Date) -lt $deadline) {
    $left = 0
    foreach ($n in $Names) {
      $left += @(Get-Process -Name $n -ErrorAction SilentlyContinue).Count
    }
    if ($left -eq 0) { return $killed }
    Start-Sleep -Milliseconds 400
  }
  # Timeout pun tetap kembali, biar pemanggil yang memutuskan (lapisan binary sendiri masih punya fallback locked)
  return $killed
}
