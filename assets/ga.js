// 官網 GA（2026-12-15 會長）：Google 代碼 GTM-KGLCW9G5 → GA4 串流「政大學生會官網」G-P8DY1NYXX6。
// 只在正式網址 nccusa.tw 載入；本機、後台預覽（render.mjs preview 模式不放這支）、幹部入口 /admin/ 都不載。
// 不送姓名、Email、電話；關掉 Google 信號和廣告個人化。對外說明寫在 /privacy/，改這裡要一起改。
// 領巾預購（/scarf/preorder/）有自己的 GA（GTM-54FP97B9），不在這裡。
(function () {
  if (location.hostname !== 'nccusa.tw' || /^\/admin(\/|$)/.test(location.pathname)) return;
  window.dataLayer = window.dataLayer || [];
  window.gtag = function () { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  window.gtag('set', { allow_google_signals: false, allow_ad_personalization_signals: false });
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-KGLCW9G5';
  document.head.appendChild(s);
})();
