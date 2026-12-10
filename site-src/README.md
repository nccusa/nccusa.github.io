# 官網首頁產生器（site-src）

nccusa.tw 的首頁不是手寫的 HTML，而是用這裡的程式從「內容」和「照片」產生出來的。

- **內容**：平常在官網後台（nccusa.tw/admin/site/）改。後台存在 Supabase 的 `site_docs` 表；會長或副會長按「發布」後，GitHub 會自動重新產生網站（`.github/workflows/site-publish.yml`），大約 2～3 分鐘上線。
- **照片**：原檔放在學生會雲端的「官網圖庫」資料夾。發布時只下載「可以公開」而且有用到的照片，壓成 640／1280／2400 px 的 WebP 放到網站上；沒用到的舊照片會自動從網站撤下。
- `content/`：資料庫還沒有內容時用的初始版本（也是後台第一次的內容）。
- `src/render.mjs`：版面範本。後台的「看預覽」也用同一份，所以預覽就是發布後的樣子。
- `src/site.css`、`src/site.js`：首頁的樣式和互動（發布時複製成 `assets/home.css`、`assets/home.js`）。

在自己電腦試：

```
npm install
node scripts/build.mjs --preview --src 照片原檔資料夾 --out dist
```

`--preview` 會在「待確認」的地方顯示黃色標記。照片原檔要用照片庫裡的代號命名（例如 `cin-lawn.jpg`）。
