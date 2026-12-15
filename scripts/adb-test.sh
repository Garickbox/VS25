#!/usr/bin/env bash
set -euo pipefail
PKG="ru.vs25.school"
MODE="${1:-local}"
APK="android/app/build/outputs/apk/debug/app-debug.apk"

echo "=== VS25 ADB + HTTP API debug ==="

if [[ "$MODE" == "--from-github" ]]; then
  command -v gh >/dev/null 2>&1 || { echo "ERROR: нужен gh (pkg install gh && gh auth login)"; exit 1; }
  gh release download latest -p "VS25-arm64-signed.apk" -D /tmp --clobber
  APK="/tmp/VS25-arm64-signed.apk"
fi

command -v adb >/dev/null 2>&1 || { echo "ERROR: adb (pkg install android-tools)"; exit 1; }
[[ "$(adb get-state 2>/dev/null || true)" == "device" ]] || { echo "adb: устройство не подключено (adb pair / connect)"; exit 1; }

if [[ -f "$APK" && "$MODE" != "--logs-only" ]]; then
  echo "[1/5] Установка $APK..."
  adb install -r "$APK" || echo "(если подпись другая — удали приложение и повтори)"
fi

echo "[2/5] Запуск и логи..."
adb logcat -c
adb shell am force-stop "$PKG" || true
adb shell am start -n "$PKG/.MainActivity" >/dev/null
sleep 3

echo "[3/5] Проверка HTTP API (localhost:17342)..."
adb forward tcp:17342 tcp:17342 >/dev/null 2>&1 || true
curl -s --max-time 3 http://localhost:17342/api/health || echo "API: не отвечает (плагин стартует при загрузке, проверь logcat)"
echo
curl -s --max-time 3 "http://localhost:17342/api/logs?n=10" || echo "(logs недоступны)"
echo

echo "[4/5] Native file log (через run-as):"
adb shell "run-as $PKG cat files/vs25_debug.log" 2>/dev/null | tail -n 30 || echo "(release: см. logcat)"

echo "[5/5] Живой logcat (VS25 + Capacitor + chromium + AndroidRuntime). Ctrl+C для выхода..."
adb logcat -v time VS25:V Capacitor:V chromium:W AndroidRuntime:E *:S
