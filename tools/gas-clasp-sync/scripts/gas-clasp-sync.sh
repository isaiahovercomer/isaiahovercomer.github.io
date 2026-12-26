#!/usr/bin/env bash
# 6 個 Google Apps Script 後端的一鍵備份與 clasp 同步工具。
# 用法見 --help。授權（clasp login）必須由 Isaiah 本人完成，本工具不會登入。
set -uo pipefail

TOOL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_DIR="$(cd "$TOOL_DIR/../.." && pwd)"
MANIFEST="$TOOL_DIR/gas-manifest.json"
PARITY="$TOOL_DIR/scripts/check-version-parity.mjs"
CLASP_BIN="${CLASP_BIN:-clasp}"
export TZ=Asia/Taipei

CMD=""
SITE="all"
DRY=0
YES=0
SITES_ROOT="${GAS_SITES_ROOT:-$(dirname "$REPO_DIR")}"
BACKUP_DIR="$TOOL_DIR/backups"
DEPLOY_ID_ARG=""

usage() {
  cat <<'EOF'
用法：gas-clasp-sync.sh <指令> [選項]

指令：
  backup         備份各站本機 Code.gs；已登入且已設定 scriptId 時，一併備份遠端程式與部署清單
  status         顯示版本對照、備份狀態、clasp 安裝／登入狀態與 scriptId 是否設定
  push           先備份，再把本機 Code.gs 推送到 Apps Script（只更新 HEAD，不會改變已部署的網頁應用程式）
  deploy         先備份、推送，再部署新版本（有 deploymentId 時更新既有部署，網址不變）
  rollback-info  列出各站備份與部署清單，說明如何手動回復（不會自動回復）

選項：
  --site <name|all>        指定站點，預設 all
  --dry-run                只列出將執行的步驟，不連線、不寫入備份
  --sites-root <dir>       6 個站點 repo 的上層目錄（或環境變數 GAS_SITES_ROOT）
  --backup-dir <dir>       備份目錄，預設 tools/gas-clasp-sync/backups
  --deployment-id <id>     deploy 時更新指定的既有部署
  --yes                    deploy 時不詢問確認
  -h, --help               顯示本說明
EOF
}

die() { echo "錯誤：$*" >&2; exit 2; }

[ $# -ge 1 ] || { usage; exit 2; }
case "$1" in
  -h|--help) usage; exit 0 ;;
  backup|status|push|deploy|rollback-info) CMD="$1"; shift ;;
  *) echo "錯誤：未知指令 $1" >&2; usage >&2; exit 2 ;;
esac

while [ $# -gt 0 ]; do
  case "$1" in
    --site) [ $# -ge 2 ] || die "--site 需要值"; SITE="$2"; shift 2 ;;
    --dry-run) DRY=1; shift ;;
    --sites-root) [ $# -ge 2 ] || die "--sites-root 需要值"; SITES_ROOT="$2"; shift 2 ;;
    --backup-dir) [ $# -ge 2 ] || die "--backup-dir 需要值"; BACKUP_DIR="$2"; shift 2 ;;
    --deployment-id) [ $# -ge 2 ] || die "--deployment-id 需要值"; DEPLOY_ID_ARG="$2"; shift 2 ;;
    --yes) YES=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "未知參數 $1" ;;
  esac
done

command -v node >/dev/null 2>&1 || die "找不到 node"
[ -f "$MANIFEST" ] || die "找不到 $MANIFEST"
SITES_ROOT="$(cd "$SITES_ROOT" 2>/dev/null && pwd || echo "$SITES_ROOT")"

ALL_SITES="$(node -e 'const m=require(process.argv[1]);console.log(m.sites.map(s=>s.name).join("\n"))' "$MANIFEST")" || die "無法讀取設定表"
if [ "$SITE" = "all" ]; then
  SITES="$ALL_SITES"
elif printf '%s\n' "$ALL_SITES" | grep -qx -- "$SITE"; then
  SITES="$SITE"
else
  die "未知站點 $SITE"
fi

site_field() {
  node -e '
    const fs=require("fs");
    const [manifest, idsPath, name, field] = process.argv.slice(1);
    const m = JSON.parse(fs.readFileSync(manifest, "utf8"));
    const s = m.sites.find(x => x.name === name);
    let local = {};
    if (fs.existsSync(idsPath)) { try { local = JSON.parse(fs.readFileSync(idsPath, "utf8")); } catch {} }
    const e = local[name];
    let sid = typeof e === "string" ? e : (e && e.scriptId) || s.scriptId || "";
    let did = (e && typeof e === "object" && e.deploymentId) || s.deploymentId || "";
    const key = name.toUpperCase().replace(/[^A-Z0-9]/g, "_");
    if (!sid && process.env["GAS_SCRIPT_ID_" + key]) sid = process.env["GAS_SCRIPT_ID_" + key];
    if (!did && process.env["GAS_DEPLOYMENT_ID_" + key]) did = process.env["GAS_DEPLOYMENT_ID_" + key];
    const clean = v => (typeof v === "string" && v.trim() && !v.includes("<")) ? v.trim() : "";
    const map = { repo: s.repo, codeGs: s.codeGs, requiresSetup: String(s.requiresSetup), setupNote: s.setupNote || "",
      extra: (s.extraBackendFiles || []).join("\n"), scriptId: clean(sid), deploymentId: clean(did) };
    process.stdout.write(map[field] ?? "");
  ' "$MANIFEST" "$TOOL_DIR/local-script-ids.json" "$1" "$2"
}

sha() { sha256sum "$1" | cut -d" " -f1; }

CLASP_STATE=""
check_clasp() {
  if ! command -v "$CLASP_BIN" >/dev/null 2>&1 && [ ! -x "$CLASP_BIN" ]; then
    CLASP_STATE="missing"
    echo "clasp：未安裝。請先執行 npm i -g @google/clasp"
    return
  fi
  local out
  out="$("$CLASP_BIN" show-authorized-user </dev/null 2>&1 || true)"
  if printf '%s' "$out" | grep -qiE "logged in as|已登入"; then
    CLASP_STATE="logged-in"
    echo "clasp：已安裝，已登入"
  else
    CLASP_STATE="logged-out"
    echo "clasp：已安裝，尚未登入。"
    echo "  請 Isaiah 本人執行：clasp login"
    echo "  並到 https://script.google.com/home/usersettings 啟用「Google Apps Script API」。"
  fi
}

prepare_work() {
  local site="$1" sid="$2" repo code work f
  repo="$(site_field "$site" repo)"; code="$(site_field "$site" codeGs)"
  work="$TOOL_DIR/.work/$site"
  rm -rf "$work"
  mkdir -p "$work"
  printf '{\n  "scriptId": "%s",\n  "rootDir": "."\n}\n' "$sid" > "$work/.clasp.json"
  printf '**/**\n!Code.gs\n!appsscript.json\n!*.gs\n!*.html\n' > "$work/.claspignore"
  if [ -f "$SITES_ROOT/$repo/$code" ]; then cp "$SITES_ROOT/$repo/$code" "$work/Code.gs"; fi
  while IFS= read -r f; do
    [ -n "$f" ] && [ -f "$SITES_ROOT/$repo/$f" ] && cp "$SITES_ROOT/$repo/$f" "$work/$(basename "$f")"
  done <<< "$(site_field "$site" extra)"
  printf '%s' "$work"
}

backup_site() {
  local site="$1" dry="$2" repo code sid stamp dest commit remote_note work
  repo="$(site_field "$site" repo)"; code="$(site_field "$site" codeGs)"; sid="$(site_field "$site" scriptId)"
  echo "── $site"
  if [ ! -f "$SITES_ROOT/$repo/$code" ]; then
    echo "  找不到本機 $repo/$code，略過"
    return 1
  fi
  if [ "$dry" = 1 ]; then
    echo "  [dry-run] 將備份本機 $repo/$code（sha256 $(sha "$SITES_ROOT/$repo/$code" | cut -c1-12)…）到 $BACKUP_DIR/$site/<時間戳>/"
    if [ -n "$sid" ]; then echo "  [dry-run] scriptId 已設定；實際執行時若已登入，會另外備份遠端程式與部署清單"; else echo "  [dry-run] scriptId 未設定，實際執行時只備份本機 Code.gs"; fi
    return 0
  fi
  stamp="$(date +%Y%m%d-%H%M%S)"
  dest="$BACKUP_DIR/$site/$stamp"
  [ -e "$dest" ] && dest="$dest-$$"
  mkdir -p "$dest/local"
  cp "$SITES_ROOT/$repo/$code" "$dest/local/Code.gs"
  cp "$SITES_ROOT/$repo/$code" "$dest/Code.gs"
  commit="$(git -C "$SITES_ROOT/$repo" rev-parse --short HEAD 2>/dev/null || echo "未知")"
  remote_note="未取得遠端"
  if [ -z "$sid" ]; then
    remote_note="scriptId 未設定，只備份本機 Code.gs"
  elif [ "$CLASP_STATE" != "logged-in" ]; then
    remote_note="clasp 未登入或未安裝，只備份本機 Code.gs"
  else
    work="$(prepare_work "$site" "$sid")"
    mkdir -p "$work/pull"
    printf '{\n  "scriptId": "%s",\n  "rootDir": "."\n}\n' "$sid" > "$work/pull/.clasp.json"
    if (cd "$work/pull" && "$CLASP_BIN" pull </dev/null >pull.log 2>&1); then
      mkdir -p "$dest/remote"
      find "$work/pull" -maxdepth 1 -type f ! -name '.clasp.json' ! -name 'pull.log' -exec cp {} "$dest/remote/" \;
      remote_note="已備份遠端程式"
    else
      remote_note="遠端 pull 失敗，只備份本機 Code.gs"
    fi
    (cd "$work" && "$CLASP_BIN" deployments </dev/null >"$dest/deployments.txt" 2>&1) || echo "無法取得部署清單" >> "$dest/deployments.txt"
    (cd "$work" && "$CLASP_BIN" versions </dev/null >"$dest/versions.txt" 2>&1) || echo "無法取得版本清單" >> "$dest/versions.txt"
  fi
  {
    echo "時間（台北）：$(date '+%Y-%m-%d %H:%M:%S')"
    echo "站點：$site"
    echo "本機 commit：$commit"
    echo "本機 Code.gs sha256：$(sha "$dest/local/Code.gs")"
    [ -f "$dest/remote/Code.gs" ] && echo "遠端 Code.gs sha256：$(sha "$dest/remote/Code.gs")"
    echo "遠端：$remote_note"
  } > "$dest/meta.txt"
  [ -f "$dest/remote/Code.gs" ] && cp "$dest/remote/Code.gs" "$dest/Code.gs"
  echo "  已備份到 $dest（$remote_note）"
  return 0
}

setup_reminders() {
  local s req
  echo "提醒：本工具不會自動執行 setup()。以下站點推送並部署後，請到 Apps Script 編輯器手動執行 setup()："
  for s in $SITES; do
    req="$(site_field "$s" requiresSetup)"
    case "$req" in
      true) echo "  - $s：需要。$(site_field "$s" setupNote)" ;;
      conditional) echo "  - $s：視情況。$(site_field "$s" setupNote)" ;;
    esac
  done
}

require_online() {
  check_clasp
  if [ "$CLASP_STATE" != "logged-in" ]; then
    echo "尚未登入 clasp，停止。請 Isaiah 本人完成 clasp login 後再執行。" >&2
    exit 3
  fi
}

push_site() {
  local site="$1" repo code sid work
  repo="$(site_field "$site" repo)"; code="$(site_field "$site" codeGs)"; sid="$(site_field "$site" scriptId)"
  if [ -z "$sid" ]; then echo "── $site：scriptId 未設定，略過推送"; return 1; fi
  if [ ! -f "$SITES_ROOT/$repo/$code" ]; then echo "── $site：找不到本機 Code.gs，略過"; return 1; fi
  work="$(prepare_work "$site" "$sid")"
  if (cd "$work" && "$CLASP_BIN" push -f </dev/null); then echo "── $site：已推送"; return 0; fi
  echo "── $site：推送失敗"; return 1
}

deploy_site() {
  local site="$1" sid did work desc
  sid="$(site_field "$site" scriptId)"; did="${DEPLOY_ID_ARG:-$(site_field "$site" deploymentId)}"
  [ -n "$sid" ] || { echo "── $site：scriptId 未設定，略過部署"; return 1; }
  work="$TOOL_DIR/.work/$site"
  desc="gas-clasp-sync $(date '+%Y-%m-%d %H:%M')"
  if [ -n "$did" ]; then
    (cd "$work" && "$CLASP_BIN" deploy -i "$did" -d "$desc" </dev/null) && { echo "── $site：已更新既有部署"; return 0; }
  else
    echo "── $site：未設定 deploymentId，將建立新部署，網頁應用程式網址可能改變"
    (cd "$work" && "$CLASP_BIN" deploy -d "$desc" </dev/null) && { echo "── $site：已建立部署"; return 0; }
  fi
  echo "── $site：部署失敗"; return 1
}

rollback_info() {
  local s d b remote h
  for s in $SITES; do
    echo "── $s"
    if [ ! -d "$BACKUP_DIR/$s" ] || [ -z "$(ls -A "$BACKUP_DIR/$s" 2>/dev/null)" ]; then echo "  尚無備份"; continue; fi
    for d in $(ls -1 "$BACKUP_DIR/$s" 2>/dev/null | sort); do
      b="$BACKUP_DIR/$s/$d"; remote="無遠端副本"; h=""
      [ -d "$b" ] || continue
      [ -d "$b/remote" ] && remote="含遠端副本"
      [ -f "$b/Code.gs" ] && h="$(sha "$b/Code.gs" | cut -c1-12)"
      echo "  $d  $remote  sha256 $h…"
      if [ -f "$b/deployments.txt" ]; then sed 's/^/    部署：/' "$b/deployments.txt" | head -8; fi
    done
  done
  cat <<'EOF'

手動回復方式：
  1. 從上面選一個備份時間，打開該備份夾的 Code.gs（有 remote/ 時以 remote/Code.gs 為當時線上版本）。
  2. 可直接把內容貼回 Apps Script 編輯器，或複製到 tools/gas-clasp-sync/.work/<站點>/Code.gs 後在該目錄執行 clasp push -f。
  3. 再到「部署 → 管理部署作業」建立新版本，網頁應用程式才會改用回復後的程式。
  4. 若要取回 Apps Script 的某個舊版本，可在工作目錄執行 clasp pull --versionNumber <版本號>。
EOF
}

echo "Apps Script 備份與同步：$CMD$([ "$DRY" = 1 ] && echo '（dry-run）')  站點：$SITE"
rc=0

case "$CMD" in
  status)
    node "$PARITY" --sites-root "$SITES_ROOT" --site "$SITE" --backup-dir "$BACKUP_DIR" || rc=$?
    if [ "$DRY" = 1 ]; then
      echo "clasp：dry-run 不呼叫 clasp，略過登入檢查"
    else
      check_clasp
    fi
    ;;
  backup)
    if [ "$DRY" = 1 ]; then echo "clasp：dry-run 不呼叫 clasp"; else check_clasp; fi
    for s in $SITES; do backup_site "$s" "$DRY" || rc=1; done
    ;;
  push|deploy)
    setup_reminders
    if [ "$DRY" = 1 ]; then
      echo "clasp：dry-run 不呼叫 clasp"
      for s in $SITES; do
        backup_site "$s" 1 || rc=1
        sid="$(site_field "$s" scriptId)"
        if [ -z "$sid" ]; then echo "  [dry-run] scriptId 未設定，實際執行時會略過 $s"; continue; fi
        echo "  [dry-run] 將在 .work/$s/ 執行 clasp push -f"
        if [ "$CMD" = deploy ]; then
          did="${DEPLOY_ID_ARG:-$(site_field "$s" deploymentId)}"
          if [ -n "$did" ]; then echo "  [dry-run] 將更新既有部署（deploymentId 已設定）"; else echo "  [dry-run] 未設定 deploymentId，將建立新部署，網址可能改變"; fi
        fi
      done
      exit $rc
    fi
    require_online
    if [ "$CMD" = deploy ] && [ "$YES" != 1 ]; then
      if [ -t 0 ]; then
        read -r -p "即將推送並部署，確定嗎？(y/N) " ans
        case "$ans" in y|Y|yes|YES) ;; *) echo "已取消"; exit 1 ;; esac
      else
        echo "非互動環境，請加上 --yes 才會部署。" >&2; exit 1
      fi
    fi
    for s in $SITES; do
      backup_site "$s" 0 || { rc=1; echo "── $s：備份失敗，不推送"; continue; }
      push_site "$s" || { rc=1; continue; }
      if [ "$CMD" = deploy ]; then deploy_site "$s" || rc=1; fi
    done
    setup_reminders
    ;;
  rollback-info)
    rollback_info
    ;;
esac
exit $rc
