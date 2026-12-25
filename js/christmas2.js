/* =========================================================
   우리집 다모아 · 🎄🎅 크리스마스 2차 시안 (christmas2.js)
   ---------------------------------------------------------
   christmas2.css 와 짝을 이루는 '장식 전용' 스크립트입니다.
   · 앱의 저장값(saveNow)·모드·별 계산은 절대 건드리지 않습니다.
     (DOM 에 장식만 얹고, 다시 그려지면 스스로 다시 얹습니다)
   · 하는 일
     1) 화면 전체 눈 내림 (.xsnow)
     2) 헤더 전구 가랜드 (.xgar) + 메리 크리스마스 리본 (.xribbon)
     3) 포켓몬 알·포켓몬 머리에 산타 모자 (.xhat)
     4) 🏡 포켓몬 마을 → 눈 덮인 크리스마스 밤 마을 (.xville)
     5) 포켓몬 카드에 크리스마스 대사 말풍선
   ========================================================= */
(function () {
  'use strict';
  /* 🌅 2027 새해 테마(또는 ?theme=newyear 미리보기)에서는 크리스마스 장식
     (눈 내림·전구 가랜드·메리 크리스마스 리본·산타 모자·눈 마을)을 켜지 않아요. */
  var T = window.DamoaTheme;
  if (T && T.isNewyear && T.isNewyear()) return;
  if (window.__xmas2) return;
  window.__xmas2 = true;

  var HAT =
    '<span class="xhat" aria-hidden="true">' +
      '<svg viewBox="0 0 64 54">' +
        '<path d="M8 40 C10 27 20 15 34 10 C43 7 52 6.5 56.5 9.5 C60 12 58.5 17 55.5 21 C52 25.6 50.5 32 50 40 Z" fill="#D92323"/>' +
        '<path d="M9.5 39 C11.5 27 21 16 34 11 C42 8 50 7 54.5 9" fill="none" stroke="rgba(255,255,255,.45)" stroke-width="3.2" stroke-linecap="round"/>' +
        '<path d="M13 40 C15 31 22 22 32 16" fill="none" stroke="rgba(255,255,255,.28)" stroke-width="1.6" stroke-linecap="round"/>' +
        '<rect x="2" y="37.2" width="59" height="13.2" rx="6.6" fill="#FFFFFF"/>' +
        '<circle cx="55.6" cy="8.2" r="7.5" fill="#FFFFFF"/>' +
        '<circle cx="52.6" cy="6" r="2.4" fill="#E7F0FA"/>' +
      '</svg>' +
    '</span>';

  var HAT_LAST = '<span class="xhat" aria-hidden="true">' +
      '<svg viewBox="0 0 64 54">' +
        '<path d="M8 40 C10 27 20 15 34 10 C43 7 52 6.5 56.5 9.5 C60 12 58.5 17 55.5 21 C52 25.6 50.5 32 50 40 Z" fill="#12734A"/>' +
        '<path d="M9.5 39 C11.5 27 21 16 34 11 C42 8 50 7 54.5 9" fill="none" stroke="rgba(255,255,255,.4)" stroke-width="3.2" stroke-linecap="round"/>' +
        '<rect x="2" y="37.2" width="59" height="13.2" rx="6.6" fill="#FFF4D2"/>' +
        '<circle cx="55.6" cy="8.2" r="7.5" fill="#FFF4D2"/>' +
      '</svg>' +
    '</span>';

  var $ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* 시드 고정 난수 — 다시 그려도 눈 위치가 같아 사진이 흔들리지 않아요 */
  var seed = 20261225;
  function rnd() {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  }

  /* -------------------------------------------------------
     1) 눈 내림
     ------------------------------------------------------- */
  function snow() {
    if (document.getElementById('xsnow')) return;
    var box = document.createElement('div');
    box.id = 'xsnow';
    box.className = 'xsnow';
    box.setAttribute('aria-hidden', 'true');
    var w = window.innerWidth || 390;
    var n = Math.max(70, Math.min(140, Math.round(w / 4)));
    var html = '';
    for (var i = 0; i < n; i++) {
      var flake = rnd() < 0.22;
      var size = flake ? (11 + rnd() * 8) : (2.2 + rnd() * 4.2);
      var dur = (flake ? 13 + rnd() * 10 : 9 + rnd() * 11).toFixed(2);
      var left = (rnd() * 100).toFixed(2);
      var delay = (-rnd() * parseFloat(dur)).toFixed(2);
      var op = (flake ? 0.55 + rnd() * 0.4 : 0.5 + rnd() * 0.5).toFixed(2);
      if (flake) {
        var glyph = ['❄', '❅', '❆'][Math.floor(rnd() * 3)];
        html += '<i class="xf" style="left:' + left + '%;font-size:' + size.toFixed(1) + 'px;'
          + 'animation-duration:' + dur + 's,' + (18 + rnd() * 22).toFixed(1) + 's;'
          + 'animation-delay:' + delay + 's,0s;opacity:' + op + '">' + glyph + '</i>';
      } else {
        var s2 = (11 + rnd() * 6).toFixed(1);
        html += '<i style="left:' + left + '%;width:' + size.toFixed(1) + 'px;height:' + size.toFixed(1) + 'px;'
          + 'animation-duration:' + dur + 's;animation-delay:' + delay + 's;opacity:' + op + '">'
          + '<b style="animation-duration:' + s2 + 's;animation-delay:-' + (rnd() * 4).toFixed(1) + 's"></b></i>';
      }
    }
    box.innerHTML = html;
    document.body.appendChild(box);
  }

  /* -------------------------------------------------------
     2-① 헤더 전구 가랜드
     ------------------------------------------------------- */
  var BULBS = [
    ['#FF5B4A', 'rgba(255,91,74,.85)'],
    ['#FFD24A', 'rgba(255,210,74,.85)'],
    ['#5BE0A0', 'rgba(91,224,160,.8)'],
    ['#8CC8FF', 'rgba(140,200,255,.8)'],
    ['#FF95D0', 'rgba(255,149,208,.8)'],
    ['#FFFDF2', 'rgba(255,253,242,.9)']
  ];
  function garland() {
    var host = document.querySelector('.topstack');
    if (!host || host.querySelector('.xgar')) return;
    var w = host.clientWidth || 390;
    var nSag = Math.max(1, Math.round(w / 300));
    var band = 34, topY = 4, depth = w < 460 ? 9 : 12;
    var perSag = Math.max(6, Math.min(12, Math.round((w / nSag) / 46)));
    var svgNS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('class', 'xwire');
    svg.setAttribute('viewBox', '0 0 100 ' + band);
    svg.setAttribute('preserveAspectRatio', 'none');
    var d = '';
    for (var s = 0; s < nSag; s++) {
      var x0 = (100 / nSag) * s, x1 = (100 / nSag) * (s + 1);
      var cx = (x0 + x1) / 2;
      d += 'M' + x0.toFixed(2) + ' ' + topY + ' Q' + cx.toFixed(2) + ' ' + (topY + depth * 2) + ' '
        + x1.toFixed(2) + ' ' + topY + ' ';
    }
    var path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.appendChild(path);
    var path2 = document.createElementNS(svgNS, 'path');
    path2.setAttribute('d', d);
    path2.setAttribute('vector-effect', 'non-scaling-stroke');
    svg.appendChild(path2);

    var frag = document.createDocumentFragment();
    frag.appendChild(svg);
    /* 처지는 마디마다 잎가지 + 빨간 열매 한 줌 */
    for (var g2 = 0; g2 < nSag; g2++) {
      var gx = (100 / nSag) * (g2 + 0.5);
      var sp = document.createElement('span');
      sp.className = 'sprig';
      sp.setAttribute('style', 'left:' + gx.toFixed(2) + '%;top:' + (topY + depth - 4) + 'px');
      sp.innerHTML = '<svg viewBox="0 0 40 26">'
        + '<path d="M19 13.5 C 13 8.5 7.5 5.5 3.5 9 C 6.5 14 12 16.8 19 15.5 Z" fill="#1E7A4C"/>'
        + '<path d="M21 13.5 C 27 8.5 32.5 5.5 36.5 9 C 33.5 14 28 16.8 21 15.5 Z" fill="#17703F"/>'
        + '<path d="M19 13.5 C 13 8.5 7.5 5.5 3.5 9" fill="none" stroke="#2E9E63" stroke-width="1" stroke-linecap="round"/>'
        + '<circle cx="20" cy="18" r="2.8" fill="#D92323"/>'
        + '<circle cx="16.2" cy="20.6" r="2.2" fill="#E5342B"/>'
        + '<circle cx="23.8" cy="20.6" r="2.2" fill="#C21D1D"/></svg>';
      frag.appendChild(sp);
    }
    var k = 0;
    for (var s2 = 0; s2 < nSag; s2++) {
      var ax = (100 / nSag) * s2, bx = (100 / nSag) * (s2 + 1), mx = (ax + bx) / 2;
      for (var j = 0; j < perSag; j++) {
        var t = (j + 0.5) / perSag;
        var px = (1 - t) * (1 - t) * ax + 2 * (1 - t) * t * mx + t * t * bx;
        var py = (1 - t) * (1 - t) * topY + 2 * (1 - t) * t * (topY + depth * 2) + t * t * topY;
        var col = BULBS[k % BULBS.length];
        k++;
        var b = document.createElement('i');
        b.className = 'bb';
        b.setAttribute('style', 'left:' + px.toFixed(2) + '%;top:' + (py + 2).toFixed(1) + 'px;'
          + '--c:' + col[0] + ';--g:' + col[1] + ';animation-delay:-' + (rnd() * 3.4).toFixed(2) + 's');
        frag.appendChild(b);
      }
    }
    var wrap = document.createElement('div');
    wrap.className = 'xgar';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.appendChild(frag);
    host.insertBefore(wrap, host.firstChild);
  }

  /* -------------------------------------------------------
     2-② 메리 크리스마스 리본 (D-day)
     ------------------------------------------------------- */  function ribbon() {
    var stack = document.querySelector('.topstack');
    var row = document.querySelector('.tabrow');
    if (!stack || !row || stack.querySelector('.xribbon')) return;
    var now = new Date();
    var xmas = new Date(now.getFullYear(), 11, 25);
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var days = Math.round((xmas - today) / 86400000);
    var d = days > 0 ? ('D-' + days) : (days === 0 ? '오늘!' : '');
    var el = document.createElement('div');
    el.className = 'xribbon';
    el.innerHTML = '<span class="xr-ico" aria-hidden="true">🎄</span><b>메리 크리스마스!</b>'
      + (d ? '<span class="xr-d">' + d + '</span>' : '')
      + '<span class="xr-ico" aria-hidden="true">🎅</span>';
    el.setAttribute('aria-label', '메리 크리스마스' + (days > 0 ? ' · 크리스마스까지 ' + days + '일' : ''));
    if (row.nextSibling) stack.insertBefore(el, row.nextSibling);
    else stack.appendChild(el);
  }

  /* -------------------------------------------------------
     2-2) 12월 25일에는 선물상자 하나
     ------------------------------------------------------- */
  function gifts() {
    $('[data-date$="-12-25"]').forEach(function (el) {
      if (!el.classList.contains('x-gift')) el.classList.add('x-gift');
    });
  }

  /* -------------------------------------------------------
     3) 산타 모자
     ------------------------------------------------------- */
  function putHat(el, green) {
    if (!el) return;
    for (var i = 0; i < el.children.length; i++) {
      if (el.children[i].classList && el.children[i].classList.contains('xhat')) return;
    }
    el.insertAdjacentHTML('beforeend', green ? HAT_LAST : HAT);
  }
  function wrapEggHalves(root) {
    if (!root) return;
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    var nodes = [], n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue && n.nodeValue.indexOf('\uD83E\uDD5A') >= 0) nodes.push(n);
    }
    nodes.forEach(function (t) {
      var parts = t.nodeValue.split('\uD83E\uDD5A');
      var frag = document.createDocumentFragment();
      parts.forEach(function (p, i) {
        if (i) {
          var sp = document.createElement('span');
          sp.className = 'xegg';
          sp.innerHTML = '\uD83E\uDD5A' + HAT;
          frag.appendChild(sp);
        }
        if (p) frag.appendChild(document.createTextNode(p));
      });
      t.parentNode.replaceChild(frag, t);
    });
  }
  function hats() {
    $('.pk-art').forEach(function (el) {
      var egg = el.querySelector('.pk-egg-art');
      if (egg) { el.classList.add('x-art-egg'); putHat(egg); return; }
      putHat(el);
    });
    $('.pk-tr.on, .pk-tr.done').forEach(function (el) { putHat(el); });
    $('.bx-cell.has').forEach(function (el) { putHat(el); });
    $('.ville-hop').forEach(function (el) { putHat(el); });
    $('.pk-mystery-emoji').forEach(function (el) { putHat(el); });
    $('.kc-pk-dot').forEach(function (img) {
      var p = img.parentNode;
      if (p && p.classList && p.classList.contains('xpk-wrap')) { putHat(p); return; }
      var w = document.createElement('span');
      w.className = 'xpk-wrap';
      p.insertBefore(w, img);
      w.appendChild(img);
      putHat(w);
    });
    ['.km-pk', '.pk-sub', '.pk-name'].forEach(function (sel) {
      $(sel).forEach(function (el) { wrapEggHalves(el); });
    });
  }

  /* -------------------------------------------------------
     4) 🏡 포켓몬 마을 — 눈 덮인 크리스마스 밤
     ------------------------------------------------------- */
  function pine(x, baseY, h, w, lights) {
    var out = '';
    var layers = 3;
    /* 줄기 */
    out += '<rect x="' + (x - w * 0.06) + '" y="' + (baseY - 6) + '" width="' + (w * 0.12) + '" height="10" rx="2" fill="#4A3520"/>';
    for (var i = 0; i < layers; i++) {
      var lw = w * (1 - 0.2 * i);
      var ly = baseY - h * (0.04 + 0.28 * (layers - i - 1));
      var lh = h * 0.46;
      var top = ly - lh;
      /* 초록 가지 */
      out += '<path d="M' + (x - lw / 2).toFixed(1) + ' ' + ly.toFixed(1) + ' L' + x.toFixed(1) + ' '
        + top.toFixed(1) + ' L' + (x + lw / 2).toFixed(1) + ' ' + ly.toFixed(1) + ' Z" fill="#0E4A34"/>';
      /* 가지 끝에 소복이 앉은 눈 */
      out += '<path d="M' + x.toFixed(1) + ' ' + (top + 2).toFixed(1)
        + ' L' + (x + lw * 0.31).toFixed(1) + ' ' + (ly - 3).toFixed(1)
        + ' Q' + x.toFixed(1) + ' ' + (ly - 10).toFixed(1) + ' ' + (x - lw * 0.31).toFixed(1) + ' ' + (ly - 3).toFixed(1)
        + ' Z" fill="#F6FCFF"/>';
      out += '<path d="M' + x.toFixed(1) + ' ' + (top + 2).toFixed(1)
        + ' L' + (x + lw * 0.31).toFixed(1) + ' ' + (ly - 3).toFixed(1)
        + ' Q' + x.toFixed(1) + ' ' + (ly - 10).toFixed(1) + ' ' + (x - lw * 0.31).toFixed(1) + ' ' + (ly - 3).toFixed(1)
        + ' Z" fill="none" stroke="#BFDCEF" stroke-width=".7"/>';
      if (lights) {
        out += '<circle cx="' + (x - lw * 0.2).toFixed(1) + '" cy="' + (ly - 2).toFixed(1) + '" r="1.8" fill="#FFD24A"/>';
        out += '<circle cx="' + (x + lw * 0.22).toFixed(1) + '" cy="' + (ly - 2.4).toFixed(1) + '" r="1.7" fill="#FF6B5A"/>';
        out += '<circle cx="' + (x + lw * 0.05).toFixed(1) + '" cy="' + (ly - lh * 0.5).toFixed(1) + '" r="1.5" fill="#8CE3B4"/>';
      }
    }
    if (lights) {
      out += '<path d="M' + x.toFixed(1) + ' ' + (baseY - h - 4).toFixed(1)
        + ' l3.6 5.8 h-7.2 Z" fill="#FFD24A"/>';
    }
    return out;
  }
  function gift(x, y, s, c1, c2) {
    return '<g>'
      + '<rect x="' + (x - s / 2) + '" y="' + (y - s) + '" width="' + s + '" height="' + s + '" rx="2" fill="' + c1 + '"/>'
      + '<rect x="' + (x - s * 0.12) + '" y="' + (y - s) + '" width="' + (s * 0.24) + '" height="' + s + '" fill="' + c2 + '"/>'
      + '<rect x="' + (x - s / 2) + '" y="' + (y - s * 0.62) + '" width="' + s + '" height="' + (s * 0.2) + '" fill="' + c2 + '"/>'
      + '<circle cx="' + (x - s * 0.2) + '" cy="' + (y - s * 1.02) + '" r="' + (s * 0.19) + '" fill="' + c2 + '"/>'
      + '<circle cx="' + (x + s * 0.2) + '" cy="' + (y - s * 1.02) + '" r="' + (s * 0.19) + '" fill="' + c2 + '"/>'
      + '</g>';
  }
  function snowman(x, baseY, s) {
    return '<g>'
      + '<ellipse cx="' + x + '" cy="' + baseY + '" rx="' + (s * 0.95) + '" ry="' + (s * 0.22) + '" fill="#D7E8F7" opacity=".7"/>'
      + '<circle cx="' + x + '" cy="' + (baseY - s * 0.62) + '" r="' + (s * 0.62) + '" fill="#FBFEFF"/>'
      + '<circle cx="' + x + '" cy="' + (baseY - s * 1.5) + '" r="' + (s * 0.45) + '" fill="#FFFFFF"/>'
      + '<circle cx="' + x + '" cy="' + (baseY - s * 2.02) + '" r="' + (s * 0.32) + '" fill="#FFFFFF"/>'
      + '<circle cx="' + (x - s * 0.12) + '" cy="' + (baseY - s * 2.06) + '" r="1.5" fill="#22333F"/>'
      + '<circle cx="' + (x + s * 0.12) + '" cy="' + (baseY - s * 2.06) + '" r="1.5" fill="#22333F"/>'
      + '<path d="M' + x + ' ' + (baseY - s * 1.98) + ' l' + (s * 0.3) + ' 2.6 l-' + (s * 0.3) + ' 2.2 Z" fill="#F08A2C"/>'
      + '<path d="M' + (x - s * 0.44) + ' ' + (baseY - s * 1.62) + ' q' + (s * 0.44) + ' ' + (s * 0.3) + ' ' + (s * 0.88) + ' 0 l0 6 q-'
        + (s * 0.44) + ' ' + (s * 0.28) + ' -' + (s * 0.88) + ' 0 Z" fill="#D92323"/>'
      + '<path d="M' + (x - s * 0.5) + ' ' + (baseY - s * 1.78) + ' l-6 -10 l9 4 Z" fill="#B81616"/>'
      + '<path d="M' + (x + s * 0.5) + ' ' + (baseY - s * 1.78) + ' l6 -10 l-9 4 Z" fill="#B81616"/>'
      + '<rect x="' + (x - s * 0.42) + '" y="' + (baseY - s * 2.42) + '" width="' + (s * 0.84) + '" height="' + (s * 0.12) + '" rx="2" fill="#22333F"/>'
      + '<rect x="' + (x - s * 0.28) + '" y="' + (baseY - s * 2.9) + '" width="' + (s * 0.56) + '" height="' + (s * 0.5) + '" rx="2" fill="#22333F"/>'
      + '<rect x="' + (x - s * 0.28) + '" y="' + (baseY - s * 2.72) + '" width="' + (s * 0.56) + '" height="' + (s * 0.1) + '" fill="#D92323"/>'
      + '</g>';
  }
  function candy(x, baseY, h) {
    return '<g>'
      + '<path d="M' + x + ' ' + baseY + ' L' + x + ' ' + (baseY - h) + '" stroke="#FFF6E4" stroke-width="5" stroke-linecap="round"/>'
      + '<path d="M' + x + ' ' + baseY + ' L' + x + ' ' + (baseY - h) + '" stroke="#D92323" stroke-width="5" stroke-linecap="round" stroke-dasharray="5 5"/>'
      + '<path d="M' + x + ' ' + (baseY - h) + ' q0 -9 9 -9" fill="none" stroke="#FFF6E4" stroke-width="5" stroke-linecap="round"/>'
      + '<path d="M' + x + ' ' + (baseY - h) + ' q0 -9 9 -9" fill="none" stroke="#D92323" stroke-width="5" stroke-linecap="round" stroke-dasharray="4 4"/>'
      + '</g>';
  }
  function villageSky() {
    var stars = '';
    for (var i = 0; i < 16; i++) {
      var sx = 16 + ((i * 67) % 368);
      var sy = 8 + ((i * 53) % 62);
      var sr = (0.7 + ((i * 37) % 10) / 10 * 0.9).toFixed(2);
      stars += '<circle cx="' + sx + '" cy="' + sy + '" r="' + sr + '" fill="#FFFFFF" opacity="'
        + (0.35 + ((i * 29) % 60) / 100).toFixed(2) + '"/>';
    }
    return '<svg class="xville xville-sky" viewBox="0 0 400 170" preserveAspectRatio="xMidYMin slice" aria-hidden="true">'
      + '<defs><linearGradient id="xa" x1="0" y1="0" x2="1" y2="0">'
      + '<stop offset="0" stop-color="#7CF3C4" stop-opacity="0"/><stop offset=".4" stop-color="#7CF3C4" stop-opacity=".55"/>'
      + '<stop offset=".7" stop-color="#9BD9FF" stop-opacity=".4"/><stop offset="1" stop-color="#9BD9FF" stop-opacity="0"/></linearGradient></defs>'
      + stars
      + '<path d="M-30 46 Q 90 16 200 44 T 430 34" fill="none" stroke="url(#xa)" stroke-width="14" stroke-linecap="round" opacity=".5"/>'
      + '<path d="M-30 62 Q 110 34 230 58 T 430 52" fill="none" stroke="url(#xa)" stroke-width="7" stroke-linecap="round" opacity=".32"/>'
      + '</svg>';
  }
  function villageSVG() {
    return '<svg class="xville xville-ground" viewBox="0 0 400 170" preserveAspectRatio="xMidYMax slice" aria-hidden="true">'
      + '<defs><filter id="xglow" x="-60%" y="-60%" width="220%" height="220%">'
      + '<feGaussianBlur stdDeviation="2.4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>'
      /* 왼쪽 잔나무 두 그루 · 오른쪽 큰 나무 */
      + pine(22, 154, 46, 38, false)
      + pine(52, 158, 72, 52, true)
      + pine(332, 158, 96, 70, true)
      + pine(370, 152, 52, 38, false)
      /* 눈사람 · 선물 · 캔디케인 */
      + snowman(150, 152, 12)
      + gift(196, 156, 14, '#D92323', '#F2C244')
      + gift(213, 156, 10, '#12734A', '#FFF4D2')
      + gift(182, 156, 8, '#F2C244', '#D92323')
      + candy(232, 156, 22)
      /* 눈더미 */
      + '<ellipse cx="60" cy="160" rx="58" ry="11" fill="#FFFFFF" opacity=".9"/>'
      + '<ellipse cx="225" cy="164" rx="72" ry="12" fill="#FFFFFF" opacity=".95"/>'
      + '<ellipse cx="352" cy="160" rx="50" ry="11" fill="#FFFFFF" opacity=".9"/>'
      + '<g filter="url(#xglow)">'
      + '<circle cx="332" cy="96" r="2.6" fill="#FFD24A"/><circle cx="344" cy="112" r="2.2" fill="#FF7A62"/>'
      + '<circle cx="322" cy="126" r="2" fill="#8CE3B4"/>'
      + '</g>'
      + '</svg>';
  }
  function villages() {
    $('.ville-scene').forEach(function (sc) {
      if (!sc.querySelector('.xville-sky')) sc.insertAdjacentHTML('afterbegin', villageSky());
      if (sc.querySelector('.xville-ground')) return;
      var mon = sc.querySelector('.ville-mon') || sc.querySelector('.ville-empty');
      if (mon) mon.insertAdjacentHTML('beforebegin', villageSVG());
      else sc.insertAdjacentHTML('beforeend', villageSVG());
    });
  }

  /* -------------------------------------------------------
     5) 포켓몬 카드 크리스마스 대사
     ------------------------------------------------------- */
  var XMAS_LINES = [
    '메리 크리스마스! 산타 모자 잘 어울려? 🎅',
    '눈밭에서 같이 놀자! ⛄',
    '산타 할아버지가 별을 두고 갔어! ⭐',
    '메리 크리스마스! 🎄'
  ];
  function bubble(card, i) {
    if (!card) return;
    var hero = card.querySelector('.pk-hero');
    var art = card.querySelector('.pk-art');
    if (!hero || !art || hero.querySelector('.pk-bubble-wrap')) return;
    var wrap = document.createElement('span');
    wrap.className = 'pk-bubble-wrap xmas-bubble';
    var b = document.createElement('span');
    b.className = 'pk-bubble';
    b.textContent = XMAS_LINES[i % XMAS_LINES.length];
    wrap.appendChild(b);
    hero.appendChild(wrap);
    var hb = hero.getBoundingClientRect(), ab = art.getBoundingClientRect();
    var tail = Math.round(ab.left - hb.left + ab.width / 2 - 6);
    if (b.offsetWidth) tail = Math.max(20, Math.min(b.offsetWidth - 20, tail));
    b.style.setProperty('--tail', tail + 'px');
  }
  function bubbles() {
    /* 알 카드(첫 번째)에만 크리스마스 대사 — 나머지 카드는 진행 막대가 가려지지 않게 */
    var card = document.querySelector('.pk-card');
    if (card) bubble(card, 0);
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
      snow();
      garland();
      ribbon();
      gifts();
      hats();
      villages();
      bubbles();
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
  window.addEventListener('resize', function () {
    var g = document.querySelector('.xgar');
    if (g) g.remove();
    decorate();
  });
})();
