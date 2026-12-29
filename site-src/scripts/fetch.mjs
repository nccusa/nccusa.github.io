// GitHub 發布時的第一步：從 Supabase 讀「已發布」的內容，再把用到的照片從學生會雲端「官網圖庫」下載下來。
// 已經下載過、而且雲端上沒換檔的照片不會重抓（GitHub Actions 會保留 .cache/）。
// 環境變數：GOOGLE_DRIVE_API_KEY（選填；有的話下載原檔，沒有的話用雲端的 2400px 縮圖）
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SUPABASE_URL = 'https://api.nccusa.tw';   // 2026-12-29 搬到 Mac mini
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk4MzQwNjU0LCJleHAiOjE5NTYwMjA2NTR9.o-6lQnB8RXzEKNEg6-QMYl1j8wCTuNtM2txl7uJBO1Q';   // 公開金鑰
const KEY = process.env.GOOGLE_DRIVE_API_KEY || '';
const SRC = path.join(ROOT, '.cache/src');
fs.mkdirSync(SRC, { recursive: true });

// 1. 內容
const r = await fetch(`${SUPABASE_URL}/rest/v1/rpc/site_published`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: '{}' });
let docs = null;
if (r.status === 404) console.log('::warning::資料庫還沒有官網後台的函式（site_published），先用 repo 裡的 content/');
else if (!r.ok) throw new Error(`讀不到已發布的內容：${r.status} ${await r.text()}`);
else docs = await r.json();
if (docs && docs.site && docs.library) {
  const { library, ...site } = docs;
  fs.writeFileSync(path.join(ROOT, 'content/site.json'), JSON.stringify(site, null, 2));
  fs.writeFileSync(path.join(ROOT, 'content/photos.json'), JSON.stringify(library, null, 1));
  console.log('內容：用資料庫裡已發布的版本（' + Object.keys(docs).join('、') + '）');
} else console.log('內容：資料庫還沒有已發布的版本，用 repo 裡的 content/');

// 2. 照片：只抓「可以公開」的
const S = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/site.json'), 'utf8'));
const LIB = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/photos.json'), 'utf8'));
const used = new Set();
(function walk(o, k) {
  if (Array.isArray(o)) { if (k === 'items' && o.every(x => typeof x === 'string')) o.forEach(x => used.add(x)); else o.forEach(x => walk(x)); return; }
  if (o && typeof o === 'object') for (const [kk, v] of Object.entries(o)) { if ((kk === 'photo' || kk === 'cover') && typeof v === 'string') used.add(v); else walk(v, kk); }
})(S);
const albums = new Set([...used].filter(id => LIB.photos[id]).map(id => LIB.photos[id].album));
// 編號和雲端 ID 只收英數和 -_：會拿來當檔名和網址
const safe = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v);
const want = Object.entries(LIB.photos).filter(([id, p]) => safe(id) && p && safe(p.drive) && p.status === 'ok' && (used.has(id) || albums.has(p.album)));
let got = 0, kept = 0, failed = [];
async function download(id, p) {
  const out = path.join(SRC, id + '.jpg'), stamp = out + '.drive';
  if (fs.existsSync(out) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === p.drive) { kept++; return; }
  const raw = /\.(dng|cr2|cr3|nef|arw|raf|heic)$/i.test(p.file || '');
  const urls = [];
  if (KEY && !raw) urls.push(`https://www.googleapis.com/drive/v3/files/${p.drive}?alt=media&key=${KEY}`);
  urls.push(`https://drive.google.com/thumbnail?id=${p.drive}&sz=w2400-h2400`);
  for (const u of urls) {
    try {
      const res = await fetch(u, { redirect: 'follow' });
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !/^image\//.test(type)) continue;
      fs.writeFileSync(out, Buffer.from(await res.arrayBuffer()));
      fs.writeFileSync(stamp, p.drive); got++; return;
    } catch { /* 換下一個網址 */ }
  }
  failed.push(id);
}
const queue = [...want];
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { const [id, p] = queue.shift(); await download(id, p); } }));
console.log(`照片：新下載 ${got} 張、沿用 ${kept} 張${failed.length ? `、失敗 ${failed.length} 張（${failed.join('、')}）` : ''}`);
if (failed.length) console.log('::warning::有照片下載失敗，這次網站上會少這幾張。請確認「官網圖庫」設成「知道連結的人可以檢視」。');
