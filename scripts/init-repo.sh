#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

REPO_NAME="${1:-VS25}"

if [[ ! -d .git ]]; then
  git init -b main
fi

if ! git config user.name >/dev/null 2>&1; then
  git config user.name "VS25 Builder"
fi
if ! git config user.email >/dev/null 2>&1; then
  git config user.email "builder@vs25.local"
fi

if ! grep -q "android/" .gitignore 2>/dev/null; then
  cat << 'EOF' >> .gitignore
android/
dist/
node_modules/
*.apk
EOF
fi

git add -A
if ! git diff --cached --quiet; then
  git commit -m "feat(vs25): modular declarative lesson engine, Sherpa-ONNX bridge, and ADB toolkit"
fi

if command -v gh >/dev/null 2>&1; then
  if ! git remote get-url origin >/dev/null 2>&1; then
    gh repo create "$REPO_NAME" --public --source=. --remote=origin --push
  else
    git push -u origin main
  fi
else
  echo "Установите GitHub CLI: pkg install gh && gh auth login"
fi
