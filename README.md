# 政大學生會官網（nccusa.tw）

學生會的主網站 repo。自訂網域 `nccusa.tw` 設在這個 repo 的 GitHub Pages，學生會帳號底下其他有開 Pages 的 repo 會自動出現在 `nccusa.tw/<repo 名稱>/`。

- 現在：首頁是「官網建置中」，加上領巾預購入口；`404.html` 負責把舊網址轉到新網址。
- 官網正式版做好後放在這裡，佔用首頁 `/` 和官網自己的分區。
- `admin/`：幹部入口（2026-12-10 起，簡單版）。登入一次，依權限顯示報帳系統、財務後台、領巾預購後台、領巾掃描、議會文件產生器的入口。不讓搜尋引擎收錄、不放 GA，首頁不放連結。

## 幹部入口（`/admin/`）怎麼運作
- 帳號沿用報帳系統：加人、核准、停用、換屆都在報帳系統「人員與權限」處理，這裡不另外管名單。
- 和報帳系統、領巾後台**共用同一份登入狀態**（同一個 Supabase 專案，存放名稱 `nccusa-reimbursement-auth`，公用電腦旗標 `rb-public-computer`）。三邊的設定在報帳 `assets/app.js`、領巾 `preorder/assets/shared-login.js`、這裡的 `admin/admin.js`，改一邊要三邊一起改。
- 誰看到哪個入口：報帳系統帳號已核准 → 報帳系統、議會文件產生器；角色是 admin／finance／accountant → 再加財務後台；領巾後台 `gs.staff` 有這個人 → 領巾後台和掃描。
- 「用 Google 登入」還在試用：網址加 `?google=1` 才出現（`?google=0` 關掉），只有 Google 測試名單上的人能用；正式開放前要先有隱私權頁、把 Google 應用程式發布。
- 電影院後台帳號另外管理，只放連結，要另外登入。
- `assets/vendor/supabase.js`、`assets/google-login.js`、`assets/sa-mark.svg` 是從報帳系統複製過來的，更新時一起換。

## 規則（給之後改網站的人和 AI）
- repo 名稱就是網址路徑，已對外使用的 repo 不要改名；要改名就在 `404.html` 的對照表加一行舊路徑 → 新路徑。
- 官網保留的路徑，其他 repo 不要取這些名字：`about`、`work`、`open`、`events`、`rights`、`partner`、`lookup`、`en`、`admin`、`go`、`links`。
- 網址一律寫 `https://nccusa.tw/...`，不要寫回 `nccusa.github.io`；其他 repo 不要加 `CNAME` 檔。
- 任何對外公開的修改，上線前要先經會長同意。
