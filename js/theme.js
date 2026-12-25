/* =========================================================
   우리집 다모아 · 테마 결정 도우미 (js/theme.js, v=113)
   ---------------------------------------------------------
   · 2026-12-25(금)까지는 🎄 크리스마스 테마(christmas2.css),
     2026-12-26 00:00(KST)부터 ❄️ 2027 새해 테마(newyear.css)가 자동으로 켜집니다.
   · 주소에 ?theme=newyear 또는 ?theme=xmas 를 붙이면 날짜와 상관없이 그 테마로 미리 봅니다.
     (?role=child · ?role=parent 같은 다른 주소 파라미터와 함께 써도 됩니다)
   · index.html 의 <link id="cssXmas"> · <link id="cssNewyear"> 중 지금 테마 CSS 한 장만 켜고,
     theme-color 메타 태그도 그 테마 색으로 바꿔 줍니다.
   · 페이지를 켜 둔 채 자정을 넘기면, 잠시 뒤 스스로 새로고침해 새 테마로 바뀝니다.
   ========================================================= */
(function () {
  'use strict';

  /* KST 는 서머타임이 없어 UTC+9 로 고정입니다.
     2026-12-26 00:00:00 KST = 2026-12-25 15:00:00 UTC */
  var NEWYEAR_START_MS = Date.UTC(2026, 11, 25, 15, 0, 0);
  var THEME_COLOR = { xmas: '#07291F', newyear: '#EAF3FF' };
  var THEMES = ['xmas', 'newyear'];

  function normalizeTheme(v) {
    var s = String(v == null ? '' : v).trim().toLowerCase();
    if (s === 'newyear' || s === 'new-year' || s === 'ny' || s === '2027') return 'newyear';
    if (s === 'xmas' || s === 'christmas' || s === 'x-mas') return 'xmas';
    return '';
  }

  function searchParam(search, name) {
    try { return new URLSearchParams(search || '').get(name); } catch (e) { return null; }
  }

  /* ?theme= 미리보기(강제) — 없으면 '' */
  function forcedTheme(search) {
    return normalizeTheme(searchParam(search, 'theme'));
  }

  /* 우선순위: ?theme= 미리보기 > 날짜(KST) 자동 */
  function resolveTheme(search, nowMs) {
    var forced = forcedTheme(search);
    if (forced) return forced;
    var now = (typeof nowMs === 'number') ? nowMs : Date.now();
    return now >= NEWYEAR_START_MS ? 'newyear' : 'xmas';
  }

  function applyTheme(theme) {
    if (THEMES.indexOf(theme) < 0) theme = 'xmas';
    var root = document.documentElement;
    root.setAttribute('data-theme', theme);
    var cx = document.getElementById('cssXmas');
    var cn = document.getElementById('cssNewyear');
    if (cx) cx.disabled = (theme !== 'xmas');
    if (cn) cn.disabled = (theme !== 'newyear');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta && THEME_COLOR[theme]) meta.setAttribute('content', THEME_COLOR[theme]);
    api.current = theme;
    return theme;
  }

  var api = {
    NEWYEAR_START_MS: NEWYEAR_START_MS,
    THEME_COLOR: THEME_COLOR,
    normalizeTheme: normalizeTheme,
    resolveTheme: resolveTheme,
    applyTheme: applyTheme,
    current: 'xmas',
    isXmas: function () { return api.current !== 'newyear'; },
    isNewyear: function () { return api.current === 'newyear'; }
  };
  window.DamoaTheme = api;

  var now = Date.now();
  applyTheme(resolveTheme(location.search, now));

  /* 자정 넘김: 미리보기 강제가 아니고 아직 새해 전이면, 그 시각에 맞춰 한 번 새로고침 */
  if (!forcedTheme(location.search) && now < NEWYEAR_START_MS) {
    var wait = NEWYEAR_START_MS - now + 1500;
    if (wait > 0 && wait <= 2147483000) {
      setTimeout(function () {
        if (document.documentElement.getAttribute('data-theme') !== 'newyear') {
          try { location.reload(); } catch (e) { applyTheme('newyear'); }
        }
      }, wait);
    }
  }
})();
