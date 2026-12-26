# Apps Script 六站一鍵備份與 clasp 同步工具

這個工具放在 `tools/gas-clasp-sync/`，用來備份與同步 6 個 Google Apps Script 後端：

- ai-quota-dashboard-site（AI額度即時儀表板）
- fulltime-weekly-report（全時間工作重點回報）
- line-outreach（LINE 開展隊紀錄與彙整建立平台）
- line-prayer-wall（我的代禱卡．小區代禱牆）
- line-love-letter（LINE 流通神聖的愛圖卡建立平台）
- line-signup（LINE 介面活動登記建立平台）

工具不會替你登入 Google。`clasp login` 這一步必須由 Isaiah 本人完成。

## 給 Isaiah 的 3 步驟

### 1. 一次性：安裝 clasp、登入、啟用 API

```bash
npm i -g @google/clasp
clasp login
```

`clasp login` 會打開瀏覽器，請用擁有這些 Apps Script 的 Google 帳號登入並同意授權。

再到 <https://script.google.com/home/usersettings> 把「Google Apps Script API」打開。沒有打開的話，clasp 無法讀寫專案。

### 2. 填入 6 站的 scriptId

```bash
cd tools/gas-clasp-sync
cp local-script-ids.example.json local-script-ids.json
```

打開 `local-script-ids.json`，把每一站的 `scriptId` 填進去。`scriptId` 在 Apps Script 編輯器左側「專案設定」（齒輪）裏。

注意：`scriptId` 和前端 `/exec` 網址裏的部署 ID 不是同一個。`deploymentId` 可以不填；填了以後，`deploy` 會更新原本那個部署，網頁應用程式網址不變。`deploymentId` 可在編輯器「部署 → 管理部署作業」看到。

`local-script-ids.json`、`.clasp.json`、`.clasprc.json` 和 `backups/` 都已列入 `.gitignore`，不會被提交。請不要把這些檔案加進 git。

也可以不寫檔案，改用環境變數，例如 `GAS_SCRIPT_ID_LINE_SIGNUP`。

### 3. 先 dry-run，再一鍵備份或同步

6 個站點的 repo 要和這個 repo 放在同一個上層目錄。若不在一起，加上 `--sites-root <上層目錄>`。

```bash
# 只看會做甚麼，不連線、不寫入備份
tools/gas-clasp-sync/scripts/gas-clasp-sync.sh status --dry-run
tools/gas-clasp-sync/scripts/gas-clasp-sync.sh push --dry-run --site all

# 一鍵備份 6 站
tools/gas-clasp-sync/scripts/gas-clasp-sync.sh backup --site all

# 查看版本與備份狀態
tools/gas-clasp-sync/scripts/gas-clasp-sync.sh status

# 先備份，再推送某一站
tools/gas-clasp-sync/scripts/gas-clasp-sync.sh push --site line-signup

# 先備份、推送，再部署新版本（會先詢問；非互動環境要加 --yes）
tools/gas-clasp-sync/scripts/gas-clasp-sync.sh deploy --site line-signup

# 查看備份，準備手動回復
tools/gas-clasp-sync/scripts/gas-clasp-sync.sh rollback-info --site all
```

`--site` 可以是站點名稱或 `all`（預設 `all`）。

## 指令說明

| 指令 | 做甚麼 |
| --- | --- |
| `backup` | 備份本機 `Code.gs`。已登入且已設定 scriptId 時，另外用 `clasp pull` 備份遠端程式，並保存 `clasp deployments` 與 `clasp versions` 清單。 |
| `status` | 列出前端版本、Code.gs 是否存在、scriptId 是否已設定、最新備份，以及本機 Code.gs 和最近備份是否一致。 |
| `push` | 同步前強制先備份，再推送本機 `Code.gs`。推送只更新 Apps Script 的 HEAD。 |
| `deploy` | 同步前強制先備份，推送後再部署。有 deploymentId 時更新既有部署，網址不變；沒有時會建立新部署，網址可能改變。 |
| `rollback-info` | 列出備份時間、是否含遠端副本、部署清單，並說明手動回復方式。不會自動回復。 |

`--dry-run` 只列出步驟，不呼叫 clasp，也不寫入備份目錄。

還沒登入時，`backup` 仍會保存本機 `Code.gs`，並提示你執行 `clasp login`。`push` 和 `deploy` 在未登入時會停止。

## 推送之後

- `push` 只更新編輯器裏的程式。網頁應用程式要 `deploy` 新版本，或在「部署 → 管理部署作業」建立新版本，才會生效。
- 本工具不會自動執行 `setup()`。推送前提醒需要手動執行 `setup()` 的站點：
  - 需要：`fulltime-weekly-report`、`line-outreach`、`line-prayer-wall`、`line-signup`
  - 視情況：`ai-quota-dashboard-site`（第一次部署前）、`line-love-letter`（第一次或更新欄位後）

## 六站盤點

| 站點 | Code.gs | 前端版本位置 | API 網址位置 | setup() |
| --- | --- | --- | --- | --- |
| ai-quota-dashboard-site | `backend/Code.gs` | 沒有語意化版本，只有 `app/sw.js` 的 `const CACHE = 'aq-v11'` | `app/index.html` 的 `api:` | 視情況 |
| fulltime-weekly-report | `Code.gs` | `VERSION` 第一行 `v1.23.5`，另見 `sw.js` 與頁尾 | `build/app.js`、`index.html` 的 `GAS_URL` | 每次更新後需要 |
| line-outreach | `Code.gs` | `VERSION` 第一行 `v1.46.3`，另見 `sw.js` | `build/js/01-core.js` 的 `GAS_URL` | 每次更新後需要 |
| line-prayer-wall | `Code.gs` | `index.html` 的 `APP_VERSION = '1.21.3'` | `index.html` 的 `GAS_URL` | 更新程式後需要 |
| line-love-letter | `Code.gs` | `index.html` 的 `APP_VERSION = '1.31.2'` | `index.html` 的 `GAS_URL` | 視情況 |
| line-signup | `Code.gs` | `index.html` 的 `APP_VERSION = '1.70.3'` | `index.html` 的 `GAS_URL` | 更新程式後需要 |

6 站都只有一個 `Code.gs`，沒有 `appsscript.json` 入庫，`Code.gs` 裏也沒有版本常數。因此「後端版本」顯示「—」，是否待同步改用 `Code.gs` 的 sha256 和最近一次備份比對。

版本號是盤點當時（2026-12-27）的值，之後改版會變。

## 備份位置與回復

備份放在 `tools/gas-clasp-sync/backups/<站點>/<年月日-時分秒>/`（台北時間）：

- `local/Code.gs`：備份當下本機 repo 的程式
- `remote/Code.gs`：當時 Apps Script 上的程式（有取得遠端時才有）
- `Code.gs`：有遠端副本時是遠端版本，否則是本機版本
- `deployments.txt`、`versions.txt`：部署與版本清單
- `meta.txt`：時間、commit、sha256、是否取得遠端

手動回復：

1. 用 `rollback-info` 選一個備份。
2. 把該備份的 `Code.gs` 貼回 Apps Script 編輯器，或複製到 `.work/<站點>/Code.gs` 後在該目錄執行 `clasp push -f`。
3. 再到「部署 → 管理部署作業」建立新版本。

## 安全

- 不要提交 `local-script-ids.json`、`.clasp.json`、`.clasprc.json`、備份目錄。
- 畫面只顯示 scriptId「已設定」或「未設定」，不會印出內容。
- `.clasp.json` 只寫在工具自己的 `.work/<站點>/`，不會寫進各站 repo。

## 測試

```bash
node --test tools/gas-clasp-sync/tests/gas-clasp-sync.test.mjs
```

測試使用假的 clasp，不會連線 Google。`tests/fixtures/` 只放版本行樣本，不含任何 ID。
