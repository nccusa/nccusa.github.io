// 政大學生會 幹部入口：幹部名冊（2026-12-28，帳號改造第 2 步）
// 名冊是「誰是現任幹部」的來源：姓名、信箱、屆、部門、職位、登入方式、狀態、校外註記。
// 各系統的權限（報帳角色、預購角色、官網編輯／發布）各自管，這裡只唯讀顯示，讓管理員一眼看到一個人在三個系統的身分。
// 誰能進：會長、副會長，和會長指定的名冊管理員（資料庫函式 cadre_can_manage 決定）。
// 第 2 步只改名冊本身；停用後鎖登入帳號、各系統連動、Google 自動開通，是第 3 到第 5 步。
(function () {
  'use strict';
  let sb, $, esc, back, me, apiUrl, apiKey;
  let rows = [];
  let canAppoint = false;
  const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);   // 臺灣日期

  const DEPARTMENTS = ['會長', '副會長', '研學會', '秘書部', '財務部', '公關部', '權益部', '活動部',
    '學術部', '社團部', '國際事務部', '會計單位', '選委會', '學生議會', '評委會'];
  function positionsOf(dept) {
    if (dept === '會長') return ['會長'];
    if (dept === '副會長') return ['副會長'];
    if (dept === '學生議會') return ['議長', '副議長', '秘書長', '議員', '秘書處'];
    if (dept === '評委會' || dept === '選委會') return ['主委', '副主委', '委員'];
    if (DEPARTMENTS.includes(dept)) return ['部長', '次長', '部員'];
    return [];
  }
  const STATUS = { active: ['使用中', 'ok'], handover: ['交接中', 'wait'], disabled: ['停用', 'bad'] };
  const KIND = { school: '學校 Google', email: '一般信箱' };
  const RB = { member: '一般成員', accountant: '會計', finance: '審核撥款', admin: '系統管理員' };
  const GS = { admin: '系統管理員', finance: '對帳', scanner: '現場領取' };
  const SITE = { admin: '系統管理員', publish: '發布', edit: '編輯', none: '不能進' };
  const FIELD = { full_name: '姓名', email: '信箱', term: '屆', department: '部門', position: '職位', login_kind: '登入方式',
    external: '校外', external_reason: '校外理由', expires_on: '到期日', note: '備註', status: '狀態', disabled_reason: '停用原因', is_director_admin: '名冊管理員' };

  const fmtDate = (s) => s ? new Date(s).toLocaleString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  const errMsg = (e) => (e && e.message ? e.message : String(e)).replace(/^[A-Z0-9]+:\s*/, '');

  function err(msg) {
    const el = $('#cd-err');
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  async function rpc(fn, args) {
    const { data, error } = await sb.rpc(fn, args || {});
    if (error) throw new Error(errMsg(error));
    return data;
  }

  // ---------- 開通（第 3 步，後端 cadre-api）----------
  async function api(action, payload) {
    const { data } = await sb.auth.getSession();
    const token = data && data.session && data.session.access_token;
    if (!token) throw new Error('登入已失效，請重新登入');
    let res;
    try {
      res = await fetch(apiUrl + '/functions/v1/cadre-api', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: apiKey, Authorization: 'Bearer ' + token },
        body: JSON.stringify({ action, ...payload }),
      });
    } catch (_) { throw new Error('連不上伺服器，請檢查網路後再試'); }
    const d = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(d.error || '操作失敗');
    return d;
  }
  async function provision(ids) {
    const d = await api('provision', { ids });
    for (const x of d.results || []) {
      const r = rows.find((y) => y.id === x.id);
      if (r && x.ok && x.user_id) { r.user_id = x.user_id; if (!r.rb_role) { r.rb_role = 'member'; r.rb_status = 'active'; r.site_edit = r.department !== '學生議會'; r.site_role = r.department === '學生議會' ? 'none' : 'edit'; } }
    }
    render();
    return d;
  }
  function provisionSummary(d, names) {
    const failed = (d.results || []).filter((x) => !x.ok);
    const parts = [];
    if (d.ok) parts.push(`開通 ${d.ok} 人`);
    if (d.already) parts.push(`${d.already} 人本來就有帳號`);
    if (failed.length) parts.push(`${failed.length} 人失敗：` + failed.map((x) => `${names[x.id] || ''}（${x.error}）`).join('；'));
    return parts.join('，');
  }
  async function provisionRows(list) {
    const todo = list.filter((r) => !r.user_id && r.status !== 'disabled');
    if (!todo.length) return;
    const names = Object.fromEntries(todo.map((r) => [r.id, r.full_name]));
    try {
      const d = await provision(todo.map((r) => r.id));
      const failed = (d.results || []).filter((x) => !x.ok);
      if (failed.length) err(provisionSummary(d, names)); else toast(provisionSummary(d, names) + '。學校 Google 直接登入；一般信箱的人用「忘記密碼」設密碼');
    } catch (e) { err('開通失敗：' + errMsg(e)); }
  }

  // ---------- 列表 ----------
  function systems(r) {
    const out = [];
    if (r.rb_role) out.push(`報帳：${RB[r.rb_role] || r.rb_role}${r.rb_status && r.rb_status !== 'active' ? `（${r.rb_status === 'disabled' ? '已停用' : '待核准'}）` : ''}`);
    if (r.gs_role) out.push(`預購：${GS[r.gs_role] || r.gs_role}`);
    if (r.user_id && r.site_role && r.site_role !== 'none') out.push(`官網：${SITE[r.site_role] || r.site_role}`);
    else if (r.site_publish) out.push('官網：發布');
    else if (r.site_edit) out.push('官網：編輯');
    if (!r.user_id) out.push('還沒開通登入帳號');
    return out;
  }

  function rowHTML(r) {
    const [stLabel, stCls] = STATUS[r.status] || [r.status, 'info'];
    const expired = r.expires_on && r.expires_on < today() && r.status !== 'disabled';
    return `<div class="cd-row${expired ? ' expired' : ''}" data-id="${esc(r.id)}">
      <div class="cd-main">
        <div class="cd-name">${esc(r.full_name)}${r.external ? '<span class="tag tag-wait">校外</span>' : ''}${r.is_director_admin ? '<span class="tag tag-info">名冊管理員</span>' : ''}${r.user_id === me.session.user.id ? '<span class="cd-me">你自己</span>' : ''}</div>
        <div class="cd-sub">第 ${esc(r.term)} 屆・${esc(r.department)}${r.department === r.position ? '' : '・' + esc(r.position)}</div>
        <div class="cd-sub">${esc(r.email)}・${esc(KIND[r.login_kind] || r.login_kind)}${r.expires_on ? `・${esc(r.expires_on)} 到期` : ''}</div>${expired ? '<div class="cd-sub cd-warn">已經過了到期日，請決定要延長還是停用</div>' : ''}
      </div>
      <div class="cd-sys">${systems(r).map((s) => `<span>${esc(s)}</span>`).join('')}</div>
      <div class="cd-st"><span class="tag tag-${stCls}">${esc(stLabel)}</span>${r.status === 'disabled' && r.disabled_reason ? `<small>${esc(r.disabled_reason)}</small>` : ''}</div>
      <div class="cd-acts">
        ${!r.user_id && r.status !== 'disabled' ? '<button type="button" class="tb tb-go" data-act="provision">開通</button>' : ''}
        <button type="button" class="tb" data-act="edit">編輯</button>
        <button type="button" class="tb" data-act="status">狀態</button>
        <button type="button" class="tb" data-act="log">紀錄</button>
        ${r.user_id && r.status === 'active' && !['會長', '副會長'].includes(r.department) ? `<button type="button" class="tb" data-act="siterole">官網權限</button>` : ''}
        ${canAppoint && r.user_id && r.status === 'active' && r.user_id !== me.session.user.id ? `<button type="button" class="tb" data-act="appoint">${r.is_director_admin ? '取消管理員' : '設為管理員'}</button>` : ''}
      </div>
    </div>`;
  }

  function render() {
    const q = $('#cd-q').value.trim().toLowerCase();
    const list = rows.filter((r) => !q || [r.full_name, r.email, r.department, r.position, String(r.term)].some((x) => String(x || '').toLowerCase().includes(q)));
    const box = $('#cd-list');
    const active = rows.filter((r) => r.status === 'active').length;
    $('#cd-count').textContent = `${rows.length} 人，${active} 人使用中${q ? `，符合搜尋 ${list.length} 人` : ''}`;
    box.innerHTML = list.length ? list.map(rowHTML).join('') : '<p class="cd-empty">沒有符合的人。</p>';
  }

  async function load() {
    err('');
    $('#cd-list').innerHTML = '<p class="cd-empty">載入中…</p>';
    try {
      const d = await rpc('cadre_list');
      rows = d.rows || [];
      canAppoint = d.can_appoint === true;
      render();
    } catch (e) {
      rows = [];
      $('#cd-list').innerHTML = '';
      err('讀不到名冊：' + errMsg(e));
    }
  }

  // ---------- 對話框 ----------
  const dlg = () => $('#cd-dlg');
  function openDialog(html) {
    const d = dlg();
    d.innerHTML = `<form method="dialog" class="cd-form">${html}</form>`;
    d.showModal();
    const first = d.querySelector('input:not([type=hidden]):not([type=checkbox]), select, textarea');
    if (first) first.focus();
    return d;
  }
  function closeDialog() { const d = dlg(); if (d.open) d.close(); d.innerHTML = ''; }

  function formHTML(r) {
    const v = (k) => esc(r && r[k] != null ? r[k] : '');
    const dept = (r && r.department) || '';
    return `<h2>${r ? '編輯幹部' : '新增幹部'}</h2>
      ${r ? '' : '<p class="lead">加進名冊後，這個人第一次用學校 Google 登入就會自動開通（第 3 步上線後）。一般信箱的人由管理員建立帳號，本人用「忘記密碼」設密碼。</p>'}
      <p class="err cd-ferr" role="alert" hidden></p>
      <input type="hidden" name="id" value="${v('id')}">
      <label class="field">姓名<input name="full_name" maxlength="30" required value="${v('full_name')}"></label>
      <label class="field">信箱<input name="email" type="email" inputmode="email" autocomplete="off" required value="${v('email')}"${r && r.user_id ? ' readonly' : ''}><small>${r && r.user_id ? '已經開通的人不能改信箱；要換信箱請先停用，再用新信箱加一筆。' : '學校 Google 要用 學號@g.nccu.edu.tw。已經有帳號的人，信箱要和登入帳號一樣。'}</small></label>
      <div class="cd-grid">
        <label class="field">部門<select name="department" required><option value="">選部門</option>${DEPARTMENTS.map((d) => `<option${d === dept ? ' selected' : ''}>${d}</option>`).join('')}</select></label>
        <label class="field">職位<select name="position" required>${positionsOf(dept).map((p) => `<option${(r ? p === r.position : p === '部員') ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
        <label class="field">屆<input name="term" type="number" min="1" max="99" required value="${r ? v('term') : '27'}"></label>
      </div>
      <fieldset class="cd-fs"><legend>登入方式</legend>
        <label class="check"><input type="radio" name="login_kind" value="school"${!r || r.login_kind === 'school' ? ' checked' : ''}><span>學校 Google<small>學號@g.nccu.edu.tw，自動開通</small></span></label>
        <label class="check"><input type="radio" name="login_kind" value="email"${r && r.login_kind === 'email' ? ' checked' : ''}><span>一般信箱<small>校外人士或沒有學校帳號的人，用信箱＋密碼，也能用同一個 Gmail 按 Google 登入</small></span></label>
      </fieldset>
      <label class="check"><input type="checkbox" name="external"${r && r.external ? ' checked' : ''}><span>校外人士<small>例如資訊相關的記帳人員。要寫理由，建議填到期日</small></span></label>
      <div class="cd-grid cd-ext"${r && r.external ? '' : ' hidden'}>
        <label class="field">校外理由<input name="external_reason" maxlength="100" value="${v('external_reason')}"></label>
        <label class="field">到期日<input name="expires_on" type="date" value="${v('expires_on')}"></label>
      </div>
      <label class="field">備註<input name="note" maxlength="200" value="${v('note')}"></label>
      <div class="cd-btns"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary btn-auto">${r ? '儲存' : '加進名冊'}</button></div>`;
  }

  function openForm(r) {
    const d = openDialog(formHTML(r));
    const f = d.querySelector('form');
    const dept = f.elements.department, pos = f.elements.position;
    dept.addEventListener('change', () => { const ps = positionsOf(dept.value); pos.innerHTML = ps.map((p) => `<option${p === '部員' ? ' selected' : ''}>${p}</option>`).join(''); });
    f.elements.external.addEventListener('change', () => { d.querySelector('.cd-ext').hidden = !f.elements.external.checked; });
    d.querySelector('[data-close]').addEventListener('click', closeDialog);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ferr = d.querySelector('.cd-ferr'); ferr.hidden = true;
      const p = {
        id: f.elements.id.value || null,
        full_name: f.elements.full_name.value.trim(),
        email: f.elements.email.value.trim().toLowerCase(),
        term: Number(f.elements.term.value),
        department: dept.value, position: pos.value,
        login_kind: f.elements.login_kind.value,
        external: f.elements.external.checked,
        external_reason: f.elements.external_reason.value.trim(),
        expires_on: f.elements.expires_on.value || null,
        note: f.elements.note.value.trim(),
      };
      const btn = f.querySelector('[type=submit]'); btn.disabled = true;
      try {
        const saved = await rpc('cadre_upsert', { p });
        const i = rows.findIndex((x) => x.id === saved.id);
        if (i >= 0) rows[i] = saved; else rows.unshift(saved);
        closeDialog(); render();
        toast(p.id ? '已儲存' : `已把 ${saved.full_name} 加進名冊`);
        if (!p.id) await provisionRows([saved]);
      } catch (e2) {
        ferr.textContent = errMsg(e2); ferr.hidden = false;
      } finally { btn.disabled = false; }
    });
  }

  function openStatus(r) {
    const d = openDialog(`<h2>${esc(r.full_name)} 的狀態</h2>
      <p class="lead">停用會鎖住登入帳號，報帳、預購、官網後台一起登不進去。交接中登入照常，報帳系統的管理角色會降成一般成員、預購人員表會移除。改回使用中會全部解開。</p>
      <p class="err cd-ferr" role="alert" hidden></p>
      ${Object.entries(STATUS).map(([k, [label]]) => `<label class="check"><input type="radio" name="status" value="${k}"${r.status === k ? ' checked' : ''}><span>${label}<small>${k === 'active' ? '現任幹部' : k === 'handover' ? '任期已過，報帳和核銷還沒結清，不能做管理操作' : '離任，之後鎖登入'}</small></span></label>`).join('')}
      <label class="field">原因<input name="reason" maxlength="200" value="${esc(r.disabled_reason || '')}"><small>停用一定要寫</small></label>
      <div class="cd-btns"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary btn-auto">更新狀態</button></div>`);
    const f = d.querySelector('form');
    d.querySelector('[data-close]').addEventListener('click', closeDialog);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ferr = d.querySelector('.cd-ferr'); ferr.hidden = true;
      if (f.elements.status.value === 'disabled' && !f.elements.reason.value.trim()) { ferr.textContent = '停用要寫原因'; ferr.hidden = false; f.elements.reason.focus(); return; }
      const btn = f.querySelector('[type=submit]'); btn.disabled = true;
      try {
        const d = await api('set_status', { id: r.id, status: f.elements.status.value, reason: f.elements.reason.value.trim() });
        const saved = d.row;
        const i = rows.findIndex((x) => x.id === saved.id); if (i >= 0) rows[i] = saved;
        closeDialog(); render();
        const bad = (d.notes || []).filter((n) => /沒有/.test(n));
        if (bad.length) err('狀態已更新，但有地方沒連動：' + bad.join('；')); else toast('狀態已更新' + (d.notes && d.notes.length ? '：' + d.notes.join('，') : ''));
      } catch (e2) { ferr.textContent = errMsg(e2); ferr.hidden = false; } finally { btn.disabled = false; }
    });
  }

  // ---------- 官網權限（2026-12-29 改成明確角色，不看部門）----------
  function openSiteRole(r) {
    const cur = r.site_role || 'none';
    const d = openDialog(`<h2>${esc(r.full_name)} 的官網權限</h2>
      <p class="lead">只管官網後台。會長、副會長固定是系統管理員，這裡改不了。</p>
      <p class="err cd-ferr" role="alert" hidden></p>
      ${Object.entries(SITE).map(([k, label]) => `<label class="check"><input type="radio" name="site_role" value="${k}"${cur === k ? ' checked' : ''}><span>${label}<small>${k === 'admin' ? '可以編輯、發布，也能改別人的官網權限' : k === 'publish' ? '可以編輯，也可以把改好的內容發布到網站' : k === 'edit' ? '只能改草稿，發布要找有發布權的人' : '官網後台登不進去'}</small></span></label>`).join('')}
      <div class="cd-btns"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="submit" class="btn btn-primary btn-auto">更新官網權限</button></div>`);
    const f = d.querySelector('form');
    d.querySelector('[data-close]').addEventListener('click', closeDialog);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ferr = d.querySelector('.cd-ferr'); ferr.hidden = true;
      const btn = f.querySelector('[type=submit]'); btn.disabled = true;
      try {
        const saved = await rpc('cadre_set_site_role', { p_id: r.id, p_role: f.elements.site_role.value });
        const i = rows.findIndex((x) => x.id === saved.id); if (i >= 0) rows[i] = saved;
        closeDialog(); render(); toast(`${saved.full_name} 的官網權限：${SITE[saved.site_role] || saved.site_role}`);
      } catch (e2) { ferr.textContent = errMsg(e2); ferr.hidden = false; } finally { btn.disabled = false; }
    });
  }

  function diffHTML(entry) {
    const b = entry.before || {}, a = entry.after || {};
    if (entry.action === 'provision') return `<span>開通登入帳號${a.created_login ? '（新建）' : '（接上原有的報帳帳號）'}</span>`;
    if (entry.action === 'rights') return (a.changes || []).map((c) => `<span>${esc(c.system)}：${esc(c.note || `${labelRole(c.system, c.from)} → ${labelRole(c.system, c.to)}`)}</span>`).join('') || '<span>角色沒有變</span>';
    if (entry.action === 'sync_rb') return `<span>報帳系統那邊改了狀態，名冊跟著變：${esc(labelOf('status', String(b.status || '')))} → ${esc(labelOf('status', String(a.status || '')))}${a.reason ? '（' + esc(a.reason) + '）' : ''}</span>`;
    if (entry.action === 'director_admin') return `<span>名冊管理員：${a.is_director_admin ? '指定' : '取消'}</span>`;
    if (entry.action === 'site_role') return `<span>官網權限：${esc(SITE[b.site_role] || b.site_role || '（無）')} → ${esc(SITE[a.site_role] || a.site_role)}</span>`;
    if (entry.action === 'create' || entry.action === 'import') return `<span>${entry.action === 'import' ? '從報帳名冊匯入' : '新增'}：${esc(a.full_name)}，${esc(a.department)}${a.position && a.position !== a.department ? '・' + esc(a.position) : ''}，${esc(a.email)}</span>`;
    const parts = [];
    for (const k of Object.keys(FIELD)) {
      const x = b[k] == null ? '' : String(b[k]), y = a[k] == null ? '' : String(a[k]);
      if (x !== y) parts.push(`${FIELD[k]}：${esc(labelOf(k, x) || '（空）')} → ${esc(labelOf(k, y) || '（空）')}`);
    }
    return parts.length ? parts.map((p) => `<span>${p}</span>`).join('') : '<span>沒有改到內容</span>';
  }
  function labelRole(system, v) { return system === '報帳' ? (RB[v] || v) : system === '預購' ? (GS[v] || v) : system === '官網' ? (SITE[v] || v) : v; }
  function labelOf(k, v) {
    if (k === 'status') return (STATUS[v] || [v])[0];
    if (k === 'login_kind') return KIND[v] || v;
    if (k === 'external' || k === 'is_director_admin') return v === 'true' ? '是' : v === 'false' ? '否' : v;
    return v;
  }

  async function openLog(r) {
    const d = openDialog(`<h2>${esc(r.full_name)} 的改動紀錄</h2><p class="cd-empty">載入中…</p><div class="cd-btns"><button type="button" class="btn btn-ghost" data-close>關閉</button></div>`);
    d.querySelector('[data-close]').addEventListener('click', closeDialog);
    try {
      const log = await rpc('cadre_log', { p_id: r.id });
      d.querySelector('.cd-empty').outerHTML = log.length
        ? `<ol class="cd-log">${log.map((l) => `<li><time>${esc(fmtDate(l.at))}</time><b>${esc(l.actor_name || '系統')}</b><div>${diffHTML(l)}</div></li>`).join('')}</ol>`
        : '<p class="cd-empty">還沒有紀錄。</p>';
    } catch (e) {
      d.querySelector('.cd-empty').textContent = '讀不到紀錄：' + errMsg(e);
    }
  }

  let toastTimer = null;
  function toast(msg) {
    let el = $('#cd-toast');
    if (!el) { el = document.createElement('div'); el.id = 'cd-toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), 2600);
  }

  // ---------- 批量加入 ----------
  // 每行一個人：姓名、學號或信箱、部門、職位（職位可省略，預設部員）。分隔用 Tab、逗號、頓號或空白，可以直接從試算表貼。
  const DEPT_ALIAS = { 會長: '會長', 副會長: '副會長', 研學會: '研學會', 秘書: '秘書部', 財務: '財務部', 公關: '公關部', 權益: '權益部', 活動: '活動部',
    學術: '學術部', 社團: '社團部', 國際: '國際事務部', 國際事務: '國際事務部', 國事部: '國際事務部', 會計: '會計單位', 選委: '選委會', 議會: '學生議會', 評委: '評委會' };
  function normDept(s) {
    s = s.replace(/\s/g, '');
    if (DEPARTMENTS.includes(s)) return s;
    const k = s.replace(/部$|單位$|會$/, '');
    return DEPT_ALIAS[k] || DEPT_ALIAS[s] || '';
  }
  function parseBulk(text, term) {
    const out = [];
    const seen = new Set();
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      const f = line.split(/\t|,|，|、|\s{2,}|\s+/).map((x) => x.trim()).filter(Boolean);
      const row = { line, full_name: f[0] || '', term, external: false, external_reason: '', expires_on: null, note: '' };
      const errs = [];
      const idf = (f[1] || '').toLowerCase();
      if (/^\d{8,10}$/.test(idf)) { row.email = idf + '@g.nccu.edu.tw'; row.login_kind = 'school'; }
      else if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(idf)) { row.email = idf; row.login_kind = /@g\.nccu\.edu\.tw$/.test(idf) ? 'school' : 'email'; }
      else { row.email = idf; errs.push('第 2 格要是學號或信箱'); }
      if (!row.full_name || row.full_name.length > 30) errs.push('姓名不對');
      row.department = normDept(f[2] || '');
      if (!row.department) errs.push(f[2] ? `部門「${f[2]}」看不懂` : '少了部門');
      const poss = positionsOf(row.department);
      const posIn = (f[3] || '').replace(/\s/g, '');
      row.position = posIn ? (poss.includes(posIn) ? posIn : '') : (poss.includes('部員') ? '部員' : poss[0] || '');
      if (row.department && !row.position) errs.push(`職位「${posIn}」不在 ${poss.join('、')} 裡`);
      if (row.email && seen.has(row.email)) errs.push('這行和上面重複'); seen.add(row.email);
      if (row.email && rows.some((r) => r.email === row.email)) errs.push('已經在名冊裡');
      row.errors = errs;
      out.push(row);
    }
    return out;
  }
  function openBulk() {
    const d = openDialog(`<h2>批量加入幹部</h2>
      <p class="lead">每行一個人：<b>姓名、學號或信箱、部門、職位</b>。可以直接從試算表複製貼上；職位沒填的當部員。學號會變成 學號@g.nccu.edu.tw 並設成學校 Google；校外或沒有學校帳號的人填一般信箱。</p>
      <p class="err cd-ferr" role="alert" hidden></p>
      <div class="cd-grid"><label class="field">屆<input name="term" type="number" min="1" max="99" value="27"></label></div>
      <label class="field">名單<textarea name="text" class="cd-ta" placeholder="王小明	113123456	活動部	部長
李小華	113654321	財務部"></textarea></label>
      <div class="cd-prev" hidden></div>
      <div class="cd-btns"><button type="button" class="btn btn-ghost" data-close>取消</button><button type="button" class="btn btn-ghost" data-preview>預覽</button><button type="submit" class="btn btn-primary btn-auto" disabled>加入</button></div>`);
    d.classList.add('wide');
    const f = d.querySelector('form');
    const prev = d.querySelector('.cd-prev'), submit = f.querySelector('[type=submit]'), ferr = d.querySelector('.cd-ferr');
    let parsed = [];
    function preview() {
      ferr.hidden = true;
      parsed = parseBulk(f.elements.text.value, Number(f.elements.term.value) || 27);
      const good = parsed.filter((r) => !r.errors.length).length;
      if (!parsed.length) { prev.hidden = true; submit.disabled = true; submit.textContent = '加入'; return; }
      prev.hidden = false;
      prev.innerHTML = `<table><thead><tr><th>#</th><th>姓名</th><th>信箱</th><th>登入</th><th>部門・職位</th><th>問題</th></tr></thead><tbody>${parsed.map((r, i) =>
        `<tr class="${r.errors.length ? 'bad' : ''}"><td>${i + 1}</td><td>${esc(r.full_name)}</td><td>${esc(r.email)}</td><td>${esc(KIND[r.login_kind] || '')}</td><td>${esc(r.department)}${r.position ? '・' + esc(r.position) : ''}</td><td class="why">${esc(r.errors.join('；'))}</td></tr>`).join('')}</tbody></table>`;
      submit.disabled = !good;
      submit.textContent = good ? `加入 ${good} 人${good < parsed.length ? `（跳過 ${parsed.length - good} 行）` : ''}` : '加入';
    }
    d.querySelector('[data-preview]').addEventListener('click', preview);
    f.elements.text.addEventListener('input', () => { submit.disabled = true; submit.textContent = '加入（先預覽）'; });
    d.querySelector('[data-close]').addEventListener('click', () => { d.classList.remove('wide'); closeDialog(); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      preview();
      const good = parsed.filter((r) => !r.errors.length);
      if (!good.length) return;
      submit.disabled = true; submit.textContent = '加入中…';
      try {
        const res = await rpc('cadre_bulk_upsert', { p: good.map((r) => ({ full_name: r.full_name, email: r.email, term: r.term, department: r.department, position: r.position, login_kind: r.login_kind, external: false, external_reason: '', expires_on: null, note: '' })) });
        for (const x of res.results) if (x.ok && x.row) rows.unshift(x.row);
        render();
        const failed = res.results.filter((x) => !x.ok);
        if (failed.length) {
          ferr.innerHTML = `加入了 ${res.ok} 人，${failed.length} 人失敗：<br>${failed.map((x) => `第 ${x.i} 行（${esc(good[x.i - 1].full_name)}）：${esc(x.error)}`).join('<br>')}`;
          ferr.hidden = false; submit.textContent = '加入'; 
        } else { d.classList.remove('wide'); closeDialog(); toast(`已加入 ${res.ok} 人`); }
        await provisionRows(res.results.filter((x) => x.ok && x.row).map((x) => rows.find((r) => r.id === x.row.id)).filter(Boolean));
      } catch (e2) { ferr.textContent = errMsg(e2); ferr.hidden = false; submit.disabled = false; submit.textContent = '加入'; }
    });
  }

  // ---------- 進出 ----------
  function init(o) {
    sb = o.sb; $ = o.$; esc = o.esc; back = o.back; apiUrl = o.apiUrl; apiKey = o.apiKey;
    $('#cd-q').addEventListener('input', render);
    $('#cd-add').addEventListener('click', () => openForm(null));
    $('#cd-bulk').addEventListener('click', openBulk);
    $('#cd-back').addEventListener('click', (e) => { e.preventDefault(); back(); });
    $('#cd-list').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-act]'); if (!btn) return;
      const row = e.target.closest('.cd-row'); const r = rows.find((x) => x.id === row.dataset.id); if (!r) return;
      if (btn.dataset.act === 'provision') { btn.disabled = true; provisionRows([r]).finally(() => { btn.disabled = false; }); }
      else if (btn.dataset.act === 'appoint') {
        btn.disabled = true;
        rpc('cadre_set_director_admin', { p_id: r.id, p_on: !r.is_director_admin }).then((saved) => { const i = rows.findIndex((x) => x.id === saved.id); if (i >= 0) rows[i] = saved; render(); toast(saved.is_director_admin ? `${saved.full_name} 現在是名冊管理員` : `已取消 ${saved.full_name} 的名冊管理員`); }).catch((e2) => { err(errMsg(e2)); btn.disabled = false; });
      }
      else if (btn.dataset.act === 'siterole') openSiteRole(r);
      else if (btn.dataset.act === 'edit') openForm(r);
      else if (btn.dataset.act === 'status') openStatus(r);
      else openLog(r);
    });
    dlg().addEventListener('close', () => { dlg().innerHTML = ''; dlg().classList.remove('wide'); });
  }
  function open(m) { me = m; $('#cd-q').value = ''; load(); }

  window.NccusaCadre = { init, open };
})();
