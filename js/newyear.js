/* =========================================================
   우리집 다모아 · ❄️ 2027 새해 테마 장식 (js/newyear.js, v=113)
   ---------------------------------------------------------
   newyear.css 와 짝을 이루는 '장식 전용' 스크립트입니다.
   · 테마가 'newyear' 일 때만 켜집니다 (theme.js 가 data-theme 을 정합니다).
     크리스마스 테마에서는 아무 일도 하지 않습니다.
   · 앱의 저장값·모드·별 계산은 절대 건드리지 않습니다.
     (DOM 에 장식만 얹고, 다시 그려지면 스스로 다시 얹습니다)
   · 하는 일
     1) 헤더 위 띠 — 은은한 스카이 오로라 + 흰 구름 + 미니멀 눈결정 + 아이스 별빛 (.ny-dawn)
     2) 탭 아래 '2027 새해 · 새해 복 많이 받으세요!' 프로스트 화이트 리본 (.nyribbon)
   · 누런기(해오름·주황 구름·복주머니) 없이 화이트·실버·아이스블루만 씁니다.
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

  /* 가운데 미니멀 눈결정 — 화이트·실버·아이스블루 */
  var FLAKE =
    '<svg class="nd-flake" viewBox="0 0 24 24" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="ndFlakeG" x1="0" y1="0" x2="1" y2="1">' +
          '<stop offset="0" stop-color="#A9CBF8"/>' +
          '<stop offset=".5" stop-color="#6FA8F0"/>' +
          '<stop offset="1" stop-color="#A9CBF8"/>' +
        '</linearGradient>' +
      '</defs>' +
      '<g fill="none" stroke="url(#ndFlakeG)" stroke-width="1.4" stroke-linecap="round">' +
        '<path d="M12 2.6 V21.4"/>' +
        '<path d="M3.9 7.3 L20.1 16.7"/>' +
        '<path d="M20.1 7.3 L3.9 16.7"/>' +
        '<path d="M12 5.6 L9.8 3.8 M12 5.6 L14.2 3.8"/>' +
        '<path d="M12 18.4 L9.8 20.2 M12 18.4 L14.2 20.2"/>' +
        '<path d="M17.7 8.9 L17.4 6.1 M17.7 8.9 L20.5 8.6"/>' +
        '<path d="M6.3 15.1 L6.6 17.9 M6.3 15.1 L3.5 15.4"/>' +
        '<path d="M17.7 15.1 L17.4 17.9 M17.7 15.1 L20.5 15.4"/>' +
        '<path d="M6.3 8.9 L6.6 6.1 M6.3 8.9 L3.5 8.6"/>' +
      '</g>' +
      '<circle cx="12" cy="12" r="1.5" fill="#FFFFFF" stroke="#6FA8F0" stroke-width=".9"/>' +
    '</svg>';

  /* -------------------------------------------------------
     1) 헤더 위 띠 — 오로라 + 구름 + 눈결정 + 아이스 별빛
     ------------------------------------------------------- */
  function dawn() {
    var host = document.querySelector('.topstack');
    if (!host || host.querySelector('.ny-dawn')) return;
    var box = document.createElement('div');
    box.className = 'ny-dawn';
    box.setAttribute('aria-hidden', 'true');
    var stars = '';
    var n = 18;
    var glyphs = ['✦', '✧', '❄', '·', '✦', '✧'];
    var colors = ['#7FB2F0', '#93C5FD', '#6EA8F0', '#A9CBF8'];
    for (var i = 0; i < n; i++) {
      var left = 4 + (i + rnd() * 0.85) * (92 / n);
      if (left > 43 && left < 57) left += (left < 50 ? -6 : 6);   /* 가운데 눈결정 자리는 비워 둬요 */
      var top = (2 + rnd() * 11).toFixed(1);
      var glyph = glyphs[i % glyphs.length];
      var size = (glyph === '❄' ? 8 + rnd() * 4 : 6.5 + rnd() * 4).toFixed(1);
      var op = (0.40 + rnd() * 0.46).toFixed(2);
      var dur = (4 + rnd() * 3.6).toFixed(1);
      var delay = (-rnd() * 4).toFixed(1);
      var color = colors[i % colors.length];
      stars += '<i class="nd-star" style="left:' + left.toFixed(1) + '%;top:' + top + 'px;font-size:' + size + 'px;'
        + '--op:' + op + ';--ice-c:' + color + ';animation-duration:' + dur + 's;animation-delay:' + delay + 's">' + glyph + '</i>';
    }
    box.innerHTML = '<span class="nd-aurora"></span>' +
      '<span class="nd-cloud nd-c1"></span><span class="nd-cloud nd-c2"></span>' +
      FLAKE + stars;
    host.insertBefore(box, host.firstChild);
  }

  /* -------------------------------------------------------
     2) 탭 아래 리본 — ❄️ 2027 새해 · 새해 복 많이 받으세요! ❄️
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
      '<span class="nr-ico" aria-hidden="true">❄️</span>' +
      '<b>새해 복 많이 받으세요!</b>' +
      '<span class="nr-year">2027 새해</span>' +
      '<span class="nr-ico" aria-hidden="true">❄️</span>';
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
