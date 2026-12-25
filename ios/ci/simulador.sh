#!/bin/bash
# Uso: simulador.sh App.app carpeta-de-capturas. Instala la app en un iPhone Pro Max simulado y espera a smoke.js.
set -euo pipefail
APP="$1"; OUT="$2"; ID=com.solvipath.app
mkdir -p "$OUT"
LOG="$OUT/registro.txt"; : > "$LOG"
UDID=$(xcrun simctl list devices available | grep -E 'iPhone [0-9]+ Pro Max' | tail -1 | grep -oE '[0-9A-F-]{36}')
xcrun simctl list devices available | grep "$UDID"
xcrun simctl boot "$UDID"
xcrun simctl bootstatus "$UDID" -b
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged --batteryLevel 100 --cellularBars 4 --wifiBars 3
xcrun simctl install "$UDID" "$APP"
xcrun simctl launch --console-pty "$UDID" "$ID" > "$LOG" 2>&1 &
seen=" "
CACHE="$(xcrun simctl get_app_container "$UDID" "$ID" data)/Library/Caches"
for _ in $(seq 1 1800); do
  for tab in $(grep -oE 'SHOT [a-z-]+' "$LOG" | awk '{print $2}'); do
    case "$seen" in *" $tab "*) ;; *) seen="$seen$tab "; sleep 1; xcrun simctl io "$UDID" screenshot "$OUT/$tab.png"; mkdir -p "$CACHE"; printf %s "$tab" > "$CACHE/captura.txt" ;; esac
  done
  grep -q 'SMOKE fin' "$LOG" && break
  sleep 1
done
xcrun simctl io "$UDID" screenshot "$OUT/final.png"
grep -E 'SMOKE|SHOT|rror' "$LOG" || true
grep -q 'SMOKE fin' "$LOG" || { echo "::error::La app no terminó la prueba"; tail -50 "$LOG"; exit 1; }
! grep -qE 'SMOKE .*ERROR' "$LOG"
