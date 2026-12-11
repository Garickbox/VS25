#!/usr/bin/env bash
set -euo pipefail

PKG="ru.vs25.school"
MODE="${1:-local}"
APK="android/app/build/outputs/apk/debug/app-debug.apk"

echo "=== VS25 ADB Diagnostic Suite ==="

if [[ "$MODE" == "--from-github" ]]; then
  echo "[0/6] Скачивание подписанного APK из последнего GitHub Release..."
  if ! command -v gh >/dev/null 2>&1; then
    echo "ERROR: нужен GitHub CLI (pkg install gh && gh auth login)"
    exit 1
  fi
  rm -f /tmp/VS25-arm64-signed.apk
  gh release download latest -p "VS25-arm64-signed.apk" -D /tmp
  APK="/tmp/VS25-arm64-signed.apk"
fi

if ! command -v adb >/dev/null 2>&1; then
  echo "ERROR: adb не найден. Выполните: pkg install android-tools"
  exit 1
fi

STATE="$(adb get-state 2>/dev/null || true)"
if [[ "$STATE" != "device" ]]; then
  echo "Устройство не подключено. Включите Отладку по Wi-Fi:"
  echo "  adb pair localhost:<PORT_PAIR>"
  echo "  adb connect localhost:<PORT_CONNECT>"
  adb devices -l
  exit 1
fi

echo "[1/6] Устройство:"
adb devices -l | sed -n '2p'

if [[ -f "$APK" && "$MODE" != "--logs-only" ]]; then
  echo "[2/6] Установка $APK..."
  adb install -r "$APK"
else
  echo "[2/6] Пропуск установки APK"
fi

echo "[3/6] Перезапуск $PKG и сброс старого logcat..."
adb logcat -c
adb shell am force-stop "$PKG" || true
adb shell am start -n "$PKG/.MainActivity"
sleep 3

echo "[4/6] Снимок памяти процесса:"
adb shell dumpsys meminfo "$PKG" | head -n 20 || true

echo "[5/6] Краши и локальный файл логов vs25_debug.log:"
adb logcat -d -b crash | tail -n 30 || true
adb shell "run-as $PKG cat files/vs25_debug.log" 2>/dev/null | tail -n 40 || echo "(Для release-сборки используйте logcat ниже)"

echo "[6/6] Живой лог (VS25 + Capacitor + Chromium + AndroidRuntime). Ctrl+C для выхода..."
adb logcat -v time VS25:V Capacitor:V chromium:W AndroidRuntime:E *:S
