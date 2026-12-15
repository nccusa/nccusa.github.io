# 政大學生會官網（nccusa.tw）

學生會的主網站 repo。自訂網域 `nccusa.tw` 設在這個 repo 的 GitHub Pages，學生會帳號底下其他有開 Pages 的 repo 會自動出現在 `nccusa.tw/<repo 名稱>/`。

- 官網第一版（2026-12-10 上線，風格「指南山」）：首頁 `/`、關於 `/about/`、活動 `/events/`、常用連結 `/links/`、隱私權說明 `/privacy/`。
- 2026-12-11 首頁換成照片版（`site-src` 產生，單頁，段落 `#rights`、`#impact`、`#photos`、`#partner`、`#about`）。**2026-12-14 會長要求拿掉第一版的 `/about/`**（Google 還在列舊頁）：刪掉 `about/`，`404.html` 把 `/about/` 轉到 `/#about`，`sitemap.xml` 拿掉。`/events/`、`/links/`、`/privacy/` 還是第一版的頁面，要不要換掉待會長決定（`/links/` 是 IG 簡介連結）。
- `404.html` 負責把舊網址轉到新網址。
- `admin/`：幹部入口（2026-12-10 起，簡單版）。登入一次，依權限顯示報帳系統、財務後台、領巾預購後台、領巾掃描、議會文件產生器的入口。不讓搜尋引擎收錄、不放 GA。2026-12-10 起每一頁右上角有「幹部登入」按鈕，頁尾也有連結（會長要求要明顯）。

## 幹部入口（`/admin/`）怎麼運作
- 帳號沿用報帳系統：加人、核准、停用、換屆都在報帳系統「人員與權限」處理，這裡不另外管名單。
- 和報帳系統、領巾後台**共用同一份登入狀態**（同一個 Supabase 專案，存放名稱 `nccusa-reimbursement-auth`，公用電腦旗標 `rb-public-computer`）。三邊的設定在報帳 `assets/app.js`、領巾 `preorder/assets/shared-login.js`、這裡的 `admin/admin.js`，改一邊要三邊一起改。
- 誰看到哪個入口：報帳系統帳號已核准 → 報帳系統、議會文件產生器；角色是 admin／finance／accountant → 再加財務後台；領巾後台 `gs.staff` 有這個人 → 領巾後台和掃描。
- 「用 Google 登入」還在試用：網址加 `?google=1` 才出現（`?google=0` 關掉），只有 Google 測試名單上的人能用；正式開放前要先有隱私權頁、把 Google 應用程式發布。
- 電影院後台帳號另外管理，只放連結，要另外登入。
- `assets/vendor/supabase.js`、`assets/google-login.js`、`assets/sa-mark.svg` 是從報帳系統複製過來的，更新時一起換。

## 官網怎麼改
- 純 HTML，沒有建置工具。共用的樣式在 `assets/site.css`，互動在 `assets/site.js`，各頁的頁首、頁尾是重複寫在每頁裡的，改選單要五頁一起改。
- **活動**：只改 `assets/events.js`。首頁「接下來」、首屏那一行、活動頁都讀這個檔案；過了日期自動移到「這學期辦過」。改完順手更新檔案裡的 `NCCUSA_EVENTS_UPDATED` 日期，再把 `?v=` 版本號改掉（五頁的 `<script src="…events.js?v=…">`），手機才會拿到新的。
- **每學期要更新**：首頁「學生會在做什麼」舉的例子、關於頁的屆別和會長副會長、頁尾的屆別。過期的內容會讓人覺得沒人在管。
- **文字**：寫之前看學生會的「去 AI 感檢核」：不寫口號和使命宣言，不寫三段排比，寫具體的日期、地點、發生的事。
- **動畫**：首屏的天氣來自 Open-Meteo（免金鑰，只查政大的座標）；拿不到就下小雨。設定「減少動態」的人不會看到動畫。原則是不用黑色底，也不跟著深色模式變黑。
- IG 簡介的連結用 `https://nccusa.tw/links/`（之後裝 GA 可以加 `?utm_source=instagram&utm_medium=social&utm_campaign=bio`）。
- Facebook、Threads 的網址還沒確認，所以頁尾和常用連結先只放 IG；確認後加在頁尾和 `links/` 的「social」那一排。
- **GA（2026-12-15 會長）**：Google 代碼 `GTM-KGLCW9G5` → GA4 串流「政大學生會官網」`G-P8DY1NYXX6`。載入程式在 `assets/ga.js`（只在 nccusa.tw 正式網址載入，`/admin/` 不載，關掉 Google 信號和廣告個人化）；首頁由 `site-src/src/render.mjs` 放進 `<head>`（後台預覽不放），`events/`、`links/`、`privacy/` 各自引用。改 GA 的做法要同步改 `/privacy/` 的說明。領巾預購（`/scarf/preorder/`）和領巾首頁（`/scarf/`）各有自己的 GA，不在這裡。

## 搜尋引擎（SEO）
- 根目錄的 `robots.txt` 和 `sitemap.xml` 是整個 nccusa.tw 的：搜尋引擎只讀最上層這一份。新的子網站有自己的網站地圖，就在 `robots.txt` 加一行 `Sitemap:`；官網新增或刪除頁面就改 `sitemap.xml`。
- 每頁都有標題、說明、正式網址（canonical）和分享預覽圖（`assets/og.png`，白底只放學生會標誌，首頁也用這張，換設計也能沿用；2026-12-11 會長要求）。分享時標題下面那行字（og:description）每頁都是「為可能，竭盡所能」，首頁的可以在後台「網站基本資料 → 分享連結的文字」改；Google 搜尋結果的說明（meta description）照舊寫事實。
- 首頁有組織資料（JSON-LD，含 `assets/logo-512.png`）；活動頁和首頁會把有日期、有地點的近期活動轉成 Google 的活動資料（`assets/site.js`）。
- 圖示：`assets/sa-mark.svg`（電腦）、`assets/icon-48.png`（Google 搜尋結果）、`apple-touch-icon.png`（iPhone 加到主畫面），根目錄另有 `favicon.ico` 給沒寫圖示的頁面用。首頁是 `site-src/src/render.mjs` 產生的，圖示要寫在它的 `<head>` 裡（2026-12-11 補上，之前分頁沒有小 logo）。
- Search Console 用學生會 Google 帳號管理。改版後記得重新提交 `sitemap.xml`。
- **大改版時盡量保留現在的網址**（`/events/`、`/links/`、`/privacy/`；`/about/` 已轉到 `/#about`）。真的要換，就在 `404.html` 的對照表加舊網址轉新網址，搜尋排名和 IG 簡介的連結才不會斷。

## 規則（給之後改網站的人和 AI）
- repo 名稱就是網址路徑，已對外使用的 repo 不要改名；要改名就在 `404.html` 的對照表加一行舊路徑 → 新路徑。
- 官網保留的路徑，其他 repo 不要取這些名字：`about`、`work`、`open`、`events`、`rights`、`partner`、`lookup`、`en`、`admin`、`go`、`links`。
- 網址一律寫 `https://nccusa.tw/...`，不要寫回 `nccusa.github.io`；其他 repo 不要加 `CNAME` 檔。
- 任何對外公開的修改，上線前要先經會長同意。
