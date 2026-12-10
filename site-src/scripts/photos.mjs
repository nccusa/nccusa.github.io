// 把雲端圖庫的原始照片轉成網站用的 WebP（多種寬度）和模糊預覽圖。
// 已經轉過、而且原始檔沒有變的照片會跳過。
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

export const WIDTHS = [640, 1280, 2400];

export async function processPhotos(ids, { srcDir, outDir, cacheFile }) {
  fs.mkdirSync(outDir, { recursive: true });
  const cache = cacheFile && fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  const index = {};
  for (const id of ids) {
    const src = findSource(srcDir, id);
    if (!src) { console.warn(`找不到照片原檔：${id}`); continue; }
    const stat = fs.statSync(src);
    const key = `${stat.size}-${Math.round(stat.mtimeMs)}`;
    const hit = cache[id];
    if (hit && hit.key === key && hit.widths.every(w => fs.existsSync(path.join(outDir, `${id}-${w}.webp`)))) {
      index[id] = hit; continue;
    }
    const img = sharp(src, { failOn: 'none' }).rotate();
    const meta = await img.metadata();
    const portrait = (meta.orientation || 1) >= 5;
    const W = portrait ? meta.height : meta.width;
    const H = portrait ? meta.width : meta.height;
    const widths = WIDTHS.filter(w => w < W);
    if (!widths.length || widths[widths.length - 1] < Math.min(W, 2400)) widths.push(Math.min(W, 2400));
    for (const w of widths) {
      await sharp(src, { failOn: 'none' }).rotate().resize({ width: w, withoutEnlargement: true })
        .webp({ quality: w > 1600 ? 74 : 72, effort: 5 }).toFile(path.join(outDir, `${id}-${w}.webp`));
    }
    const lq = await sharp(src, { failOn: 'none' }).rotate().resize({ width: 20 }).blur(0.6).webp({ quality: 40 }).toBuffer();
    index[id] = { key, w: Math.min(W, 2400), h: Math.round(H * Math.min(W, 2400) / W), widths, lqip: 'data:image/webp;base64,' + lq.toString('base64') };
  }
  if (cacheFile) fs.writeFileSync(cacheFile, JSON.stringify({ ...cache, ...index }));
  return index;
}

function findSource(dir, id) {
  for (const ext of ['.jpg', '.jpeg', '.png', '.webp', '.JPG']) {
    const p = path.join(dir, id + ext);
    if (fs.existsSync(p)) return p;
  }
  return null;
}
