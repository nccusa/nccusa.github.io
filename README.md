# 政大學生會官網（nccusa.tw）

學生會的主網站 repo。自訂網域 `nccusa.tw` 設在這個 repo 的 GitHub Pages，學生會帳號底下其他有開 Pages 的 repo 會自動出現在 `nccusa.tw/<repo 名稱>/`。

- 現在：首頁是「官網建置中」，加上領巾預購入口；`404.html` 負責把舊網址轉到新網址。
- 官網正式版做好後放在這裡，佔用首頁 `/` 和官網自己的分區。

## 規則（給之後改網站的人和 AI）
- repo 名稱就是網址路徑，已對外使用的 repo 不要改名；要改名就在 `404.html` 的對照表加一行舊路徑 → 新路徑。
- 官網保留的路徑，其他 repo 不要取這些名字：`about`、`work`、`open`、`events`、`rights`、`partner`、`lookup`、`en`、`admin`、`go`、`links`。
- 網址一律寫 `https://nccusa.tw/...`，不要寫回 `nccusa.github.io`；其他 repo 不要加 `CNAME` 檔。
- 任何對外公開的修改，上線前要先經會長同意。
