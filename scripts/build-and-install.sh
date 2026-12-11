#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

INIT_ANDROID=false
if [[ "${1:-}" == "--init-android" ]]; then
  INIT_ANDROID=true
fi

echo "Сборка веб-бандла VS25..."
npm run build

if $INIT_ANDROID || [[ ! -d android ]]; then
  echo "Подготовка Android-проекта и Kotlin-плагина..."
  node scripts/prepare-android.mjs

  AAR_URL="https://github.com/k2-fsa/sherpa-onnx/releases/download/v2.0.4/sherpa-onnx-static-link-onnxruntime-2.0.4.aar"
  AAR_PATH="android/app/libs/sherpa-onnx-static-link-onnxruntime-2.0.4.aar"
  if [[ ! -f "$AAR_PATH" ]]; then
    echo "Загрузка sherpa-onnx v2.0.4 static-link AAR..."
    curl -fL "$AAR_URL" -o "$AAR_PATH"
  fi

  for VOICE in "vits-piper-ru_RU-irina-medium" "vits-piper-ru_RU-ruslan-medium"; do
    TARGET_DIR="android/app/src/main/assets/tts/${VOICE}"
    if [[ ! -d "$TARGET_DIR" ]]; then
      TAR_NAME="${VOICE}-int8.tar.bz2"
      curl -fL "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/${TAR_NAME}" -o "/tmp/${TAR_NAME}"
      tar -xjf "/tmp/${TAR_NAME}" -C android/app/src/main/assets/tts/
      if [[ -d "${TARGET_DIR}-int8" ]]; then
        mv "${TARGET_DIR}-int8" "${TARGET_DIR}"
      fi
      rm -rf "${TARGET_DIR}/espeak-ng-data" "/tmp/${TAR_NAME}"
    fi
  done
else
  npx cap sync android
fi

cd android
if ! grep -q "android.aapt2FromMavenOverride" gradle.properties 2>/dev/null; then
  echo "android.aapt2FromMavenOverride=/data/data/com.termux/files/usr/bin/aapt2" >> gradle.properties
fi

echo "Сборка Debug APK..."
./gradlew assembleDebug --no-daemon

APK="app/build/outputs/apk/debug/app-debug.apk"
if [[ -f "$APK" ]]; then
  if command -v adb >/dev/null 2>&1 && adb get-state >/dev/null 2>&1; then
    adb install -r "$APK"
  elif command -v termux-open >/dev/null 2>&1; then
    termux-open "$APK"
  else
    echo "APK готов: $(pwd)/$APK"
  fi
fi
