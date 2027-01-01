// 政大學生會 幹部入口（nccusa.tw/admin）系統櫥窗版，2026-12-12
// 用途：登入一次，看到自己能用的各系統；每扇「櫥窗」是那個系統的縮小樣子加上即時摘要，點進去就是那個系統。
// 登入和報帳系統、畢業領巾後台共用同一份登入狀態（同一個 Supabase 專案、同一個存放位置），
// 從這裡點進去不用再登入；在這裡登出，三邊一起登出。
// 權限沿用各系統原本的設定（沒有權限的系統不出現；讀不到的數字就不顯示，絕不填假數字）：
//   報帳系統：rb_profiles 自己那一列；報帳紀錄照 rb_records 的資料庫權限（本人看自己的、財會看全部）
//   領巾後台：gs_admin_whoami()、gs_admin_overview()、gs_admin_list_orders()（領巾後台原本就在用的）
//   官網內容：site_me()、site_load()（官網後台原本就在用的）；首頁照片直接讀現在線上的首頁
// 櫥窗的排法存在登入帳號的 user_metadata（Supabase 帳號本來就有的欄位，不改資料庫結構），
// 這台電腦另外留一份備份；兩邊都有時用比較新的那份。
// 加人、停用帳號、換屆，目前還是在報帳系統「人員與權限」處理（2026-12-28 起分段搬到這裡的「名冊」）。
(function () {
  'use strict';

  const SUPABASE_URL = 'https://api.nccusa.tw';
  const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoiYW5vbiIsImlzcyI6InN1cGFiYXNlIiwiaWF0IjoxNzk4MzQwNjU0LCJleHAiOjE5NTYwMjA2NTR9.o-6lQnB8RXzEKNEg6-QMYl1j8wCTuNtM2txl7uJBO1Q';   // 公開金鑰，本來就會出現在網頁上
  // 和報帳系統 assets/app.js 的 AUTH_KEY／PUBLIC_FLAG 一樣，改了這裡要一起改那邊和領巾後台
  const AUTH_KEY = 'nccusa-reimbursement-auth';
  const PUBLIC_FLAG = 'rb-public-computer';
  // 「用 Google 登入」試用中（說明見 /assets/google-login.js）
  const GOOGLE_CLIENT_ID = '1022079593950-e914avq2iv5u5a687ira7oa6s7a2e2kg.apps.googleusercontent.com';
  const GOOGLE_PILOT = false;   // 2026-12-27 會長決定開放給所有幹部
  // 財會管理員閒置 30 分鐘自動登出（和報帳系統一樣）
  const IDLE_LIMIT_MS = 30 * 60 * 1000;
  const FINANCE_ROLES = ['admin', 'finance', 'accountant'];
  const CONTACT = 'nccusa.info@gmail.com';
  const LAYOUT_META = 'nccusa_admin_layout';         // 存在帳號 user_metadata 裡的鍵
  const LAYOUT_LOCAL = 'nccusa-admin-layout:';       // 這台電腦的備份（後面接帳號 id）
  const REFRESH_MS = 60 * 1000;                      // 回到這個分頁時，超過一分鐘就重抓即時摘要

  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)];
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => '$' + Number(n || 0).toLocaleString('zh-TW');
  const md = (s) => {   // 2026-12-11 或時間字串 → 12/11（台北時間）
    if (!s) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;
    const d = new Date(s);
    if (isNaN(d)) return '';
    const t = new Date(d.getTime() + 8 * 3600 * 1000);
    return `${t.getUTCMonth() + 1}/${t.getUTCDate()}`;
  };
  const hm = (d) => d.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Taipei' });
  const itemOf = (acct) => { const s = String(acct || ''); const i = s.indexOf('｜'); return i >= 0 ? s.slice(i + 1) : s; };

  // 「公用電腦」登入時，登入狀態只存在這個分頁（關掉瀏覽器就登出）；和報帳系統同一套規則
  const isPublic = () => { try { return sessionStorage.getItem(PUBLIC_FLAG) === '1'; } catch (_) { return false; } };
  const authStorage = {
    getItem(k) { try { return sessionStorage.getItem(k) ?? localStorage.getItem(k); } catch (_) { return null; } },
    setItem(k, v) {
      try {
        if (isPublic()) { sessionStorage.setItem(k, v); localStorage.removeItem(k); }
        else localStorage.setItem(k, v);
      } catch (_) { /* 瀏覽器不給存就算了 */ }
    },
    removeItem(k) { try { sessionStorage.removeItem(k); localStorage.removeItem(k); } catch (_) { /* ignore */ } },
  };
  function setPublic(flag) {
    try { if (flag) sessionStorage.setItem(PUBLIC_FLAG, '1'); else sessionStorage.removeItem(PUBLIC_FLAG); } catch (_) { /* ignore */ }
  }

  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: AUTH_KEY, storage: authStorage },
  });

  let lastActive = Date.now();
  let me = null;   // { session, profile, scarfRole }

  // ---------- 各系統 ----------
  // show(me) 決定這個人看不看得到；w 是預設寬度（s＝三分之一、m＝一半、l＝三分之二）
  const active = (m) => !!(m.profile && m.profile.status === 'active');
  const SYSTEMS = [
    { id: 'site', name: '官網內容', href: '/admin/site/', w: 'l', blurb: '改官網上的文字和照片，正副會發布',
      show: (m) => active(m) && m.profile.department !== '學生議會' },
    { id: 'scarf-scan', name: '領巾領取掃描', href: '/scarf/preorder/admin/scan.html', w: 's', look: 'dark', blurb: '現場掃 QR code 或學生證核對領取',
      show: (m) => !!m.scarfRole },
    { id: 'scarf', name: '畢業領巾預購後台', href: '/scarf/preorder/admin/', w: 'm', blurb: '訂單、對帳、寄送、領取',
      show: (m) => !!m.scarfRole },
    { id: 'rb-admin', name: '財務後台', href: '/reimbursement/#/admin', w: 'm', blurb: '審核、撥款、預算、人員與權限',
      show: (m) => active(m) && FINANCE_ROLES.includes(m.profile.role) },
    { id: 'rb', name: '報帳系統', href: '/reimbursement/', w: 's', blurb: '登記報帳、查自己的報帳進度',
      act: { href: '/reimbursement/#/new', html: '＋登記<span class="sr">報帳</span>' },
      show: active },
    { id: 'council', name: '議會文件產生器', href: '/council-docs/', w: 's', blurb: '提案單、咨文、工作報告',
      show: active },
    { id: 'cinema', name: '聖誕露天電影院後台', href: '/xmas-cinema-2026/admin.html', w: 's', look: 'cinema', external: true,
      blurb: '帳號和這裡分開，另開分頁登入', show: active },
  ];
  const SYS = Object.fromEntries(SYSTEMS.map((s) => [s.id, s]));
  const WIDTHS = { s: '小', m: '中', l: '寬' };
  const WIDTH_SR = { s: '三分之一', m: '一半', l: '三分之二' };

  // ---------- 微縮畫面（d 是即時資料；undefined＝讀取中，{err}＝讀不到） ----------
  const sk = (cls) => `<span class="sk ${cls || ''}"></span>`;
  const MINI = {
    site(d) {
      const h = d && d.home;
      const hero = h && h.hero ? `<img src="${esc(h.hero)}" alt="" decoding="async">` : '';
      const copy = h && h.title ? `<b>${esc(h.title)}</b><span>${esc(h.lede)}</span>` : `${sk('sk-t sk-w')}${sk('sk-t')}`;
      // 近期概覽同一個活動常有好幾張，這裡每個活動只列一次
      const seen = new Set();
      const reel = h && h.reel ? h.reel.filter((r) => r.cap && !seen.has(r.cap) && seen.add(r.cap)).slice(0, 4) : [];
      const list = reel.length
        ? reel.map((r) => `<li>${r.src ? `<img src="${esc(r.src)}" alt="" loading="lazy" decoding="async">` : '<span class="ph"></span>'}<span>${esc(r.cap)}</span></li>`).join('')
        : [1, 2, 3].map(() => `<li>${sk('ph')}<span>${sk('sk-t')}</span></li>`).join('');
      const drafts = d && d.drafts ? `<span class="m-web-drafts">草稿 <b class="num">${d.drafts}</b> 段</span>` : '';
      return `<div class="m-web"><div class="m-web-hero">${hero}${drafts}<div class="m-web-copy">${copy}</div></div><ul class="m-web-reel">${list}</ul></div>`;
    },
    'scarf-scan'(d) {
      const ok = d && !d.err;
      const stat = (v, label, cls) => `<div class="m-scan-stat ${cls || ''}">${ok ? `<b class="num">${v}</b>` : d ? '<b class="m-dash">—</b>' : sk('sk-n')}<span>${label}</span></div>`;
      return `<div class="m-scan">
        <div class="m-scan-cam"><i></i><i></i><i></i><i></i><p>${ok && d.test ? '<span class="m-tag">測試模式</span>' : ''}<b>開啟相機</b><span>支援條碼槍</span></p></div>
        <div class="m-scan-side">${stat(ok && d.picked, '已領', '')}${stat(ok && d.wait, '待領', 'go')}</div></div>`;
    },
    scarf(d) {
      const ok = d && !d.err;
      const PILL = { paid: 'ok', picked_up: 'info', shipped: 'info', pending: 'wait', reported: 'wait', returned: 'bad', cancelled: 'bad', refunded: 'bad' };
      let body;
      if (!d) body = [1, 2].map(() => `<span>${sk('sk-t')}</span><span>${sk('sk-t')}</span><span>${sk('sk-t')}</span><span>${sk('sk-t')}</span>`).join('');
      else if (!ok) body = '<span class="full">讀不到訂單</span>';
      else if (!d.rows.length) body = '<span class="full">還沒有訂單</span>';
      else body = d.rows.map((r) => `<span class="mono">${esc(r.no)}</span><span>${r.members ? '會員價 ' : ''}${esc(r.qty)} 條・${r.delivery === 'ship' ? '7-11 寄送' : '自取'}</span><span class="r num">${money(r.total)}</span><span><i class="pill ${PILL[r.status] || ''}">${esc(r.label)}</i></span>`).join('');
      const kpi = ok ? `<span class="m-kpi">待對帳 <b class="num">${d.recon}</b></span>` : d ? '' : `<span class="m-kpi">待對帳 ${sk('sk-n sk-s')}</span>`;
      return `<div class="app m-gs"><div class="m-gs-bar"><span class="m-gs-brand"><span class="mark"></span><span>畢業領巾預購・後台</span></span>${ok && d.test ? '<span class="m-tag">測試模式</span>' : ''}${kpi}</div>
        <div class="m-tbl"><span class="th">單號</span><span class="th">方案／取貨</span><span class="th r">金額</span><span class="th">狀態</span>${body}</div></div>`;
    },
    'rb-admin'(d) {
      const ok = d && !d.err;
      const seg = ok ? `<span class="on">待審核 <b class="num">${d.wait}</b></span><span>待撥款 <b class="num">${d.pay}</b></span>`
        : d ? '' : `<span class="on">待審核 ${sk('sk-n sk-s')}</span><span>待撥款 ${sk('sk-n sk-s')}</span>`;
      let rows;
      if (!d) rows = [1, 2].map(() => `<div class="m-row"><span>${sk('sk-t')}</span><span>${sk('sk-t')}</span><span>${sk('sk-t')}</span></div>`).join('');
      else if (!ok) rows = '<div class="m-row"><span class="mt-empty">讀不到報帳資料</span></div>';
      else if (!d.rows.length) rows = '<div class="m-row"><span class="mt-empty">目前沒有待審核的報帳</span></div>';
      else rows = d.rows.map((r) => `<div class="m-row"><span class="dept">${esc(r.department || '—')}</span><span>${esc(itemOf(r.account_name))}</span><span class="amt num">${money(r.amount)}</span></div>`).join('');
      return `<div class="app m-rb"><div class="m-rb-head"><b>報帳總表</b><span class="m-seg">${seg}</span></div><div class="m-rows">${rows}</div></div>`;
    },
    rb(d) {
      const ok = d && !d.err;
      const ST = { submitted: ['待審核', 'wait'], approved: ['待撥款', 'info'], returned: ['退件待修改', 'bad'], done: ['已完成', 'ok'] };
      const head = ok ? `<span>進行中 <b class="num">${d.active}</b> 筆</span>` : d ? '' : `<span>${sk('sk-t sk-w')}</span>`;
      let rows;
      if (!d) rows = [1, 2].map(() => `<div class="m-row"><span>${sk('sk-t')}</span><span>${sk('sk-t')}</span></div>`).join('');
      else if (!ok) rows = '<div class="m-row"><span class="mt-empty">讀不到報帳紀錄</span></div>';
      else if (!d.rows.length) rows = '<div class="m-row"><span class="mt-empty">還沒有報帳紀錄</span></div>';
      else rows = d.rows.map((r) => { const s = ST[r.status] || [r.status, '']; return `<div class="m-row"><span>${esc(itemOf(r.account_name))}<small class="num">報帳日 ${md(r.reimbursement_date)}・${money(r.amount)}</small></span><span><i class="pill ${s[1]}">${esc(s[0])}</i></span></div>`; }).join('');
      return `<div class="app m-me"><div class="m-me-head"><b>我的報帳</b>${head}</div><div class="m-rows">${rows}</div></div>`;
    },
    council() {
      // 文字都取自議會文件產生器自己的「一般提案」範例
      const fld = (k, v) => `<div class="m-cd-fld"><b>${k}</b><span>${v}</span></div>`;
      const sec = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
      return `<div class="m-cd"><div class="m-cd-side"><div class="m-cd-chips"><span class="c-general">一般提案</span><span class="c-personnel">人事提案</span><span class="c-amend">修正法規</span><span class="c-letter">咨文</span><span class="c-report">工作報告</span></div>
        ${fld('樣板', '預算解凍')}${fld('提案人職稱', '學生會會長')}${fld('提案主旨', '提請解凍本會市集籌辦經費。')}</div>
        <div class="m-cd-paper"><b>國立政治大學學生會</b><b>學生議會提案單<span>（一般提案）</span></b><dl>${sec('提案主旨', '提請解凍本會第1類第8款第2科之市集籌辦經費。')}${sec('提案人', '學生會會長 ○○○')}${sec('連署人', '單位提案免連署。')}${sec('提案緣由及說明', '一、今本會附上更新之報價單，懇請委員會解凍。')}</dl></div></div>`;
    },
    cinema(d) {
      const photo = d && d.photo ? `<img src="${esc(d.photo)}" alt="" loading="lazy" decoding="async">` : '';
      return `<div class="m-cin">${photo}<p><b>聖誕露天電影院</b><span>管理後台</span></p><span class="m-cin-tag">獨立帳號，另開登入 ↗</span></div>`;
    },
  };

  // 每扇窗底下那一行字
  function statusOf(id, d) {
    const s = SYS[id];
    if (!LOAD[id] || id === 'cinema') return { text: s.blurb };
    if (d === undefined) return { text: '讀取中…' };
    if (d.err) return { text: '暫時讀不到即時資料', bad: true };
    switch (id) {
      case 'site': {
        if (d.drafts == null) return { text: s.blurb };
        const last = d.lastPub ? `，上次發布 ${md(d.lastPub.at)}` : '';
        return { text: (d.drafts ? `有 ${d.drafts} 段草稿還沒發布` : '草稿和網站一樣') + last };
      }
      case 'scarf-scan': return { text: `已領 ${d.picked} 筆，還有 ${d.wait} 筆待領${d.test ? '（測試模式）' : ''}` };
      case 'scarf': {
        const a = d.recon ? `${d.recon} 筆已回報轉帳、待對帳` : '沒有待對帳的訂單';
        return { text: a + (d.bank ? `，${d.bank} 筆款項待確認` : '') + (d.test ? '（測試模式）' : '') };
      }
      case 'rb-admin': return { text: `${d.wait} 筆待審核，${d.pay} 筆待撥款` };
      case 'rb': return { text: d.active ? `你有 ${d.active} 筆報帳進行中` : '目前沒有進行中的報帳' };
      default: return { text: s.blurb };
    }
  }

  // 窗格底部只補窗裡看不到的事（幾個字）；完整的一句話在 statusOf，給螢幕閱讀器
  function noteOf(id, d) {
    if (id === 'cinema') return { text: '' };   // 「獨立帳號，另開登入」窗裡已經寫了
    if (!LOAD[id] || d === undefined) return { text: '' };
    if (d.err) return { text: '讀不到即時資料', bad: true };
    if (id === 'site' && d.lastPub) return { text: `上次發布 ${md(d.lastPub.at)}` };
    if (id === 'scarf' && d.bank) return { text: `${d.bank} 筆款項待確認` };
    return { text: '' };
  }

  // ---------- 即時摘要 ----------
  async function rpcData(fn, args) {
    const { data, error } = await sb.rpc(fn, args);
    if (error) throw error;
    return data;
  }
  async function countOf(q) {
    const { count, error } = await q;
    if (error) throw error;
    return count || 0;
  }
  async function rowsOf(q) {
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  }
  let ovPromise = null;   // 兩扇領巾窗共用一次 gs_admin_overview
  let homePromise = null; // 官網、電影院兩扇窗共用一次首頁
  const overview = () => ovPromise || (ovPromise = rpcData('gs_admin_overview'));
  const ordersOf = (ov, st) => (ov && ov.by_status && ov.by_status[st] && ov.by_status[st].orders) || 0;

  // 讀現在線上的首頁，拿首頁照片、大標、副標和「近期概覽」前幾張（同一個網域，不另外存）
  async function fetchHome() {
    const res = await fetch('/', { cache: 'no-cache', credentials: 'same-origin' });
    if (!res.ok) throw new Error('首頁 ' + res.status);
    const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
    const base = location.origin + '/';
    const pick = (img, min) => {
      if (!img) return '';
      let best = null;
      for (const part of (img.getAttribute('srcset') || '').split(',')) {
        const [u, w] = part.trim().split(/\s+/);
        const n = parseInt(w, 10) || 0;
        if (u && n >= min && (!best || n < best.n)) best = { u, n };
      }
      const raw = best ? best.u : (img.getAttribute('src') || '');
      try {
        const url = new URL(raw, base);
        if (url.origin === location.origin || url.hostname === 'drive.google.com') return url.href;
      } catch (_) { /* 網址怪怪的就不用 */ }
      return '';
    };
    const h1 = $('.hero h1', doc);
    const lede = $('.hero .lede', doc);
    return {
      hero: pick($('.hero .slide img', doc), 640),
      title: h1 ? (h1.getAttribute('aria-label') || h1.textContent || '').trim() : '',
      lede: lede ? lede.textContent.trim() : '',
      reel: $$('#reel figure', doc).map((f) => ({ src: pick($('img', f), 320), big: pick($('img', f), 640), cap: (($('figcaption', f) || {}).textContent || '').trim() })),
    };
  }

  const homeOnce = () => homePromise || (homePromise = fetchHome());

  const LOAD = {
    // 電影院沒有接資料庫，只借官網近期概覽裡的電影院實拍照當底圖；找不到就只有墨綠底
    async cinema() {
      const h = await homeOnce();
      const r = ((h && h.reel) || []).find((x) => /電影院/.test(x.cap) && x.big);
      return { photo: r ? r.big : '' };
    },
    async site() {
      const [home, mine] = await Promise.allSettled([homeOnce(), rpcData('site_me')]);
      const out = { home: home.status === 'fulfilled' ? home.value : null, drafts: null, lastPub: null };
      if (mine.status === 'fulfilled' && mine.value && mine.value.can_edit) {
        const docs = await rpcData('site_load');
        let n = 0, last = null;
        for (const d of docs || []) {
          if (d.draft != null && JSON.stringify(d.draft) !== JSON.stringify(d.published)) n++;
          if (d.published_at && (!last || d.published_at > last.at)) last = { at: d.published_at, by: d.published_by_name };
        }
        out.drafts = n; out.lastPub = last;
      }
      if (!out.home && out.drafts == null) throw new Error('官網資料讀不到');
      return out;
    },
    async 'scarf-scan'() {
      const [ov, waiting] = await Promise.all([overview(), rpcData('gs_admin_list_orders', { p: { status: ['paid'], delivery: 'pickup', limit: 0 } })]);
      return { test: !!ov.test_mode, picked: ordersOf(ov, 'picked_up'), wait: (waiting && waiting.total) || 0 };
    },
    async scarf() {
      const [ov, list] = await Promise.all([overview(), rpcData('gs_admin_list_orders', { p: { limit: 2 } })]);
      return {
        test: !!ov.test_mode, recon: ordersOf(ov, 'reported'), bank: ov.bank_unmatched || 0,
        // 只拿單號、條數、取貨方式、金額、狀態；訂購人的姓名、電話、信箱不顯示
        rows: ((list && list.rows) || []).map((r) => ({ no: r.order_no, qty: r.qty, members: r.members, delivery: r.delivery, total: r.total, status: r.status, label: r.status_label })),
      };
    },
    async 'rb-admin'() {
      const head = () => sb.from('rb_records').select('id', { count: 'exact', head: true });
      const [wait, pay, rows] = await Promise.all([
        countOf(head().eq('status', 'submitted')),
        countOf(head().eq('status', 'approved')),
        rowsOf(sb.from('rb_records').select('department,account_name,amount,created_at').eq('status', 'submitted').order('created_at', { ascending: false }).limit(2)),
      ]);
      return { wait, pay, rows };
    },
    async rb() {
      const uid = me.session.user.id;
      const [act, rows] = await Promise.all([
        countOf(sb.from('rb_records').select('id', { count: 'exact', head: true }).eq('submitter_id', uid).in('status', ['submitted', 'approved', 'returned'])),
        rowsOf(sb.from('rb_records').select('status,account_name,amount,reimbursement_date,created_at').eq('submitter_id', uid).not('status', 'in', '(void,cancelled)').order('created_at', { ascending: false }).limit(2)),
      ]);
      return { active: act, rows };
    },
  };

  const DATA = {};
  let lastLoad = 0;
  let loadSeq = 0;

  function paint(id) {
    const li = $(`.win[data-id="${id}"]`, $('#wins'));
    if (!li) return;
    $('.mini', li).innerHTML = MINI[id](DATA[id]);
    const st = statusOf(id, DATA[id]);
    $('.win-status', li).textContent = st.text;
    const n = noteOf(id, DATA[id]);
    const note = $('.win-note', li);
    note.textContent = n.text;
    note.classList.toggle('bad', !!n.bad);
  }

  async function refreshData() {
    const seq = ++loadSeq;
    lastLoad = Date.now();
    ovPromise = null;
    homePromise = null;
    const ids = visibleIds().filter((id) => LOAD[id]);
    await Promise.all(ids.map((id) => LOAD[id]()
      .then((d) => { if (seq === loadSeq) DATA[id] = d; })
      .catch((err) => { if (seq === loadSeq && !DATA[id]) DATA[id] = { err: String((err && err.message) || err) }; })
      .finally(() => { if (seq === loadSeq) paint(id); })));
    if (seq !== loadSeq || !me) return;
    const st = $('#stamp');
    if (ids.length) { st.textContent = `即時摘要 ${hm(new Date())} 更新`; st.hidden = false; }
  }

  // ---------- 櫥窗排法 ----------
  const DEFAULT_LAYOUT = () => ({ v: 1, order: SYSTEMS.map((s) => s.id), w: Object.fromEntries(SYSTEMS.map((s) => [s.id, s.w])), t: 0 });
  function normalize(L) {
    const ids = SYSTEMS.map((s) => s.id);
    const order = [];
    if (L && Array.isArray(L.order)) for (const id of L.order) if (ids.includes(id) && !order.includes(id)) order.push(id);
    for (const id of ids) if (!order.includes(id)) order.push(id);
    const w = {};
    for (const id of ids) w[id] = L && L.w && WIDTHS[L.w[id]] ? L.w[id] : SYS[id].w;
    return { v: 1, order, w, t: Number(L && L.t) || 0 };
  }
  const localStore = () => (isPublic() ? sessionStorage : localStorage);
  function loadLayout() {
    const meta = me.session.user.user_metadata && me.session.user.user_metadata[LAYOUT_META];
    let local = null;
    try { local = JSON.parse(localStore().getItem(LAYOUT_LOCAL + me.session.user.id) || 'null'); } catch (_) { local = null; }
    const a = meta && typeof meta === 'object' ? meta : null;
    const pickL = a && local ? ((Number(local.t) || 0) > (Number(a.t) || 0) ? local : a) : (a || local);
    return normalize(pickL);
  }
  async function saveLayout(L) {
    const clean = normalize(L);
    clean.t = Date.now();
    try { localStore().setItem(LAYOUT_LOCAL + me.session.user.id, JSON.stringify(clean)); } catch (_) { /* 這台電腦不給存 */ }
    try {
      const { data, error } = await sb.auth.updateUser({ data: { [LAYOUT_META]: clean } });
      if (error) throw error;
      if (data && data.user && me) me.session = { ...me.session, user: data.user };
      return { layout: clean, synced: true };
    } catch (_) {
      return { layout: clean, synced: false };
    }
  }

  let layout = null;   // 存好的排法
  let draft = null;    // 編輯中的排法
  let editing = false;
  const cur = () => draft || layout;
  const visibleIds = () => cur().order.filter((id) => SYS[id] && SYS[id].show(me));

  function winHTML(s) {
    const ext = s.external ? ' target="_blank" rel="noopener"' : '';
    return `<li class="win${s.look ? ' ' + s.look : ''}" data-id="${s.id}">
      <div class="win-view"><div class="mini" aria-hidden="true"></div>${s.act ? `<a class="win-act" href="${s.act.href}">${s.act.html}</a>` : ''}</div>
      <div class="win-foot"><h2 class="win-name"><a class="win-link" href="${s.href}"${ext} aria-describedby="st-${s.id}">${esc(s.name)}${s.external ? '<span class="sr">（另開分頁）</span>' : ''}</a></h2>
        <span class="win-note" aria-hidden="true"></span><span class="win-arrow" aria-hidden="true">${s.external ? '↗' : '→'}</span>
        <p class="win-status sr" id="st-${s.id}"></p></div>
      <div class="win-tools" role="group" aria-label="${esc(s.name)}的位置和寬度">
        <span class="tb-group"><button class="tb" type="button" data-move="-1" aria-label="把${esc(s.name)}往前移">↑</button><button class="tb" type="button" data-move="1" aria-label="把${esc(s.name)}往後移">↓</button></span>
        <span class="tb-group tb-width" role="group" aria-label="${esc(s.name)}的寬度">${Object.entries(WIDTHS).map(([k, t]) => `<button class="tb" type="button" data-w="${k}" aria-pressed="false">${t}<span class="sr">（${WIDTH_SR[k]}）</span></button>`).join('')}</span>
        <span class="tb-label" aria-hidden="true">寬度</span>
      </div>
    </li>`;
  }

  const canDrag = () => window.matchMedia('(pointer: fine) and (min-width: 641px)').matches;

  function applyLayout() {
    const wins = $('#wins');
    const L = cur();
    const ids = visibleIds();
    ids.forEach((id, i) => {
      const li = $(`.win[data-id="${id}"]`, wins);
      if (!li) return;
      wins.appendChild(li);
      li.dataset.w = L.w[id];
      li.style.setProperty('--i', i);
      li.draggable = editing && canDrag();
      $('[data-move="-1"]', li).disabled = i === 0;
      $('[data-move="1"]', li).disabled = i === ids.length - 1;
      for (const b of $$('[data-w]', li)) if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', String(b.dataset.w === L.w[id]));
    });
    for (const a of $$('.win-link, .win-act', wins)) {
      if (editing) { a.setAttribute('tabindex', '-1'); a.setAttribute('aria-disabled', 'true'); }
      else { a.removeAttribute('tabindex'); a.removeAttribute('aria-disabled'); }
    }
  }

  function say(t) { const el = $('#sr-live'); el.textContent = ''; setTimeout(() => { el.textContent = t; }, 30); }

  function setEditing(on) {
    editing = on;
    $('#wins').classList.toggle('editing', on);
    $('#editbar').hidden = !on;
    $('#edit-toggle').setAttribute('aria-pressed', String(on));
    applyLayout();
  }
  function startEdit() {
    draft = normalize(layout);
    setEditing(true);
    const first = $('#wins .tb:not(:disabled)');
    if (first) first.focus();
    say('進入編輯櫥窗。');
  }
  function cancelEdit() {
    draft = null;
    setEditing(false);
    $('#edit-toggle').focus();
    say('已取消，排法沒有改。');
  }
  async function saveEdit() {
    const btn = $('#edit-save');
    btn.disabled = true; btn.textContent = '儲存中…';
    try {
      const r = await saveLayout(draft);
      layout = r.layout;
      draft = null;
      setEditing(false);
      $('#edit-toggle').focus();
      say(r.synced ? '已儲存，換電腦登入也是這個排法。' : '已存在這台電腦；同步到帳號沒有成功，換電腦會是原本的排法。');
      if (!r.synced) showStamp('排法只存在這台電腦（同步到帳號沒有成功）');
    } finally {
      btn.disabled = false; btn.textContent = '完成儲存';
    }
  }
  function showStamp(t) { const st = $('#stamp'); st.textContent = t; st.hidden = false; }

  function swap(a, b) {
    const o = draft.order;
    const i = o.indexOf(a), j = o.indexOf(b);
    if (i < 0 || j < 0 || i === j) return;
    [o[i], o[j]] = [o[j], o[i]];
  }
  function move(id, dir) {
    const ids = visibleIds();
    const i = ids.indexOf(id), j = i + dir;
    if (i < 0 || j < 0 || j >= ids.length) return;
    swap(id, ids[j]);
    applyLayout();
    const li = $(`.win[data-id="${id}"]`);
    const same = $(`[data-move="${dir}"]`, li);
    (same && !same.disabled ? same : $(`[data-move="${-dir}"]`, li)).focus();
    say(`${SYS[id].name}移到第 ${j + 1} 個，共 ${ids.length} 個。`);
  }
  function setWidth(id, w) {
    draft.w[id] = w;
    applyLayout();
    say(`${SYS[id].name}寬度改成${WIDTHS[w]}（${WIDTH_SR[w]}）。`);
  }

  function bindEditing() {
    const wins = $('#wins');
    $('#edit-toggle').addEventListener('click', () => (editing ? cancelEdit() : startEdit()));
    $('#edit-save').addEventListener('click', saveEdit);
    $('#edit-reset').addEventListener('click', () => {
      draft = DEFAULT_LAYOUT();
      applyLayout();
      say('已恢復預設排法；按「完成儲存」才會記住。');
    });
    document.addEventListener('keydown', (e) => { if (editing && e.key === 'Escape') cancelEdit(); });
    wins.addEventListener('click', (e) => {
      if (!editing) return;
      const a = e.target.closest('a');
      if (a) { e.preventDefault(); return; }
      const b = e.target.closest('button.tb');
      if (!b || b.disabled) return;
      const id = b.closest('.win').dataset.id;
      if (b.dataset.move) move(id, Number(b.dataset.move));
      else if (b.dataset.w) setWidth(id, b.dataset.w);
    });
    // 桌機拖曳：拖到另一扇窗上放開，兩扇對調
    let dragId = null;
    wins.addEventListener('dragstart', (e) => {
      const li = e.target.closest && e.target.closest('.win');
      if (!editing || !li || !li.draggable) { e.preventDefault(); return; }
      dragId = li.dataset.id;
      li.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', dragId); } catch (_) { /* ignore */ }
    });
    wins.addEventListener('dragover', (e) => {
      const li = e.target.closest && e.target.closest('.win');
      if (!dragId || !li || li.dataset.id === dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      for (const x of $$('.win.drop', wins)) if (x !== li) x.classList.remove('drop');
      li.classList.add('drop');
    });
    wins.addEventListener('dragleave', (e) => {
      const li = e.target.closest && e.target.closest('.win');
      if (li && !li.contains(e.relatedTarget)) li.classList.remove('drop');
    });
    wins.addEventListener('drop', (e) => {
      const li = e.target.closest && e.target.closest('.win');
      if (!dragId || !li || li.dataset.id === dragId) return;
      e.preventDefault();
      const other = li.dataset.id;
      swap(dragId, other);
      applyLayout();
      const ids = visibleIds();
      say(`${SYS[dragId].name}和${SYS[other].name}對調，現在是第 ${ids.indexOf(dragId) + 1} 個。`);
    });
    wins.addEventListener('dragend', () => {
      dragId = null;
      for (const x of $$('.win.dragging, .win.drop', wins)) x.classList.remove('dragging', 'drop');
    });
    window.matchMedia('(pointer: fine) and (min-width: 641px)').addEventListener('change', () => { if (editing) applyLayout(); });
  }

  // ---------- 畫面 ----------
  function show(view) {
    for (const id of ['view-loading', 'view-login', 'view-home', 'view-reset', 'view-cadre', 'view-account']) $('#' + id).hidden = id !== view;
    const home = view === 'view-home';
    $('#logout').hidden = !home && view !== 'view-cadre' && view !== 'view-account';
    $('#cadre-open').hidden = !home || !(me && me.cadre);
    $('#account-open').hidden = !home;
    $('#edit-toggle').hidden = !home || !visibleIds().length;
  }

  function greeting() {
    const h = Number(new Date().toLocaleString('en-US', { hour: 'numeric', hour12: false, timeZone: 'Asia/Taipei' })) % 24;
    return h < 5 ? '夜深了' : h < 11 ? '早安' : h < 18 ? '午安' : '晚安';
  }

  // 部門和職稱一樣（例如「會長」「會長」）或職稱已經包含部門時只寫一次
  function roleLine(p) {
    const d = String(p.department || '').trim();
    const pos = String(p.position || '').trim();
    if (!d || !pos) return d || pos;
    if (d === pos || pos.includes(d)) return pos;
    if (d.includes(pos)) return d;
    return `${d}・${pos}`;
  }

  function renderHome() {
    const p = me.profile;
    const name = (p && p.full_name) || (me.session.user.user_metadata && me.session.user.user_metadata.full_name) || me.session.user.email;
    $('#who-name').textContent = `${greeting()}，${name}`;
    $('#who-role').textContent = p ? roleLine(p) : me.session.user.email;

    const notice = $('#home-notice');
    notice.hidden = true;
    if (!p && !me.scarfRole) {
      notice.innerHTML = `這個帳號（${esc(me.session.user.email)}）還沒有幹部資料。請聯絡會長或部長幫你開通，開通後再回來。`;
      notice.hidden = false;
    } else if (p && p.status === 'pending') {
      notice.textContent = '你的帳號還在等財務部核准，核准後這裡就會出現可以用的系統。';
      notice.hidden = false;
    }

    renderHomeMfa();
    layout = loadLayout();
    draft = null;
    editing = false;
    for (const k of Object.keys(DATA)) delete DATA[k];
    const wins = $('#wins');
    const ids = visibleIds();
    wins.classList.remove('editing', 'settled');
    wins.innerHTML = ids.map((id) => winHTML(SYS[id])).join('');
    wins.hidden = !ids.length;
    $('#editbar').hidden = true;
    $('#edit-toggle').setAttribute('aria-pressed', 'false');
    $('#stamp').hidden = true;
    applyLayout();
    ids.forEach(paint);
    show('view-home');
    $('#who-name').focus({ preventScroll: true });
    setTimeout(() => wins.classList.add('settled'), 1400);
    refreshData();
  }

  async function loadMe(session) {
    const uid = session.user.id;
    const [prof, scarf, cadre] = await Promise.all([
      sb.from('rb_profiles').select('full_name,department,position,role,status').eq('id', uid).maybeSingle(),
      sb.rpc('gs_admin_whoami'),
      sb.rpc('cadre_can_manage'),   // 幹部名冊：會長、副會長、名冊管理員才看得到「名冊」按鈕（2026-12-28）
    ]);
    if (prof.error) throw prof.error;
    me = {
      session,
      profile: prof.data || null,
      scarfRole: (!scarf.error && scarf.data && scarf.data.role) || null,
      cadre: !cadre.error && cadre.data === true,
    };
  }

  async function enter(session) {
    show('view-loading');
    try {
      if (window.NccusaMfaGate && !(await window.NccusaMfaGate.check(sb))) { showLogin(''); return; }
      await loadMe(session);
      lastActive = Date.now();
      renderHome();
    } catch (err) {
      const m = err && err.message ? err.message : String(err);
      if (staleAuth(m)) { await logout(); loginError('登入已過期，請重新登入。'); return; }
      showLogin('讀取帳號資料失敗：' + m);
    }
  }

  // 瀏覽器裡留著的登入憑證已經不能用了（過期、或簽發它的鑰匙換過）：清掉、回登入畫面，不當成錯誤
  function staleAuth(m) { return /suitable key|wrong key|invalid jwt|jwt expired|invalid token|token is expired|signature/i.test(m || ''); }

  function loginError(msg) {
    const el = $('#login-err');
    el.textContent = msg || '';
    el.hidden = !msg;
    el.classList.remove('ok');
  }

  function showLogin(msg) {
    me = null;
    editing = false; draft = null;
    loadSeq++;
    show('view-login');
    loginError(msg);
    refreshGoogle();
  }

  // 「用 Google 登入」：勾「公用電腦」時不顯示（登出後瀏覽器還登入著他的 Google，下一個人可能一鍵登入成他）
  function refreshGoogle() {
    const G = window.NccusaGoogleLogin;
    const o = { box: $('#login-google'), or: $('#login-google-or'), note: $('#login-google-note') };
    if (window.NccusaLoginCaptcha) window.NccusaLoginCaptcha.mount($('#login-captcha'));
    if (!G || !o.box) return;
    if (!G.enabled(GOOGLE_CLIENT_ID, GOOGLE_PILOT)) { G.hide(o); return; }
    if ($('#login-public').checked) {
      G.hide(o);
      o.note.textContent = '公用電腦請用信箱和密碼登入：用 Google 登入的話，登出後這台電腦的瀏覽器還是登入著你的 Google 帳號。';
      o.note.hidden = false;
      return;
    }
    G.mount({
      ...o, sb, clientId: GOOGLE_CLIENT_ID, contact: CONTACT,
      before: () => setPublic(false),
      onDone: (session) => { loginError(''); enter(session); },
      onError: (msg) => loginError(msg),
    });
  }

  async function onLogin(e) {
    e.preventDefault();
    loginError('');
    const email = $('#login-email').value.trim();
    const password = $('#login-password').value;
    if (!email || !password) { loginError('請輸入信箱和密碼'); return; }
    const btn = $('#login-submit');
    btn.disabled = true; btn.textContent = '登入中…';
    try {
      setPublic($('#login-public').checked);
      const cap = window.NccusaLoginCaptcha;
      const captchaToken = cap ? await cap.token() : undefined;
      const { data, error } = await sb.auth.signInWithPassword({ email, password, options: { captchaToken } });
      if (cap) cap.reset();
      if (error) {
        loginError(/Invalid login/i.test(error.message) ? '信箱或密碼不對'
          : cap && cap.isError(error.message) ? cap.MSG
          : /banned/i.test(error.message) ? `這個帳號已停用，如有疑問請寄信到 ${CONTACT}`
          : /Email not confirmed/i.test(error.message) ? '這個信箱還沒完成驗證，請先到信箱點驗證連結'
          : '登入失敗：' + error.message);
        return;
      }
      $('#login-password').value = '';
      await enter(data.session);
    } finally {
      btn.disabled = false; btn.textContent = '登入';
    }
  }

  // ---------- 我的帳號：各系統身分、改密碼（2026-12-28 帳號改造第 4 步） ----------
  const RB_ROLE = { member: '一般成員', accountant: '會計', finance: '審核撥款', admin: '系統管理員' };
  const GS_ROLE = { admin: '系統管理員', finance: '對帳', scanner: '現場領取' };
  function accountPerm() {
    const p = me.profile;
    const ids = (me.session.user.identities || []).map((i) => i.provider);
    const login = [ids.includes('google') ? 'Google' : '', ids.includes('email') ? '信箱＋密碼' : ''].filter(Boolean).join('、') || '信箱＋密碼';
    const rows = [
      ['姓名', p ? `${esc(p.full_name)}<small>${esc(p.department)}${p.position && p.position !== p.department ? '・' + esc(p.position) : ''}</small>` : esc(me.session.user.email)],
      ['登入方式', `${esc(login)}<small>${esc(me.session.user.email)}</small>`],
      ['報帳系統', p ? (p.status === 'active' ? esc(RB_ROLE[p.role] || p.role) : p.status === 'pending' ? '等財務部核准' : '已停用') : '沒有'],
      ['預購系統', me.scarfRole ? esc(GS_ROLE[me.scarfRole] || me.scarfRole) : '沒有'],
      ['官網後台', p && p.status === 'active' ? (['會長', '副會長'].includes(p.department) ? '編輯、發布' : p.department === '學生議會' ? '沒有' : '編輯') : '沒有'],
    ];
    $('#acct-perm').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');
  }
  // ---------- 兩步驟驗證（第 7 步） ----------
  function mustMfa() {
    const p = me.profile;
    return Boolean((p && p.status === 'active' && (p.role === 'admin' || ['會長', '副會長'].includes(p.department))) || me.scarfRole === 'admin');
  }
  async function mfaFactors() {
    const { data, error } = await sb.auth.mfa.listFactors();
    if (error) throw error;
    const all = (data && data.totp) || [];
    // 上次開到一半沒完成的先清掉
    for (const f of all.filter((x) => x.status !== 'verified')) { try { await sb.auth.mfa.unenroll({ factorId: f.id }); } catch (_) { /* ignore */ } }
    return all.filter((x) => x.status === 'verified');
  }
  function mfaError(msg) { const el = $('#mfa-err'); el.textContent = msg || ''; el.hidden = !msg; }
  async function renderMfa() {
    const box = $('#mfa-state');
    mfaError('');
    box.innerHTML = '<p class="cd-empty">載入中…</p>';
    $('#acct-mfa').classList.toggle('must', mustMfa());
    let factors;
    try { factors = await mfaFactors(); } catch (e) { box.innerHTML = ''; mfaError('讀不到設定：' + (e.message || e)); return; }
    if (factors.length) {
      box.innerHTML = `<div class="mfa-on"><span class="tag tag-ok">已開啟</span><span>${esc(new Date(factors[0].created_at).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' }))} 開的</span><button type="button" class="btn btn-ghost" id="mfa-off">關閉</button></div>
        ${mustMfa() ? '<p class="acct-note">你是系統管理員，請不要關閉。</p>' : ''}`;
      $('#mfa-off').addEventListener('click', () => mfaDisable(factors[0]));
    } else {
      box.innerHTML = `<p class="acct-note">還沒開。手機先裝一個驗證器 App（Google Authenticator、Microsoft Authenticator 都可以）。</p>
        <button type="button" class="btn btn-primary btn-auto" id="mfa-on">開啟兩步驟驗證</button>`;
      $('#mfa-on').addEventListener('click', mfaEnroll);
    }
  }
  async function mfaEnroll() {
    mfaError('');
    const box = $('#mfa-state');
    let enrolled;
    try {
      const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: '幹部帳號', issuer: '政大學生會' });
      if (error) throw error;
      enrolled = data;
    } catch (e) { mfaError('開啟失敗：' + (e.message || e)); return; }
    box.innerHTML = `<p class="acct-note">1. 用驗證器 App 掃這個 QR code，或手動輸入下面那串金鑰。</p>
      <img class="mfa-qr" alt="兩步驟驗證 QR code" src="${esc(enrolled.totp.qr_code)}">
      <div class="mfa-secret">${esc(enrolled.totp.secret)}</div>
      <p class="acct-note">2. 輸入 App 顯示的 6 碼，確認設定成功。</p>
      <form id="mfa-form" novalidate>
        <label class="field">6 位數驗證碼<input id="mfa-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
        <div class="cd-btns"><button type="button" class="btn btn-ghost" id="mfa-cancel">取消</button><button type="submit" class="btn btn-primary btn-auto">確認開啟</button></div>
      </form>`;
    $('#mfa-code').focus();
    $('#mfa-cancel').addEventListener('click', async () => { try { await sb.auth.mfa.unenroll({ factorId: enrolled.id }); } catch (_) { /* ignore */ } renderMfa(); });
    $('#mfa-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = $('#mfa-code').value.replace(/\D/g, '');
      if (code.length !== 6) { mfaError('驗證碼是 6 位數字'); return; }
      const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
      try {
        const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: enrolled.id, code });
        if (error) { mfaError(/invalid|expired|not valid/i.test(error.message) ? '驗證碼不對或已過期，請看 App 上最新的那組' : error.message); return; }
        await renderMfa();
        renderHomeMfa();
        const el = $('#acct-err'); el.textContent = '兩步驟驗證已開啟。下次用密碼登入會多問一次 6 碼。'; el.hidden = false; el.classList.add('ok');
      } finally { btn.disabled = false; }
    });
  }
  async function mfaDisable(factor) {
    mfaError('');
    const box = $('#mfa-state');
    box.innerHTML = `<p class="acct-note">關閉前先輸入一次 App 上的 6 碼。</p>
      <form id="mfa-form" novalidate>
        <label class="field">6 位數驗證碼<input id="mfa-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
        <div class="cd-btns"><button type="button" class="btn btn-ghost" id="mfa-cancel">取消</button><button type="submit" class="btn btn-primary btn-auto">確認關閉</button></div>
      </form>`;
    $('#mfa-code').focus();
    $('#mfa-cancel').addEventListener('click', renderMfa);
    $('#mfa-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = $('#mfa-code').value.replace(/\D/g, '');
      if (code.length !== 6) { mfaError('驗證碼是 6 位數字'); return; }
      const btn = e.target.querySelector('[type=submit]'); btn.disabled = true;
      try {
        const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
        if (!aal || aal.currentLevel !== 'aal2') {
          const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
          if (error) { mfaError(/invalid|expired|not valid/i.test(error.message) ? '驗證碼不對或已過期' : error.message); return; }
        }
        const { error: uErr } = await sb.auth.mfa.unenroll({ factorId: factor.id });
        if (uErr) { mfaError('關閉失敗：' + uErr.message); return; }
        await renderMfa();
        renderHomeMfa();
      } finally { btn.disabled = false; }
    });
  }
  // 首頁紅字：必須開但還沒開
  async function renderHomeMfa() {
    const el = $('#home-mfa');
    el.hidden = true;
    if (!me || !mustMfa()) return;
    try {
      const { data } = await sb.auth.mfa.listFactors();
      const on = ((data && data.totp) || []).some((f) => f.status === 'verified');
      if (!on) { el.innerHTML = '你是系統管理員，必須開啟兩步驟驗證。到 <a href="#" id="home-mfa-go">我的帳號</a> 開，大約 1 分鐘。'; el.hidden = false; $('#home-mfa-go').addEventListener('click', openAccount); }
    } catch (_) { /* ignore */ }
  }

  function openAccount(e) {
    if (e) e.preventDefault();
    accountPerm();
    renderMfa();
    $('#acct-pw').value = ''; $('#acct-pw2').value = '';
    const el = $('#acct-err'); el.hidden = true; el.classList.remove('ok');
    show('view-account');
  }
  async function onAccountSave(e) {
    e.preventDefault();
    const el = $('#acct-err'); el.hidden = true; el.classList.remove('ok');
    const pw = $('#acct-pw').value;
    const fail = (m) => { el.textContent = m; el.hidden = false; };
    if (pwProblem(pw)) return fail(pwProblem(pw));
    if (pw !== $('#acct-pw2').value) return fail('兩次輸入的密碼不一樣');
    const btn = $('#acct-save'); btn.disabled = true; btn.textContent = '更新中…';
    try {
      const { error } = await sb.auth.updateUser({ password: pw });
      if (error) {
        if (/different from the old/i.test(error.message)) return fail('新密碼不能和舊密碼一樣');
        if (/reauthenticat|recent/i.test(error.message)) return fail('為了安全，請先登出再用密碼登入一次，再來改密碼');
        return fail('密碼更新失敗：' + error.message);
      }
      $('#acct-pw').value = ''; $('#acct-pw2').value = '';
      el.textContent = '密碼已更新。三個後台都用這組新密碼。'; el.hidden = false; el.classList.add('ok');
    } finally { btn.disabled = false; btn.textContent = '更新密碼'; }
  }

  // ---------- 忘記密碼（2026-12-28 從報帳系統搬過來，後端同一支 rb-api） ----------
  const RB_API = SUPABASE_URL + '/functions/v1/rb-api';
  async function rbApi(action, payload) {
    let res;
    try {
      res = await fetch(RB_API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY },
        body: JSON.stringify({ action, ...payload }),
      });
    } catch (_) { throw new Error('連不上伺服器，請檢查網路後再試'); }
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || '系統發生錯誤，請稍後再試');
    return d;
  }
  // 新密碼的規則，和報帳系統 app.js、後端 rb-api 的 checkPassword 一樣
  function pwProblem(pw) {
    if (pw.length < 10) return '密碼至少需要 10 個字元';
    if (pw.length > 72) return '密碼最多 72 個字元';
    if (/^\d+$/.test(pw)) return '密碼不能全部是數字，請加上英文字母';
    return '';
  }
  function resetError(which, msg) {
    const el = $(which);
    el.textContent = msg || '';
    el.hidden = !msg;
  }
  let resetEmail = '';
  function openReset(e) {
    if (e) e.preventDefault();
    resetEmail = '';
    $('#reset-email').value = $('#login-email').value.trim();
    $('#reset-code').value = ''; $('#reset-pw').value = ''; $('#reset-pw2').value = '';
    resetError('#reset-err', ''); resetError('#reset-err2', '');
    $('#reset-step1').hidden = false; $('#reset-step2').hidden = true;
    show('view-reset');
    if (window.NccusaLoginCaptcha) window.NccusaLoginCaptcha.mount($('#reset-captcha'));
    $('#reset-email').focus();
  }
  async function onResetSend(e) {
    e.preventDefault();
    resetError('#reset-err', '');
    const email = $('#reset-email').value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { resetError('#reset-err', '請填正確的信箱'); return; }
    const btn = $('#reset-send');
    btn.disabled = true; btn.textContent = '寄送中…';
    const cap = window.NccusaLoginCaptcha;
    try {
      const captchaToken = cap ? await cap.token() : undefined;
      let r;
      try { r = await rbApi('reset-request', { email, captchaToken }); } finally { if (cap) cap.reset(); }   // 一個驗證碼只能用一次
      resetEmail = email;
      $('#reset-sent-to').textContent = email;
      $('#reset-step1').hidden = true; $('#reset-step2').hidden = false;
      $('#reset-code').focus();
      void r;
    } catch (err) {
      resetError('#reset-err', cap && cap.isError(err.message) ? cap.MSG : err.message);
    } finally {
      btn.disabled = false; btn.textContent = '寄驗證碼';
    }
  }
  async function onResetConfirm(e) {
    e.preventDefault();
    resetError('#reset-err2', '');
    const code = $('#reset-code').value.normalize('NFKC').replace(/\s/g, '');
    const pw = $('#reset-pw').value;
    if (!/^\d{6}$/.test(code)) { resetError('#reset-err2', '驗證碼是 6 位數字'); $('#reset-code').focus(); return; }
    if (pwProblem(pw)) { resetError('#reset-err2', pwProblem(pw)); $('#reset-pw').focus(); return; }
    if (pw !== $('#reset-pw2').value) { resetError('#reset-err2', '兩次輸入的密碼不一樣'); $('#reset-pw2').focus(); return; }
    const btn = $('#reset-confirm');
    btn.disabled = true; btn.textContent = '更新中…';
    try {
      await rbApi('reset-confirm', { email: resetEmail, code, newPassword: pw });
      $('#login-email').value = resetEmail;
      $('#login-password').value = '';
      showLogin('');
      const el = $('#login-err');
      el.textContent = '密碼已更新，請用新密碼登入。三個後台都用這組。';
      el.hidden = false; el.classList.add('ok');
      $('#login-password').focus();
    } catch (err) {
      resetError('#reset-err2', err.message);
    } finally {
      btn.disabled = false; btn.textContent = '更新密碼';
    }
  }

  async function logout() {
    try { await sb.auth.signOut(); } catch (_) { /* 網路斷了也照樣清掉本機的登入狀態 */ }
    authStorage.removeItem(AUTH_KEY);
    setPublic(false);
    showLogin('');
  }

  // ---------- 開始 ----------
  async function boot() {
    $('#login-form').addEventListener('submit', onLogin);
    if (window.NccusaCadre) {
      window.NccusaCadre.init({ sb, $, esc, back: () => renderHome(), apiUrl: SUPABASE_URL, apiKey: SUPABASE_KEY });
      $('#cadre-open').addEventListener('click', () => { show('view-cadre'); window.NccusaCadre.open(me); });
    }
    $('#reset-open').addEventListener('click', openReset);
    $('#account-open').addEventListener('click', openAccount);
    $('#account-back').addEventListener('click', (e) => { e.preventDefault(); renderHome(); });
    $('#acct-form').addEventListener('submit', onAccountSave);
    $('#reset-back').addEventListener('click', (e) => { e.preventDefault(); showLogin(''); });
    $('#reset-form1').addEventListener('submit', onResetSend);
    $('#reset-form2').addEventListener('submit', onResetConfirm);
    $('#login-public').addEventListener('change', refreshGoogle);
    $('#logout').addEventListener('click', logout);
    bindEditing();
    for (const ev of ['pointerdown', 'keydown', 'scroll', 'touchstart']) {
      window.addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true });
    }
    setInterval(() => {
      if (me && me.profile && FINANCE_ROLES.includes(me.profile.role) && Date.now() - lastActive > IDLE_LIMIT_MS) {
        logout().then(() => loginError('閒置超過 30 分鐘，為了安全已自動登出。'));
      }
    }, 60 * 1000);
    // 回到這個分頁時，即時摘要超過一分鐘就重抓（編輯中不動）
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && me && !editing && Date.now() - lastLoad > REFRESH_MS) refreshData();
    });

    // 在別的分頁（報帳系統、領巾後台）登出時，這裡也跟著回到登入畫面
    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' && me) showLogin('');
      if ((event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') && me && session) me.session = session;
    });

    let session = null;
    try { session = (await sb.auth.getSession()).data.session; }
    catch (err) { if (!staleAuth(err && err.message)) throw err; authStorage.removeItem(AUTH_KEY); }
    if (session) await enter(session);
    else showLogin('');
  }

  boot().catch((err) => showLogin('載入失敗：' + (err && err.message ? err.message : err)));
})();
