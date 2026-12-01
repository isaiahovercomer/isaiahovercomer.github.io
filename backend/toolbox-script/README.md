# 台中全時間服事百寶箱後端（Google Apps Script）

前端：`toolbox/`（https://isaiahovercomer.github.io/toolbox/）。這裡是後端原始碼，**不含任何密碼、金鑰或 Sheet ID**。
此資料夾不必部署到 GitHub Pages，只是方便交接；實際用 clasp 推送時，建議複製到 repo 外的 `/workspace/toolbox-script/`。

## 目前進度（2026-12-01）

`toolbox/config.js` 已設定公開的 Apps Script `/exec` 網址，前端會顯示投稿表單。對該網址的唯讀清單請求已取得 HTTP 200；這不足以確認試算表授權、管理登入或投稿寫入均可正常使用。

本次修正尚未部署 Apps Script，需由 Isaiah 更新既有部署並確認授權及管理密碼；GitHub 分支提交不會自動更新後端。新前端需要新版後端的 `submission_status` 端點，請先更新後端再發布前端。

| 檔案 | 用途 |
| --- | --- |
| `Code.gs` | 投稿、已核准清單（JSON／JSONP）、審核 API、`setup()` |
| `Admin.html` | 審核頁（`/exec?page=admin`） |
| `appsscript.json` | 時區 Asia/Taipei；權限只有 spreadsheets、userinfo.email；以擁有者身分執行、任何人可存取 |

## 資料（Google Sheet，工作表 `links`）

`id, created_at, name, url, description, status(pending/approved/rejected), reviewed_at, reviewer, client_hash`

`client_hash` 是瀏覽器隨機 ID 的雜湊，只用來限制送出次數，不會出現在前端或審核頁。

## 安全設計

- 公開端提供投稿（一律 `pending`）、依隨機投稿識別碼確認結果，以及讀取 `approved` 清單。沒有 `?approve=id` 這類網址。
- 投稿識別碼在同一頁面保留供重試，後端在試算表鎖內檢查識別碼後才寫入；結果不明時請保留頁面與內容重試。重新整理頁面或刪除投稿後不再保證重試去重。
- 審核頁所有動作（列出、核准、退回、刪除）都要 session token，沒有 token 一律失敗。token 只存在 CacheService（2 小時），以雜湊當鍵。
- 取得 token 的方式：
  1. 以 `ADMIN_EMAIL` 名單內的 Google 帳號開啟審核頁（擁有者本人開啟時通常可直接辨識）；或
  2. 輸入管理密碼，後端只和 Script Properties 的 `ADMIN_PASSWORD` 比對，不記錄、不回傳。每個審核頁瀏覽器識別碼連續錯 8 次鎖 15 分鐘，不會鎖住其他瀏覽器；識別碼可被重置，不能防止蓄意繞過，應使用高強度管理密碼。Google 帳號身分可辨識時仍可登入。
- 後端再次驗證：名稱 1–80 字、網址只收 http/https 且 ≤ 500 字、說明 ≤ 300 字；含 `<script`、`javascript:` 等內容拒收；開頭是 `= + - @` 的值會加前綴，避免變成試算表公式。
- 防濫用：蜜罐欄位 `website` 有值 → 回成功但不寫入；同一瀏覽器每小時 5 次、全站每小時 60 次（Apps Script 拿不到訪客 IP，只能這樣做）。
- `setup()` 只有專案擁有者在編輯器裡執行才會動作。

## 部署步驟（Isaiah 需要親自做的部分）

以下需要在電腦瀏覽器登入 isaiah.overcomer@gmail.com。

1. **建立專案並推送程式**（已完成；下列指令僅供備查，不必再跑 `clasp create`）
   ```bash
   mkdir -p /workspace/toolbox-script
   cp backend/toolbox-script/Code.gs backend/toolbox-script/Admin.html backend/toolbox-script/appsscript.json /workspace/toolbox-script/
   cd /workspace/toolbox-script
   clasp create --type standalone --title "台中全時間服事百寶箱後端"
   clasp push -f
   clasp open-script   # 用瀏覽器打開專案
   ```
   （`clasp create` 會產生 `.clasp.json`，裡面只有 scriptId，可以保留。`~/.clasprc.json` 是登入憑證，不可複製進任何 repo。）
2. **檢查 setup 與授權**（若尚未完成才執行）：在 Apps Script 編輯器上方選函式 `setup` →「執行」→ 出現「需要授權」時選自己的帳號 →「進階」→「前往（不安全）」→「允許」。執行完成後，雲端硬碟會多一個試算表「台中全時間服事百寶箱投稿」，`SHEET_ID` 和 `ADMIN_EMAIL` 會自動寫入指令碼屬性。
3. **檢查管理密碼**（若尚未設定）：左側「專案設定」（齒輪）→ 最下面「指令碼屬性」→「編輯指令碼屬性」→ 新增屬性 `ADMIN_PASSWORD`，值自己決定（建議 16 字以上，不要和 Google 密碼相同）→ 儲存。密碼不要寫在任何檔案、訊息或聊天裡。
4. **首次部署網頁應用程式**（已有部署時跳過，改用第 7 步）：右上「部署」→「新增部署作業」→ 齒輪選「網頁應用程式」→ 說明填「v1」→「執行身分：我」→「誰可以存取：所有人」→「部署」→ 複製「網頁應用程式網址」（結尾是 `/exec`）。
5. **接上前端**：目前 `toolbox/config.js` 已填入 `/exec` 網址；只有網址改變時才需更新。
6. **審核頁**：`<上面的 /exec 網址>?page=admin`。用 Isaiah 的帳號開啟或輸入管理密碼即可審核。
7. **之後改程式**：`clasp push -f` 後，在「部署 → 管理部署作業」編輯現有部署、版本選「新版本」，網址不會變。

## 快速檢查

- `<exec>?action=list` 應回 `{"ok":true,"items":[]}`。
- 在百寶箱頁面最下面投稿一筆 → 審核頁「待審」出現 → 核准 → 約 5 分鐘內（清單快取）百寶箱頁面出現該連結；核准／退回／刪除會立即清快取。
