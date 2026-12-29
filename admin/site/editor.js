// 政大學生會 官網後台（nccusa.tw/admin/site/）
// 幹部登入後可以改官網上的每一段文字和照片。改完先「存草稿」，會長或副會長按「發布」才會更新網站。
// 資料存在 Supabase（和報帳系統同一個專案，site_ 開頭的表）；照片原檔放在學生會雲端的「官網圖庫」資料夾，
// 發布時 GitHub 會把用到的照片壓縮、複製到網站上。
// 在 nccusa.tw 以外的地方打開（例如預覽連結），會自動進入「試用模式」：改的東西只存在這台電腦的瀏覽器裡。
import { SECTIONS, PHOTO_STATUS } from './schema.js';

const SUPABASE_URL = 'https://api.nccusa.tw';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk4MzQwNjU0LCJleHAiOjE5NTYwMjA2NTR9.o-6lQnB8RXzEKNEg6-QMYl1j8wCTuNtM2txl7uJBO1Q';   // 公開金鑰，本來就會出現在網頁上
const AUTH_KEY = 'nccusa-reimbursement-auth';                            // 和幹部入口、報帳系統共用登入
const PUBLIC_FLAG = 'rb-public-computer';
const DEMO = !/(^|\.)nccusa\.tw$/.test(location.hostname) || new URLSearchParams(location.search).has('demo');
const SITE_ROOT = new URL(DEMO ? '../../' : '/', location.href).href;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clone = o => JSON.parse(JSON.stringify(o));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : document.createTextNode(c));
  return el;
};
const fmtTime = t => { if (!t) return ''; const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const put = (el, ...kids) => { el.append(...kids.flat().filter(x => x != null && x !== false)); return el; };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date());

/* ======================= 資料存取：正式版（Supabase）和試用模式 ======================= */
function supabaseStore() {
  const authStorage = {
    getItem(k) { try { return sessionStorage.getItem(k) ?? localStorage.getItem(k); } catch (_) { return null; } },
    setItem(k, v) { try { if (sessionStorage.getItem(PUBLIC_FLAG) === '1') { sessionStorage.setItem(k, v); localStorage.removeItem(k); } else localStorage.setItem(k, v); } catch (_) { } },
    removeItem(k) { try { sessionStorage.removeItem(k); localStorage.removeItem(k); } catch (_) { } }
  };
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY, storage: authStorage } });
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) throw error; return data; };
  const fn = async (name, body) => {
    const { data: { session } } = await sb.auth.getSession();
    const r = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify(body || {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `伺服器回應 ${r.status}`);
    return j;
  };
  return {
    demo: false,
    async me() {
      const { data: { session } } = await sb.auth.getSession();
      if (!session) return null;
      // 兩步驟驗證（2026-12-28）：有開的人要再輸入 6 碼；按登出就當作沒登入
      if (window.NccusaMfaGate && !(await window.NccusaMfaGate.check(sb))) return null;
      return rpc('site_me');
    },
    async load() { return rpc('site_load'); },
    async save(key, draft, base) { return rpc('site_save', { p_key: key, p_draft: draft, p_base: base }); },
    async publish(note) { return fn('site-publish', { note }); },
    async history(key) { return rpc('site_history', { p_key: key }); },
    async revision(id) { return rpc('site_revision', { p_id: id }); },
    async drive(folder) { return fn('site-drive', { folder }); },
    async signOut() { await sb.auth.signOut(); }
  };
}

function demoStore() {
  const K = 'nccusa-site-demo-v1';
  let db = null;
  const persist = () => { try { localStorage.setItem(K, JSON.stringify(db)); } catch (_) { } };
  async function seed() {
    const r = await fetch('demo-content.json'); const c = await r.json();
    const now = new Date(Date.now() - 864e5).toISOString();
    db = { docs: {}, rev: [], n: 1 };
    db.drive = clone(c.library);   // 假裝的雲端資料夾
    for (const [k, v] of Object.entries(c)) db.docs[k] = { key: k, draft: clone(v), published: clone(v), draft_updated_at: now, draft_by_name: '曹敦閔', published_at: now, published_by_name: '曹敦閔' };
    // 試用：先把空拍照片從照片庫拿掉，讓大家試試「從雲端加照片」
    for (const id of Object.keys(db.docs.library.draft.photos)) if (db.docs.library.draft.photos[id].album === 'campus') { delete db.docs.library.draft.photos[id]; delete db.docs.library.published.photos[id]; }
    persist();
  }
  return {
    demo: true,
    async me() {
      try { db = JSON.parse(localStorage.getItem(K)); } catch (_) { db = null; }
      if (!db || !db.docs) await seed();
      return { name: '試用者', department: '會長', can_edit: true, can_publish: true };
    },
    async load() { return Object.values(clone(db.docs)); },
    async save(key, draft, base) {
      const d = db.docs[key];
      if (base && d.draft_updated_at !== base) { const e = new Error('conflict'); e.code = 'conflict'; throw e; }
      d.draft = clone(draft); d.draft_updated_at = new Date().toISOString(); d.draft_by_name = '試用者';
      db.rev.unshift({ id: db.n++, key, at: d.draft_updated_at, by_name: '試用者', action: 'save', content: clone(draft) });
      persist(); return { draft_updated_at: d.draft_updated_at, draft_by_name: '試用者' };
    },
    async publish(note) {
      const at = new Date().toISOString(), keys = [];
      for (const d of Object.values(db.docs)) {
        if (d.key === 'site') d.draft.updated = today();
        if (!same(d.draft, d.published)) { keys.push(d.key); d.published = clone(d.draft); d.published_at = at; d.published_by_name = '試用者'; db.rev.unshift({ id: db.n++, key: d.key, at, by_name: '試用者', action: 'publish', note, content: clone(d.draft) }); }
      }
      persist(); return { published_at: at, keys, demo: true };
    },
    async history(key) { return db.rev.filter(r => r.key === key).map(({ content, ...r }) => r); },
    async revision(id) { return clone(db.rev.find(r => r.id === id).content); },
    async drive(folder) {
      const lib = db.drive;
      if (!folder) return { path: [{ id: '', name: '官網圖庫' }], folders: Object.entries(lib.albums).map(([k, a]) => ({ id: k, name: (a.date || '').replace(/-/g, '_').slice(2) + '_' + a.title })), files: [] };
      const a = lib.albums[folder];
      return { path: [{ id: '', name: '官網圖庫' }, { id: folder, name: a.title }], folders: [], files: Object.entries(lib.photos).filter(([, p]) => p.album === folder).map(([id, p]) => ({ id: p.drive, name: p.file, thumb: `${SITE_ROOT}img/${id}-640.webp`, w: id.startsWith('air-') ? 960 : 2400, h: id.startsWith('air-') ? 540 : 1600, localId: id })) };
    },
    async signOut() { localStorage.removeItem(K); location.reload(); },
    reset() { localStorage.removeItem(K); location.reload(); }
  };
}

/* ======================= 狀態 ======================= */
const store = DEMO ? demoStore() : supabaseStore();
const st = { me: null, docs: {}, cur: 'hero', X: {} };
const draftOf = key => st.docs[key].draft;
const libDraft = () => st.docs.library.draft;
const isDirty = key => st.docs[key] && !same(st.docs[key].draft, st.docs[key].saved);
const isUnpublished = key => st.docs[key] && !same(st.docs[key].saved, st.docs[key].published);

function get(obj, path) { return path.reduce((o, k) => (o == null ? o : o[k]), obj); }
function set(obj, path, v) { let o = obj; for (let i = 0; i < path.length - 1; i++) { if (o[path[i]] == null) o[path[i]] = typeof path[i + 1] === 'number' ? [] : {}; o = o[path[i]]; } o[path[path.length - 1]] = v; }

/* ======================= 畫面骨架 ======================= */
const app = $('#app');
function toast(msg, kind = '') {
  const t = h('div', { class: 'toast ' + kind, role: 'status' }, msg);
  $('#toasts').append(t); setTimeout(() => t.classList.add('out'), 3600); setTimeout(() => t.remove(), 4000);
}
function photoUrl(id, w = 640) {
  const p = libDraft().photos[id];
  if (!p) return '';
  const x = st.X[id];
  if (x) { const ww = x.widths.find(v => v >= w) || x.widths[x.widths.length - 1]; return `${SITE_ROOT}img/${id}-${ww}.webp`; }
  return `https://drive.google.com/thumbnail?id=${p.drive}&sz=w${w}`;
}
function updateBar() {
  const changed = Object.keys(st.docs).filter(k => isUnpublished(k) || isDirty(k));
  const dirty = Object.keys(st.docs).filter(isDirty);
  $('#bar-state').textContent = dirty.length ? `有 ${dirty.length} 段改了還沒存` : changed.length ? `有 ${changed.length} 段草稿還沒發布` : '網站和草稿一樣';
  $('#bar-state').className = 'bar-state' + (dirty.length ? ' warn' : changed.length ? ' info' : '');
  $$('.side a[data-key]').forEach(a => {
    const k = a.dataset.key;
    a.classList.toggle('dirty', isDirty(k));
    a.classList.toggle('unpub', !isDirty(k) && isUnpublished(k));
    a.setAttribute('aria-current', String(a.dataset.id === st.cur));
  });
}

function shell() {
  app.innerHTML = '';
  const nav = h('nav', { class: 'side', 'aria-label': '網站區塊' },
    h('p', { class: 'side-h' }, '網站上的區塊'),
    ...SECTIONS.map(s => h('a', { href: '#' + (s.id || s.key), 'data-key': s.key, 'data-id': s.id || s.key, onclick: e => { e.preventDefault(); go(s.id || s.key); } }, h('span', {}, s.title), h('i', { 'aria-hidden': 'true' }))),
    h('p', { class: 'side-h' }, '其他'),
    h('a', { href: '#library', 'data-key': 'library', 'data-id': 'library', onclick: e => { e.preventDefault(); go('library'); } }, h('span', {}, '照片庫'), h('i', { 'aria-hidden': 'true' })),
    h('a', { href: '#help', 'data-id': 'help', onclick: e => { e.preventDefault(); go('help'); } }, h('span', {}, '怎麼用'))
  );
  const bar = h('header', { class: 'bar' },
    h('a', { class: 'bar-brand', href: DEMO ? SITE_ROOT + 'index.html' : '/admin/' }, h('b', {}, '政大學生會'), ' 官網後台'),
    DEMO ? h('span', { class: 'demo-tag', title: '改的東西只存在這台電腦的瀏覽器，不會影響真的網站' }, '試用模式') : null,
    h('span', { id: 'bar-state', class: 'bar-state' }),
    h('div', { class: 'bar-act' },
      h('button', { type: 'button', class: 'b ghost', onclick: () => openPreview() }, '看預覽'),
      h('button', { type: 'button', class: 'b primary', id: 'btn-publish', onclick: publishDialog }, '發布'),
      h('details', { class: 'who' }, h('summary', {}, st.me.name),
        h('div', { class: 'who-menu' },
          h('p', {}, `${st.me.department || ''}${st.me.can_publish ? '｜可以發布' : '｜可以編輯'}`),
          h('a', { href: DEMO ? SITE_ROOT + 'index.html' : '/admin/' }, DEMO ? '回網站預覽' : '回幹部入口'),
          DEMO ? h('button', { type: 'button', onclick: () => { if (confirm('清掉試用時改的所有東西，回到一開始的內容？')) store.reset(); } }, '重設試用資料') : h('button', { type: 'button', onclick: async () => { await store.signOut(); location.href = '/admin/'; } }, '登出')
        ))
    )
  );
  put(app, bar, h('div', { class: 'layout' }, nav, h('main', { id: 'main', class: 'main', tabindex: '-1' })), h('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite' }));
  if (!st.me.can_publish) { const b = $('#btn-publish'); b.title = '發布要由會長或副會長按'; }
}

function go(id) {
  if (st.cur === id && $('#main').childElementCount) return;
  st.cur = id; history.replaceState(null, '', '#' + id);
  const main = $('#main'); main.innerHTML = '';
  if (id === 'library') renderLibrary(main);
  else if (id === 'help') renderHelp(main);
  else renderSection(main, SECTIONS.find(s => (s.id || s.key) === id) || SECTIONS[0]);
  main.scrollTop = 0; scrollTo(0, 0); main.focus({ preventScroll: true });
  updateBar();
}

/* ======================= 一個區塊的編輯畫面 ======================= */
function renderSection(main, sec) {
  const doc = st.docs[sec.key];
  const base = sec.path ? [sec.path] : [];
  const head = h('div', { class: 'sec-head' },
    h('div', {}, h('h1', {}, sec.title), h('p', { class: 'where' }, '在網站上：' + sec.where)),
    h('div', { class: 'sec-tools' },
      h('button', { type: 'button', class: 'b ghost sm', onclick: () => openPreview(sec.anchor) }, '在預覽裡看這一段'),
      h('button', { type: 'button', class: 'b ghost sm', onclick: () => historyDialog(sec) }, '修改紀錄'))
  );
  const meta = h('p', { class: 'sec-meta' },
    `草稿：${fmtTime(doc.draft_updated_at)} ${doc.draft_by_name || ''} 存的`, h('span', {}, '｜'),
    `網站上的版本：${doc.published_at ? fmtTime(doc.published_at) + ' 發布' : '還沒發布過'}`);
  const form = h('div', { class: 'form' });
  for (const f of sec.fields) form.append(field(f, sec.key, [...base, f.k]));
  const foot = h('div', { class: 'savebar' },
    h('p', { class: 'save-state', id: 'save-state' }),
    h('button', { type: 'button', class: 'b ghost', id: 'btn-revert', onclick: () => { if (confirm('放棄這次還沒存的修改？')) { doc.draft = clone(doc.saved); renderAgain(); } } }, '放棄修改'),
    h('button', { type: 'button', class: 'b primary', id: 'btn-save', onclick: () => saveDoc(sec.key) }, '存草稿'));
  put(main, head, meta, form, foot);
  refreshSave(sec.key);
}
function renderAgain() { const id = st.cur; st.cur = null; go(id); }
function refreshSave(key) {
  const s = $('#save-state'); if (!s) return;
  const d = isDirty(key);
  s.textContent = d ? '有修改還沒存（Ctrl＋S 也可以存）' : isUnpublished(key) ? '已存成草稿，正副會發布後才會出現在網站上' : '和網站上的一樣';
  s.className = 'save-state' + (d ? ' warn' : '');
  $('#btn-save').disabled = !d; $('#btn-revert').disabled = !d;
  updateBar();
}
const curKey = () => st.cur === 'library' ? 'library' : (SECTIONS.find(s => (s.id || s.key) === st.cur) || {}).key;
function changed(key) { if (curKey() === key) refreshSave(key); else updateBar(); }

// 網址欄位只收 https:// 或 http:// 開頭的完整網址（網站產生器也會把其他寫法換成 #，這裡先提醒）
const URL_OK = v => !v || /^https?:\/\/[^\s]+$/i.test(String(v).trim());
const URL_KEYS = (() => {
  const keys = new Map();
  (function walk(o) {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') { if (o.t === 'url' && o.k) keys.set(o.k, o.label || o.k); Object.values(o).forEach(walk); }
  })(SECTIONS);
  return keys;
})();
function badUrls(draft) {
  const bad = [];
  (function walk(o) {
    if (Array.isArray(o)) o.forEach(walk);
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) {
      if (URL_KEYS.has(k) && typeof v === 'string' && !URL_OK(v)) bad.push(URL_KEYS.get(k));
      else if (v && typeof v === 'object') walk(v);
    }
  })(draft);
  return [...new Set(bad)];
}

async function saveDoc(key) {
  const doc = st.docs[key];
  if (!isDirty(key)) return;
  const bad = key === 'library' ? [] : badUrls(doc.draft);
  if (bad.length) { alert(`「${bad.join('」「')}」要填 https:// 開頭的完整網址，例如 https://www.instagram.com/nccu_sa/。\n\n改好再按一次「存草稿」。`); return; }
  const btn = curKey() === key ? $('#btn-save') : null; if (btn) { btn.disabled = true; btn.textContent = '存檔中…'; }
  try {
    const r = await store.save(key, doc.draft, doc.draft_updated_at);
    doc.saved = clone(doc.draft); doc.draft_updated_at = r.draft_updated_at; doc.draft_by_name = r.draft_by_name;
    toast(key === 'library' ? '照片庫已存檔' : '已存成草稿');
    const m = $('.sec-meta'); if (m && curKey() === key && key !== 'library') m.firstChild.textContent = `草稿：${fmtTime(doc.draft_updated_at)} ${doc.draft_by_name} 存的`;
  } catch (e) {
    if (e.code === 'conflict' || /conflict/.test(e.message)) alert('有人在你之後也改了這一段，而且先存了。\n\n請先把你改的內容複製下來，重新整理頁面看最新版本，再把你的修改加回去。');
    else alert('存檔失敗：' + (e.message || e) + '\n\n你的修改還在畫面上，可以再按一次「存草稿」。');
  } finally { if (btn) btn.textContent = '存草稿'; changed(key); }
}
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); const sec = SECTIONS.find(s => (s.id || s.key) === st.cur); if (sec) saveDoc(sec.key); else if (st.cur === 'library') saveDoc('library'); }
});
addEventListener('beforeunload', e => { if (Object.keys(st.docs).some(isDirty)) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- 欄位 ---------- */
let uid = 0;
function field(f, key, path) {
  const doc = st.docs[key];
  const val = get(doc.draft, path);
  const id = 'f' + (++uid);
  const lab = h('label', { class: 'lab', for: id }, f.label, f.optional ? h('small', {}, '（可以不填）') : null);
  const help = f.help ? h('p', { class: 'help', id: id + '-h' }, f.help) : null;
  const wrap = h('div', { class: 'fld fld-' + f.t });
  const update = v => { set(doc.draft, path, v); changed(key); };
  const counter = el => {
    if (!f.max) return null;
    const c = h('span', { class: 'cnt' });
    const upd = () => { const n = [...(el.value || '')].length; c.textContent = `${n}／建議 ${f.max} 字內`; c.classList.toggle('over', n > f.max); };
    el.addEventListener('input', upd); upd(); return c;
  };
  switch (f.t) {
    case 'text': case 'url': case 'email': case 'date': case 'number': {
      const inp = h('input', { id, type: f.t === 'date' || f.t === 'number' ? 'text' : f.t, value: val ?? '', 'aria-describedby': help ? id + '-h' : null, inputmode: f.t === 'number' ? 'decimal' : null, placeholder: f.t === 'date' ? '2026-12-09' : null, spellcheck: 'false' });
      inp.addEventListener('input', () => update(f.t === 'number' ? (inp.value === '' ? undefined : Number(inp.value)) : inp.value));
      if (f.t === 'url') {
        const warn = h('p', { class: 'warn', id: id + '-w', hidden: true }, '要用 https:// 開頭的完整網址，不然存不了。');
        const check = () => { const ok = URL_OK(inp.value); warn.hidden = ok; inp.setAttribute('aria-invalid', ok ? 'false' : 'true'); inp.setAttribute('aria-describedby', [help ? id + '-h' : '', ok ? '' : id + '-w'].filter(Boolean).join(' ') || ''); };
        inp.addEventListener('input', check); check();
        put(wrap, h('div', { class: 'lab-row' }, lab, counter(inp)), help, inp, warn);
        break;
      }
      const extra = f.t === 'date' ? h('p', { class: 'help' }, '寫成 2026-12-09（或 2026-12）；也可以寫「114-2」「第 26 屆」這種文字，會照原樣顯示。') : null;
      put(wrap, h('div', { class: 'lab-row' }, lab, counter(inp)), help, inp, extra);
      break;
    }
    case 'textarea': {
      const ta = h('textarea', { id, rows: f.rows || 3, 'aria-describedby': help ? id + '-h' : null });
      ta.value = val ?? '';
      const fit = () => { ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight + 2, 60) + 'px'; };
      ta.addEventListener('input', () => { update(ta.value); fit(); });
      requestAnimationFrame(fit);
      put(wrap, h('div', { class: 'lab-row' }, lab, counter(ta)), help, ta);
      break;
    }
    case 'select': {
      const sel = h('select', { id }, ...f.options.map(([v, t]) => h('option', { value: v, selected: v === val }, t)));
      sel.addEventListener('change', () => update(sel.value));
      put(wrap, lab, help, sel);
      break;
    }
    case 'album': {
      const albums = libDraft().albums;
      const sel = h('select', { id }, h('option', { value: '' }, '（不開相簿）'), ...Object.entries(albums).map(([k, a]) => h('option', { value: k, selected: k === val }, a.title)));
      sel.addEventListener('change', () => update(sel.value));
      put(wrap, lab, help, sel);
      break;
    }
    case 'photo': {
      const box = h('div', { class: 'pick' });
      const draw = () => {
        const v = get(doc.draft, path), p = libDraft().photos[v];
        box.innerHTML = '';
        if (p) {
          const stt = PHOTO_STATUS.find(s => s[0] === p.status) || PHOTO_STATUS[0];
          put(box, h('img', { src: photoUrl(v), alt: '' }),
            h('div', { class: 'pick-info' }, h('p', { class: 'pick-alt' }, p.alt || '（還沒寫照片說明）'), h('p', {}, `${(libDraft().albums[p.album] || {}).title || ''}｜${p.date || ''}`), h('span', { class: 'ps ps-' + p.status }, stt[1])));
        } else put(box, h('div', { class: 'pick-empty' }, v ? `找不到照片「${v}」` : '還沒選照片'));
        put(box, h('div', { class: 'pick-act' },
          h('button', { type: 'button', class: 'b ghost sm', onclick: () => photoPicker({ multi: false, current: v, orient: f.orient }).then(r => { if (r) { update(r[0]); draw(); } }) }, v ? '換一張' : '選照片'),
          p ? h('button', { type: 'button', class: 'b ghost sm', onclick: () => editPhoto(v).then(draw) }, '改照片資料') : null,
          f.optional && v ? h('button', { type: 'button', class: 'b ghost sm', onclick: () => { update(''); draw(); } }, '拿掉') : null));
      };
      draw();
      put(wrap, h('p', { class: 'lab' }, f.label), help, box);
      break;
    }
    case 'photos': {
      const grid = h('div', { class: 'pgrid' });
      const draw = () => {
        const arr = get(doc.draft, path) || [];
        grid.innerHTML = '';
        arr.forEach((pid, i) => {
          const p = libDraft().photos[pid];
          const cell = h('div', { class: 'pcell', draggable: 'true', 'data-i': i },
            h('img', { src: photoUrl(pid, 320), alt: p ? p.alt : pid }),
            p && p.status !== 'ok' ? h('span', { class: 'ps ps-' + p.status }, (PHOTO_STATUS.find(s => s[0] === p.status) || [])[1]) : null,
            h('div', { class: 'pcell-act' },
              h('button', { type: 'button', 'aria-label': '往前移', disabled: i === 0, onclick: () => { move(arr, i, i - 1); update(arr); draw(); } }, '‹'),
              h('button', { type: 'button', 'aria-label': '拿掉這張', onclick: () => { arr.splice(i, 1); update(arr); draw(); } }, '×'),
              h('button', { type: 'button', 'aria-label': '往後移', disabled: i === arr.length - 1, onclick: () => { move(arr, i, i + 1); update(arr); draw(); } }, '›')));
          cell.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', String(i)); cell.classList.add('dragging'); });
          cell.addEventListener('dragend', () => cell.classList.remove('dragging'));
          cell.addEventListener('dragover', e => e.preventDefault());
          cell.addEventListener('drop', e => { e.preventDefault(); const from = +e.dataTransfer.getData('text/plain'); if (from !== i) { move(arr, from, i); update(arr); draw(); } });
          put(grid, cell);
        });
        put(grid, h('button', { type: 'button', class: 'padd', onclick: () => photoPicker({ multi: true, exclude: arr }).then(r => { if (r) { update([...arr, ...r]); draw(); } }) }, '＋ 加照片'));
      };
      draw();
      put(wrap, h('p', { class: 'lab' }, f.label, h('small', {}, '　拖曳可以換順序')), help, grid);
      break;
    }
    case 'group': {
      const fs = h('fieldset', { class: 'grp' }, h('legend', {}, f.label, f.optional ? h('small', {}, '（可以不填）') : null), help);
      for (const sf of f.fields) put(fs, field(sf, key, [...path, sf.k]));
      put(wrap, fs);
      break;
    }
    case 'list': {
      const listEl = h('div', { class: 'list' });
      const draw = (openIdx) => {
        const arr = get(doc.draft, path) || [];
        listEl.innerHTML = '';
        arr.forEach((item, i) => {
          const sum = (item && item[f.summary]) || `（新的${f.itemLabel}）`;
          const card = h('details', { class: 'item', open: openIdx === i || null },
            h('summary', {}, h('span', { class: 'item-n' }, String(i + 1)), h('span', { class: 'item-t' }, sum),
              item && item.status ? h('span', { class: 'chip chip-' + item.status }, (f.fields.find(x => x.k === 'status').options.find(o => o[0] === item.status) || [, item.status])[1]) : null,
              item && item.verify ? h('span', { class: 'chip chip-vf' }, '待確認') : null),
            h('div', { class: 'item-body' }, ...f.fields.map(sf => field(sf, key, [...path, i, sf.k])),
              h('div', { class: 'item-act' },
                h('button', { type: 'button', class: 'b ghost sm', disabled: i === 0, onclick: () => { move(arr, i, i - 1); update(arr); draw(i - 1); } }, '往上移'),
                h('button', { type: 'button', class: 'b ghost sm', disabled: i === arr.length - 1, onclick: () => { move(arr, i, i + 1); update(arr); draw(i + 1); } }, '往下移'),
                f.fixed ? null : h('button', { type: 'button', class: 'b danger sm', disabled: f.min && arr.length <= f.min, onclick: () => {
                  const removed = arr.splice(i, 1)[0]; update(arr); draw();
                  undoToast(`已刪除「${(removed && removed[f.summary]) || f.itemLabel}」`, () => { arr.splice(i, 0, removed); update(arr); draw(i); });
                } }, '刪除這' + (f.itemLabel.length > 2 ? '一項' : '個' + f.itemLabel)))));
          card.addEventListener('input', e => { if (e.target.closest('.item') === card && f.summary) { const t = $('.item-t', card); const v = get(doc.draft, [...path, i, f.summary]); if (t) t.textContent = v || `（新的${f.itemLabel}）`; } });
          put(listEl, card);
        });
        if (!f.fixed && !(f.max && arr.length >= f.max)) put(listEl, h('button', { type: 'button', class: 'b ghost add', onclick: () => {
          const item = clone(f.newItem || Object.fromEntries(f.fields.map(x => [x.k, x.t === 'list' ? [] : ''])));
          const a = get(doc.draft, path) || []; a.unshift(item); update(a); draw(0);
          const first = $('.item[open] input, .item[open] textarea', listEl); if (first) first.focus();
        } }, `＋ 新增${f.itemLabel}（加在最上面）`));
        else if (f.max && arr.length >= f.max) put(listEl, h('p', { class: 'help' }, `最多 ${f.max} 個${f.itemLabel}。要加新的，先刪掉一個舊的。`));
      };
      draw();
      put(wrap, h('p', { class: 'lab' }, f.label), help, listEl);
      break;
    }
  }
  return wrap;
}
function move(arr, a, b) { if (b < 0 || b >= arr.length) return; const [x] = arr.splice(a, 1); arr.splice(b, 0, x); }
function undoToast(msg, undo) {
  const t = h('div', { class: 'toast', role: 'status' }, msg, h('button', { type: 'button', onclick: () => { undo(); t.remove(); } }, '復原'));
  $('#toasts').append(t); setTimeout(() => t.classList.add('out'), 6500); setTimeout(() => t.remove(), 7000);
}

/* ======================= 對話框 ======================= */
function dialog(title, body, actions, cls = '') {
  return new Promise(resolve => {
    const d = h('dialog', { class: 'dlg ' + cls, 'aria-label': title },
      h('div', { class: 'dlg-head' }, h('h2', {}, title), h('button', { type: 'button', class: 'x', 'aria-label': '關閉', onclick: () => { d.close(); } }, '×')),
      h('div', { class: 'dlg-body' }, body),
      actions ? h('div', { class: 'dlg-foot' }, ...actions.map(a => h('button', { type: 'button', class: 'b ' + (a.cls || 'ghost'), onclick: async () => { const r = a.run ? await a.run() : a.value; if (r !== false) { d._r = r; d.close(); } } }, a.label))) : null);
    d.addEventListener('close', () => { d.remove(); resolve(d._r); });
    document.body.append(d); d.showModal();
  });
}

/* ---------- 選照片 ---------- */
function photoPicker({ multi, current, exclude = [], orient }) {
  const lib = libDraft();
  const chosen = new Set(current ? [current] : []);
  let album = current && lib.photos[current] ? lib.photos[current].album : '';
  const filt = h('div', { class: 'albums' });
  const grid = h('div', { class: 'lgrid' });
  const drawF = () => {
    filt.innerHTML = '';
    put(filt, h('button', { type: 'button', 'aria-pressed': String(album === ''), onclick: () => { album = ''; drawF(); drawG(); } }, '全部'));
    for (const [k, a] of Object.entries(lib.albums)) if (Object.values(lib.photos).some(p => p.album === k)) put(filt, h('button', { type: 'button', 'aria-pressed': String(album === k), onclick: () => { album = k; drawF(); drawG(); } }, a.title));
  };
  const drawG = () => {
    grid.innerHTML = '';
    for (const [id, p] of Object.entries(lib.photos)) {
      if (album && p.album !== album) continue;
      if (exclude.includes(id) || p.status === 'hide') continue;
      const on = chosen.has(id);
      const b = h('button', { type: 'button', class: 'lcell' + (on ? ' on' : ''), 'aria-pressed': String(on), title: p.alt, onclick: () => {
        if (!multi) chosen.clear();
        if (chosen.has(id)) chosen.delete(id); else chosen.add(id);
        drawG();
      } }, h('img', { src: photoUrl(id, 320), alt: p.alt, loading: 'lazy' }), p.status !== 'ok' ? h('span', { class: 'ps ps-' + p.status }, (PHOTO_STATUS.find(s => s[0] === p.status) || [])[1]) : null);
      put(grid, b);
    }
    if (!grid.childElementCount) put(grid, h('p', { class: 'help' }, '這個相簿沒有可以選的照片。'));
  };
  drawF(); drawG();
  const body = h('div', {},
    h('p', { class: 'help' }, (orient === 'landscape' ? '這個位置適合橫式照片。' : '') + '找不到想要的照片？先到「照片庫」從雲端加進來。標「待確認」的照片在正式網站上不會出現。'),
    filt, grid);
  return dialog(multi ? '選照片（可以選很多張）' : '選一張照片', body, [
    { label: '取消', value: null },
    { label: '到照片庫加照片', run: () => { go('library'); return null; } },
    { label: '用這些照片', cls: 'primary', run: () => chosen.size ? [...chosen] : (alert('還沒選照片'), false) }
  ], 'wide');
}

/* ---------- 照片資料 ---------- */
function editPhoto(id) {
  const lib = libDraft(), p = lib.photos[id];
  const doc = st.docs.library;
  const used = whereUsed(id);
  const x = st.X[id];
  const fld = (k, label, help, attrs = {}) => {
    const inp = h(attrs.area ? 'textarea' : 'input', { value: p[k] ?? '', rows: attrs.area ? 2 : null, placeholder: attrs.ph || null });
    if (attrs.area) inp.value = p[k] ?? '';
    inp.addEventListener('input', () => { p[k] = inp.value; changed('library'); });
    return h('label', { class: 'fld' }, h('span', { class: 'lab' }, label), help ? h('span', { class: 'help' }, help) : null, inp);
  };
  const albumSel = h('select', {}, ...Object.entries(lib.albums).map(([k, a]) => h('option', { value: k, selected: k === p.album }, a.title)));
  albumSel.addEventListener('change', () => { p.album = albumSel.value; changed('library'); });
  const radios = h('div', { class: 'radios', role: 'radiogroup', 'aria-label': '可不可以公開' }, ...PHOTO_STATUS.map(([v, t, d]) => {
    const r = h('input', { type: 'radio', name: 'pst', value: v, checked: p.status === v });
    r.addEventListener('change', () => { p.status = v; changed('library'); });
    return h('label', { class: 'radio' }, r, h('span', {}, h('b', {}, t), h('small', {}, d)));
  }));
  const low = (x && x.w < 1600) || (p.w && p.w < 1600);
  const body = h('div', { class: 'ped' },
    h('div', { class: 'ped-pic' }, h('img', { src: photoUrl(id, 1280), alt: p.alt }),
      h('p', { class: 'help' }, `雲端檔名：${p.file || ''}`),
      low ? h('p', { class: 'warn' }, '這張照片解析度不到 1600 px，放大會糊，只適合放在小位置。') : null,
      h('p', { class: 'help' }, used.length ? '用在：' + used.join('、') : '目前沒有用在網站上。')),
    h('div', { class: 'ped-form' },
      fld('alt', '這張照片在拍什麼？', '一句話描述畫面（必填）。看不到圖的人和 Google 都靠這句話。不要寫「照片」「圖片」。', { area: true, ph: '例：傍晚的草坡上坐滿看露天電影的同學' }),
      h('label', { class: 'fld' }, h('span', { class: 'lab' }, '活動相簿'), albumSel),
      fld('date', '拍攝日期', '不填就用相簿的日期。', { ph: '2026-12-09' }),
      fld('place', '地點', '不填就用相簿的地點。'),
      fld('credit', '攝影者', '要先問過攝影者想怎麼署名。不填會顯示「' + (draftOf('site').credit || '') + '」。'),
      h('div', { class: 'fld' }, h('span', { class: 'lab' }, '可不可以公開'), radios),
      fld('note', '備註（只有後台看得到）', '例：左邊那位同學已經同意。', { area: true })));
  const before = clone(p);
  return dialog('照片資料', body, [
    { label: '取消', run: () => { lib.photos[id] = before; changed('library'); return null; } },
    !used.length ? { label: '從照片庫刪除', cls: 'danger', run: () => { if (!confirm('從照片庫刪除這張照片？雲端上的原檔不會被刪。')) return false; delete lib.photos[id]; changed('library'); return 'deleted'; } } : null,
    { label: '好了', cls: 'primary', run: () => { if (!p.alt || !p.alt.trim()) { alert('請先寫「這張照片在拍什麼」。'); return false; } return 'ok'; } }
  ].filter(Boolean), 'wide').then(async r => { if (r) await saveDoc('library'); if (st.cur === 'library') renderAgain(); return r; });
}
function whereUsed(id) {
  const out = [];
  for (const sec of SECTIONS) {
    const doc = st.docs[sec.key]; if (!doc) continue;
    let d = get(doc.draft, sec.path ? [sec.path] : []);
    if (sec.key === 'rights' && !sec.path && d) d = { ...d, forum: null };
    if (JSON.stringify(d || '').includes(`"${id}"`)) out.push(sec.title);
  }
  return out;
}

/* ======================= 照片庫 ======================= */
function renderLibrary(main) {
  const lib = libDraft();
  let album = '', status = '', q = '';
  const head = h('div', { class: 'sec-head' },
    h('div', {}, h('h1', {}, '照片庫'), h('p', { class: 'where' }, '網站上所有照片都從這裡選。原檔放在學生會雲端的「官網圖庫」資料夾，發布時會自動壓縮、複製到網站上。')),
    h('div', { class: 'sec-tools' }, h('button', { type: 'button', class: 'b primary sm', onclick: () => driveDialog() }, '從雲端加照片'), h('button', { type: 'button', class: 'b ghost sm', onclick: albumsDialog }, '管理相簿')));
  const counts = PHOTO_STATUS.map(([v, t]) => [v, t, Object.values(lib.photos).filter(p => p.status === v).length]);
  const tools = h('div', { class: 'lib-tools' });
  const grid = h('div', { class: 'lgrid big' });
  const draw = () => {
    tools.innerHTML = '';
    const search = h('input', { type: 'search', placeholder: '找照片說明', value: q, 'aria-label': '找照片說明' });
    search.addEventListener('input', () => { q = search.value; drawG(); });
    const a = h('select', { 'aria-label': '相簿' }, h('option', { value: '' }, '全部相簿'), ...Object.entries(lib.albums).map(([k, v]) => h('option', { value: k, selected: k === album }, v.title)));
    a.addEventListener('change', () => { album = a.value; drawG(); });
    put(tools, search, a, h('div', { class: 'albums' }, h('button', { type: 'button', 'aria-pressed': String(!status), onclick: () => { status = ''; draw(); } }, `全部 ${Object.keys(lib.photos).length}`), ...counts.map(([v, t, n]) => h('button', { type: 'button', 'aria-pressed': String(status === v), onclick: () => { status = v; draw(); } }, `${t} ${n}`))));
    drawG();
  };
  const drawG = () => {
    grid.innerHTML = '';
    for (const [id, p] of Object.entries(lib.photos)) {
      if (album && p.album !== album) continue;
      if (status && p.status !== status) continue;
      if (q && !(p.alt || '').includes(q)) continue;
      const used = whereUsed(id);
      put(grid, h('button', { type: 'button', class: 'lcell', onclick: () => editPhoto(id) },
        h('img', { src: photoUrl(id, 320), alt: p.alt || '', loading: 'lazy' }),
        h('span', { class: 'ps ps-' + p.status }, (PHOTO_STATUS.find(s => s[0] === p.status) || [])[1]),
        used.length ? h('span', { class: 'used' }, '使用中') : null,
        !p.alt ? h('span', { class: 'noalt' }, '缺說明') : null));
    }
    if (!grid.childElementCount) put(grid, h('p', { class: 'help' }, '沒有符合的照片。'));
  };
  draw();
  const foot = h('div', { class: 'savebar' },
    h('p', { class: 'save-state', id: 'save-state' }),
    h('button', { type: 'button', class: 'b ghost', id: 'btn-revert', onclick: () => { if (confirm('放棄照片庫還沒存的修改？')) { st.docs.library.draft = clone(st.docs.library.saved); renderAgain(); } } }, '放棄修改'),
    h('button', { type: 'button', class: 'b primary', id: 'btn-save', onclick: () => saveDoc('library') }, '存草稿'));
  put(main, head, h('p', { class: 'sec-meta' }, '標「待確認」的照片：預覽看得到，正式網站上不會出現，確認好了改成「可以公開」。'), tools, grid, foot);
  refreshSave('library');
}

function albumsDialog() {
  const lib = libDraft();
  const rows = h('div', { class: 'alb-rows' });
  const draw = () => {
    rows.innerHTML = '';
    for (const [k, a] of Object.entries(lib.albums)) {
      const n = Object.values(lib.photos).filter(p => p.album === k).length;
      const mk = (prop, ph, w) => { const i = h('input', { value: a[prop] || '', placeholder: ph, style: w ? `width:${w}` : null, 'aria-label': ph }); i.addEventListener('input', () => { a[prop] = i.value; changed('library'); }); return i; };
      put(rows, h('div', { class: 'alb-row' }, mk('title', '相簿名稱（活動名稱）'), mk('date', '日期', '8em'), mk('place', '地點', '9em'), h('span', { class: 'help' }, `${n} 張`)));
    }
  };
  draw();
  const add = h('button', { type: 'button', class: 'b ghost sm', onclick: () => { const k = 'a' + Date.now().toString(36); lib.albums[k] = { title: '新的活動', date: '', place: '' }; changed('library'); draw(); } }, '＋ 新增相簿');
  return dialog('管理相簿', h('div', {}, h('p', { class: 'help' }, '每個活動一個相簿。網站上的照片說明會寫「相簿名稱、地點、日期」，放大照片時也會用相簿把同一場活動的照片串起來。'), rows, add), [{ label: '好了', cls: 'primary', value: true }], 'wide').then(async () => { await saveDoc('library'); if (st.cur === 'library') renderAgain(); });
}

/* ---------- 從雲端加照片 ---------- */
async function driveDialog() {
  const lib = libDraft();
  const known = new Set(Object.values(lib.photos).map(p => p.drive));
  const picked = new Map();
  const body = h('div', {});
  const crumb = h('nav', { class: 'crumb', 'aria-label': '雲端資料夾' });
  const grid = h('div', { class: 'lgrid' });
  const msg = h('p', { class: 'help' });
  let cur = { folders: [], files: [], path: [] };
  const draw = () => {
    crumb.innerHTML = '';
    cur.path.forEach((p, i) => { if (i) put(crumb, ' / '); put(crumb, h('button', { type: 'button', onclick: () => open(p.id) }, p.name)); });
    grid.innerHTML = '';
    for (const f of cur.folders) put(grid, h('button', { type: 'button', class: 'fcell', onclick: () => open(f.id) }, h('span', { class: 'ficon', 'aria-hidden': 'true' }), h('span', {}, f.name)));
    for (const f of cur.files) {
      const have = known.has(f.id), on = picked.has(f.id), small = f.raw || (f.w && f.w < 1600);
      put(grid, h('button', { type: 'button', class: 'lcell' + (on ? ' on' : '') + (have ? ' have' : ''), disabled: have, 'aria-pressed': String(on), title: f.name, onclick: () => { if (on) picked.delete(f.id); else picked.set(f.id, { ...f, folderPath: cur.path }); draw(); } },
        h('img', { src: f.thumb, alt: f.name, loading: 'lazy' }),
        have ? h('span', { class: 'ps ps-ok' }, '已在照片庫') : null,
        small ? h('span', { class: 'ps ps-low' }, f.raw ? '原始檔，請匯出 JPG' : `只有 ${f.w}px`) : null));
    }
    if (!cur.folders.length && !cur.files.length) put(grid, h('p', { class: 'help' }, '這個資料夾是空的。'));
    msg.textContent = picked.size ? `選了 ${picked.size} 張` : '點照片選起來，可以跨資料夾選。解析度不到 1600 px 的照片放大會糊。';
  };
  const open = async (folder) => {
    grid.innerHTML = '<p class="help">讀取雲端資料夾中…</p>';
    try { cur = await store.drive(folder); } catch (e) { grid.innerHTML = ''; put(grid, h('p', { class: 'warn' }, '讀不到雲端資料夾：' + (e.message || e))); return; }
    draw();
  };
  put(body, h('p', { class: 'help' }, '這裡看到的是學生會雲端的「官網圖庫」資料夾。攝影師把照片放進對應的活動資料夾後，就能在這裡選。加進照片庫的照片一開始都是「待確認」。'), crumb, grid, msg);
  open('');
  const r = await dialog('從雲端加照片', body, [
    { label: '取消', value: null },
    { label: '加進照片庫', cls: 'primary', run: () => picked.size ? true : (alert('還沒選照片'), false) }
  ], 'wide');
  if (!r) return;
  // 用雲端資料夾名稱對應相簿；沒有就新增一個
  const albumFor = path => {
    const name = path.length ? path[path.length - 1].name : '';
    if (DEMO && path[1]) return path[1].id;
    let k = Object.keys(lib.albums).find(x => lib.albums[x].folder === name || (lib.albums[x].title && name.includes(lib.albums[x].title)));
    if (!k) { k = 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); const m = name.match(/^(\d{2})_(\d{2})_(\d{2})_?(.*)$/); lib.albums[k] = { title: m ? m[4] : name || '新的活動', date: m ? `20${m[1]}-${m[2]}-${m[3]}` : '', place: '', folder: name }; }
    return k;
  };
  let first = null;
  for (const [driveId, f] of picked) {
    const album = albumFor(f.folderPath || []);
    const id = f.localId || (album + '-' + driveId.slice(-6)).toLowerCase().replace(/[^a-z0-9-]/g, '');
    lib.photos[id] = { drive: driveId, file: f.name, album, alt: '', date: '', place: '', credit: '', status: 'check', note: '', w: f.w, h: f.h };
    first = first || id;
  }
  changed('library');
  await saveDoc('library');
  toast(`加了 ${picked.size} 張照片，請幫每一張寫「在拍什麼」，確認可以公開後改成「可以公開」。`);
  if (st.cur === 'library') renderAgain(); else go('library');
  if (first) editPhoto(first);
}

/* ======================= 修改紀錄 ======================= */
async function historyDialog(sec) {
  let list = [];
  try { list = await store.history(sec.key); } catch (e) { alert('讀不到修改紀錄：' + (e.message || e)); return; }
  const body = h('div', {},
    h('p', { class: 'help' }, '每次存草稿、發布都會留一筆。按「拿回這個版本」會把那時候的內容放回草稿，存檔後才算數，也要再發布才會上網站。'),
    list.length ? h('ol', { class: 'hist' }, ...list.map(r => h('li', {},
      h('span', { class: 'hist-t' }, fmtTime(r.at)), h('span', {}, r.by_name || ''), h('span', { class: 'chip ' + (r.action === 'publish' ? 'chip-done' : '') }, r.action === 'publish' ? '發布' : r.action === 'restore' ? '拿回舊版' : '存草稿'),
      r.note ? h('span', { class: 'help' }, r.note) : null,
      h('button', { type: 'button', class: 'b ghost sm', onclick: async () => {
        const c = await store.revision(r.id);
        const doc = st.docs[sec.key];
        doc.draft = c; renderAgain(); toast('已經把舊版本放回草稿，確認沒問題就按「存草稿」。');
        $('dialog.dlg')?.close();
      } }, '拿回這個版本')))) : h('p', { class: 'help' }, '還沒有紀錄。'));
  dialog(`${sec.title}：修改紀錄`, body, [{ label: '關閉', value: true }], 'wide');
}

/* ======================= 發布 ======================= */
function scanVerify(o, out = []) {
  if (Array.isArray(o)) o.forEach(x => scanVerify(x, out));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if ((k === 'verify' || k === 'bodyVerify') && v) out.push(v); else scanVerify(v, out); }
  return out;
}
async function publishDialog() {
  const dirty = Object.keys(st.docs).filter(isDirty);
  if (dirty.length) { alert('有區塊改了還沒存：' + dirty.map(k => k === 'library' ? '照片庫' : (SECTIONS.find(s => s.key === k) || {}).title).join('、') + '\n\n請先存草稿再發布。'); return; }
  const keys = Object.keys(st.docs).filter(isUnpublished);
  const names = keys.map(k => k === 'library' ? '照片庫' : [...new Set(SECTIONS.filter(s => s.key === k).map(s => s.title))].join('、'));
  const vfs = Object.entries(st.docs).filter(([k]) => k !== 'library').flatMap(([, d]) => scanVerify(d.saved));
  const lib = st.docs.library.saved;
  const usedIds = new Set(); JSON.stringify(Object.fromEntries(Object.entries(st.docs).filter(([k]) => k !== 'library').map(([k, d]) => [k, d.saved])), (k, v) => { if ((k === 'photo' || k === 'cover') && typeof v === 'string') usedIds.add(v); if (k === 'items' && Array.isArray(v) && v.every(x => typeof x === 'string')) v.forEach(x => usedIds.add(x)); return v; });
  const notOk = [...usedIds].filter(id => !lib.photos[id] || lib.photos[id].status !== 'ok');
  const noAlt = Object.entries(lib.photos).filter(([, p]) => p.status === 'ok' && !(p.alt || '').trim()).map(([id]) => id);
  const note = h('textarea', { rows: 2, placeholder: '例：更新權益部 12 月進度、換首頁照片' });
  const body = h('div', { class: 'pub' },
    keys.length ? h('p', {}, '這次會更新：', h('b', {}, names.join('、'))) : h('p', {}, '草稿和網站上的內容一樣，沒有東西要發布。'),
    vfs.length ? h('div', { class: 'warnbox' }, h('b', {}, `還有 ${vfs.length} 個「待確認」沒清掉`), h('p', {}, '這些地方在正式網站上不會有黃色標記，但內容會照樣出現。確定都對了再發布。'), h('ul', {}, ...vfs.slice(0, 6).map(v => h('li', {}, v)))) : null,
    notOk.length ? h('div', { class: 'warnbox' }, h('b', {}, `有 ${notOk.length} 張照片還不是「可以公開」`), h('p', {}, '這些照片在正式網站上不會出現，那個位置會空著或跳過。到照片庫確認後改成「可以公開」。')) : null,
    noAlt.length ? h('div', { class: 'warnbox' }, h('b', {}, `有 ${noAlt.length} 張照片缺說明`), h('p', {}, '請到照片庫補上「這張照片在拍什麼」。')) : null,
    h('div', { class: 'notice' }, h('b', {}, '這是對外公開的網站。'), h('p', {}, '發布後任何人都看得到，Google 和 AI 也會收錄。請確認數字有來源、照片裡可辨識的同學和攝影者都同意公開。')),
    h('label', { class: 'fld' }, h('span', { class: 'lab' }, '這次改了什麼（會記在修改紀錄）'), note));
  if (!st.me.can_publish) {
    dialog('發布', h('div', {}, h('p', {}, '發布要由會長或副會長按。'), keys.length ? h('p', {}, '目前有草稿還沒發布：', h('b', {}, names.join('、')), '。請告訴正副會你改了什麼，請他們看過預覽後發布。') : null), [{ label: '看預覽', run: () => { openPreview(); return true; } }, { label: '好', cls: 'primary', value: true }]);
    return;
  }
  const ok = await dialog('發布到 nccusa.tw', body, [
    { label: '先看預覽', run: () => { openPreview(); return false; } },
    { label: '取消', value: false },
    keys.length ? { label: '確定發布', cls: 'primary', run: () => { if (!note.value.trim()) { alert('請簡單寫一下這次改了什麼。'); return false; } return true; } } : null
  ].filter(Boolean));
  if (!ok) return;
  try {
    const r = await store.publish(note.value.trim());
    const all = await store.load(); ingest(all); renderAgain();
    if (r.demo) toast('試用模式：已經「發布」了，但真的網站不會變。', 'ok');
    else toast('已送出發布。網站大約 2～3 分鐘後更新，可以重新整理 nccusa.tw 看看。', 'ok');
  } catch (e) { alert('發布失敗：' + (e.message || e) + '\n\n草稿都還在。可以稍後再試，或請網站管理者看 GitHub 的「Actions」頁面。'); }
}

/* ======================= 預覽 ======================= */
function openPreview(anchor = '') {
  const payload = { at: Date.now(), docs: Object.fromEntries(Object.entries(st.docs).map(([k, d]) => [k, d.draft])) };
  try { localStorage.setItem('nccusa-site-preview', JSON.stringify(payload)); } catch (e) { alert('預覽資料太大，瀏覽器存不下。'); return; }
  const w = open('preview.html' + (anchor || ''), 'nccusa-preview');
  // 開不了新分頁（瀏覽器擋住、或在預覽框裡）就在同一頁打開，預覽頁上有「回後台」
  if (!w) { if (Object.keys(st.docs).some(isDirty) && !confirm('有修改還沒存。要先離開這頁去看預覽嗎？（沒存的修改會不見）')) return; location.href = 'preview.html?back=1' + (anchor || ''); }
}

/* ======================= 說明 ======================= */
function renderHelp(main) {
  put(main, h('div', { class: 'helpdoc' },
    h('h1', {}, '官網後台怎麼用'),
    h('h2', {}, '改文字'),
    h('ol', {}, h('li', {}, '左邊選要改的區塊，每一格上面都寫了它在網站上的哪裡。'), h('li', {}, '改完按右下角「存草稿」（或 Ctrl＋S）。草稿大家都看得到，但還不會出現在網站上。'), h('li', {}, '按上面的「看預覽」，會開一個新分頁，顯示發布後的樣子。'), h('li', {}, '會長或副會長按「發布」，大約 2～3 分鐘後 nccusa.tw 就會更新。')),
    h('h2', {}, '加照片'),
    h('ol', {}, h('li', {}, '攝影師把照片放進學生會雲端「官網圖庫」裡的活動資料夾（每個活動一個資料夾，檔名不用改）。請放 JPG，不要放 DNG 原始檔。'), h('li', {}, '到「照片庫」按「從雲端加照片」，選好照片加進來。'), h('li', {}, '每一張寫「這張照片在拍什麼」，確認攝影者和照片裡可辨識的同學都同意了，改成「可以公開」。'), h('li', {}, '回到要放照片的區塊，按「選照片」或「換一張」。')),
    h('h2', {}, '換照片、舊照片會怎樣'),
    h('p', {}, '網站上只會放「現在有用到」的照片。換掉的舊照片下次發布時會自動從網站撤下，雲端上的原檔不會被刪，照片庫裡也還在。不想再用的照片可以改成「不要用」。'),
    h('h2', {}, '改錯了怎麼辦'),
    h('p', {}, '每個區塊右上角有「修改紀錄」，可以拿回之前任何一次存過或發布過的版本。'),
    h('h2', {}, '寫的時候注意'),
    h('ul', {}, h('li', {}, '數字要有來源，不確定的先寫在「還沒確認的地方」。'), h('li', {}, '新聞標題照原文，不要改。'), h('li', {}, '用語照學生會文案規則：一篇裡「臺／台」統一、避免中國用語、不要中英夾雜。'), h('li', {}, '選舉期間官方內容保持中立。')),
    DEMO ? h('p', { class: 'notice' }, '你現在在試用模式：改的東西只存在這台電腦的瀏覽器裡，不會影響真的網站。右上角名字選單可以重設試用資料。') : null));
}

/* ======================= 開始 ======================= */
function ingest(rows) {
  for (const r of rows) st.docs[r.key] = { ...r, draft: clone(r.draft), saved: clone(r.draft) };
}
async function boot() {
  app.innerHTML = '<p class="loading">讀取中…</p>';
  try {
    st.me = await store.me();
    if (!st.me) { location.href = '/admin/?next=' + encodeURIComponent(location.pathname); return; }
    if (!st.me.can_edit) { app.innerHTML = '<div class="denied"><h1>這個帳號不能編輯官網</h1><p>官網後台開放給學生會幹部。如果你是幹部，請財務部在報帳系統「人員與權限」幫你開通帳號。</p><p><a href="/admin/">回幹部入口</a></p></div>'; return; }
    ingest(await store.load());
    try { st.X = await (await fetch(SITE_ROOT + 'img/index.json', { cache: 'no-cache' })).json(); } catch (_) { st.X = {}; }
  } catch (e) {
    app.innerHTML = `<div class="denied"><h1>讀不到官網內容</h1><p>${esc(e.message || e)}</p><p>請重新整理一次；如果還是不行，請聯絡網站管理者。</p></div>`;
    return;
  }
  shell();
  const want = location.hash.slice(1);
  go([...SECTIONS.map(s => s.id || s.key), 'library', 'help'].includes(want) ? want : 'hero');
}
boot();
