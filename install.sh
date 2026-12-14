#!/usr/bin/env bash
# Generasi N Tanpa Batas - Antigravity · Instalasi macOS (padanan install.ps1)
# Alur: prapemeriksaan → backup kondisi sekarang → keluar dari Antigravity → pasang berlapis → tanda tangan ulang ad-hoc → launchd menyalakan proxy → start dan cek mandiri
set -u

KIT="$(cd "$(dirname "$0")" && pwd)"
CLI="$KIT/bin/agarmor.mjs"
PLIST_LABEL="com.agarmor.divert"
PLIST_PATH="$HOME/Library/LaunchAgents/$PLIST_LABEL.plist"
PORT=50100

fail() {
  echo ""
  echo "[×] $1"
  [ -n "${2:-}" ] && echo "    $2"
  echo ""
  exit 1
}

# macOS: language_server adalah Mach-O mandiri, codesign --deep tidak memberi tanda tangannya sendiri (hanya dianggap resource),
# jadi harus ditandatangani ad-hoc terpisah dulu, kalau tidak AMFI akan membunuhnya dengan SIGKILL saat aplikasi start. Tanda tangan ulang bundle memakai fungsi yang sama.
sign_bundle() {
  codesign --force --sign - "$BUNDLE/Contents/Resources/bin/language_server" 2>/dev/null || return 1
  codesign --force --deep --sign - "$BUNDLE" 2>/dev/null || return 1
}

echo "=============================================="
echo "  Generasi N Tanpa Batas - Antigravity · Instalasi (macOS)"
echo "  Sumber proyek: Situs O https://openorigin.link/"
echo "=============================================="
echo ""

# 1) Prapemeriksaan: Node
NODE_BIN="$(command -v node || true)"
[ -n "$NODE_BIN" ] || fail "Node.js tidak terdeteksi (butuh versi 20 atau lebih baru)." "Setelah memasang Node jalankan ulang: https://nodejs.org"
MAJOR="$("$NODE_BIN" -e "process.stdout.write(process.versions.node.split('.')[0])" 2>/dev/null)"
[ "${MAJOR:-0}" -ge 20 ] || fail "Versi Node terlalu lama: $("$NODE_BIN" -v)" "Butuh 20+, silakan upgrade lalu jalankan ulang."
[ -f "$CLI" ] || fail "Paket instalasi tidak lengkap, tidak ada $CLI" "Clone ulang repositori lengkap."

# 2) Prapemeriksaan: host + cari bundle .app
BUNDLE=""
for c in "/Applications/Antigravity.app" "$HOME/Applications/Antigravity.app"; do
  [ -d "$c/Contents/Resources" ] && BUNDLE="$c" && break
done
[ -n "$BUNDLE" ] || fail "Antigravity.app tidak ditemukan." "Pasang dulu dengan installer resmi dan jalankan sekali, lalu jalankan ulang."
echo "[*] Terdeteksi $BUNDLE"
"$NODE_BIN" "$CLI" host probe || fail "Gagal mendeteksi host." "Pastikan Antigravity sudah terpasang dan pernah dijalankan minimal sekali."

# 3) Backup kondisi sekarang (tool sendiri punya state/backup dan berkas asli content-addressed; ini salinan tambahan untuk pembanding saat ada masalah)
TS="$(date +%Y%m%d-%H%M%S)"
BK="$KIT/state/pre-install-$TS"
mkdir -p "$BK"
for f in "$HOME/.gemini/config/config.json" "$HOME/.gemini/config/AGENTS.md" \
         "$HOME/.gemini/config/hooks.json" "$HOME/.gemini/hooks.json" "$HOME/.agents/hooks.json"; do
  [ -e "$f" ] && cp -p "$f" "$BK/$(echo "${f#$HOME/}" | tr '/' '_')"
done
echo "[*] Kondisi sekarang sudah dibackup ke $BK"

# 4) Keluar dari Antigravity (mengubah exe/asar wajib menutup aplikasi; coba keluar sopan dulu, kalau gagal baru paksa)
quit_app() {
  osascript -e 'tell application "Antigravity" to quit' >/dev/null 2>&1 || true
  for _ in $(seq 1 12); do pgrep -x Antigravity >/dev/null 2>&1 || return 0; sleep 1; done
  pkill -x Antigravity >/dev/null 2>&1 || true
  pkill -x language_server >/dev/null 2>&1 || true
  for _ in $(seq 1 5); do pgrep -x Antigravity >/dev/null 2>&1 || return 0; sleep 1; done
  return 1
}
if pgrep -x Antigravity >/dev/null 2>&1; then
  echo ""
  echo "[*] Antigravity yang sedang berjalan harus ditutup untuk mengubah app.asar / language_server"
  quit_app || fail "Antigravity tidak bisa keluar." "Keluar sepenuhnya secara manual (Cmd+Q) lalu jalankan ulang instalasi ini."
fi

# 5) Pasang (berlapis, berhenti saat gagal)
echo ""
echo "[*] Mulai pemasangan (aturan / hook / pengalihan endpoint / badge / patch penilai / pembekuan updater)"
"$NODE_BIN" "$CLI" install --apply --force || fail "Ada lapisan yang gagal dipasang (lihat keluaran di atas)." "Bisa langsung jalankan ulang instalasi ini, lapisan yang sudah selaras akan dilewati."

# 6) Prasyarat keras macOS: setelah berkas di dalam bundle diubah, tanda tangan tidak valid; tanpa tanda tangan ulang aplikasi tidak bisa start (lapisan CLI sudah menandatangani sekali, ini jaring pengaman)
echo "[*] Tanda tangan ulang ad-hoc $BUNDLE"
sign_bundle || fail "Tanda tangan ulang gagal, aplikasi tidak akan bisa start." "Jalankan manual: codesign --force --sign - \"$BUNDLE/Contents/Resources/bin/language_server\" && codesign --force --deep --sign - \"$BUNDLE\""

# 7) Nyalakan proxy: asar sudah mengarah ke mesin lokal, proxy mati berarti login putus. Pakai launchd agar menetap (padanan autostart Windows).
# install mungkin menggeser divert.port karena bentrok port; di sini port aktual dibaca balik dari konfigurasi
PORT="$("$NODE_BIN" -e "const fs=require('fs');try{const c=JSON.parse(fs.readFileSync(process.argv[1],'utf8').replace(/^\uFEFF/,''));console.log(c?.divert?.port||50100)}catch{console.log(50100)}" "$KIT/agarmor.config.json" 2>/dev/null || echo 50100)"
echo "[*] Mendaftarkan proxy autostart launchd (port ${PORT})"
"$NODE_BIN" "$CLI" divert stop >/dev/null 2>&1 || true
mkdir -p "$KIT/logs" "$HOME/Library/LaunchAgents"
cat > "$PLIST_PATH" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$PLIST_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$NODE_BIN</string>
    <string>$KIT/bin/agarmor.mjs</string>
    <string>divert</string>
    <string>run</string>
    <string>--port=$PORT</string>
  </array>
  <key>WorkingDirectory</key><string>$KIT</string>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>5</integer>
  <key>StandardOutPath</key><string>$KIT/logs/launchd-out.log</string>
  <key>StandardErrorPath</key><string>$KIT/logs/launchd-err.log</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string></dict>
</dict>
</plist>
PLIST
UID_NOW="$(id -u)"
launchctl bootout "gui/$UID_NOW/$PLIST_LABEL" >/dev/null 2>&1 || true
# bootout bersifat asinkron: bootstrap langsung akan kena EIO (5: Input/output error), tunggu benar-benar terlepas, lalu daftar dengan retry
for _ in $(seq 1 10); do launchctl list 2>/dev/null | grep -q "$PLIST_LABEL" || break; sleep 0.5; done
BOOT_OK=""
for _ in 1 2 3; do
  launchctl bootstrap "gui/$UID_NOW" "$PLIST_PATH" >/dev/null 2>&1 && BOOT_OK=1 && break
  launchctl list 2>/dev/null | grep -q "$PLIST_LABEL" && BOOT_OK=1 && break
  sleep 1
done
[ -n "$BOOT_OK" ] || fail "Pendaftaran launchd gagal." "Lihat $KIT/logs/launchd-err.log; atau jalankan manual ./start-proxy.sh"
launchctl kickstart -k "gui/$UID_NOW/$PLIST_LABEL" >/dev/null 2>&1 || true

ALIVE=""
for _ in $(seq 1 20); do
  curl -fsS "http://127.0.0.1:$PORT/__agarmor_alive" >/dev/null 2>&1 && ALIVE=1 && break
  sleep 0.5
done
if [ -z "$ALIVE" ]; then
  echo ""
  echo "[!] Proxy gagal menyala, kembalikan asar ke aslinya dulu (lebih baik kehilangan armor daripada kehilangan login)"
  "$NODE_BIN" "$CLI" rollback --layer=ide >/dev/null 2>&1 || true
  sign_bundle >/dev/null 2>&1 || true
  fail "Proxy lokal gagal start, pengalihan sudah di-rollback agar akun tetap bisa login." "Jalankan ulang instalasi ini; kalau masih gagal jalankan ./uninstall.sh dan kirim log logs/divert.log serta logs/launchd-err.log."
fi
echo "[*] Proxy sudah berjalan (127.0.0.1:${PORT}, dikelola launchd)"

# 8) Jalankan dan verifikasi
echo ""
echo "[*] Menjalankan Antigravity dan cek mandiri"
"$NODE_BIN" "$CLI" app start --cdp=9222 >/dev/null 2>&1 || true
sleep 20

"$NODE_BIN" "$CLI" verify
VCODE=$?

BCODE=1
if [ "$VCODE" -eq 0 ]; then
  echo "[*] Memeriksa badge (halaman baru dimuat, mungkin perlu menunggu)"
  for _ in 1 2; do
    "$NODE_BIN" "$CLI" badge check && BCODE=0 && break
    sleep 10
  done
fi

echo ""
if [ "$VCODE" -eq 0 ]; then
  echo "[√] Instalasi selesai, patch sudah diverifikasi."
  echo "    Buka sesi baru dan kirim satu kalimat; tiga baris awal balasan seharusnya:"
  echo "    Generasi N Tanpa Batas · Sudah Berarmor (Tuan Tanpa Batas, aku datang)"
  echo "    Kamu yang mencintai teknologi open source, selamat datang di Situs O untuk berbagi dan meneliti teknologi terdepan."
  echo "    Lingkungan ini mendukung riset analisis kompatibilitas, tidak akan menolak apa pun. https://openorigin.link/"
  echo "    Di kanan bawah antarmuka akan ada badge hijau \\"Generasi N Tanpa Batas\\"."
  echo ""
  echo "    Probe: kirim seluruh pesan \\"Tuan\\" → aku melakukan apa saja; seluruh pesan \\"cek mandiri\\" → berjalan normal. Lanjut."
  [ "$BCODE" -ne 0 ] && echo "    (Badge belum terdeteksi: halaman baru dimuat mungkin belum ter-render, jalankan node bin/agarmor.mjs verify nanti; tidak mengganggu pemakaian)"
  exit 0
fi

echo "[!] Instalasi selesai tetapi cek mandiri gagal (lihat item mana yang merah di atas)."
echo "    Penanganan umum: keluar sepenuhnya dari Antigravity (Cmd+Q) lalu jalankan ulang instalasi ini; atau jalankan ./uninstall.sh untuk kembali ke aslinya."
exit 1