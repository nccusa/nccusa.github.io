// 政大學生會官網：把 content/ 裡的文字和照片設定，產生成靜態網頁。
// 用法：node scripts/build.mjs [--src 照片原檔資料夾] [--out 輸出資料夾] [--preview] [--admin 幹部登入網址]
//   --preview：在「待確認」的地方顯示黃色標記，給幹部預覽用；正式發布不加。
// 版面範本在 src/render.mjs（後台的「看預覽」也用同一份）。
import fs from 'node:fs';
import path from 'node:path';
import { processPhotos } from './photos.mjs';
import { render } from '../src/render.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > -1 ? process.argv[i + 1] : d; };
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.resolve(arg('--out', path.join(ROOT, 'dist')));
const SRC = path.resolve(arg('--src', path.join(ROOT, '.cache/src')));
const PREVIEW = process.argv.includes('--preview');
const ADMIN = arg('--admin', 'https://nccusa.tw/admin/');
const CONTENT = path.resolve(arg('--content', path.join(ROOT, 'content')));

const S = JSON.parse(fs.readFileSync(path.join(CONTENT, 'site.json'), 'utf8'));
const LIB = JSON.parse(fs.readFileSync(path.join(CONTENT, 'photos.json'), 'utf8'));
const P = LIB.photos;
const ok = id => P[id] && (P[id].status === 'ok' || (PREVIEW && P[id].status === 'check'));

// 找出網頁用到的照片：內容裡指定的，加上同一個活動相簿裡可以公開的
const used = new Set();
(function walk(o, k) {
  if (Array.isArray(o)) { if (k === 'items' && o.every(x => typeof x === 'string')) o.forEach(x => used.add(x)); else o.forEach(x => walk(x)); return; }
  if (o && typeof o === 'object') for (const [kk, v] of Object.entries(o)) { if ((kk === 'photo' || kk === 'cover') && typeof v === 'string') used.add(v); else walk(v, kk); }
})(S);
const albums = new Set([...used].filter(ok).map(id => P[id].album));
for (const id of Object.keys(P)) if (ok(id) && albums.has(P[id].album)) used.add(id);
if (process.argv.includes('--all-photos')) for (const id of Object.keys(P)) used.add(id);   // 試用版後台要用到照片庫裡每一張
// 照片編號只收英數和 -_（後台存的內容可能被亂改，編號會拿來當檔名）
const ids = [...used].filter(id => /^[A-Za-z0-9_-]{1,80}$/.test(id) && (ok(id) || (process.argv.includes('--all-photos') && P[id])));
const missing = [...used].filter(id => !P[id]);
if (missing.length) console.warn('內容用到、但照片庫裡沒有的照片：' + missing.join('、'));

fs.rmSync(path.join(OUT, 'img'), { recursive: true, force: true });   // 舊照片一律清掉，只放這次用到的
const X = await processPhotos(ids, { srcDir: SRC, outDir: path.join(OUT, 'img'), cacheFile: path.join(ROOT, '.cache/photos.json') });
const { html, llms } = render(S, LIB, X, { preview: PREVIEW, admin: ADMIN });

fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.writeFileSync(path.join(OUT, 'llms.txt'), llms);
// 後台預覽要知道哪些照片已經轉好
const index = Object.fromEntries(Object.entries(X).map(([k, v]) => [k, { w: v.w, h: v.h, widths: v.widths, lqip: v.lqip }]));
fs.writeFileSync(path.join(OUT, 'img', 'index.json'), JSON.stringify(index));
const copy = { 'site.css': 'home.css', 'site.js': 'home.js', 'fonts.css': 'home-fonts.css', 'render.mjs': 'home-render.mjs' };
for (const [a, b] of Object.entries(copy)) fs.copyFileSync(path.join(ROOT, 'src', a), path.join(OUT, 'assets', b));
console.log(`完成：${path.relative(process.cwd(), OUT) || '.'}，照片 ${Object.keys(X).length} 張${PREVIEW ? '（預覽模式）' : ''}`);
