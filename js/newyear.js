/* =========================================================
   우리집 다모아 · 🌅 2027 새해 테마 장식 (js/newyear.js, v=112)
   ---------------------------------------------------------
   newyear.css 와 짝을 이루는 '장식 전용' 스크립트입니다.
   · 테마가 'newyear' 일 때만 켜집니다 (theme.js 가 data-theme 을 정합니다).
     크리스마스 테마에서는 아무 일도 하지 않습니다.
   · 앱의 저장값·모드·별 계산은 절대 건드리지 않습니다.
     (DOM 에 장식만 얹고, 다시 그려지면 스스로 다시 얹습니다)
   · 하는 일
     1) 헤더 위 띠 — 해오름 반원 + 부드러운 구름 + 골드 반짝이 (.ny-dawn)
     2) 탭 아래 '2027 새해 · 새해 복 많이 받으세요!' 리본 (.nyribbon) + 복주머니
   ========================================================= */
(function () {
  'use strict';
  var T = window.DamoaTheme;
  if (!T || !T.isNewyear || !T.isNewyear()) return;   /* 새해 테마일 때만 */
  if (window.__newyear1) return;
  window.__newyear1 = true;

  var $ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* 시드 고정 난수 — 다시 그려도 별 위치가 같아 사진이 흔들리지 않아요 */
  var seed = 20270101;
  function rnd() {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  }

  /* 헤더 위 띠 — 떠오르는 해 반원 + 수평선 */
  var SUN =
    '<svg class="nd-sun" viewBox="0 0 72 34" aria-hidden="true">' +
      '<defs>' +
        '<radialGradient id="ndSunG" cx="50%" cy="100%" r="72%">' +
          '<stop offset="0" stop-color="#FFE9A6"/>' +
          '<stop offset=".55" stop-color="#FFB65A"/>' +
          '<stop offset="1" stop-color="#F08238"/>' +
        '</radialGradient>' +
        '<linearGradient id="ndRayG" x1="0" y1="1" x2="0" y2="0">' +
          '<stop offset="0" stop-color="#FFC676" stop-opacity=".9"/>' +
          '<stop offset="1" stop-color="#FFC676" stop-opacity="0"/>' +
        '</linearGradient>' +
      '</defs>' +
      '<g stroke="url(#ndRayG)" stroke-linecap="round" fill="none">' +
        '<path d="M36 30 L36 5" stroke-width="1.6"/>' +
        '<path d="M23 30 L16 11" stroke-width="1.3"/>' +
        '<path d="M49 30 L56 11" stroke-width="1.3"/>' +
        '<path d="M13 30 L5 19" stroke-width="1.1"/>' +
        '<path d="M59 30 L67 19" stroke-width="1.1"/>' +
      '</g>' +
      '<path d="M18 32 A18 18 0 0 1 54 32 Z" fill="url(#ndSunG)"/>' +
      '<path d="M18 32 A18 18 0 0 1 54 32" fill="none" stroke="#FFF7E0" stroke-width="1.3" opacity=".9"/>' +
    '</svg>';

  /* 복주머니 — 금빛 띠를 두른 붉은 주머니 */
  var POUCH =
    '<svg viewBox="0 0 24 26" aria-hidden="true">' +
      '<path d="M4.4 10 C4.4 6.6 7.8 4.6 12 4.6 C16.2 4.6 19.6 6.6 19.6 10 C21.6 13.2 20.6 19.4 17 22.4 C14.6 24.3 9.4 24.3 7 22.4 C3.4 19.4 2.4 13.2 4.4 10 Z" fill="#D9583F"/>' +
      '<path d="M4.6 10.8 C6.6 9.2 9.2 8.4 12 8.4 C14.8 8.4 17.4 9.2 19.4 10.8" fill="none" stroke="#F2C66A" stroke-width="2.1" stroke-linecap="round"/>' +
      '<path d="M8.2 4.9 C9.2 2.6 10.5 1.5 12 1.5 C13.5 1.5 14.8 2.6 15.8 4.9" fill="none" stroke="#F2C66A" stroke-width="1.7" stroke-linecap="round"/>' +
      '<circle cx="12" cy="14.6" r="3.2" fill="#F2C66A"/>' +
    '</svg>';

  /* -------------------------------------------------------
     1) 헤더 위 띠 — 해오름 + 별
     ------------------------------------------------------- */
  function dawn() {
    var host = document.querySelector('.topstack');
    if (!host || host.querySelector('.ny-dawn')) return;
    var box = document.createElement('div');
    box.className = 'ny-dawn';
    box.setAttribute('aria-hidden', 'true');
    var stars = '';
    var n = 16;
    for (var i = 0; i < n; i++) {
      var left = 4 + (i + rnd() * 0.85) * (92 / n);
      if (left > 42 && left < 58) left += (left < 50 ? -7 : 7);   /* 해 반원 자리는 비워 둬요 */
      var top = (2 + rnd() * 11).toFixed(1);
      var size = (7 + rnd() * 4.6).toFixed(1);
      var op = (0.42 + rnd() * 0.48).toFixed(2);
      var dur = (4 + rnd() * 3.6).toFixed(1);
      var delay = (-rnd() * 4).toFixed(1);
      var glyph = ['✦', '✧', '✦', '·', '✧'][i % 5];
      stars += '<i class="nd-star" style="left:' + left.toFixed(1) + '%;top:' + top + 'px;font-size:' + size + 'px;'
        + '--op:' + op + ';animation-duration:' + dur + 's;animation-delay:' + delay + 's">' + glyph + '</i>';
    }
    box.innerHTML = '<span class="nd-horizon"></span>' +
      '<span class="nd-cloud nd-c1"></span><span class="nd-cloud nd-c2"></span>' +
      SUN + stars;
    host.insertBefore(box, host.firstChild);
  }

  /* -------------------------------------------------------
     2) 탭 아래 리본 — 2027 새해 · 새해 복 많이 받으세요!
     ------------------------------------------------------- */
  function ribbon() {
    var stack = document.querySelector('.topstack');
    var row = document.querySelector('.tabrow');
    if (!stack || !row || stack.querySelector('.nyribbon')) return;
    var el = document.createElement('div');
    el.className = 'nyribbon';
    el.setAttribute('role', 'note');
    el.setAttribute('aria-label', '2027 새해 · 새해 복 많이 받으세요');
    el.innerHTML =
      '<span class="nr-pouch" aria-hidden="true">' + POUCH + '</span>' +
      '<span class="nr-ico" aria-hidden="true">🌅</span>' +
      '<b>새해 복 많이 받으세요!</b>' +
      '<span class="nr-year">2027 새해</span>' +
      '<span class="nr-pouch" aria-hidden="true">' + POUCH + '</span>';
    if (row.nextSibling) stack.insertBefore(el, row.nextSibling);
    else stack.appendChild(el);
  }

  /* -------------------------------------------------------
     장식 실행
     ------------------------------------------------------- */
  var mo = null;
  var running = false;
  var pending = false;
  var MO_OPTS = { childList: true, subtree: true };
  function decorate() {
    if (running) return;
    running = true;
    if (mo) mo.disconnect();
    try {
      dawn();
      ribbon();
    } catch (e) { /* 장식은 실패해도 앱은 그대로 */ }
    if (mo) mo.observe(document.body, MO_OPTS);
    running = false;
  }
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; decorate(); }, 90);
  }
  function start() {
    decorate();
    mo = new MutationObserver(schedule);
    mo.observe(document.body, MO_OPTS);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 60); });
  } else {
    setTimeout(start, 60);
  }
})();
