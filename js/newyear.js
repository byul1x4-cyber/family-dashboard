/* =========================================================
   우리집 다모아 · ❄️ 2027 새해 테마 장식 (js/newyear.js, v=114)
   ---------------------------------------------------------
   newyear.css 와 짝을 이루는 '장식 전용' 스크립트입니다.
   · 테마가 'newyear' 일 때만 켜집니다 (theme.js 가 data-theme 을 정합니다).
     크리스마스 테마에서는 아무 일도 하지 않습니다.
   · 앱의 저장값·모드·별 계산은 절대 건드리지 않습니다.
     (DOM 에 장식만 얹고, 다시 그려지면 스스로 다시 얹습니다)
   · 하는 일
     1) 헤더 위 띠 — 은은한 스카이 오로라 + 흰 구름 + 미니멀 눈결정 + 아이스 별빛 (.ny-dawn)
     2) 탭 아래 '2027 새해 · 새해 복 많이 받으세요!' 프로스트 화이트 리본 (.nyribbon)
        + 리본 끝의 작은 [복] 배지 — 누르면 왕큰 복 편지를 다시 열어요
     3) 🧧 왕큰 복 — 새해 복 편지 (v=114)
        앱을 켜면 화면 가득 왕큰 '복'이 빛나는 새해 복 편지가 한 번 뜹니다.
        · 화면 아무 곳이나 누르거나 [시작하기] 를 누르면 '팡!' 빛나며 닫혀요.
        · 자동으로 사라지지 않아요 — 볼 만큼 보고 직접 닫아요.
        · Canvas 꽃가루·별빛·폭죽 + CSS 빛줄기·후광은 전부 DOM 장식.
   · 색은 v=113 그대로 쿨 화이트 · 스카이블루 · 로열블루 · 아이스 실버에
     선명한 새해 크림슨 레드·핑크 포인트만 — 베이지·크림·누런기 0.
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
        끝에 작은 [복] 배지(다시 보기) 하나 — bokButton() 이 붙여요
     ------------------------------------------------------- */
  function ribbon() {
    var stack = document.querySelector('.topstack');
    var row = document.querySelector('.tabrow');
    if (!stack || !row || stack.querySelector('.nyribbon')) return;
    var el = document.createElement('div');
    el.className = 'nyribbon';
    el.innerHTML =
      '<span class="nr-line" role="note" aria-label="2027 새해 · 새해 복 많이 받으세요">' +
        '<span class="nr-ico" aria-hidden="true">❄️</span>' +
        '<b>새해 복 많이 받으세요!</b>' +
        '<span class="nr-year">2027 새해</span>' +
        '<span class="nr-ico" aria-hidden="true">❄️</span>' +
      '</span>';
    if (row.nextSibling) stack.insertBefore(el, row.nextSibling);
    else stack.appendChild(el);
  }

  function bokButton() {
    var rb = document.querySelector('.nyribbon');
    if (!rb || rb.querySelector('.ny-bok-btn')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ny-bok-btn';
    b.setAttribute('aria-label', '왕큰 복 편지 다시 보기');
    b.title = '복 편지 다시 보기';
    b.innerHTML = '<span aria-hidden="true">복</span>';
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      bokOpen();
    });
    rb.appendChild(b);
  }

  /* =======================================================
     3) 🧧 왕큰 복 — 새해 복 편지 (v=114)
     ======================================================= */
  var BOK_COLORS = ['#FF2D55', '#E11D48', '#FB7185', '#FF8FB3', '#2563EB', '#3B82F6', '#60A5FA', '#7DD3FC', '#22B8A6', '#6366F1', '#A9C2E6'];
  var bokReduce = false;
  try { bokReduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}

  function bokRand(a, b) { return a + Math.random() * (b - a); }
  function bokPick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  /* 편지 가운데 왕큰 '복' — 흰 테두리 + 크림슨 그라디언트 */
  var BOK_SVG =
    '<svg class="nyb-bok" viewBox="0 0 200 200" role="img" aria-label="복">' +
      '<defs>' +
        '<linearGradient id="nybBokFill" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#FF6292"/>' +
          '<stop offset=".42" stop-color="#F2264F"/>' +
          '<stop offset="1" stop-color="#BE123C"/>' +
        '</linearGradient>' +
      '</defs>' +
      '<text class="nyb-bok-t" x="100" y="104" text-anchor="middle" dominant-baseline="central" fill="url(#nybBokFill)">복</text>' +
    '</svg>';

  var bokEl = null, bokCanvas = null, bokCtx = null;
  var bokLoopOn = false, bokRaf = 0, bokLastT = 0, bokNextBurst = 0;
  var bokW = 0, bokH = 0, bokDpr = 1;
  var bokConfetti = [], bokSparks = [], bokBursts = [];
  var bokClosing = false, bokOpenedAt = 0, bokAutoDone = false, bokArmed = false;

  function bokBuild() {
    var el = document.createElement('div');
    el.id = 'nyBokOverlay';
    el.className = 'nyb';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'nybTitle');
    el.innerHTML =
      '<canvas class="nyb-fx" aria-hidden="true"></canvas>' +
      '<div class="nyb-sky" aria-hidden="true">' +
        '<span class="nyb-rays"></span>' +
        '<span class="nyb-halo"></span>' +
      '</div>' +
      '<span class="nyb-frame" aria-hidden="true"></span>' +
      '<span class="nyb-corner c1" aria-hidden="true">❄</span>' +
      '<span class="nyb-corner c2" aria-hidden="true">❄</span>' +
      '<span class="nyb-corner c3" aria-hidden="true">❄</span>' +
      '<span class="nyb-corner c4" aria-hidden="true">❄</span>' +
      '<span class="nyb-flash" aria-hidden="true"></span>' +
      '<div class="nyb-card">' +
        '<div class="nyb-top" aria-hidden="true"><span class="nyb-top-star">✦</span><b>새해 복 편지</b><span class="nyb-top-star">✦</span></div>' +
        '<div class="nyb-medal">' +
          BOK_SVG +
          '<span class="nyb-glint" aria-hidden="true"></span>' +
          '<span class="nyb-spark sy1" aria-hidden="true">✦</span>' +
          '<span class="nyb-spark sy2" aria-hidden="true">✧</span>' +
          '<span class="nyb-spark sy3" aria-hidden="true">✦</span>' +
          '<span class="nyb-spark sy4" aria-hidden="true">✧</span>' +
        '</div>' +
        '<h2 class="nyb-title" id="nybTitle">2027 새해 복 많이 받으세요!</h2>' +
        '<p class="nyb-sub">민국아·이준아, 2027년에도 다 같이 반짝반짝 신나게 놀자! <span class="nyb-e">❄️</span><span class="nyb-e">✨</span></p>' +
        '<button type="button" class="nyb-btn" data-nyb-close>시작하기 <span class="nyb-e">✨</span></button>' +
        '<p class="nyb-hint">화면 아무 곳이나 눌러도 돼! <span class="nyb-e">👆</span></p>' +
      '</div>';
    el.addEventListener('click', function (e) {
      if (bokClosing) return;
      if (Date.now() - bokOpenedAt < 240) return;   /* 여는 순간의 같은 손가락이 바로 닫지 않게 */
      bokClose(e);
    });
    document.body.appendChild(el);
    bokEl = el;
    bokCanvas = el.querySelector('.nyb-fx');
    bokCtx = bokCanvas ? bokCanvas.getContext('2d') : null;
    return el;
  }

  /* ---- Canvas 꽃가루·별빛·폭죽 ---- */
  function bokNewConfetti(anywhere) {
    var shapes = ['rect', 'rect', 'strip', 'circle', 'ribbon'];
    return {
      x: bokRand(-20, bokW + 20),
      y: anywhere ? bokRand(-bokH * 0.08, bokH * 0.94) : bokRand(-bokH * 0.3, -20),
      vx: bokRand(-18, 18),
      vy: bokRand(42, 116) * (bokH / 800 + 0.55),
      w: bokRand(5, 11), h: bokRand(8, 17),
      rot: bokRand(0, Math.PI * 2), vr: bokRand(-3.2, 3.2),
      sway: bokRand(10, 34), phase: bokRand(0, Math.PI * 2),
      color: bokPick(BOK_COLORS), shape: bokPick(shapes), a: bokRand(0.7, 1)
    };
  }

  function bokSeed() {
    if (!bokW || !bokH) return;
    var wantC = Math.round(Math.min(150, Math.max(64, (bokW * bokH) / 8200)));
    while (bokConfetti.length < wantC) bokConfetti.push(bokNewConfetti(true));
    if (bokConfetti.length > wantC) bokConfetti.length = wantC;
    var wantS = Math.round(Math.min(54, Math.max(26, (bokW * bokH) / 17000)));
    if (bokSparks.length !== wantS) {
      bokSparks = [];
      for (var i = 0; i < wantS; i++) {
        bokSparks.push({
          x: bokRand(10, bokW - 10), y: bokRand(10, bokH - 10),
          r: bokRand(2.2, 6.4), ph: bokRand(0, Math.PI * 2), sp: bokRand(0.6, 1.7),
          color: bokPick(['#FFFFFF', '#BFDBFE', '#93C5FD', '#FFB3CB', '#FBD0DE']), a: bokRand(0.45, 0.95)
        });
      }
    }
  }

  function bokResize() {
    bokW = window.innerWidth;
    bokH = window.innerHeight;
    bokDpr = Math.min(window.devicePixelRatio || 1, 2);
    if (!bokCanvas) return;
    bokCanvas.width = Math.round(bokW * bokDpr);
    bokCanvas.height = Math.round(bokH * bokDpr);
    if (bokCtx) bokCtx.setTransform(bokDpr, 0, 0, bokDpr, 0, 0);
    bokSeed();
  }

  function bokBurst(x, y, big) {
    var n = big ? 64 : 24;
    var power = Math.min(bokW, bokH) * (big ? 0.55 : 0.30);
    for (var i = 0; i < n; i++) {
      var ang = bokRand(0, Math.PI * 2);
      var sp = power * bokRand(0.22, 1.05);
      bokBursts.push({
        x: x, y: y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - (big ? 40 : 18),
        life: bokRand(0.65, 1.15), age: 0,
        size: bokRand(2.4, big ? 7.5 : 5.5),
        color: bokPick(BOK_COLORS),
        shape: bokPick(['dot', 'dot', 'star', 'rect']),
        rot: bokRand(0, 6.28), vr: bokRand(-7, 7)
      });
    }
  }

  function bokStar(c, x, y, r) {
    var k = r * 0.3;
    c.beginPath();
    c.moveTo(x, y - r);
    c.quadraticCurveTo(x + k, y - k, x + r, y);
    c.quadraticCurveTo(x + k, y + k, x, y + r);
    c.quadraticCurveTo(x - k, y + k, x - r, y);
    c.quadraticCurveTo(x - k, y - k, x, y - r);
    c.closePath();
    c.fill();
  }

  function bokFrame(t) {
    if (!bokLoopOn || !bokCtx) return;
    var dt = bokLastT ? Math.min(0.04, (t - bokLastT) / 1000) : 0.016;
    bokLastT = t;
    var c = bokCtx, W = bokW, H = bokH;
    c.clearRect(0, 0, W, H);

    /* 1) 흩날리는 꽃가루 */
    for (var i = 0; i < bokConfetti.length; i++) {
      var p = bokConfetti[i];
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(p.phase + p.y * 0.013) * p.sway) * dt;
      p.rot += p.vr * dt;
      if (p.y > H + 26) { bokConfetti[i] = bokNewConfetti(false); continue; }
      if (p.x < -30) p.x = W + 24; else if (p.x > W + 30) p.x = -24;
      c.save();
      c.globalAlpha = p.a;
      c.translate(p.x, p.y);
      c.rotate(p.rot);
      c.fillStyle = p.color;
      if (p.shape === 'circle') {
        c.beginPath(); c.arc(0, 0, p.w * 0.55, 0, 6.283); c.fill();
      } else if (p.shape === 'strip' || p.shape === 'ribbon') {
        var sw = p.w * (p.shape === 'ribbon' ? 2.1 : 0.9);
        c.fillRect(-sw / 2, -p.h / 2, sw, p.h);
      } else {
        c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      }
      c.restore();
    }

    /* 2) 반짝이는 별빛 */
    for (var s = 0; s < bokSparks.length; s++) {
      var q = bokSparks[s];
      var tw = 0.5 + 0.5 * Math.sin(q.ph + t * 0.001 * 1.6 * q.sp);
      c.save();
      c.globalAlpha = Math.max(0, q.a * (0.25 + 0.75 * tw));
      c.fillStyle = q.color;
      bokStar(c, q.x, q.y, q.r * (0.55 + 0.55 * tw));
      c.restore();
    }

    /* 3) 가끔 터지는 폭죽 — 가운데 복을 가리지 않게 위쪽 가장자리에서 */
    if (!bokClosing && t >= bokNextBurst && bokBursts.length < 260) {
      var bx = Math.random() < 0.5 ? bokRand(W * 0.08, W * 0.34) : bokRand(W * 0.66, W * 0.92);
      var by = bokRand(H * 0.10, H * 0.50);
      bokBurst(bx, by, false);
      bokNextBurst = t + bokRand(620, 1080);
    }

    /* 4) 폭죽·닫힘 파티클 */
    for (var b = bokBursts.length - 1; b >= 0; b--) {
      var e = bokBursts[b];
      e.age += dt;
      if (e.age >= e.life) { bokBursts.splice(b, 1); continue; }
      e.vy += 190 * dt;
      e.vx *= (1 - 1.1 * dt);
      e.vy *= (1 - 0.35 * dt);
      e.x += e.vx * dt; e.y += e.vy * dt; e.rot += e.vr * dt;
      var ea = 1 - e.age / e.life;
      c.save();
      c.globalAlpha = ea * 0.95;
      c.fillStyle = e.color;
      if (e.shape === 'star') {
        c.translate(e.x, e.y); c.rotate(e.rot);
        bokStar(c, 0, 0, e.size * 1.5);
      } else if (e.shape === 'rect') {
        c.translate(e.x, e.y); c.rotate(e.rot);
        c.fillRect(-e.size / 2, -e.size / 2, e.size, e.size * 1.5);
      } else {
        c.beginPath(); c.arc(e.x, e.y, e.size * (0.5 + 0.5 * ea), 0, 6.283); c.fill();
      }
      c.restore();
    }

    bokRaf = requestAnimationFrame(bokFrame);
  }

  function bokStartFX() {
    if (!bokCtx || bokReduce) return;
    bokResize();
    bokLoopOn = true;
    bokLastT = 0;
    bokNextBurst = 0;
    bokBurst(bokW * 0.5, bokH * 0.43, true);
    if (!bokRaf) bokRaf = requestAnimationFrame(bokFrame);
  }

  function bokStopFX() {
    bokLoopOn = false;
    if (bokRaf) { cancelAnimationFrame(bokRaf); bokRaf = 0; }
    bokBursts = [];
    if (bokCtx && bokW && bokH) bokCtx.clearRect(0, 0, bokW, bokH);
  }

  /* ---- 열기 / 닫기 ---- */
  function bokOpen() {
    if (!document.body) return;
    var el = bokEl || bokBuild();
    if (!document.body.contains(el)) document.body.appendChild(el);
    bokClosing = false;
    el.classList.remove('closing');
    el.hidden = false;
    document.body.classList.add('nyb-lock');
    bokOpenedAt = Date.now();
    void el.offsetWidth;
    el.classList.add('show');
    bokStartFX();
    setTimeout(function () {
      if (!bokEl || bokEl.hidden) return;
      var btn = bokEl.querySelector('.nyb-btn');
      if (btn) { try { btn.focus({ preventScroll: true }); } catch (e) {} }
    }, 480);
  }

  function bokClose(e) {
    if (!bokEl || bokEl.hidden || bokClosing) return;
    bokClosing = true;
    var el = bokEl;
    var cx = bokW ? bokW / 2 : window.innerWidth / 2;
    var cy = bokH ? bokH / 2 : window.innerHeight / 2;
    if (e && typeof e.clientX === 'number' && (e.clientX || e.clientY)) { cx = e.clientX; cy = e.clientY; }
    else {
      var btn = el.querySelector('.nyb-btn');
      if (btn && btn.getBoundingClientRect) {
        var r = btn.getBoundingClientRect();
        cx = r.left + r.width / 2; cy = r.top + r.height / 2;
      }
    }
    if (!bokReduce && bokCtx) bokBurst(cx, cy, true);   /* 닫는 순간 '팡!' */
    el.classList.add('closing');
    setTimeout(function () {
      el.hidden = true;
      el.classList.remove('show', 'closing');
      document.body.classList.remove('nyb-lock');
      bokStopFX();
      bokClosing = false;
    }, 520);
  }

  function bokKey(e) {
    if (!bokEl || bokEl.hidden) return;
    if (e.key === 'Escape' || e.key === 'Esc') bokClose();
  }

  /* ---- 앱을 켜면 한 번 자동으로 열기 ----
     가족 잠금 화면(#gate)이 떠 있으면 들어간 뒤에, 화면이 다 그려진 뒤 열어요. */
  function bokAppReady() {
    var gate = document.getElementById('gate');
    var shell = document.getElementById('appShell');
    var view = document.getElementById('view');
    if (!shell || shell.hidden) return false;
    if (gate && gate.hidden === false) return false;
    if (document.body.classList.contains('gated')) return false;
    if (!view || !view.firstElementChild) return false;
    return true;
  }

  function bokWatch() {
    function check() {
      if (bokAutoDone) return;
      if (!bokAppReady()) { bokArmed = false; return; }
      if (bokArmed) return;
      bokArmed = true;
      setTimeout(function () {
        if (bokAutoDone) return;
        if (!bokAppReady()) { bokArmed = false; return; }
        bokAutoDone = true;
        bokOpen();
      }, 480);
    }
    var gate = document.getElementById('gate');
    var shell = document.getElementById('appShell');
    try {
      if (gate) new MutationObserver(check).observe(gate, { attributes: true, attributeFilter: ['hidden'] });
      if (shell) new MutationObserver(check).observe(shell, { attributes: true, attributeFilter: ['hidden'] });
    } catch (e) {}
    var iv = setInterval(function () {
      if (bokAutoDone) { clearInterval(iv); return; }
      check();
    }, 200);
    check();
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
      bokButton();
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
    document.addEventListener('keydown', bokKey);
    window.addEventListener('resize', function () {
      if (bokEl && !bokEl.hidden) bokResize();
    });
    bokWatch();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(start, 60); });
  } else {
    setTimeout(start, 60);
  }
})();
