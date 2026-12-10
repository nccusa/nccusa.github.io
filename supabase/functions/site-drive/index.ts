// 官網後台「從雲端加照片」：列出學生會雲端「官網圖庫」資料夾裡的子資料夾和照片。
// 只有能編輯官網的幹部能用，而且只能看「官網圖庫」底下的資料夾。
// 需要的設定（Supabase 後台 → Edge Functions → Secrets）：
//   GOOGLE_DRIVE_API_KEY：Google Cloud 的 API 金鑰，只開 Google Drive API
//   SITE_DRIVE_FOLDER_ID：「官網圖庫」資料夾的 ID（網址 folders/ 後面那串）
// 「官網圖庫」要設成「知道連結的人可以檢視」，金鑰才讀得到。
import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED = ['https://nccusa.tw', 'https://www.nccusa.tw', 'https://nccusa.github.io'];
function cors(req: Request) {
  const o = req.headers.get('Origin') ?? '';
  return { 'Access-Control-Allow-Origin': ALLOWED.includes(o) ? o : ALLOWED[0], 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' };
}
const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8' } });
const API = 'https://www.googleapis.com/drive/v3/files';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: me } = await sb.rpc('site_me');
  if (!me?.can_edit) return json(req, { error: '這個帳號不能編輯官網' }, 403);
  const KEY = Deno.env.get('GOOGLE_DRIVE_API_KEY'), ROOT = Deno.env.get('SITE_DRIVE_FOLDER_ID');
  if (!KEY || !ROOT) return json(req, { error: '還沒設定雲端圖庫（GOOGLE_DRIVE_API_KEY、SITE_DRIVE_FOLDER_ID）。' }, 500);
  let folder = '';
  try { folder = String((await req.json()).folder ?? ''); } catch { /* 沒有內容 */ }
  if (!folder) folder = ROOT;
  if (!/^[\w-]{10,}$/.test(folder)) return json(req, { error: '資料夾 ID 不對' }, 400);
  const get = async (url: string) => { const r = await fetch(url); if (!r.ok) throw new Error(`雲端回應 ${r.status}`); return r.json(); };
  const findPath = async (target: string) => {
    const top = [{ id: '', name: '官網圖庫' }];
    if (target === ROOT) return top;
    const queue = [{ id: ROOT, path: top }];
    let seen = 0;
    while (queue.length && seen < 300) {
      const cur = queue.shift()!;
      if (cur.path.length > 4) continue;
      const q = encodeURIComponent(`'${cur.id}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`);
      const r = await get(`${API}?q=${q}&fields=files(id,name)&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true&key=${KEY}`);
      for (const f of r.files ?? []) {
        seen++;
        const p = [...cur.path, { id: f.id, name: f.name }];
        if (f.id === target) return p;
        queue.push({ id: f.id, path: p });
      }
    }
    return null;
  };
  try {
    // 確認這個資料夾在「官網圖庫」底下，順便組出路徑。
    // 用 API 金鑰讀不到資料夾的上一層（parents），所以從「官網圖庫」往下找（最多 4 層、300 個資料夾）。
    const path = await findPath(folder);
    if (!path) return json(req, { error: '只能看「官網圖庫」底下的資料夾' }, 403);
    const items: any[] = [];
    let pageToken = '';
    do {
      const q = encodeURIComponent(`'${folder}' in parents and trashed = false`);
      const r = await get(`${API}?q=${q}&fields=nextPageToken,files(id,name,mimeType,imageMediaMetadata(width,height,rotation))&orderBy=folder,name&pageSize=1000&supportsAllDrives=true&includeItemsFromAllDrives=true&key=${KEY}${pageToken ? `&pageToken=${pageToken}` : ''}`);
      items.push(...r.files); pageToken = r.nextPageToken ?? '';
    } while (pageToken && items.length < 3000);
    const folders = items.filter(f => f.mimeType === 'application/vnd.google-apps.folder').map(f => ({ id: f.id, name: f.name }));
    const files = items.filter(f => /^image\//.test(f.mimeType)).map(f => {
      const m = f.imageMediaMetadata ?? {}, rot = m.rotation === 1 || m.rotation === 3;
      return { id: f.id, name: f.name, mime: f.mimeType, raw: !/jpe?g|png|webp/i.test(f.mimeType), w: rot ? m.height : m.width, h: rot ? m.width : m.height, thumb: `https://drive.google.com/thumbnail?id=${f.id}&sz=w400` };
    });
    return json(req, { path, folders, files });
  } catch (e) {
    return json(req, { error: `讀不到雲端資料夾：${(e as Error).message}。請確認「官網圖庫」設成「知道連結的人可以檢視」。` }, 502);
  }
});
