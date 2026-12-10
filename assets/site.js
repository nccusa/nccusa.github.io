// 政大學生會官網的互動（2026-12 第一版，風格 A「指南山」）
// 有：手機選單、往上捲出現的頂部選單、首屏的雨／霧／即時天氣、滑鼠和捲動帶動山的前後層次、
// 捲到才畫出來的線條、活動清單（資料在 assets/events.js）、「一年怎麼過」標出這個月。
// 設定「減少動態」的人：不下雨、不視差，內容照常顯示。
(function () {
  'use strict';
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = window.matchMedia && matchMedia('(pointer: fine)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var store = {
    get: function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 不能存就算了 */ } },
  };

  // ---------- 手機選單 ----------
  function bindMenu(nav) {
    var btn = $('.menu-btn', nav), menu = $('.menu', nav);
    if (!btn || !menu) return;
    btn.addEventListener('click', function () {
      var open = menu.classList.toggle('open');
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      btn.textContent = open ? '關閉' : '選單';
    });
    menu.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && menu.classList.contains('open')) { btn.click(); btn.focus(); }
    });
  }
  var mainNav = $('header .nav');
  if (mainNav) bindMenu(mainNav);

  // ---------- 往下捲時藏起來、往上捲時出現的頂部選單 ----------
  if (mainNav) {
    var bar = document.createElement('div');
    bar.className = 'topbar';
    bar.setAttribute('aria-hidden', 'true');
    var wrap = document.createElement('div');
    wrap.className = 'wrap';
    var copy = mainNav.cloneNode(true);
    copy.removeAttribute('aria-label');
    $$('[id]', copy).forEach(function (el) { el.removeAttribute('id'); });
    $$('[aria-controls]', copy).forEach(function (el) { el.removeAttribute('aria-controls'); });
    wrap.appendChild(copy);
    bar.appendChild(wrap);
    $$('a, button', bar).forEach(function (el) { el.tabIndex = -1; });
    document.body.appendChild(bar);
    bindMenu(copy);
    var lastY = window.scrollY, ticking = false;
    var heroEl = $('.hero');
    window.addEventListener('scroll', function () {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        var y = window.scrollY, limit = heroEl ? heroEl.offsetHeight : 400;
        var show = y > limit && y < lastY;
        bar.classList.toggle('show', show);
        bar.setAttribute('aria-hidden', show ? 'false' : 'true');
        $$('a, button', bar).forEach(function (el) { el.tabIndex = show ? 0 : -1; });
        if (!show) { var m = $('.menu', bar); if (m && m.classList.contains('open')) $('.menu-btn', bar).click(); }
        lastY = y; ticking = false;
      });
    }, { passive: true });
  }

  // ---------- 首屏：雨、霧、天氣、山的層次 ----------
  var hero = $('.hero-home');
  if (hero) {
    var rain = $('.rain', hero);
    var toggle = $('.rain-toggle', hero);
    var label = toggle ? $('span', toggle) : null;

    function makeRain(n) {
      if (!rain) return;
      rain.innerHTML = '';
      if (reduce) return;
      for (var i = 0; i < n; i++) {
        var d = document.createElement('i');
        d.style.left = ((i * 37 + (i % 7) * 13) % 100) + '%';
        d.style.top = ((i * 29) % 140) + 'px';
        d.style.height = (36 + (i * 17) % 56) + 'px';
        d.style.animationDuration = (0.8 + ((i * 7) % 7) / 10) + 's';
        d.style.animationDelay = '-' + (((i * 13) % 23) / 10) + 's';
        rain.appendChild(d);
      }
    }
    function setDry(dry, remember) {
      hero.classList.toggle('dry', dry);
      if (toggle) {
        toggle.setAttribute('aria-pressed', dry ? 'true' : 'false');
        if (label) label.textContent = dry ? '下點雨' : '停雨';
      }
      if (remember) store.set('nccusa-rain', dry ? 'off' : 'on');
    }
    if (reduce && toggle) toggle.hidden = true;
    if (toggle) toggle.addEventListener('click', function () { setDry(!hero.classList.contains('dry'), true); });

    // 先照預設下小雨；拿到木柵的即時天氣再換（Open-Meteo，免金鑰；拿不到就維持小雨）
    makeRain(28);
    setDry(store.get('nccusa-rain') === 'off', false);
    var KEY = 'nccusa-weather', cached = null;
    try { cached = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { cached = null; }
    if (cached && Date.now() - cached.t < 15 * 60 * 1000) applyWeather(cached.w);
    else if (window.fetch) {
      fetch('https://api.open-meteo.com/v1/forecast?latitude=24.9868&longitude=121.5760&current=temperature_2m,precipitation,weather_code,is_day&timezone=Asia%2FTaipei')
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (!j || !j.current) return;
          var w = { temp: Math.round(j.current.temperature_2m), code: j.current.weather_code, rain: j.current.precipitation, day: j.current.is_day };
          try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), w: w })); } catch (e) { /* ignore */ }
          applyWeather(w);
        })
        .catch(function () { /* 拿不到天氣就維持預設 */ });
    }
    function applyWeather(w) {
      var c = w.code, wet = (c >= 51 && c <= 67) || (c >= 80 && c <= 82) || c >= 95 || w.rain > 0;
      var heavy = c === 65 || c === 82 || c >= 95 || w.rain >= 4;
      var fog = c === 45 || c === 48;
      var sunny = !wet && !fog && c <= 2 && w.day === 1;
      hero.classList.toggle('sunny', sunny);
      hero.classList.toggle('night', w.day === 0);
      hero.classList.toggle('foggy', fog || c === 3);
      var text;
      if (c >= 95) text = '雷雨，出門記得帶傘';
      else if (heavy) text = '雨下很大';
      else if (wet) text = '在下雨';
      else if (fog) text = '起霧了';
      else if (c === 3) text = '陰天';
      else text = w.day === 1 ? '難得沒下雨' : '沒下雨';
      if (wet) { makeRain(heavy ? 64 : 28); if (store.get('nccusa-rain') !== 'off') setDry(false, false); }
      else setDry(true, false);
      var cap = $('.weather', hero);
      if (cap) { cap.textContent = '政大現在 ' + w.temp + '°C，' + text; cap.classList.add('ready'); }
    }

    // 滑鼠左右移動：雨跟著風向斜；遠近的山錯開一點
    var layers = $$('[data-depth]', hero);
    var px = 0, sy = 0, raf = 0;
    function paint() {
      raf = 0;
      layers.forEach(function (l) {
        var d = parseFloat(l.getAttribute('data-depth'));
        l.style.transform = 'translate(' + (px * (1 - d) * -24).toFixed(1) + 'px,' + (sy * d * 0.35).toFixed(1) + 'px)';
      });
      if (rain) rain.style.setProperty('--wind', (-6 + px * 14).toFixed(1) + 'deg');
    }
    if (!reduce) {
      if (finePointer) {
        hero.addEventListener('pointermove', function (e) {
          px = e.clientX / window.innerWidth - 0.5;
          if (!raf) raf = requestAnimationFrame(paint);
        });
      }
      window.addEventListener('scroll', function () {
        var y = window.scrollY;
        if (y > hero.offsetHeight) return;
        sy = y;
        if (!raf) raf = requestAnimationFrame(paint);
      }, { passive: true });
    }
  }

  // ---------- 活動清單（資料在 assets/events.js） ----------
  var EV = window.NCCUSA_EVENTS || [];
  var today = (function () {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei' }).format(new Date()); }
    catch (e) { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  })();
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function parts(iso) { var p = iso.split('-'); return { y: +p[0], m: +p[1], d: +p[2] }; }
  function wd(iso) { var p = parts(iso); return '日一二三四五六'.charAt(new Date(p.y, p.m - 1, p.d).getDay()); }
  function daysTo(iso) { var a = parts(iso), b = parts(today); return Math.round((Date.UTC(a.y, a.m - 1, a.d) - Date.UTC(b.y, b.m - 1, b.d)) / 86400000); }
  function last(e) { return e.end || e.date; }
  var upcoming = EV.filter(function (e) { return !e.date || last(e) >= today; })
    .sort(function (a, b) { return (a.date || '9999') < (b.date || '9999') ? -1 : 1; });
  var past = EV.filter(function (e) { return e.date && last(e) < today; })
    .sort(function (a, b) { return a.date < b.date ? 1 : -1; });

  function soon(e) {
    if (!e.date) return e.label || '';
    if (e.date <= today && last(e) >= today) return '進行中';
    var n = daysTo(e.date);
    return n === 1 ? '明天' : n + ' 天後';
  }
  function title(e) { return e.url ? '<a href="' + esc(e.url) + '">' + esc(e.title) + '</a>' : esc(e.title); }
  function trailItem(e) {
    var p = e.date ? parts(e.date) : null;
    var date = p ? (p.m + '.' + ('0' + p.d).slice(-2) + '<small>週' + wd(e.date) + '</small>') : esc(e.label || '');
    var where = [e.place, e.org ? e.org + '主辦' : ''].filter(Boolean).join('，');
    return '<li><span class="dot' + (e.date ? '' : ' open') + '" aria-hidden="true"></span>' +
      '<p class="date">' + date + '</p>' +
      '<h3>' + title(e) + '</h3>' +
      (where ? '<p>' + esc(where) + '</p>' : '') +
      (e.note ? '<p>' + esc(e.note) + '</p>' : '') +
      (e.date ? '<span class="tag">' + esc(soon(e)) + '</span>' : '') + '</li>';
  }
  // 首屏的「接下來」：下一個活動，一句話
  $$('[data-next]').forEach(function (el) {
    var e = upcoming[0];
    if (!e) return;
    var when = '';
    if (e.date) { var p = parts(e.date); when = p.m + '/' + p.d + '（' + wd(e.date) + '）'; }
    var line = when + e.title + (e.place && e.date ? '，在' + e.place : '') + (e.note && !e.date ? '，' + e.note : '');
    el.innerHTML = '<span>接下來</span><a href="' + esc(e.url || el.getAttribute('data-href') || 'events/') + '">' + esc(line) + '</a>';
    el.hidden = false;
  });
  $$('[data-events="upcoming"]').forEach(function (el) {
    var n = +el.getAttribute('data-limit') || 99, list = upcoming.slice(0, n);
    if (!list.length) {
      el.outerHTML = '<p class="empty">目前還沒排新的活動。有新活動會先公布在 <a href="https://www.instagram.com/nccu_sa/">IG @nccu_sa</a>。</p>';
      return;
    }
    el.innerHTML = list.map(trailItem).join('');
  });
  $$('[data-events="past"]').forEach(function (el) {
    if (!past.length) { el.hidden = true; return; }
    el.innerHTML = past.map(function (e) {
      var p = parts(e.date), q = e.end ? parts(e.end) : null;
      var when = p.m + '/' + p.d + (q ? '～' + (q.m !== p.m ? q.m + '/' : '') + q.d : '');
      var where = [e.place, e.org ? e.org + '主辦' : ''].filter(Boolean).join('，');
      return '<li class="rise"><span class="when">' + when + '</span><div><b>' + title(e) + '</b>' + (e.recap ? '<span>' + esc(e.recap) + '</span>' : '') + (where ? '<span>' + esc(where) + '</span>' : '') + '</div></li>';
    }).join('');
  });

  $$('[data-events-updated]').forEach(function (el) { if (window.NCCUSA_EVENTS_UPDATED) el.textContent = '資料更新：' + window.NCCUSA_EVENTS_UPDATED.replace(/-/g, '/'); });

  // ---------- 給 Google 的活動資料（有日期、有地點的近期活動才放；Google 可能在搜尋結果顯示活動日期） ----------
  (function () {
    var list = upcoming.filter(function (e) { return e.date && e.place && e.place.indexOf('[') < 0; });
    if (!list.length || !$('[data-events]')) return;
    var org = { '@type': 'Organization', name: '國立政治大學學生會', url: 'https://nccusa.tw/' };
    var data = list.map(function (e) {
      return {
        '@context': 'https://schema.org', '@type': 'Event', name: e.title,
        startDate: e.date, endDate: e.end || e.date,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: { '@type': 'Place', name: e.place + '（國立政治大學）', address: { '@type': 'PostalAddress', streetAddress: '指南路二段64號', addressLocality: '文山區', addressRegion: '臺北市', addressCountry: 'TW' } },
        organizer: org, url: e.url ? new URL(e.url, location.origin).href : 'https://nccusa.tw/events/'
      };
    });
    var tag = document.createElement('script');
    tag.type = 'application/ld+json';
    tag.textContent = JSON.stringify(data);
    document.head.appendChild(tag);
  })();

  // ---------- 一年怎麼過：標出現在這個月 ----------
  var month = parts(today).m;
  $$('.year li[data-months]').forEach(function (li) {
    var ms = li.getAttribute('data-months').split(',').map(Number);
    if (ms.indexOf(month) >= 0) {
      li.classList.add('now');
      var t = $('p', li);
      if (t) t.insertAdjacentHTML('afterbegin', '<span class="here">現在</span>');
    }
  });

  // ---------- 捲到才出現 ----------
  var watched = $$('.watch, .foot');
  if ('IntersectionObserver' in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.12 });
    watched.forEach(function (el) { io.observe(el); });
  } else {
    watched.forEach(function (el) { el.classList.add('in'); });
  }
})();
