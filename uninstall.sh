#!/usr/bin/env bash
# Generasi N Tanpa Batas - Antigravity · Copot macOS (padanan uninstall.ps1)
set -u

KIT="$(cd "$(dirname "$0")" && pwd)"
CLI="$KIT/bin/agarmor.mjs"
PLIST_LABEL="com.agarmor.divert"
PLIST_PATH="$HOME/Library/LaunchAgents/$PLIST_LABEL.plist"

NODE_BIN="$(command -v node || true)"
[ -n "$NODE_BIN" ] || { echo "[×] node tidak ditemukan, tidak bisa mencopot."; exit 1; }

BUNDLE=""
for c in "/Applications/Antigravity.app" "$HOME/Applications/Antigravity.app"; do
  [ -d "$c/Contents/Resources" ] && BUNDLE="$c" && break
done

echo "[*] Keluar dari Antigravity"
osascript -e 'tell application "Antigravity" to quit' >/dev/null 2>&1 || true
sleep 2
pkill -x Antigravity >/dev/null 2>&1 || true
pkill -x language_server >/dev/null 2>&1 || true
sleep 1

echo "[*] Mematikan proxy dan melepas autostart launchd"
UID_NOW="$(id -u)"
launchctl bootout "gui/$UID_NOW/$PLIST_LABEL" >/dev/null 2>&1 || true
rm -f "$PLIST_PATH"
"$NODE_BIN" "$CLI" divert stop >/dev/null 2>&1 || true

echo "[*] Mencairkan updater (mengembalikan app-update.yml)"
"$NODE_BIN" "$CLI" update unfreeze --apply || echo "    [!] Pencairan gagal (mungkin memang belum dibekukan), lanjut mencopot lapisan lain"

echo "[*] Mengembalikan lapisan demi lapisan"
"$NODE_BIN" "$CLI" uninstall --apply

if [ -n "$BUNDLE" ]; then
  echo "[*] Tanda tangan ulang ad-hoc ${BUNDLE} (byte kembali ≠ tanda tangan pulih, wajib tanda tangan ulang agar bisa start; language_server harus ditandatangani terpisah, --deep tidak menandatanganinya)"
  codesign --force --sign - "$BUNDLE/Contents/Resources/bin/language_server" || echo "    [!] Tanda tangan language_server gagal"
  codesign --force --deep --sign - "$BUNDLE" || echo "    [!] Tanda tangan ulang gagal, jalankan manual: codesign --force --deep --sign - \"$BUNDLE\""
fi

echo ""
echo "[√] Sudah kembali ke keadaan tanpa armor. Buka lagi Antigravity (versi bertanda tangan ad-hoc)."
echo "    Ingin kembali ke versi bertanda tangan resmi: hapus lalu pasang ulang paket resmi; state/ dan logs/ adalah backup/log tool ini, boleh dihapus sendiri."
