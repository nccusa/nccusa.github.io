// 政大學生會 幹部入口（nccusa.tw/admin）簡單版，2026-12-10
// 用途：登入一次，看到自己能用的各系統入口。這頁本身不存任何資料。
// 登入和報帳系統、畢業領巾後台共用同一份登入狀態（同一個 Supabase 專案、同一個存放位置），
// 從這裡點進去不用再登入；在這裡登出，三邊一起登出。
// 權限沿用各系統原本的設定：
//   報帳系統：rb_profiles 自己那一列（資料庫權限只讓本人讀自己的）
//   領巾後台：gs_admin_whoami()（回傳自己在領巾後台的角色）
// 加人、停用帳號、換屆，還是在報帳系統「人員與權限」處理。
(function () {
  'use strict';

  const SUPABASE_URL = 'https://elcphnjrswnclggxjlbd.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_kULscWLJwcFp4rNsN-0YVg_bp7OLCRK';   // 公開金鑰，本來就會出現在網頁上
  // 和報帳系統 assets/app.js 的 AUTH_KEY／PUBLIC_FLAG 一樣，改了這裡要一起改那邊和領巾後台
  const AUTH_KEY = 'nccusa-reimbursement-auth';
  const PUBLIC_FLAG = 'rb-public-computer';
  // 「用 Google 登入」試用中（說明見 /assets/google-login.js）
  const GOOGLE_CLIENT_ID = '1022079593950-e914avq2iv5u5a687ira7oa6s7a2e2kg.apps.googleusercontent.com';
  const GOOGLE_PILOT = true;
  // 財會管理員閒置 30 分鐘自動登出（和報帳系統一樣）
  const IDLE_LIMIT_MS = 30 * 60 * 1000;
  const FINANCE_ROLES = ['admin', 'finance', 'accountant'];
  const CONTACT = 'nccusa.info@gmail.com';

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 「公用電腦」登入時，登入狀態只存在這個分頁（關掉瀏覽器就登出）；和報帳系統同一套規則
  const authStorage = {
    getItem(k) { try { return sessionStorage.getItem(k) ?? localStorage.getItem(k); } catch (_) { return null; } },
    setItem(k, v) {
      try {
        if (sessionStorage.getItem(PUBLIC_FLAG) === '1') { sessionStorage.setItem(k, v); localStorage.removeItem(k); }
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

  // ---------- 各系統入口 ----------
  // show(me) 決定這個人看不看得到；href 都是同一個網域底下的路徑
  const SYSTEMS = [
    { id: 'rb', name: '報帳系統', desc: '登記報帳、查看自己的報帳紀錄', href: '/reimbursement/', icon: 'receipt',
      show: (m) => m.profile && m.profile.status === 'active' },
    { id: 'rb-admin', name: '財務後台', desc: '審核、核銷、預算、人員與權限', href: '/reimbursement/#/admin', icon: 'ledger',
      show: (m) => m.profile && m.profile.status === 'active' && FINANCE_ROLES.includes(m.profile.role) },
    { id: 'scarf', name: '畢業領巾預購後台', desc: '訂單、對帳、寄送、領取', href: '/scarf/preorder/admin/', icon: 'scarf',
      show: (m) => !!m.scarfRole },
    { id: 'scarf-scan', name: '領巾領取掃描', desc: '現場掃 QR code 核對領取', href: '/scarf/preorder/admin/scan.html', icon: 'scan',
      show: (m) => !!m.scarfRole },
    { id: 'site', name: '官網內容', desc: '改官網上的文字和照片，正副會發布', href: '/admin/site/', icon: 'site',
      show: (m) => m.profile && m.profile.status === 'active' && m.profile.department !== '學生議會' },
    { id: 'council', name: '議會文件產生器', desc: '提案單、咨文、工作報告', href: '/council-docs/', icon: 'doc',
      show: (m) => m.profile && m.profile.status === 'active' },
  ];
  const OTHERS = [
    { name: '聖誕露天電影院後台', desc: '帳號另外管理，要另外登入', href: '/xmas-cinema-2026/admin.html' },
  ];

  const ICONS = {
    receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
    ledger: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h8M8 11h8M8 15h5"/><path d="M15.5 15.5l1.5 1.5 3-3"/>',
    scarf: '<path d="M7 3c0 6 3 8 5 8s5-2 5-8"/><path d="M9.5 10.5L7 21l3-1 2 1.5L13.5 11"/><path d="M14.5 10.5L17 21l-3-1"/>',
    scan: '<path d="M4 8V5a1 1 0 011-1h3M16 4h3a1 1 0 011 1v3M20 16v3a1 1 0 01-1 1h-3M8 20H5a1 1 0 01-1-1v-3"/><path d="M7 12h10"/>',
    doc: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
    site: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18"/><circle cx="9" cy="14.5" r="2"/><path d="M13 13h5M13 16h3"/>',
  };
  const icon = (k) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[k] || ''}</svg>`;

  // ---------- 畫面 ----------
  function show(view) {
    for (const id of ['view-loading', 'view-login', 'view-home']) $('#' + id).hidden = id !== view;
  }

  function greeting() {
    const h = new Date().getHours();
    return h < 5 ? '夜深了' : h < 11 ? '早安' : h < 18 ? '午安' : '晚安';
  }

  function renderHome() {
    const p = me.profile;
    const name = (p && p.full_name) || (me.session.user.user_metadata && me.session.user.user_metadata.full_name) || me.session.user.email;
    $('#who-name').textContent = `${greeting()}，${name}`;
    $('#who-role').textContent = p ? [p.department, p.position].filter(Boolean).join('・') : me.session.user.email;

    const notice = $('#home-notice');
    notice.hidden = true;
    if (!p && !me.scarfRole) {
      notice.innerHTML = `這個帳號（${esc(me.session.user.email)}）還沒有幹部資料。第一次使用請先到 <a href="/reimbursement/">報帳系統</a> 按「建立帳號」，等核准後再回來。`;
      notice.hidden = false;
    } else if (p && p.status === 'pending') {
      notice.textContent = '你的帳號還在等財務部核准，核准後這裡就會出現可以用的系統。';
      notice.hidden = false;
    }

    const list = SYSTEMS.filter((s) => s.show(me));
    $('#tiles').innerHTML = list.map((s, i) => `
      <a class="tile" href="${s.href}" style="--i:${i}">
        <span class="tile-icon">${icon(s.icon)}</span>
        <span class="tile-text"><span class="tile-name">${esc(s.name)}</span><span class="tile-desc">${esc(s.desc)}</span></span>
        <span class="tile-go" aria-hidden="true">→</span>
      </a>`).join('');
    $('#tiles').hidden = !list.length;

    const showOthers = p && p.status === 'active';
    $('#others').hidden = !showOthers;
    if (showOthers) {
      $('#others-list').innerHTML = OTHERS.map((o) => `<li><a href="${o.href}">${esc(o.name)}</a><span>${esc(o.desc)}</span></li>`).join('');
    }
    show('view-home');
    $('#who-name').focus({ preventScroll: true });
  }

  async function loadMe(session) {
    const uid = session.user.id;
    const [prof, scarf] = await Promise.all([
      sb.from('rb_profiles').select('full_name,department,position,role,status').eq('id', uid).maybeSingle(),
      sb.rpc('gs_admin_whoami'),
    ]);
    if (prof.error) throw prof.error;
    me = {
      session,
      profile: prof.data || null,
      scarfRole: (!scarf.error && scarf.data && scarf.data.role) || null,
    };
  }

  async function enter(session) {
    show('view-loading');
    try {
      await loadMe(session);
      lastActive = Date.now();
      renderHome();
    } catch (err) {
      showLogin('讀取帳號資料失敗：' + (err && err.message ? err.message : err));
    }
  }

  function loginError(msg) {
    const el = $('#login-err');
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function showLogin(msg) {
    me = null;
    show('view-login');
    loginError(msg);
    refreshGoogle();
  }

  // 「用 Google 登入」：勾「公用電腦」時不顯示（登出後瀏覽器還登入著他的 Google，下一個人可能一鍵登入成他）
  function refreshGoogle() {
    const G = window.NccusaGoogleLogin;
    const o = { box: $('#login-google'), or: $('#login-google-or'), note: $('#login-google-note') };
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
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        loginError(/Invalid login/i.test(error.message) ? '信箱或密碼不對'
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

  async function logout() {
    try { await sb.auth.signOut(); } catch (_) { /* 網路斷了也照樣清掉本機的登入狀態 */ }
    authStorage.removeItem(AUTH_KEY);
    setPublic(false);
    showLogin('');
  }

  // ---------- 開始 ----------
  async function boot() {
    $('#login-form').addEventListener('submit', onLogin);
    $('#login-public').addEventListener('change', refreshGoogle);
    $('#logout').addEventListener('click', logout);
    for (const ev of ['pointerdown', 'keydown', 'scroll', 'touchstart']) {
      window.addEventListener(ev, () => { lastActive = Date.now(); }, { passive: true });
    }
    setInterval(() => {
      if (me && me.profile && FINANCE_ROLES.includes(me.profile.role) && Date.now() - lastActive > IDLE_LIMIT_MS) {
        logout().then(() => loginError('閒置超過 30 分鐘，為了安全已自動登出。'));
      }
    }, 60 * 1000);

    // 在別的分頁（報帳系統、領巾後台）登出時，這裡也跟著回到登入畫面
    sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' && me) showLogin('');
      if (event === 'TOKEN_REFRESHED' && me && session) me.session = session;
    });

    const { data } = await sb.auth.getSession();
    if (data.session) await enter(data.session);
    else showLogin('');
  }

  boot().catch((err) => showLogin('載入失敗：' + (err && err.message ? err.message : err)));
})();
