// 官網後台按「發布」時呼叫：確認是會長或副會長 → 把草稿變成正式版本 → 通知 GitHub 重新產生網站。
// 需要的設定（Supabase 後台 → Edge Functions → Secrets，由會長自己貼，程式碼裡不放）：
//   GITHUB_PUBLISH_TOKEN：GitHub 權杖，只開 nccusa/nccusa.github.io 的 Contents 讀寫
import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED = ['https://nccusa.tw', 'https://www.nccusa.tw', 'https://nccusa.github.io'];
const REPO = 'nccusa/nccusa.github.io';

function cors(req: Request) {
  const o = req.headers.get('Origin') ?? '';
  return { 'Access-Control-Allow-Origin': ALLOWED.includes(o) ? o : ALLOWED[0], 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' };
}
const json = (req: Request, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json; charset=utf-8' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors(req) });
  if (req.method !== 'POST') return json(req, { error: '只接受 POST' }, 405);
  const auth = req.headers.get('Authorization') ?? '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
  let note = '';
  try { note = String((await req.json()).note ?? '').slice(0, 300); } catch { /* 沒有內容 */ }
  const { data, error } = await sb.rpc('site_publish', { p_note: note });
  if (error) return json(req, { error: error.message }, error.code === '42501' ? 403 : 400);
  if (!data?.keys?.length) return json(req, { ...data, build: 'nothing' });
  const token = Deno.env.get('GITHUB_PUBLISH_TOKEN');
  if (!token) return json(req, { ...data, build: 'no-token', error: '內容已經發布到資料庫，但還沒設定 GitHub 權杖，網站不會更新。' }, 500);
  const r = await fetch(`https://api.github.com/repos/${REPO}/dispatches`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'nccusa-site-publish' },
    body: JSON.stringify({ event_type: 'site-publish', client_payload: { note, keys: data.keys } })
  });
  if (!r.ok) return json(req, { ...data, build: 'failed', error: `內容已經發布到資料庫，但通知 GitHub 失敗（${r.status}），網站還沒更新。` }, 502);
  return json(req, { ...data, build: 'started' });
});
