#!/usr/bin/env bash
# 一鍵導入 PR 品質閘門。
# 用法：install-quality-gate.sh --target <repo-dir> [--dry-run] [--force]
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET=""
DRY=0
FORCE=0

usage() {
  cat <<'EOF'
用法：install-quality-gate.sh --target <repo-dir> [--dry-run] [--force]
  --target <repo-dir>  要導入的 repo 目錄
  --dry-run            只列出將執行的動作，不寫入任何檔案
  --force              覆蓋內容不同的既有檔案（預設不覆蓋，改存成 <檔名>.new）
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --target) TARGET="${2:-}"; shift 2 ;;
    --target=*) TARGET="${1#*=}"; shift ;;
    --dry-run) DRY=1; shift ;;
    --force) FORCE=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "不認得的參數：$1"; usage; exit 2 ;;
  esac
done

if [ -z "$TARGET" ]; then echo "請用 --target 指定 repo 目錄"; usage; exit 2; fi
if [ ! -d "$TARGET" ]; then echo "目標目錄不存在：$TARGET"; exit 2; fi
TARGET="$(cd "$TARGET" && pwd)"

CONFLICT=0
[ "$DRY" = 1 ] && echo "（預覽模式，不會寫入任何檔案）"

install_file() {
  local src="$1" dest="$2"
  if [ -e "$dest" ]; then
    if cmp -s "$src" "$dest"; then echo "略過（內容相同）：$dest"; return; fi
    if [ "$FORCE" = 1 ]; then
      echo "覆蓋：$dest"
      [ "$DRY" = 1 ] || cp "$src" "$dest"
      return
    fi
    echo "保留自訂檔案，不覆蓋：$dest（新版另存為 $dest.new）"
    CONFLICT=1
    [ "$DRY" = 1 ] || cp "$src" "$dest.new"
    return
  fi
  echo "新增：$dest"
  if [ "$DRY" = 0 ]; then mkdir -p "$(dirname "$dest")"; cp "$src" "$dest"; fi
}

install_file "$SRC/workflows/pr-quality-gate.yml" "$TARGET/.github/workflows/pr-quality-gate.yml"
while IFS= read -r f; do
  rel="${f#"$SRC/scripts/"}"
  install_file "$f" "$TARGET/tools/pr-quality-gate/scripts/$rel"
done < <(find "$SRC/scripts" -type f | sort)
install_file "$SRC/config/pr-quality-gate.default.json" "$TARGET/.pr-quality-gate.json"
if [ "$SRC" != "$TARGET/tools/pr-quality-gate" ]; then
  install_file "$SRC/README.md" "$TARGET/tools/pr-quality-gate/README.md"
fi
[ "$DRY" = 0 ] && [ -f "$TARGET/tools/pr-quality-gate/scripts/"*.mjs ] && chmod +x "$TARGET/tools/pr-quality-gate/scripts/"*.mjs 2>/dev/null || true

if [ "$CONFLICT" = 1 ]; then
  echo "完成，但有自訂檔案未被覆蓋，請比對 .new 檔後自行決定。"
  exit 3
fi
echo "完成：品質閘門已導入 $TARGET"
