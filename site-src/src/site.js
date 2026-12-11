/* 政大學生會官網：互動（照片輪播、權益小組切換、展開收合、照片長廊、放大燈箱）
   所有文字都已經寫在網頁裡，這支程式只負責動態；沒有它，網頁一樣看得到全部內容。 */
(function () {
  'use strict';
  var doc = document.documentElement;
  doc.classList.add('js');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return [].slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var ICON_PAUSE = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" rx="1"/><rect x="9.5" y="2" width="3.5" height="12" rx="1"/></svg>';
  var ICON_PLAY = '<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>';

  /* ---------- 頁首：手機選單 ---------- */
  var top = $('#top'), menu = $('#menu'), nav = $('#nav');
  var lockY = 0;
  function lockPage(on) {
    // 手機選單打開時把頁面固定住（iOS Safari 只設 overflow: hidden 還是會捲）
    var b = document.body, h = document.documentElement;
    if (on) {
      if (b.style.position === 'fixed') return;
      lockY = window.scrollY; h.classList.add('menu-open');
      b.style.position = 'fixed'; b.style.top = -lockY + 'px'; b.style.left = '0'; b.style.right = '0'; b.style.width = '100%';
    } else if (b.style.position === 'fixed') {
      b.style.position = ''; b.style.top = ''; b.style.left = ''; b.style.right = ''; b.style.width = '';
      h.classList.remove('menu-open'); h.style.scrollBehavior = 'auto'; window.scrollTo(0, lockY); h.style.scrollBehavior = '';
    }
  }
  function setMenu(open) { top.classList.toggle('open', open); menu.setAttribute('aria-expanded', String(open)); lockPage(open); }
  menu.addEventListener('click', function () { setMenu(!top.classList.contains('open')); });
  nav.addEventListener('click', function (e) { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && top.classList.contains('open')) { setMenu(false); menu.focus(); } });
  window.addEventListener('resize', function () { if (top.classList.contains('open') && window.innerWidth > 900) setMenu(false); });

  /* ---------- 首屏輪播 ---------- */
  var slides = $$('.slide'), bars = $('#bars'), hcap = $('#hcap'), btn = $('#pause'), hero = $('.hero');
  var DUR = 6500, cur = 0, timer = null, paused = reduce, userPaused = reduce, left = DUR, started = 0, autoPaused = false;
  bars.innerHTML = slides.map(function () { return '<span><i></i></span>'; }).join('');
  bars.style.setProperty('--dur', DUR / 1000 + 's');
  var spans = [].slice.call(bars.children);
  function show(i) {
    var prev = slides[cur];
    slides.forEach(function (s) { s.classList.remove('was'); });
    if (prev !== slides[i]) { prev.classList.remove('on'); prev.classList.add('was'); }
    var im = slides[i].querySelector('img');
    if (im.loading === 'lazy') im.loading = 'eager';
    im.style.animation = 'none'; void im.offsetWidth; im.style.animation = '';
    slides[i].classList.add('on');
    cur = i;
    var d = slides[i].dataset;
    hcap.innerHTML = '<b>' + esc(d.where) + '</b>' + esc(d.when) + '｜攝影：' + esc(d.by);
    spans.forEach(function (s, k) { s.className = k < i ? 'done' : ''; });
    if (!paused) { void spans[i].offsetWidth; spans[i].className = 'run'; }
    left = DUR; schedule();
    var nx = slides[(i + 1) % slides.length].querySelector('img'); if (nx.loading === 'lazy') nx.loading = 'eager';
  }
  function schedule() { clearTimeout(timer); if (paused) return; started = Date.now(); timer = setTimeout(function () { show((cur + 1) % slides.length); }, left); }
  function setPaused(p) {
    paused = p; hero.classList.toggle('paused', p);
    btn.setAttribute('aria-label', p ? '繼續播放照片輪播' : '暫停照片輪播');
    btn.innerHTML = p ? ICON_PLAY : ICON_PAUSE;
    if (p) { clearTimeout(timer); left = Math.max(400, left - (Date.now() - started)); }
    else { if (!spans[cur].classList.contains('run')) spans[cur].className = 'run'; schedule(); }
  }
  btn.innerHTML = ICON_PAUSE;
  btn.addEventListener('click', function () { userPaused = !paused; setPaused(!paused); });
  show(0);
  if (reduce) setPaused(true);
  document.addEventListener('visibilitychange', function () { if (!userPaused) setPaused(document.hidden); });

  /* ---------- 捲動：頁首變實底、首屏縮成一張照片 ---------- */
  var frame = $('#frame'), heroCopy = $('.hero-copy'), ticking = false;
  function onScroll() {
    ticking = false;
    var y = scrollY, vh = innerHeight;
    top.classList.toggle('solid', y > vh * .82);
    if (reduce) return;
    var p = Math.min(1, Math.max(0, y / vh));
    if (p < 1) {
      var ins = p * 6;
      frame.style.clipPath = 'inset(' + ins + '% ' + ins + '% ' + ins + '% ' + ins + '% round ' + (p * 22) + 'px)';
      heroCopy.style.transform = 'translateY(' + (-p * 120) + 'px)';
      heroCopy.style.opacity = String(Math.max(0, 1 - p * 2.2));
    }
    if (p >= 1 && !paused && !userPaused) { setPaused(true); autoPaused = true; }
    if (p < 1 && autoPaused && !userPaused) { autoPaused = false; setPaused(false); }
  }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  /* ---------- 展開收合（議題、八長座談、常見問題）：有高度動畫 ---------- */
  $$('details').forEach(function (d) {
    var sum = d.querySelector('summary');
    sum.addEventListener('click', function (e) {
      if (reduce || !d.animate) return;
      e.preventDefault();
      if (d._anim) d._anim.cancel();
      var from = d.offsetHeight;
      if (!d.open) {
        d.open = true;
        var to = d.offsetHeight;
        d._anim = d.animate({ height: [from + 'px', to + 'px'] }, { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' });
        var body = d.lastElementChild;
        if (body && body !== sum) body.animate({ opacity: [0, 1], transform: ['translateY(-4px)', 'none'] }, { duration: 300, easing: 'ease-out' });
      } else {
        var shut = sum.offsetHeight + (parseFloat(getComputedStyle(d).borderBottomWidth) || 0);
        d._anim = d.animate({ height: [from + 'px', shut + 'px'] }, { duration: 260, easing: 'cubic-bezier(.4,0,.2,1)' });
        d._anim.onfinish = function () { d.open = false; };
      }
      d._anim.oncancel = null;
      d.style.overflow = 'hidden';
      d._anim.finished.then(function () { d.style.overflow = ''; d._anim = null; }, function () {});
    });
  });

  /* ---------- 權益：四個小組的分頁，照片切成長條換過去 ---------- */
  var tabs = $$('.tab'), coverFrame = $('.cover-frame'), cvs = $$('.cv'), coverCap = $('#cover-cap'), caps = $('#cover-caps');
  var switching = null, coverSeq = 0;
  // 權益區快到畫面時，先把四組的照片都載好，切換時才不會停在上一張
  if (cvs.length && 'IntersectionObserver' in window) {
    var preIO = new IntersectionObserver(function (es) {
      if (!es.some(function (e) { return e.isIntersecting; })) return;
      cvs.forEach(function (c) { var im = c.querySelector('img'); if (im && im.loading === 'lazy') im.loading = 'eager'; });
      preIO.disconnect();
    }, { rootMargin: '800px 0px' });
    preIO.observe(coverFrame);
  }
  function selectTab(t, focus) {
    if (t.getAttribute('aria-selected') === 'true') return;
    tabs.forEach(function (x) { var on = x === t; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; $('#' + x.getAttribute('aria-controls')).hidden = !on; });
    if (focus) t.focus();
    moveInk(); if (t.scrollIntoView && t.parentNode.scrollWidth > t.parentNode.clientWidth) t.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce ? 'auto' : 'smooth' });
    var panel = $('#' + t.getAttribute('aria-controls'));
    if (!reduce) { panel.classList.remove('enter'); $$('.issues li', panel).forEach(function (li, k) { li.style.setProperty('--k', k); }); void panel.offsetWidth; panel.classList.add('enter'); }
    var key = t.dataset.cover, next = cvs.filter(function (c) { return c.dataset.key === key; })[0];
    var cp = caps.content.querySelector('[data-key="' + key + '"]'); if (cp) coverCap.innerHTML = cp.innerHTML;
    if (!next) return;
    var my = ++coverSeq;
    var nimg = next.querySelector('img'); if (nimg.loading === 'lazy') nimg.loading = 'eager';
    var settle = function () { if (my === coverSeq) cvs.forEach(function (c) { c.classList.toggle('on', c === next); }); };
    if (reduce || !coverFrame.animate) { settle(); return; }
    if (switching) { switching.forEach(function (a) { a.finish(); }); switching = null; }
    // 照片還沒載好就先直接換，不播動畫，免得畫面停在上一組的照片
    if (!(nimg.complete && nimg.naturalWidth)) {
      settle();
      return;
    }
    var N = innerWidth < 640 ? 4 : 6, wrap = document.createElement('div'); wrap.className = 'strips'; wrap.setAttribute('aria-hidden', 'true');
    var anims = [];
    for (var i = 0; i < N; i++) {
      var s = document.createElement('div');
      var l = (i * 100 / N).toFixed(3), r = (100 - (i + 1) * 100 / N).toFixed(3);
      s.style.clipPath = 'inset(0 ' + r + '% 0 ' + l + '%)';
      var c = nimg.cloneNode(); c.removeAttribute('loading'); c.alt = ''; s.appendChild(c); wrap.appendChild(s);
      var fromTop = i % 2 === 0;
      anims.push(s.animate([
        { clipPath: fromTop ? 'inset(0 ' + r + '% 100% ' + l + '%)' : 'inset(100% ' + r + '% 0 ' + l + '%)' },
        { clipPath: 'inset(0 ' + r + '% 0 ' + l + '%)' }
      ], { duration: 720, delay: i * 55, easing: 'cubic-bezier(.77,0,.18,1)', fill: 'both' }));
      anims.push(c.animate([{ transform: 'scale(1.12)' }, { transform: 'scale(1)' }], { duration: 760, delay: i * 55, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' }));
    }
    coverFrame.appendChild(wrap);
    switching = anims;
    Promise.all(anims.map(function (a) { return a.finished; })).then(function () {
      settle(); wrap.remove(); if (switching === anims) switching = null;
    }, function () { settle(); wrap.remove(); if (switching === anims) switching = null; });
  }
  var ink = $('.tab-ink');
  function moveInk() { var t = tabs.filter(function (x) { return x.getAttribute('aria-selected') === 'true'; })[0]; if (!t || !ink) return; ink.style.width = t.offsetWidth + 'px'; ink.style.transform = 'translateX(' + t.offsetLeft + 'px)'; }
  addEventListener('resize', moveInk); addEventListener('load', moveInk); moveInk();
  tabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectTab(t); });
    t.addEventListener('keydown', function (e) {
      var j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (j === undefined) return;
      e.preventDefault(); selectTab(tabs[(j + tabs.length) % tabs.length], true);
    });
  });

  /* ---------- 權益：點狀態篩選議題 ---------- */
  var sks = $$('.sk');
  function applyFilter(f) {
    sks.forEach(function (b) { var on = b.dataset.filter === f; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    $$('.panel').forEach(function (pn) {
      var shown = 0;
      $$('.issues li', pn).forEach(function (li, k) { var ok = !f || li.dataset.status === f; li.hidden = !ok; if (ok) { li.style.setProperty('--k', shown); shown++; } });
      $('.empty', pn).hidden = shown > 0;
      if (!reduce && !pn.hidden) { pn.classList.remove('enter'); void pn.offsetWidth; pn.classList.add('enter'); }
    });
    // 篩選後，跳到第一個還有議題的小組
    var cur = tabs.filter(function (x) { return x.getAttribute('aria-selected') === 'true'; })[0];
    var curPanel = cur && $('#' + cur.getAttribute('aria-controls'));
    if (f && curPanel && !$$('.issues li', curPanel).some(function (li) { return !li.hidden; })) {
      var t2 = tabs.filter(function (x) { return $$('.issues li', $('#' + x.getAttribute('aria-controls'))).some(function (li) { return !li.hidden; }); })[0];
      if (t2) selectTab(t2);
    }
    tabs.forEach(function (x) { var n = $$('.issues li', $('#' + x.getAttribute('aria-controls'))).filter(function (li) { return !li.hidden; }).length; var c = $('.tc', x); if (c) c.firstChild.nodeValue = String(n); });
  }
  sks.forEach(function (b) { b.addEventListener('click', function () { applyFilter(b.classList.contains('on') && b.dataset.filter ? '' : b.dataset.filter); }); });

  /* ---------- 八長座談：處室分頁 ---------- */
  var otabs = $$('.otabs [role="tab"]');
  function selectOffice(t, focus) {
    otabs.forEach(function (x) { var on = x === t; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; var pn = $('#' + x.getAttribute('aria-controls')); pn.hidden = !on; if (on && !reduce) { $$('.qa li', pn).forEach(function (li, k) { li.style.setProperty('--k', k); }); pn.classList.remove('enter'); void pn.offsetWidth; pn.classList.add('enter'); } });
    if (focus) t.focus();
    if (t.scrollIntoView && t.parentNode.scrollWidth > t.parentNode.clientWidth) t.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce ? 'auto' : 'smooth' });
  }
  otabs.forEach(function (t, i) {
    t.addEventListener('click', function () { selectOffice(t); });
    t.addEventListener('keydown', function (e) { var j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: otabs.length - 1 }[e.key]; if (j === undefined) return; e.preventDefault(); selectOffice(otabs[(j + otabs.length) % otabs.length], true); });
  });

  /* ---------- 章節：頁首和手機章節列標出現在看到哪一章 ---------- */
  var chapters = ['rights', 'impact', 'photos', 'partner', 'about'].map(function (id) { return document.getElementById(id); }).filter(Boolean);
  var navLinks = $$('.nav a[href^="#"], .chnav a');
  var chbar = $('#chnav-bar'), chin = $('.chnav-in'), lastCh = '';
  function spy() {
    var y = innerHeight * .35, cur = '';
    chapters.forEach(function (c) { if (c.getBoundingClientRect().top <= y) cur = c.id; });
    var last = chapters[chapters.length - 1];
    if (last && last.getBoundingClientRect().bottom < y) cur = '';
    if (cur !== lastCh) {
      lastCh = cur;
      navLinks.forEach(function (a) { if (a.getAttribute('href') === '#' + cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      var act = chin && $('a[aria-current]', chin);
      if (act && chin.scrollWidth > chin.clientWidth) chin.scrollTo({ left: act.offsetLeft - 16, behavior: reduce ? 'auto' : 'smooth' });
    }
    if (chbar) { var d = document.documentElement; chbar.style.setProperty('--p', Math.min(1, Math.max(0, scrollY / (d.scrollHeight - innerHeight))).toFixed(4)); }
  }
  addEventListener('scroll', function () { requestAnimationFrame(spy); }, { passive: true });
  spy();

  /* ---------- 捲到才出現：活動照片展開、數字跑起來、贊助長條 ---------- */
  var reveal = $$('.evpic .zoom, .ppic .zoom');
  var nums = $$('[data-count]'), spon = $$('.spon').concat($$('.sh, .toc, .sbar, .chart'));
  if ('IntersectionObserver' in window && !reduce) {
    reveal.forEach(function (el) { el.classList.add('rv'); });
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -12% 0px' });
    reveal.concat(spon).forEach(function (el) { io.observe(el); });
    var io2 = new IntersectionObserver(function (es) {
      es.forEach(function (en) {
        if (!en.isIntersecting) return; io2.unobserve(en.target);
        var el = en.target, to = +el.dataset.count, t0 = performance.now();
        (function step(t) { var k = Math.min(1, (t - t0) / 1500); var e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e).toLocaleString('en-US'); if (k < 1) requestAnimationFrame(step); })(t0);
      });
    }, { threshold: .6 });
    nums.forEach(function (n) { n.textContent = '0'; io2.observe(n); });
  } else { spon.forEach(function (s) { s.classList.add('in'); }); }

  /* ---------- 照片長廊：可以拖、可以按鈕左右、看得到進度 ---------- */
  var reel = $('#reel'), rprog = $('#reel-prog'), rprev = $('#reel-prev'), rnext = $('#reel-next');
  function reelUpdate() {
    var max = reel.scrollWidth - reel.clientWidth, p = max > 0 ? reel.scrollLeft / max : 0;
    rprog.style.transform = 'scaleX(' + Math.max(.04, p) + ')';
    rprev.disabled = reel.scrollLeft < 4; rnext.disabled = reel.scrollLeft > max - 4;
  }
  reel.addEventListener('scroll', reelUpdate, { passive: true });
  addEventListener('resize', reelUpdate); reelUpdate();
  function reelStep(dir) { reel.scrollBy({ left: dir * reel.clientWidth * .8, behavior: reduce ? 'auto' : 'smooth' }); }
  rprev.addEventListener('click', function () { reelStep(-1); });
  rnext.addEventListener('click', function () { reelStep(1); });
  (function () {
    var down = false, sx = 0, sl = 0, moved = false, vx = 0, lx = 0, lt = 0, raf = 0;
    reel.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      down = true; moved = false; sx = lx = e.clientX; sl = reel.scrollLeft; lt = performance.now(); vx = 0; cancelAnimationFrame(raf);
    });
    addEventListener('pointermove', function (e) {
      if (!down) return;
      var dx = e.clientX - sx;
      if (!moved && Math.abs(dx) > 6) { moved = true; reel.classList.add('drag'); }
      if (!moved) return;
      var now = performance.now(); vx = (e.clientX - lx) / Math.max(1, now - lt); lx = e.clientX; lt = now;
      reel.scrollLeft = sl - dx;
    });
    addEventListener('pointerup', function () {
      if (!down) return; down = false;
      if (!moved) return;
      setTimeout(function () { reel.classList.remove('drag'); }, 0);
      if (reduce) return;
      var v = -vx * 16;
      (function coast() { if (Math.abs(v) < .4) return; reel.scrollLeft += v; v *= .93; raf = requestAnimationFrame(coast); })();
    });
  })();

  /* ---------- 放大燈箱 ---------- */
  var ALB = JSON.parse($('#albums').textContent);
  var lb = $('#lb'), stage = $('#lb-stage'), lcap = $('#lb-cap'), lnum = $('#lb-n'), thumbs = $('#lb-thumbs');
  var album = null, idx = 0, track = null, opener = null;
  function url(it, w) { return it.u ? it.u + w : 'img/' + it.id + '-' + w + '.webp'; }
  function srcset(it) { return it.s.map(function (w) { return url(it, w) + ' ' + w + 'w'; }).join(', '); }
  function mid(it) { for (var k = 0; k < it.s.length; k++) if (it.s[k] >= 1280) return it.s[k]; return it.s[it.s.length - 1]; }
  function load(i) {
    var sl = track && track.children[i]; if (!sl || sl.firstChild) return;
    var it = album.items[i], im = new Image();
    im.alt = it.alt; im.decoding = 'async'; im.sizes = '100vw'; im.srcset = srcset(it); im.src = url(it, mid(it));
    im.width = it.w; im.height = it.h; im.draggable = false; if (it.lq) im.style.backgroundImage = 'url(' + it.lq + ')'; im.style.backgroundSize = 'cover';
    sl.appendChild(im);
  }
  function render() {
    var it = album.items[idx];
    track.style.transform = 'translate3d(' + (-idx * 100) + '%,0,0)';
    [idx - 1, idx, idx + 1].forEach(function (k) { if (k >= 0 && k < album.items.length) load(k); });
    lcap.innerHTML = '<b>' + esc(album.title) + '</b>' + esc(it.alt) + '<br>' + esc([it.when, it.where].filter(Boolean).join('，')) + '｜攝影：' + esc(it.by);
    lnum.textContent = (idx + 1) + ' / ' + album.items.length;
    $$('button', thumbs).forEach(function (b, k) { b.setAttribute('aria-current', String(k === idx)); if (k === idx && b.scrollIntoView) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reduce ? 'auto' : 'smooth' }); });
    $('#lb-prev').disabled = idx === 0; $('#lb-next').disabled = idx === album.items.length - 1;
  }
  function go(i, instant) {
    idx = Math.max(0, Math.min(album.items.length - 1, i));
    track.style.transition = instant || reduce ? 'none' : 'transform .45s cubic-bezier(.16,1,.3,1)';
    render();
  }
  function fitRect(it) {
    var r = stage.getBoundingClientRect(), padX = innerWidth < 640 ? 0 : Math.max(12, Math.min(72, innerWidth * .05)), padT = Math.max(12, Math.min(40, innerWidth * .03));
    var bw = r.width - padX * 2, bh = r.height - padT - 8, sc = Math.min(bw / it.w, bh / it.h, 1);
    var w = it.w * sc, h = it.h * sc;
    return { left: r.left + (r.width - w) / 2, top: r.top + padT + (bh - h) / 2, width: w, height: h };
  }
  function open(key, i, from) {
    album = ALB[key]; if (!album) return;
    opener = from || document.activeElement;
    stage.innerHTML = ''; track = document.createElement('div'); track.className = 'lb-track';
    album.items.forEach(function () { var s = document.createElement('div'); s.className = 'lb-slide'; track.appendChild(s); });
    stage.appendChild(track);
    thumbs.innerHTML = album.items.map(function (it, k) { return '<button type="button" data-k="' + k + '" aria-label="第 ' + (k + 1) + ' 張"><img src="' + url(it, it.s[0]) + '" alt="" width="' + it.w + '" height="' + it.h + '" loading="lazy"></button>'; }).join('');
    doc.style.overflow = 'hidden';
    lb.showModal();
    go(i, true);
    var srcImg = from && from.querySelector && from.querySelector('img');
    if (!reduce && srcImg && srcImg.getBoundingClientRect) {
      var a = srcImg.getBoundingClientRect(), b = fitRect(album.items[idx]);
      var fly = document.createElement('img'); fly.className = 'lb-fly'; fly.src = srcImg.currentSrc || srcImg.src; fly.alt = '';
      Object.assign(fly.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' });
      lb.appendChild(fly);
      var cur = track.children[idx]; cur.style.opacity = '0';
      var sx = a.width / b.width, sy = a.height / b.height;
      fly.animate([
        { transform: 'translate(' + (a.left - b.left) + 'px,' + (a.top - b.top) + 'px) scale(' + sx + ',' + sy + ')', transformOrigin: '0 0' },
        { transform: 'none', transformOrigin: '0 0' }
      ], { duration: 480, easing: 'cubic-bezier(.16,1,.3,1)' }).finished.then(function () { cur.style.opacity = ''; fly.remove(); });
      lb.animate({ backgroundColor: ['rgba(16,18,22,0)', 'rgba(16,18,22,.96)'] }, { duration: 380, easing: 'ease-out' });
      [$('.lb-bar', lb), thumbs].forEach(function (el) { el.animate({ opacity: [0, 1] }, { duration: 300, delay: 160, fill: 'backwards' }); });
    }
    $('#lb-close').focus();
  }
  function close() {
    if (!lb.open) return;
    var done = function () { lb.close(); };
    if (reduce || !lb.animate) done();
    else lb.animate({ opacity: [1, 0] }, { duration: 200, easing: 'ease-in' }).finished.then(done, done);
  }
  lb.addEventListener('close', function () { doc.style.overflow = ''; stage.innerHTML = ''; if (opener && opener.focus) opener.focus({ preventScroll: true }); });
  lb.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
  $('#lb-close').addEventListener('click', close);
  $('#lb-prev').addEventListener('click', function () { go(idx - 1); });
  $('#lb-next').addEventListener('click', function () { go(idx + 1); });
  thumbs.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) go(+b.dataset.k); });
  lb.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(idx - 1); }
  });
  stage.addEventListener('click', function (e) { if (!e.target.closest('img') && !swiped) close(); });
  // 手指左右滑換照片、往下滑關掉
  var sx0 = 0, sy0 = 0, sdx = 0, sdy = 0, sdown = false, axis = '', swiped = false;
  stage.addEventListener('pointerdown', function (e) { if (e.button) return; sdown = true; axis = ''; swiped = false; sx0 = e.clientX; sy0 = e.clientY; sdx = sdy = 0; track.style.transition = 'none'; });
  stage.addEventListener('pointermove', function (e) {
    if (!sdown) return;
    sdx = e.clientX - sx0; sdy = e.clientY - sy0;
    if (!axis && Math.abs(sdx) + Math.abs(sdy) > 8) { axis = Math.abs(sdx) > Math.abs(sdy) ? 'x' : 'y'; try { stage.setPointerCapture(e.pointerId); } catch (_) {} }
    if (axis === 'x') { var edge = (idx === 0 && sdx > 0) || (idx === album.items.length - 1 && sdx < 0) ? .35 : 1; track.style.transform = 'translate3d(calc(' + (-idx * 100) + '% + ' + (sdx * edge) + 'px),0,0)'; }
    else if (axis === 'y' && sdy > 0) { track.style.transform = 'translate3d(' + (-idx * 100) + '%,' + sdy + 'px,0)'; lb.style.backgroundColor = 'rgba(16,18,22,' + Math.max(.4, .96 - sdy / 600) + ')'; }
  });
  function sEnd() {
    if (!sdown) return; sdown = false;
    swiped = !!axis;
    lb.style.backgroundColor = '';
    if (axis === 'x' && Math.abs(sdx) > Math.min(90, stage.clientWidth * .15)) go(idx + (sdx < 0 ? 1 : -1));
    else if (axis === 'y' && sdy > 120) close();
    else go(idx);
  }
  stage.addEventListener('pointerup', sEnd); stage.addEventListener('pointercancel', sEnd);

  document.addEventListener('click', function (e) {
    var z = e.target.closest('[data-open]');
    if (z) {
      var id = z.dataset.open;
      for (var k in ALB) { var items = ALB[k].items; for (var j = 0; j < items.length; j++) if (items[j].id === id) { open(k, j, z); return; } }
      return;
    }
    var a = e.target.closest('[data-album]');
    if (a) { var ev = a.closest('.ev'), z2 = ev && ev.querySelector('[data-open]'); var key = a.dataset.album, first = 0; if (z2) ALB[key].items.forEach(function (it, j) { if (it.id === z2.dataset.open) first = j; }); open(key, first, z2 || a); }
  });

  /* ---------- 幹部入口彩蛋 ----------
     桌機：依序按 ↑ ↓ ← →（只記錄最後四個按鍵，不攔截，方向鍵照樣能捲頁面；在輸入框裡不算）
     手機：2 秒內連點左上角標誌 5 下（前 4 下照原本行為回到頁首，第 5 下才攔下來）
     觸發後：暗角＋對焦框從角落滑進來、掠過、定在中央約 0.55 秒 → 合焦鎖定約 0.4 秒 → 前往頁尾「幹部登入」的網址 */
  (function () {
    var adminA = $('[data-admin-link]');
    if (!adminA) return;
    var fired = false;
    function fire() {
      if (fired) return;
      fired = true;
      if (top.classList.contains('open')) setMenu(false);
      var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      var af = document.createElement('div');
      af.className = 'af';
      af.setAttribute('role', 'status');
      af.setAttribute('aria-live', 'assertive');
      af.innerHTML = '<div class="af-vig"></div><div class="af-box"><i></i><i></i><i></i><i></i><span class="af-pt"></span></div><p class="af-msg"><b></b>AF LOCK｜切換至幹部後台</p>';
      // 每次從不同的角落滑進來
      var box = af.querySelector('.af-box'), sx = Math.random() < .5 ? -1 : 1, sy = Math.random() < .5 ? -1 : 1;
      box.style.setProperty('--ax', (sx * (18 + Math.random() * 10)).toFixed(1) + 'vw');
      box.style.setProperty('--ay', (sy * (12 + Math.random() * 8)).toFixed(1) + 'vh');
      box.style.setProperty('--bx', (-sx * (5 + Math.random() * 4)).toFixed(1) + 'vw');
      box.style.setProperty('--by', (-sy * (3 + Math.random() * 3)).toFixed(1) + 'vh');
      document.body.appendChild(af);
      setTimeout(function () {
        af.classList.add('lock');
        setTimeout(function () { location.href = adminA.href; }, 400);
      }, still ? 0 : 550);
    }
    var CODE = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'], keys = [];
    document.addEventListener('keydown', function (e) {
      var t = e.target;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      keys.push(e.key);
      if (keys.length > 4) keys.shift();
      if (keys.length === 4 && keys.every(function (k, i) { return k === CODE[i]; })) { keys = []; fire(); }
    });
    var brand = $('.brand'), taps = [];
    if (!brand) return;
    brand.addEventListener('click', function (e) {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      var now = Date.now();
      taps = taps.filter(function (x) { return now - x < 2000; });
      taps.push(now);
      if (taps.length >= 5) { e.preventDefault(); taps = []; fire(); return; }
      // 在首頁點標誌本來會重新載入同一頁；改成直接回到頁首（看起來一樣），連點才數得到
      if (brand.href.split('#')[0] === location.href.split('#')[0]) {
        e.preventDefault();
        if (top.classList.contains('open')) setMenu(false);
        if (location.hash) history.replaceState(null, '', location.pathname + location.search);
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      }
    });
  })();

})();
