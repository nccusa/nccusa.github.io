// 政大學生會官網的版面範本：把內容（content）和照片資料變成網頁。
// 正式發布時在 GitHub 上由 scripts/build.mjs 呼叫；後台的「看預覽」也在瀏覽器裡用同一份範本，
// 所以預覽看到的就是發布後的樣子。
const LOGO = `<svg viewBox="0 0 769 770" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M256.9 767.8C257.4 766.5 269.4 737.6 283.5 703.5C297.6 669.4 311.6 635.4 314.6 628.0L320.1 614.5L327.7 610.0C375.5 581.6 407.5 535.2 417.0 480.5C419.6 465.0 420.1 460.5 420.4 443.5C420.8 425.6 419.8 411.5 416.9 396.4L414.8 385.2L429.8 348.9C438.1 328.9 450.7 298.1 458.0 280.5C465.3 262.9 473.4 243.3 476.0 237.0C478.6 230.7 486.2 212.0 493.0 195.5C499.8 179.0 505.8 164.9 506.3 164.2C507.0 163.3 509.3 163.0 513.3 163.2L519.3 163.5L528.2 185.0C533.1 196.8 561.4 265.2 591.0 337.0C620.6 408.8 653.4 488.2 663.8 513.5C674.2 538.8 699.3 599.5 719.5 648.5C739.7 697.5 759.1 744.4 762.6 752.9C766.1 761.4 769.0 768.7 769.0 769.2C769.0 769.6 749.0 770.0 724.6 770.0L680.2 770.0L672.2 749.8C667.8 738.6 659.6 717.7 654.0 703.2L643.7 677.0L512.7 677.2L381.8 677.5L368.8 710.5C361.7 728.6 353.6 749.5 350.8 756.8L345.6 770.0L300.8 770.0L256.0 770.0L256.9 767.8ZM173.0 608.5C119.8 601.9 69.7 579.1 29.3 543.1C20.8 535.6 6.5 520.3 2.0 514.0L0.1 511.4L29.1 482.4L58.2 453.5L59.8 456.0C71.8 473.9 91.1 494.8 105.8 505.7C132.4 525.7 160.2 535.3 195.0 536.7C243.6 538.6 284.4 518.9 301.9 485.1C308.7 471.8 311.4 459.9 311.2 442.9C310.9 419.0 303.5 402.4 284.8 384.4C267.5 367.6 245.1 355.1 191.5 332.2C128.4 305.2 105.1 292.6 81.3 272.7C44.2 241.5 27.1 198.8 31.0 146.8C34.1 104.9 49.5 71.5 78.1 44.6C108.5 16.0 150.0 0.8 198.0 0.7C234.8 0.6 264.1 7.2 295.5 22.5C323.0 35.8 350.4 57.3 370.5 81.3L375.3 87.1L362.9 99.8C356.1 106.8 344.9 118.3 338.1 125.3L325.8 138.1L311.1 123.8C280.1 93.4 255.9 80.1 223.5 75.5C173.2 68.3 130.9 85.7 114.4 120.5C108.7 132.5 107.5 138.6 107.6 156.0C107.6 169.9 107.9 172.3 110.2 179.2C121.2 212.1 146.0 230.4 222.8 262.0C258.7 276.7 270.6 282.1 288.0 291.2C337.4 316.9 366.6 347.8 379.9 388.6C393.2 429.4 389.9 480.6 371.4 518.6C357.5 547.2 333.7 571.5 304.0 587.3C283.6 598.1 256.8 606.2 231.8 608.9C218.8 610.4 186.1 610.1 173.0 608.5ZM613.1 598.8C610.4 591.7 516.8 352.4 513.8 345.0C512.9 342.8 512.0 344.6 505.4 361.5C501.3 371.9 495.3 387.2 492.0 395.5C488.8 403.8 478.4 430.3 469.0 454.5C459.5 478.7 442.8 521.4 431.9 549.4C421.0 577.4 412.0 600.4 412.0 600.6C412.0 600.8 457.4 601.0 513.0 601.0L614.0 601.0L613.1 598.8Z"/></svg>`;

export function render(S, LIB, X, opt = {}) {
  const PREVIEW = !!opt.preview;
  const ADMIN = opt.admin || 'https://nccusa.tw/admin/';
  const A = opt.assets || 'assets/';
  const IMG = opt.img || 'img/';
  // 內容來自後台，任何幹部都能存草稿：先把照片庫裡格式不對的編號、雲端 ID、寬高濾掉，
  // 之後所有文字一律經過 esc()、網址經過 safeUrl()、JSON 經過 jsonText()，才放進網頁。
  const ID = /^[A-Za-z0-9_-]{1,80}$/;
  const okId = v => typeof v === 'string' && ID.test(v);
  const posNum = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
  const P = {}, ALB = {};
  for (const [k, p] of Object.entries((LIB && LIB.photos) || {})) {
    if (okId(k) && p && typeof p === 'object') P[k] = { ...p, drive: okId(p.drive) ? p.drive : '', w: posNum(p.w), h: posNum(p.h) };
  }
  for (const [k, a] of Object.entries((LIB && LIB.albums) || {})) if (okId(k) && a && typeof a === 'object') ALB[k] = a;
  // 只用「可以公開」的照片；預覽時「待確認」的照片也先顯示，但會加上標記
  const usable = id => P[id] && (P[id].status === 'ok' || (PREVIEW && P[id].status === 'check'));
  const src = (id, w) => X[id] ? `${IMG}${id}-${w}.webp` : `https://drive.google.com/thumbnail?id=${encodeURIComponent(P[id].drive)}&sz=w${w}`;
  const widthsOf = id => X[id] ? X[id].widths : [640, 1280, 2000];
  const dims = id => X[id] ? [X[id].w, X[id].h] : [P[id].w || 1500, P[id].h || 1000];
/* ---------- 小工具 ---------- */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // 網址只收 http(s)、mailto、tel 和沒有「xxx:」開頭的站內連結；其他（例如 javascript:）一律換成 #
  const safeUrl = u => {
    const t = String(u ?? '').trim();
    if (/^(https?:|mailto:|tel:)/i.test(t)) return t;
    return /^[^/?#]*:/.test(t) || /[\u0000-\u001f]/.test(t) ? '#' : t;
  };
  const href = u => esc(safeUrl(u));
  // 放進 <script> 的 JSON：把 < > & 和兩個換行字元轉成 \uXXXX，內容就不能提早結束 <script>
  const jsonText = o => JSON.stringify(o).replace(/[<>&\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const paras = s => String(s || '').split(/\n+/).map(t => t.trim()).filter(Boolean).map(t => `<p>${esc(t)}</p>`).join('');
  const isDate = d => /^\d{4}-\d{2}(-\d{2})?$/.test(d || '');
  function longDate(d) {
    if (!isDate(d)) return String(d || '');
    const [y, m, day] = d.split('-').map(Number);
    return day ? `${y} 年 ${m} 月 ${day} 日` : `${y} 年 ${m} 月`;
  }
  function numDate(d) { return isDate(d) ? d.replace(/-/g, '.') : String(d || ''); }
  const vf = t => (PREVIEW && t ? `<mark class="vf" title="${esc(t)}" tabindex="0">待確認<span class="vf-tip">${esc(t)}</span></mark>` : '');
  const ext = '<svg class="ext" viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.5h5v5M9.5 2.5 3 9" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const STATUS = { done: '已完成', trial: '試辦', doing: '進行中', study: '研議中', school: '校方回覆', stuck: '推不動' };
  const chip = s => `<span class="st st-${STATUS[s] ? s : 'other'}"><i aria-hidden="true"></i>${STATUS[s] || esc(s)}</span>`;
  
  /* ---------- 照片 ---------- */
  function img(id, { sizes = '100vw', cls = '', eager = false, priority = false, alt } = {}) {
    const p = P[id];
    if (!p || !usable(id)) return PREVIEW ? `<span class="ph-missing">照片「${esc(id)}」${p ? '還沒確認可以公開' : '不在照片庫裡'}</span>` : '';
    const ws = widthsOf(id), [w, h] = dims(id);
    const srcset = ws.map(x => `${src(id, x)} ${x}w`).join(', ');
    const mid = ws.find(x => x >= 1280) || ws[ws.length - 1];
    const lq = X[id] ? `background-image:url(${X[id].lqip})` : 'background-color:#D5D9DE';
    const flag = PREVIEW && p.status === 'check' ? ' data-check="1"' : '';
    return `<img${cls ? ` class="${cls}"` : ''} src="${src(id, mid)}" srcset="${srcset}" sizes="${sizes}" width="${w}" height="${h}" alt="${esc(alt ?? p.alt)}"${eager ? '' : ' loading="lazy"'} decoding="async"${priority ? ' fetchpriority="high"' : ''} style="${lq}"${flag}>`;
  }
  function credit(id) { const p = P[id]; return (p && p.credit) || S.site.credit; }
  function capText(id, text) {
    const p = P[id] || {}, a = ALB[p.album] || {};
    const when = longDate(p.date || a.date), where = text || [a.title, p.place || a.place].filter(Boolean).join('，');
    return { when, where, by: credit(id) };
  }
  function cap(id, text, cls = '') {
    const c = capText(id, text);
    return `<figcaption class="cap ${cls}"><span>${esc(c.where)}</span><span>${esc(c.when)}</span><span>攝影：${esc(c.by)}${P[id] && !P[id].credit ? vf(S.site.creditVerify) : ''}</span></figcaption>`;
  }
  // 可以點開放大的照片
  function zoom(id, opts = {}) {
    if (!P[id] || !usable(id)) return img(id, opts);
    return `<button class="zoom${opts.btnCls ? ' ' + opts.btnCls : ''}" type="button" data-open="${esc(id)}" aria-label="放大照片：${esc(P[id].alt)}">${img(id, opts)}</button>`;
  }
  function ratio(id) { if (!P[id]) return '3 / 2'; const [w, h] = dims(id); return `${w} / ${h}`; }
  
  /* ---------- 頁首 ---------- */
  const NAV = [['#rights', '權益'], ['#impact', '活動'], ['#photos', '照片'], ['#partner', '合作'], ['#about', '關於']];
  const header = `
  <a class="skip" href="#main">跳到主要內容</a>
  <header class="top" id="top">
    <div class="wrap">
      <a class="brand" href="./" aria-label="${esc(S.site.shortName)}首頁">${LOGO}<span>${esc(S.site.shortName)}</span></a>
      <nav class="nav" id="nav" aria-label="主選單">
        ${NAV.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}
      </nav>
      <button class="menu" id="menu" type="button" aria-expanded="false" aria-controls="nav"><span class="sr">選單</span><i></i><i></i></button>
    </div>
  </header>`;
  
  /* ---------- 首屏 ---------- */
  const H = S.hero;
  const hero = `
  <section class="hero" aria-label="首頁照片">
    <div class="hero-stage">
      <div class="hero-frame" id="frame">
        ${H.slides.filter(s => usable(s.photo)).map((s, i) => { const c = capText(s.photo, s.caption); return `<figure class="slide${i === 0 ? ' on' : ''}" data-where="${esc(c.where)}" data-when="${esc(c.when)}" data-by="${esc(c.by)}">${img(s.photo, { sizes: '(max-aspect-ratio: 3/2) 150vh, 100vw', eager: i === 0, priority: i === 0 })}</figure>`; }).join('\n      ')}
      </div>
      <div class="hero-copy">
        <div class="wrap">
          <div class="hero-main">
            <h1 aria-label="${esc(H.title)}">${[...H.title].map((ch, i) => `<span class="ch" style="--i:${i}" aria-hidden="true">${esc(ch)}</span>`).join('')}</h1>
            <p class="lede">${esc(H.lede)}</p>
          </div>
          <div class="hero-side">
            <p class="hcap" id="hcap" aria-live="polite"></p>
            <div class="hctl"><div class="bars" id="bars" aria-hidden="true"></div><button class="pause" id="pause" type="button" aria-label="暫停照片輪播"></button></div>
          </div>
        </div>
      </div>
    </div>
  </section>`;
  
  /* ---------- 介紹＋最近＋目錄 ---------- */
  const I = S.intro, T = S.toc || { items: [] };
  const R = S.rights, F = R.forum, PR = S.press, ST = PR.story;
  const gk = (g, i) => (okId(g.key) ? g.key : 'g' + i); // 小組代號會變成網頁元素的 id
  const nIssues = R.groups.reduce((n, g) => n + g.issues.length, 0);
  const tocCount = href => ({
    '#rights': `${nIssues} 項議題｜${F.answers.reduce((n, o) => n + o.items.length, 0)} 題座談回覆｜${PR.items.length} 則報導`,
    '#impact': `${S.impact.events.length} 個活動`,
    '#photos': `${S.photos.items.filter(usable).length} 張照片`,
    '#partner': `${(S.partner.reach || []).length + (S.partner.sponsors || []).length} 組數字｜${S.partner.faq.length} 個常見問題`,
    '#about': `${S.about.organs.length} 個機關｜${S.about.departments.length} 個部門`
  }[href] || '');
  const intro = `
  <section class="intro" id="intro">
    <div class="wrap">
      <div class="intro-grid">
        <div class="intro-body">
          <h2 class="sr">${esc(I.heading)}</h2>
          ${paras(I.body)}${vf(I.bodyVerify)}
        </div>
        <aside class="latest" aria-labelledby="latest-h">
          <h2 id="latest-h">${esc(I.latestHeading)}</h2>
          <ol>${I.latest.map(l => `<li><time datetime="${esc(l.date)}">${esc(numDate(l.date))}</time><a href="${href(l.href)}">${esc(l.text)}</a></li>`).join('')}</ol>
        </aside>
      </div>
      <nav class="toc" aria-labelledby="toc-h">
        <h2 id="toc-h" class="toc-h">${esc(T.heading || '這裡有什麼')}</h2>
        <ol>${T.items.map((t, i) => `<li style="--k:${i}"><a href="${href(t.href)}"><span class="toc-pic">${img(t.photo, { sizes: '(min-width: 980px) 18vw, 40vw' })}</span><span class="toc-txt"><b>${esc(t.title)}</b><span>${esc(t.text)}</span><small>${esc(tocCount(t.href))}</small></span></a></li>`).join('')}</ol>
      </nav>
    </div>
  </section>
  <nav class="chnav" id="chnav" aria-label="章節">
    <div class="chnav-in">${NAV.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}</div>
    <i class="chnav-bar" id="chnav-bar" aria-hidden="true"></i>
  </nav>`;

  /* ---------- 權益：議題、八長座談、記者會和媒體 ---------- */
  const counts = Object.keys(STATUS).map(k => [k, R.groups.reduce((n, g) => n + g.issues.filter(i => i.status === k).length, 0)]).filter(([, n]) => n);
  const statusBar = `
      <div class="sbar" aria-label="議題狀態統計">
        <div class="sbar-track">${counts.map(([k, n]) => `<i class="sb-${k}" style="--w:${(n / nIssues * 100).toFixed(2)}%"></i>`).join('')}</div>
        <div class="sbar-keys" role="group" aria-label="依狀態篩選議題">
          <button type="button" class="sk on" data-filter="" aria-pressed="true">全部 <b>${nIssues}</b></button>
          ${counts.map(([k, n]) => `<button type="button" class="sk" data-filter="${k}" aria-pressed="false">${chip(k)} <b>${n}</b></button>`).join('')}
        </div>
      </div>`;
  const rights = `
  <section class="sec rights chapter" id="rights" aria-labelledby="rights-h">
    <div class="wrap">
      <header class="sh">
        <h2 id="rights-h">${esc(R.heading)}</h2>
        <p class="sh-note">資料更新到 ${esc(longDate(R.updated))}</p>
      </header>
      <p class="sh-lede">${esc(R.lede)}</p>
      ${statusBar}
      <nav class="subnav" aria-label="這一章">
        <a href="#issues"><b>議題進度</b><span>${nIssues} 項</span></a>
        <a href="#forum"><b>八長座談</b><span>${esc(longDate(F.date))}</span></a>
        <a href="#press"><b>記者會和媒體</b><span>${PR.items.length} 則報導</span></a>
      </nav>
      <div id="issues" class="part">
        <div class="tabs" role="tablist" aria-label="權益部小組">
          ${R.groups.map((g, i) => `<button class="tab" role="tab" id="tab-${gk(g, i)}" aria-controls="panel-${gk(g, i)}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" data-cover="${esc(g.cover)}"><span class="tn">${esc(g.name)}</span><span class="tc">${g.issues.length}<small> 項</small></span></button>`).join('')}
          <i class="tab-ink" aria-hidden="true"></i>
        </div>
        <div class="rgrid">
          <figure class="cover" id="cover">
            <div class="cover-frame" style="aspect-ratio:${ratio(R.groups[0].cover)}">
              ${R.groups.map((g, i) => `<div class="cv${i === 0 ? ' on' : ''}" data-key="${esc(g.cover)}">${img(g.cover, { sizes: '(min-width: 980px) 40vw, 100vw' })}</div>`).join('')}
            </div>
            <figcaption class="cap" id="cover-cap">${(() => { const c = capText(R.groups[0].cover, R.groups[0].coverCaption); return `<span>${esc(c.where)}</span><span>${esc(c.when)}</span><span>攝影：${esc(c.by)}</span>`; })()}</figcaption>
            <template id="cover-caps">${R.groups.map(g => { const c = capText(g.cover, g.coverCaption); return `<p data-key="${esc(g.cover)}"><span>${esc(c.where)}</span><span>${esc(c.when)}</span><span>攝影：${esc(c.by)}</span></p>`; }).join('')}</template>
          </figure>
          <div class="panels">
            ${R.groups.map((g, i) => `
            <div class="panel" role="tabpanel" id="panel-${gk(g, i)}" aria-labelledby="tab-${gk(g, i)}"${i === 0 ? '' : ' hidden'}>
              <p class="pmeta">${esc(g.summary)}<span>對口：${esc(g.office)}</span></p>
              <ul class="issues">
                ${g.issues.map(it => `<li data-status="${esc(it.status)}"><details><summary>${chip(it.status)}<span class="it">${esc(it.title)}</span><time${isDate(it.date) ? ` datetime="${esc(it.date)}"` : ''}>${esc(numDate(it.date))}</time></summary><div class="ib"><p>${esc(it.body)}${vf(it.verify)}</p></div></details></li>`).join('')}
              </ul>
              <p class="empty" hidden>這一組沒有這個狀態的議題。</p>
            </div>`).join('')}
          </div>
        </div>
        <details class="failed">
          <summary><b>${esc(R.failedHeading)}</b><span>${esc(R.failedLede)}</span><small>${R.failed.length} 件</small></summary>
          <ul>${R.failed.map(f => `<li><b>${esc(f.title)}</b><span>${esc(f.reason)}</span><small>${esc(f.term)}</small></li>`).join('')}</ul>
        </details>
      </div>

      <div id="forum" class="part forum">
        <div class="fgrid">
          <div class="fhead">
            <h3 class="ph3">${esc(F.heading)}</h3>
            <p class="pwhen"><time datetime="${esc(F.date)}">${esc(longDate(F.date))}</time>，${esc(F.place)}</p>
            <p class="flede">${esc(F.body)}</p>
            <figure class="fpic">${zoom(F.photo, { sizes: '(min-width: 980px) 30vw, 100vw' })}${cap(F.photo)}</figure>
          </div>
          <div class="fqa">
            <div class="otabs" role="tablist" aria-label="處室">
              ${F.answers.map((o, i) => `<button type="button" role="tab" id="ot-${i}" aria-controls="op-${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(o.office)}<small>${o.items.length}</small></button>`).join('')}
            </div>
            ${F.answers.map((o, i) => `
            <div class="opanel" role="tabpanel" id="op-${i}" aria-labelledby="ot-${i}"${i === 0 ? '' : ' hidden'}>
              <ol class="qa">${o.items.map(q => `<li><p class="q"><span class="qm" aria-hidden="true">問</span><span class="sr">問：</span>${esc(q.q)}</p><p class="a"><span class="qm am" aria-hidden="true">答</span><span class="sr">答：</span>${esc(q.a)}</p></li>`).join('')}</ol>
            </div>`).join('')}
          </div>
        </div>
      </div>

      <div id="press" class="part press">
        <h3 class="ph3">${esc(PR.heading)}</h3>
        <div class="pgrid">
          <figure class="ppic">${zoom(ST.photo, { sizes: '(min-width: 980px) 56vw, 100vw' })}${cap(ST.photo)}</figure>
          <div class="pstory">
            <h4>${esc(ST.title)}</h4>
            <p class="pwhen"><time datetime="${esc(ST.date)}">${esc(longDate(ST.date))}</time>，${esc(ST.place)}</p>
            <p>${esc(ST.body)}</p>
            ${ST.responses ? `<p class="presp">${esc(ST.responses)}</p>` : ''}
          </div>
        </div>
        <ul class="news">
          ${PR.items.map(n => `<li><a href="${href(n.url)}" target="_blank" rel="noopener"><time${isDate(n.date) ? ` datetime="${esc(n.date)}"` : ''}>${esc(numDate(n.date))}</time><span class="no">${esc(n.outlet)}</span><span class="nt">${esc(n.title)}</span>${ext}<span class="sr">（另開新視窗）</span></a></li>`).join('')}
        </ul>
      </div>
    </div>
  </section>`;

  /* ---------- 活動成果 ---------- */
  const IM = S.impact;
  const albumCount = a => Object.keys(P).filter(k => P[k].album === a && usable(k)).length;
  function metricHtml(m) {
    const n = /^[\d,]+$/.test(String(m.value)) && String(m.value).length > 3 ? ` data-count="${String(m.value).replace(/,/g, '')}"` : '';
    return `<div class="m"><dt>${m.pre ? `<small>${esc(m.pre)}</small>` : ''}<span${n}>${esc(m.value)}</span>${m.unit ? `<small>${esc(m.unit)}</small>` : ''}</dt><dd>${esc(m.label)}</dd></div>`;
  }
  function sponsorBar(s) {
    if (!s) return '';
    const pc = v => (v / s.total * 100).toFixed(1) + '%';
    return `<div class="spon" aria-label="贊助組成：現金約 ${esc(s.cash)} ${esc(s.unit)}（含公部門 ${esc(s.public)} ${esc(s.unit)}），物資約 ${esc(s.goods)} ${esc(s.unit)}">
      <div class="bar"><i class="b-pub" style="--w:${pc(s.public)}"></i><i class="b-cash" style="--w:${pc(s.cash - s.public)}"></i><i class="b-goods" style="--w:${pc(s.goods)}"></i></div>
      <ul><li><i class="k-pub"></i>青年局 ${esc(s.public)} 萬</li><li><i class="k-cash"></i>其他現金 ${esc(s.cash - s.public)} 萬</li><li><i class="k-goods"></i>物資 ${esc(s.goods)} 萬</li></ul>
    </div>`;
  }
  const impact = `
  <section class="sec impact" id="impact" aria-labelledby="impact-h">
    <div class="wrap">
      <header class="sh"><h2 id="impact-h">${esc(IM.heading)}</h2></header>
      <p class="sh-lede">${esc(IM.lede)}</p>
      <div class="events">
        ${IM.events.map((e, i) => `
        <article class="ev ev-${i === 0 ? 'lead' : 'side'}">
          <figure class="evpic">${zoom(e.photo, { sizes: i === 0 ? '(min-width: 980px) 62vw, 100vw' : '(min-width: 980px) 46vw, 100vw' })}${cap(e.photo)}</figure>
          <div class="evbody">
            <p class="evst"><span class="pill">${esc(e.status)}</span><time${isDate(e.date) ? ` datetime="${esc(e.date)}"` : ''}>${esc(longDate(e.date))}</time></p>
            <h3>${esc(e.title)}</h3>
            <p class="evplace">${esc(e.place)}</p>
            <p>${esc(e.summary)}${vf(e.verify)}</p>
            <dl class="metrics">${e.metrics.map(metricHtml).join('')}</dl>
            ${sponsorBar(e.sponsor)}
            ${e.note ? `<p class="evnote">${esc(e.note)}</p>` : ''}
            <button class="album" type="button" data-album="${esc(e.album)}">看這場的照片<small>${albumCount(e.album)} 張</small></button>
          </div>
        </article>`).join('')}
      </div>
    </div>
  </section>`;
  
  /* ---------- 照片長廊 ---------- */
  const PH = S.photos;
  // 由新到舊排：先看照片自己的日期，沒有就用相簿日期；同一天的照片維持後台排的順序
  const dateOf = id => String(P[id].date || (ALB[P[id].album] || {}).date || '');
  const reelIds = PH.items.filter(id => usable(id)).map((id, i) => [id, i])
    .sort((a, b) => dateOf(b[0]).localeCompare(dateOf(a[0])) || a[1] - b[1]).map(x => x[0]);
  const photos = `
  <section class="sec strip" id="photos" aria-labelledby="photos-h">
    <div class="wrap">
      <header class="sh"><h2 id="photos-h">${esc(PH.heading)}</h2><p class="sh-note">${esc(PH.lede)}</p></header>
    </div>
    <div class="reel" id="reel" tabindex="0" aria-label="照片長廊，可以左右捲動">
      ${reelIds.map(id => `<figure style="--r:${(dims(id)[0] / dims(id)[1]).toFixed(4)}">${zoom(id, { sizes: '(min-width: 980px) 40vw, 70vw' })}<figcaption>${esc((ALB[P[id].album] || {}).title || '')}</figcaption></figure>`).join('')}
    </div>
    <div class="wrap reel-ctl">
      <div class="reel-prog" aria-hidden="true"><i id="reel-prog"></i></div>
      <button type="button" class="rb" id="reel-prev" aria-label="往左看"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button type="button" class="rb" id="reel-next" aria-label="往右看"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    </div>
  </section>`;
  
  /* ---------- 合作：給廠商看的數字和圖表 ---------- */
  const PA = S.partner;
  const mail = `mailto:${S.site.email}?subject=${encodeURIComponent('合作洽詢：（品牌名稱）')}`;
  const maxReach = Math.max(1, ...(PA.reach || []).map(r => r.value));
  const maxCase = Math.max(1, ...(PA.case || []).map(r => r.reach));
  const maxEng = Math.max(1, ...(PA.case || []).map(r => r.engage));
  const maxSp = Math.max(1, ...(PA.sponsors || []).map(r => r.value));
  const fmt = n => Number(n).toLocaleString('en-US');
  const partner = `
  <section class="sec partner chapter" id="partner" aria-labelledby="partner-h">
    <div class="wrap">
      <header class="sh"><h2 id="partner-h">${esc(PA.heading)}</h2><p class="sh-note">${esc(PA.factsNote)}</p></header>
      <div class="pa-top">
        <div class="pa-big"><p class="big"><span>${esc(PA.big ? PA.big.value : '')}</span></p><p class="big-l">${esc(PA.big ? PA.big.label : '')}</p></div>
        <div class="pa-intro"><p class="pa-lede">${esc(PA.lede)}</p>
          <div class="pa-cta"><a class="btn" href="${esc(mail)}">${esc(PA.cta)}</a><a class="pa-mail" href="mailto:${esc(S.site.email)}">${esc(S.site.email)}</a></div></div>
      </div>
      <div class="charts">
        <figure class="chart reach">
          <figcaption>${esc(PA.reachHeading)}</figcaption>
          <ol>${(PA.reach || []).map(r => `<li><span class="cl">${esc(r.label)}</span><span class="cb"><i style="--w:${(r.value / maxReach * 100).toFixed(1)}%"></i></span><span class="cval">${esc(r.text)}</span></li>`).join('')}</ol>
        </figure>
        <figure class="chart case">
          <figcaption>${esc(PA.caseHeading)}</figcaption>
          <div class="case-grid">
            <div><p class="ck">觸及人數</p>${(PA.case || []).map(r => `<div class="crow"><span class="cl">${esc(r.label)}</span><span class="cb"><i style="--w:${(r.reach / maxCase * 100).toFixed(1)}%"></i></span><span class="cval">約 ${fmt(Math.round(r.reach / 1000) / 10)} 萬</span></div>`).join('')}</div>
            <div><p class="ck">互動次數</p>${(PA.case || []).map(r => `<div class="crow"><span class="cl">${esc(r.label)}</span><span class="cb alt"><i style="--w:${(r.engage / maxEng * 100).toFixed(1)}%"></i></span><span class="cval">${fmt(r.engage)}</span></div>`).join('')}</div>
          </div>
        </figure>
        <figure class="chart spons">
          <figcaption>${esc(PA.sponsorHeading)}</figcaption>
          <div class="cols">${(PA.sponsors || []).map(r => `<div class="col"><span class="colv">${esc(r.text)}${vf(r.verify)}</span><span class="colb"><i style="--h:${(r.value / maxSp * 100).toFixed(1)}%"></i></span><span class="coll">${esc(r.label)}</span></div>`).join('')}</div>
        </figure>
      </div>
      <div class="pa-grid">
        <div class="ways">
          <h3>可以怎麼合作</h3>
          <dl>${PA.ways.map(w => `<div><dt>${esc(w.title)}</dt><dd>${esc(w.body)}</dd></div>`).join('')}</dl>
          <p class="steps">${esc(PA.steps)}</p>
        </div>
        <div class="faq">
          <h3>常見問題</h3>
          ${PA.faq.map(f => `<details><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}
        </div>
      </div>
    </div>
  </section>`;

  /* ---------- 關於 ---------- */
  const AB = S.about;
  const about = `
  <section class="sec about" id="about" aria-labelledby="about-h">
    <div class="wrap">
      <header class="sh"><h2 id="about-h">${esc(AB.heading)}</h2><p class="sh-note">${esc(S.site.term)}</p></header>
      <div class="ab-grid">
        <dl class="organs">${AB.organs.map(o => `<div><dt>${esc(o.name)}</dt><dd>${esc(o.body)}</dd></div>`).join('')}</dl>
        <dl class="depts">${AB.departments.map(o => `<div><dt>${esc(o.name)}</dt><dd>${esc(o.body)}</dd></div>`).join('')}</dl>
      </div>
    </div>
  </section>`;
  
  const C = S.closing;
  const closing = `
  <section class="closing" aria-label="結尾照片">
    ${img(C.photo, { sizes: '100vw' })}
    <div class="wrap"><p class="url">${esc(C.text)}</p><p class="cc">${esc(capText(C.photo, C.caption).where)}｜攝影：${esc(credit(C.photo))}</p></div>
  </section>`;
  
  const footer = `
  <footer class="foot">
    <div class="wrap">
      <div class="f-org"><p class="f-name">${esc(S.site.name)}</p><p>${esc(S.site.enName)}</p><p>${esc(S.site.address)}</p></div>
      <nav aria-label="網站地圖">${NAV.map(([h, t]) => `<a href="${h}">${t}</a>`).join('')}<a href="${href(S.site.instagram)}" target="_blank" rel="noopener">Instagram${ext}</a>${S.site.facebook ? `<a href="${href(S.site.facebook)}" target="_blank" rel="noopener">Facebook${ext}</a>` : ''}${S.site.threads ? `<a href="${href(S.site.threads)}" target="_blank" rel="noopener">Threads${ext}</a>` : ''}<a href="${esc(ADMIN)}" data-admin-link>幹部登入</a><a href="/privacy/">隱私權政策</a></nav>
      <p class="f-mail">寫信給我們<br><a href="mailto:${esc(S.site.email)}">${esc(S.site.email)}</a></p>
      <p class="fine"><span>${esc(S.site.shortName)}　${esc(S.site.term)}</span><span>網站內容更新到 ${esc(longDate(S.site.updated))}</span></p>
    </div>
  </footer>`;
  
  /* ---------- 燈箱用的相簿資料 ---------- */
  const albums = {};
  for (const [id, p] of Object.entries(P)) {
    if (!usable(id)) continue;
    const [w, h] = dims(id);
    (albums[p.album] ||= { title: (ALB[p.album] || {}).title || '', items: [] }).items.push({
      id, w, h, s: widthsOf(id), u: X[id] ? null : src(id, 9999).replace('w9999', 'w'), alt: p.alt, lq: X[id] ? X[id].lqip : '',
      when: longDate(p.date || (ALB[p.album] || {}).date), where: p.place || (ALB[p.album] || {}).place || '', by: credit(id)
    });
  }
  const lightbox = `
  <dialog class="lb" id="lb" aria-label="照片">
    <div class="lb-stage" id="lb-stage"></div>
    <div class="lb-bar">
      <div class="lb-cap" id="lb-cap" aria-live="polite"></div>
      <div class="lb-ctl"><span class="lb-n" id="lb-n"></span>
        <button type="button" class="lb-b" id="lb-prev" aria-label="上一張"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" class="lb-b" id="lb-next" aria-label="下一張"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" class="lb-b" id="lb-close" aria-label="關閉"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 5l10 10M15 5 5 15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
      </div>
    </div>
    <div class="lb-thumbs" id="lb-thumbs"></div>
  </dialog>
  <script type="application/json" id="albums">${jsonText(albums)}</script>`;
  
  /* ---------- 給搜尋引擎和 AI 的結構化資料 ---------- */
  const sameAs = [S.site.instagram, S.site.facebook, S.site.threads].filter(Boolean);
  const ld = [
    {
      '@context': 'https://schema.org', '@type': 'Organization', '@id': S.site.url + '#org',
      name: S.site.name, alternateName: [S.site.shortName, S.site.abbr, S.site.enName], url: S.site.url,
      logo: S.site.url + 'assets/logo.png', email: S.site.email, description: S.site.description,
      address: { '@type': 'PostalAddress', streetAddress: '指南路二段 64 號', addressLocality: '文山區', addressRegion: '臺北市', postalCode: '116011', addressCountry: 'TW' },
      parentOrganization: { '@type': 'CollegeOrUniversity', name: '國立政治大學', url: 'https://www.nccu.edu.tw/' },
      sameAs, contactPoint: [{ '@type': 'ContactPoint', contactType: '合作洽詢', email: S.site.email, availableLanguage: ['zh-Hant', 'en'] }]
    },
    { '@context': 'https://schema.org', '@type': 'WebSite', name: S.site.shortName, url: S.site.url, inLanguage: 'zh-Hant-TW', publisher: { '@id': S.site.url + '#org' } },
    { '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: PA.faq.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }
  ];
  
  const css = `<link rel="stylesheet" href="${A}home-fonts.css">\n<link rel="stylesheet" href="${A}home.css">`;
  const html = `<!doctype html>
  <html lang="zh-Hant-TW">
  <head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
  <title>${esc(S.site.name)}｜${esc(S.site.shortName)}官方網站</title>
  <meta name="description" content="${esc(S.site.description)}">
  <link rel="canonical" href="${href(S.site.url)}">
  <link rel="icon" href="/assets/sa-mark.svg" type="image/svg+xml">
  <link rel="icon" href="/assets/icon-48.png" type="image/png" sizes="48x48">
  <link rel="apple-touch-icon" href="/apple-touch-icon.png">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(S.site.name)}">
  <meta property="og:description" content="${esc(S.site.shareText || '為可能，竭盡所能')}">
  <meta property="og:url" content="${href(S.site.url)}">
  <meta property="og:image" content="${href(S.site.url)}assets/og.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="政大學生會的標誌">
  <meta property="og:locale" content="zh_TW">
  <meta name="theme-color" content="#EEF0F2">
  ${PREVIEW ? '<meta name="robots" content="noindex">' : '<script src="/assets/ga.js?v=20261215a" async></script>'}
  ${H.slides[0] && usable(H.slides[0].photo) ? `<link rel="preload" as="image" href="${src(H.slides[0].photo, 1280)}" imagesrcset="${widthsOf(H.slides[0].photo).map(w => `${src(H.slides[0].photo, w)} ${w}w`).join(', ')}" imagesizes="(max-aspect-ratio: 3/2) 150vh, 100vw">` : ''}
  ${css}
  ${ld.map(o => `<script type="application/ld+json">${jsonText(o)}</script>`).join('\n')}
  </head>
  <body${PREVIEW ? ' class="preview"' : ''}>
  ${header}
  <main id="main">
  ${hero}
  ${intro}
  ${rights}
  ${impact}
  ${photos}
  ${partner}
  ${about}
  </main>
  ${closing}
  ${footer}
  ${lightbox}
  <script src="${A}home.js" defer></script>
  </body>
  </html>
  `;
  
  /* ---------- llms.txt：給 AI 讀的純文字說明 ---------- */
  const llms = [
    `# ${S.site.name}（${S.site.shortName}，${S.site.abbr}）`,
    '', `> ${S.site.description}`, '',
    `- 網址：${S.site.url}`, `- 電子信箱（合作洽詢）：${S.site.email}`, `- 地址：${S.site.address}`, `- Instagram：${S.site.instagram}`, `- 屆別：${S.site.term}`, '',
    '## 簡介', I.body, '',
    `## ${R.heading}（更新到 ${R.updated}）`,
    ...R.groups.flatMap(g => [`### ${g.name}組：${g.summary}`, ...g.issues.map(it => `- ${it.title}（${STATUS[it.status]}，${it.date}）：${it.body}`)]), '',
    `## ${F.heading}（${F.date}，${F.place}）`, ...F.answers.flatMap(o => o.items.map(q => `- ${o.office}｜${q.q}：${q.a}`)), '',
    `## ${IM.heading}`, ...IM.events.map(e => `- ${e.title}（${e.date}）：${e.summary} ${e.metrics.map(m => m.value + m.label).join('、')}`), '',
    `## ${PR.heading}`, `${ST.title}（${ST.date}，${ST.place}）：${ST.body}`, ...PR.items.map(n => `- ${n.date} ${n.outlet}〈${n.title}〉${n.url}`), '',
    `## ${PA.heading}`, PA.lede, PA.big ? `- ${PA.big.label}：${PA.big.value}` : '', ...(PA.reach || []).map(r => `- ${r.label}觸及：${r.text}`), ...(PA.sponsors || []).map(r => `- ${r.label}贊助：${r.text}`), PA.factsNote, ...PA.ways.map(w => `- ${w.title}：${w.body}`), PA.steps, '',
    '## 常見問題', ...PA.faq.flatMap(f => [`### ${f.q}`, f.a]), ''
  ].join('\n');
  
  return { html, llms, albums };
}
