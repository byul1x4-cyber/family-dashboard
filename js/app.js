/* =========================================================
   우리집 다모아 · 가족 대시보드
   모든 화면은 이 파일에서 상태(state)를 읽어 그립니다.
   저장은 Storage 어댑터를 통해서만 합니다(localStorage ⇄ Firestore).
   ========================================================= */
(function () {
  'use strict';

  var D = window.APP_DATA;
  var $ = UI.$, $$ = UI.$$, esc = UI.esc;
  var todayKey = UI.dateKey;

  /* ---------------- 상태 ---------------- */
  var S = null;
  var view = 'home';
  var calCursor = new Date();
  var calSelected = todayKey();
  var routineChild = D.children[0].id;
  var routineSlot = 'all';
  var growthChild = D.children[0].id;
  var growthMetric = 'height';
  var mailSender = D.children[0].id;          /* 아이 모드: 편지를 쓰는 아이 */
  var mailRecipient = D.mailRecipients[0].id; /* 아이 모드: 받는 부모님(엄마/아빠) */
  var mailKidRecipient = D.children[0].id;    /* 부모님 모드: 받는 아이(민국/이준) */
  var mailParentPick = null;                  /* 부모님이 직접 고른 발신자(엄마/아빠) */
  var mailDraft = '';                         /* 편지 글 초안 — 사람·받는 사람 바꾸어도 살아 있게 */
  var mailFilter = 'all';   // 우체통: 'all'(전체 가족방) | 아이 id
  var STATUS_CUSTOM_KEY = 'custom';   // 엄마·아빠 상태: 프리셋 대신 직접 적은 문구
  var STATUS_TEXT_MAX = 24;           // 직접 적는 상태 문구 최대 글자 수

  /* ---------------- 🔗 기기별 전용 주소 ----------------
     ?role=child  → 패드·아이 전용: 언제나 아이 모드, 부모님 전환 버튼 숨김
     ?role=parent → 폰·부모 전용: 가족 입장 코드만 통과하면 바로 부모님 모드
     (파라미터가 없으면 예전처럼 아이 모드로 시작하고 부모님 버튼으로 전환) */
  var ROLE = null;
  try {
    var roleQ = new URLSearchParams(location.search).get('role');
    if (roleQ === 'child' || roleQ === 'parent') ROLE = roleQ;
  } catch (e) {}
  function childOnly() { return ROLE === 'child'; }
  function parentOnly() { return ROLE === 'parent'; }

  /* ?role=parent 기기에만 기억해 두는 부모님 이름(엄마·아빠)
     — 가족 클라우드에는 저장하지 않습니다(stateForSave 가 actor 를 지움) */
  var PARENT_ACTOR_KEY = 'damoa:parent-actor';
  function savedParentActor() {
    try {
      var v = String(localStorage.getItem(PARENT_ACTOR_KEY) || '').trim();
      if (!v) return null;
      for (var i = 0; i < D.parents.length; i++) if (D.parents[i].name === v) return v;
      return null;
    } catch (e) { return null; }
  }
  function rememberParentActor(name) {
    try {
      var v = String(name || '').trim();
      if (v) localStorage.setItem(PARENT_ACTOR_KEY, v);
      else localStorage.removeItem(PARENT_ACTOR_KEY);
    } catch (e) {}
  }

  /* 이 기기 이름 · 알림 설정 · 날씨 · 팝업 상태 */
  var DEV_KEY = 'family-dashboard-device';
  /* ?role=child 패드: ⚙️ 설정을 열 때 가족 입장 코드를 받고 연 동안만 잠금 해제 */
  var settingsUnlocked = false;
  var settingsAsking = false;
  var ALERT_KEY = 'family-dashboard-alerts';
  var ALERT_DEFAULT = { sound: true, speak: true, push: false };
  var homeWeather = null;
  var weatherAsked = false;
  var shownBanner = null;      // 이번에 이미 띄운 빵! 메시지 id
  var lastMsgAt = null;        // 마지막으로 알린 편지·답장 시각
  var msgPopTimer = null;

  /* 아이 선택: 어느 화면에서 바꿔도 모든 탭이 같은 아이를 봅니다.
     아이 모드에서도 막지 않습니다 (부모님 모드 확인 문제와 무관). */
  function selectChild(id) {
    if (!id) return;
    routineChild = id; growthChild = id; mailSender = id;
  }

  function defaultState() {
    var g = {};
    D.children.forEach(function (c) { g[c.id] = []; });
    /* 실제 측정값만 초기 기록으로 넣습니다 (민국 128cm / 27kg) */
    g.minguk = [{ date: '2026-11-15', height: 128, weight: 27 }];
    return {
      version: 1,
      introSeen: false,
      mode: 'child',
      actor: null,
      routine: {},
      celebrated: {},
      stars: { minguk: 0, ijun: 0 },
      praiseCount: { minguk: 0, ijun: 0 },
      /* 돼지저금통은 화면에서 뺐습니다. 예전 가족 클라우드 문서와 충돌하지 않도록
         money / moneyLog 값은 손대지 않고 그대로 저장·복원만 합니다. */
      money: { minguk: 0, ijun: 0 },
      moneyLog: [],
      praiseLog: [],
      /* ⭐ 칭찬 · 별 빼기 항목 목록 — 부모님이 칭찬하기 탭에서 고치면 여기에 저장합니다.
         null 이면 data.js 의 기본 목록을 그대로 씁니다(예전 가족 문서 호환).
         { plus: [{ id, label, emoji, star }], minus: [{ id, label, emoji, star }] } */
      praiseCfg: null,
      events: [],
      messages: [],
      meals: {},
      meds: [],
      medLog: {},
      growth: g,
      /* 민국이 알림장 (엄마가 피클로 확인한 언주초 1-3 알림장을 적어 두는 곳)
         · speech  = 노란 칸에 크게 띄우는 '꼭 할 거' 한두 문장 (짧고 굵게)
         · message = speech 가 없을 때 노란 칸에 쓰는 예전 필드(그대로 호환)
         · items[].important = true 이면 '📝 숙제 · 꼭 할 거'로 진하고 크게 보여 줍니다 */
      schoolNotice: { title: '', date: '', speech: '', message: '', items: [], updatedAt: 0 },
      /* 📢 태블릿에 크게 띄우는 가족 메시지: { id, from, to, message, createdAt, ackedBy: [] } */
      bannerPopup: null,
      /* 엄마·아빠 지금 상태: { mom: { key, at, by }, dad: {...} } */
      parentStatus: {},
      /* 🛒 장보기: [{ id, text, done, by, ts }] */
      shopping: [],
      /* 📲 폰·패드 잠금화면 알림(ntfy) 보내기 — 가족 전체 설정 (기본 켜짐) */
      ntfyPush: true,
      /* 부모님이 고친 할 일 목록 (없으면 data.js 기본값을 씁니다) */
      customRoutines: {},

      /* ⭐ 식판 퀵메뉴 — 부모님이 직접 등록한 자주 먹는 반찬·메뉴
         [{ id, name, emoji, slot, ingredients }]  (기본 음식은 data.js 의 foods) */
      mealQuick: [],

      /* ☀️ 등교 시작 모드 기준 시각 (부모님 모드 > 설정에서 바꿔요) */
      schoolTime: (D.school && D.school.targetTime) || '08:30',
      schoolStart: (D.school && D.school.windowStart) || '07:00',
      /* ⏰ 아침 할 일 자동 잠금 (아이 모드 매일 10:00) — 부모님이 설정에서 바꿔요 */
      morningLockEnabled: true,        /* 매일 10:00 자동 잠금 켜기 */
      morningUnlockWeekend: false,     /* 주말(토·일)도 잠금 — 부모님이 켜야만 주말 자동 해제 */
      morningWeekendExplicit: false,   /* 부모님이 주말 해제 토글을 직접 건드렸는지 (v96 이전 기본값 true 를 무시하려고) */
      morningUnlockDate: '',           /* 'YYYY-MM-DD' — 그날 하루만 잠금 풀기 */
      /* 등교 시작 보너스 별을 하루 한 번만 주려고 적어 두는 곳: { '2026-11-19': { minguk: 1 } }
         v105: 둘 다 완료 추가 별은 아이별 키와 섞이지 않게 따로 적어요
         { '2026-11-30': { v: 1, amt: 1 } } — 두 아이 모두에게 같은 개수를 더 줍니다 */
      schoolBonus: {},
      schoolBothBonus: {},
      /* ⚡ 포켓몬: { minguk: { cur: 4, fed: 0, dex: [] } } — fed는 먹인 별 수(레벨업 별 개수 기준) */
      pokemon: {},
      /* 🧹 정리시간 설정 (부모님이 바꿔요) */
      tidyCfg: { mins: [5, 10, 15], reward: 3, rewardLate: 1, music: true },
      /* 🧹 정리시간 타이머 — 기기끼리 함께 보는 공유 상태
         { status:'running'|'paused', totalSec, endAt, remainSec, childId, updatedAt, by }
         끄면 null (아무도 정리시간을 돌리고 있지 않음) */
      tidyTimer: null,
      /* ⚡ 포켓몬 설정 */
      pkCfg: { perLevel: 100 },
      /* ☀️ 등교 준비 다 끝냈을 때 보너스 별 (기본 1개) */
      schoolReward: 1
    };
  }

  function normalize(raw) {
    var base = defaultState();
    if (!raw || typeof raw !== 'object') return base;
    var s = Object.assign({}, base, raw);

    ['stars', 'praiseCount', 'money', 'routine', 'celebrated', 'meals', 'medLog'].forEach(function (k) {
      s[k] = Object.assign({}, base[k], (raw[k] && typeof raw[k] === 'object') ? raw[k] : {});
    });
    ['moneyLog', 'praiseLog', 'messages', 'meds'].forEach(function (k) {
      s[k] = Array.isArray(raw[k]) ? raw[k] : [];
    });

    /* ⭐ 칭찬 · 별 빼기 항목
       예전 가족 문서에는 이 값이 없으므로, 없으면 null 로 두고 화면에서
       data.js 기본 목록(칭찬 11개 · 별 빼기 3개)을 그대로 보여 줍니다. */
    s.praiseCfg = null;
    if (raw.praiseCfg && typeof raw.praiseCfg === 'object') {
      var praiseListNorm = function (arr, isMinus) {
        var seen = {};
        return (Array.isArray(arr) ? arr : []).map(function (it) {
          if (!it || typeof it !== 'object') return null;
          var label = String(it.label || '').replace(/\s+/g, ' ').trim().slice(0, 16);
          if (!label) return null;
          var id = String(it.id || '').trim();
          if (!id || seen[id]) id = UI.uid(isMinus ? 'pm' : 'pp');
          seen[id] = true;
          var out = {
            id: id,
            label: label,
            emoji: String(it.emoji || '').trim().slice(0, 8) || (isMinus ? '➖' : '⭐'),
            star: clampNum(it.star, 1, 10, 1),
            /* 누구에게 보여 줄 항목인지 — 'both'(둘 다) · 'minguk' · 'ijun'.
               target 이 없던 예전 항목은 그대로 'both' 로 살려 둡니다(v103). */
            target: (it.target === 'minguk' || it.target === 'ijun') ? it.target : 'both'
          };
          /* 아이마다 다른 문구(이준은 '형을 도와줬어요')는 살려 둡니다 */
          if (it.labels && typeof it.labels === 'object') {
            var lb = {};
            D.children.forEach(function (c) {
              var v = String(it.labels[c.id] || '').replace(/\s+/g, ' ').trim().slice(0, 16);
              if (v) lb[c.id] = v;
            });
            if (Object.keys(lb).length) out.labels = lb;
          }
          return out;
        }).filter(Boolean).slice(0, 30);
      };
      if (Array.isArray(raw.praiseCfg.plus) || Array.isArray(raw.praiseCfg.minus)) {
        s.praiseCfg = {
          plus: praiseListNorm(raw.praiseCfg.plus, false),
          minus: praiseListNorm(raw.praiseCfg.minus, true)
        };
      }
    }

    /* 일정: 종류(type)와 준비물(items)을 함께 보관합니다 */
    s.events = (Array.isArray(raw.events) ? raw.events : []).map(function (e) {
      if (!e || !e.id) return null;
      var items = (Array.isArray(e.items) ? e.items : []).map(function (it) {
        if (!it) return null;
        if (typeof it === 'string') return { id: UI.uid('prep'), text: it, done: 0 };
        var t = String(it.text || '').trim();
        if (!t) return null;
        return { id: it.id || UI.uid('prep'), text: t, done: it.done || 0 };
      }).filter(Boolean);
      return Object.assign({}, e, {
        type: D.eventTypes.some(function (t) { return t.key === e.type; }) ? e.type : 'family',
        items: items
      });
    }).filter(Boolean);
    s.growth = Object.assign({}, base.growth, (raw.growth && typeof raw.growth === 'object') ? raw.growth : {});
    D.children.forEach(function (c) { if (!Array.isArray(s.growth[c.id])) s.growth[c.id] = []; });
    var notice = (raw.schoolNotice && typeof raw.schoolNotice === 'object') ? raw.schoolNotice : {};
    s.schoolNotice = Object.assign({}, base.schoolNotice, notice);
    if (!Array.isArray(s.schoolNotice.items)) s.schoolNotice.items = [];
    if (typeof s.schoolNotice.speech !== 'string') s.schoolNotice.speech = '';
    s.schoolNotice.items = s.schoolNotice.items
      .map(function (it) {
        if (!it) return null;
        if (typeof it === 'string') return { id: UI.uid('nt'), text: it, done: 0, important: false };
        return {
          id: it.id || UI.uid('nt'),
          text: String(it.text || ''),
          done: it.done || 0,
          /* must / essential 같은 예전 이름도 '꼭 할 거'로 읽어 줍니다 */
          important: !!(it.important === true || it.must === true || it.essential === true)
        };
      })
      .filter(function (it) { return it && it.text; });
    /* 🧒 화면 모드(아이 / 부모님)는 저장된 기록이 아니라 '지금 열려 있는 화면'의 상태입니다.
       예전에는 부모님 모드를 기기·가족 클라우드에 저장해서, 새로 열거나 새로고침하면
       부모님 모드로 시작해 아이들이 관리 화면을 보게 됐습니다.
       이제 저장된 mode 는 무시하고 언제나 아이 모드로 시작하며, 부모님 모드는
       지금 열려 있는 화면의 메모리(S.mode)에서만 유지합니다(applyState 의 keepMode). */
    s.mode = 'child';
    s.actor = null;

    /* 📢 빵! 메시지 */
    var b = raw.bannerPopup;
    if (b && typeof b === 'object' && b.id && String(b.message || '').trim()) {
      s.bannerPopup = {
        id: String(b.id),
        from: String(b.from || '부모님'),
        to: String(b.to || 'all'),
        message: String(b.message).slice(0, 120),
        createdAt: b.createdAt || Date.now(),
        ackedBy: Array.isArray(b.ackedBy) ? b.ackedBy.filter(Boolean) : []
      };
    } else {
      s.bannerPopup = null;
    }

    /* 엄마·아빠 상태 — 프리셋(key) 또는 직접 적은 문구(key:'custom' + text) */
    s.parentStatus = {};
    D.parents.forEach(function (p) {
      var cur = (raw.parentStatus && raw.parentStatus[p.id]) || null;
      if (!cur) return;
      var key = String(cur.key || '');
      var at = cur.at || Date.now(), by = String(cur.by || '');
      if (key === STATUS_CUSTOM_KEY) {
        var text = statusTextClean(cur.text);
        if (text) s.parentStatus[p.id] = { key: key, text: text, at: at, by: by };
        return;
      }
      if (D.statusOptions.some(function (o) { return o.key === key; })) {
        s.parentStatus[p.id] = { key: key, at: at, by: by };
      }
    });

    /* 🛒 장보기 */
    s.shopping = (Array.isArray(raw.shopping) ? raw.shopping : []).map(function (it) {
      if (!it) return null;
      var text = String(it.text || it.name || '').trim();
      if (!text) return null;
      return { id: it.id || UI.uid('shop'), text: text.slice(0, 40), done: it.done ? 1 : 0, by: String(it.by || ''), ts: it.ts || 0 };
    }).filter(Boolean);

    /* 📲 폰·패드 잠금화면 알림 — 값이 없으면 기본 켜짐 */
    s.ntfyPush = raw.ntfyPush === false ? false : true;

    /* ☀️ 등교 시작 시각 (HH:MM 형식만 받습니다) */
    s.schoolTime = hhmmOk(raw.schoolTime) ? raw.schoolTime : base.schoolTime;
    s.schoolStart = hhmmOk(raw.schoolStart) ? raw.schoolStart : base.schoolStart;

    /* ⏰ 아침 할 일 자동 잠금 — 예전 가족 문서에는 없는 값이라 없으면 기본값
       (자동 잠금 켜짐 · 주말 자동 해제 꺼짐 = 주말도 잠금)
       v96 이전엔 주말 해제가 기본 true 라서 저장된 문서에도 true 가 남아 있습니다.
       부모님이 토글을 직접 건드린 흔적(morningWeekendExplicit)이 있을 때만 그 값을 믿습니다. */
    s.morningLockEnabled = raw.morningLockEnabled === false ? false : true;
    s.morningWeekendExplicit = raw.morningWeekendExplicit === true;
    s.morningUnlockWeekend = s.morningWeekendExplicit ? (raw.morningUnlockWeekend === true) : false;
    s.morningUnlockDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.morningUnlockDate || '')) ? String(raw.morningUnlockDate) : '';
    s.schoolBonus = (raw.schoolBonus && typeof raw.schoolBonus === 'object' && !Array.isArray(raw.schoolBonus)) ? raw.schoolBonus : {};
    s.schoolBothBonus = (raw.schoolBothBonus && typeof raw.schoolBothBonus === 'object' && !Array.isArray(raw.schoolBothBonus)) ? raw.schoolBothBonus : {};

    /* ⚡ 포켓몬 (예전 문서에는 없는 값이라 없으면 비워 둡니다) */
    s.pokemon = {};
    D.children.forEach(function (c) {
      var p = (raw.pokemon && raw.pokemon[c.id]) || null;
      if (!p || typeof p !== 'object') return;
      var lineKey = String(p.line || '');
      var validLine = !!(PK && PK.lineByKey && PK.lineByKey[lineKey]);
      var cur = Number(p.cur) || 0;
      var dex = (Array.isArray(p.dex) ? p.dex : []).map(Number)
        .filter(function (id, i, arr) {
          return (PK && PK.species[id]) && arr.indexOf(id) === i;
        });
      /* 예전 버전(라인 없이 종류만 저장한 값)도 살려서 옮깁니다 */
      if (!validLine && cur && PK && PK.species[cur]) {
        lineKey = PK.species[cur].line || '';
      }
      if (!lineKey || !(PK && PK.lineByKey[lineKey])) return;
      s.pokemon[c.id] = {
        line: lineKey,
        cur: 0,
        fed: Math.max(0, Math.min(100000, Math.floor(Number(p.fed) || 0))),
        dex: dex,
        partner: (PK && PK.species[Number(p.partner)]) ? Number(p.partner) : 0
      };
    });

    /* 🧹 정리시간 설정 (부모님이 바꾼 값) */
    var tc = (raw.tidyCfg && typeof raw.tidyCfg === 'object') ? raw.tidyCfg : {};
    var mins = (Array.isArray(tc.mins) ? tc.mins : base.tidyCfg.mins)
      .map(function (n) { return Math.round(Number(n)); })
      .filter(function (n) { return n >= 1 && n <= 60; });
    s.tidyCfg = {
      mins: mins.length ? mins.slice(0, 4) : base.tidyCfg.mins.slice(),
      reward: clampNum(tc.reward, 0, 20, base.tidyCfg.reward),
      rewardLate: clampNum(tc.rewardLate, 0, 20, base.tidyCfg.rewardLate),
      music: tc.music === false ? false : true
    };

    /* 🧹 정리시간 타이머 (패드·폰이 함께 보는 값)
       — 오래 남은 타이머(하루 지난 일시정지·10분 넘게 지난 종료 시각)는
         새로 열 때 저절도 정리해서 남은 시간 바가 유령처럼 뜨지 않게 합니다. */
    s.tidyTimer = null;
    var tt = raw.tidyTimer;
    if (tt && typeof tt === 'object') {
      var tStatus = (tt.status === 'running' || tt.status === 'paused') ? tt.status : 'idle';
      if (tStatus !== 'idle') {
        var tTotal = clampNum(tt.totalSec, 60, 3600, 600);
        var tEndAt = Math.max(0, Math.round(Number(tt.endAt) || 0));
        var tRemain = clampNum(tt.remainSec, 0, 3600, tTotal);
        var tUpdated = Math.max(0, Math.round(Number(tt.updatedAt) || 0));
        if (tStatus === 'running' && !tEndAt) tEndAt = Date.now() + (tRemain || tTotal) * 1000;
        if (tStatus === 'paused' && !tRemain) tRemain = tTotal;
        var stale = tStatus === 'running'
          ? (tEndAt + 10 * 60000 < Date.now())
          : (tUpdated + 12 * 3600 * 1000 < Date.now());
        if (!stale) {
          s.tidyTimer = {
            status: tStatus,
            totalSec: tTotal,
            endAt: tStatus === 'running' ? tEndAt : 0,
            remainSec: tStatus === 'paused' ? tRemain : 0,
            childId: String(tt.childId || '') || (D.children[0] && D.children[0].id) || 'family',
            updatedAt: tUpdated,
            by: String(tt.by || '').slice(0, 12)
          };
        }
      }
    }

    /* ⚡ 포켓몬 설정 */
    var pc = (raw.pkCfg && typeof raw.pkCfg === 'object') ? raw.pkCfg : {};
    s.pkCfg = { perLevel: clampNum(pc.perLevel, 10, 1000, base.pkCfg.perLevel) };

    /* ☀️ 등교 준비 보너스 별 */
    s.schoolReward = clampNum(raw.schoolReward, 0, 20, base.schoolReward);

    /* 부모님이 고친 할 일 (아침·저녁) */
    s.customRoutines = {};    D.children.forEach(function (c) {
      var cur = raw.customRoutines && raw.customRoutines[c.id];
      if (!cur || typeof cur !== 'object') return;
      if (!Array.isArray(cur.morning) && !Array.isArray(cur.evening)) return;
      var norm = function (arr) {
        return (Array.isArray(arr) ? arr : []).map(function (it) {
          if (!it) return null;
          if (typeof it === 'string') return { id: UI.uid('rt'), label: it, emoji: '⭐' };
          var label = String(it.label || '').trim();
          if (!label) return null;
          var out = { id: it.id || UI.uid('rt'), label: label.slice(0, 24), emoji: String(it.emoji || '⭐').slice(0, 4) };
          /* ⭐ 별 없는 체크(알림장 체크) — 이 플래그는 꼭 살려 둡니다 */
          if (it.noStar === true || it.noStar === 1 || it.noStar === 'true' || it.id === 'mg-e-notice') out.noStar = true;
          return out;
        }).filter(Boolean);
      };
      s.customRoutines[c.id] = { morning: norm(cur.morning), evening: norm(cur.evening) };
    });

    /* ⏰ 2026-11-19: 아침 할 일 맨 앞에 '스스로 일어나기'가 새로 들어갔어요.
       가족 문서에 예전 기본 4개가 그대로 저장돼 있으면 새 기본값(5개)으로 바꿔 줍니다.
       부모님이 직접 고친 목록은 건드리지 않아요. */
    var legacyMorning = {
      minguk: ['mg-m-wash', 'mg-m-dress', 'mg-m-break', 'mg-m-bag'],
      ijun: ['ij-m-wash', 'ij-m-dress', 'ij-m-break', 'ij-m-bag']
    };
    D.children.forEach(function (c) {
      var cur = s.customRoutines[c.id];
      if (!cur || !Array.isArray(cur.morning)) return;
      var ids = cur.morning.map(function (i) { return i.id; });
      var leg = legacyMorning[c.id] || [];
      if (!leg.length || ids.length !== leg.length) return;
      if (!leg.every(function (id, i) { return ids[i] === id; })) return;
      cur.morning = ((D.routines[c.id] || {}).morning || []).map(function (i) {
        return { id: i.id, label: i.label, emoji: i.emoji };
      });
    });

    /* ⭐ 식판 퀵메뉴 (부모님이 등록한 자주 먹는 메뉴)
       예전 가족 문서에는 없는 값이라 없으면 비어 있어요. 기본 음식(foods)과
       id 가 겹치면 기본 음식이 우선이 되니 새 id 로 바꿔 둡니다. */
    var seenQuick = {};
    s.mealQuick = (Array.isArray(raw.mealQuick) ? raw.mealQuick : []).map(function (q) {
      if (!q || typeof q !== 'object') return null;
      var name = String(q.name || q.label || '').replace(/\s+/g, ' ').trim();
      if (!name) return null;
      name = name.slice(0, 16);
      var id = String(q.id || '').trim();
      if (!id || seenQuick[id] || D.foods.some(function (f) { return f.id === id; })) id = UI.uid('qm');
      seenQuick[id] = true;
      var slot = String(q.slot || '');
      if (!D.traySlots.some(function (t) { return t.key === slot; })) slot = D.traySlots[2] ? D.traySlots[2].key : 'side1';
      return {
        id: id,
        name: name,
        emoji: String(q.emoji || '').trim().slice(0, 8) || '🍽️',
        slot: slot,
        ingredients: (Array.isArray(q.ingredients) ? q.ingredients : [])
          .map(function (x) { return String(x == null ? '' : x).replace(/\s+/g, ' ').trim().slice(0, 10); })
          .filter(Boolean).slice(0, 6)
      };
    }).filter(Boolean).slice(0, 40);

    /* 🎅 산타 비밀 편지 — 어떤 편지를 보여 줄지(1·2·0=숨김)와 마지막으로 띄운 버전(공유).
       이 값이 없던 예전 가족 문서는 '2편 · 2'로 봐서, 1편만 읽었던 기기에도 2편이 새로 떠요. */
    var sw = raw.santaLetterWhich;
    s.santaLetterWhich = (sw === 0 || sw === 1 || sw === 2) ? sw : 2;
    var sv = parseFloat(raw.santaLetterVer);
    s.santaLetterVer = (isFinite(sv) && sv > 0) ? sv : 2;

    return s;
  }

  function save() {
    pruneHandwriting();          // 손글씨 편지 그림이 문서를 너무 무겁게 하지 않게 정리
    Storage.save(stateForSave(S));
  }

  /* 저장할 때는 화면 모드·들어온 사람을 빼고 저장합니다.
     (아이 / 부모님 모드는 이 화면에서만 쓰는 값이라 기기·가족 클라우드 기록에 남기지 않아요.
      그래서 어느 기기에서 무엇이 저장돼 있어도, 앱을 새로 열면 언제나 아이 모드로 시작합니다.) */
  function stateForSave(state) {
    var copy = Object.assign({}, state || S);
    copy.mode = 'child';
    copy.actor = null;
    return copy;
  }

  /* 저장된 기록을 화면 상태로 옮깁니다.
     opts.keepMode 가 참이면 지금 열려 있는 화면에서 고른 모드(아이 / 부모님)를
     그대로 유지합니다 — 실시간 동기화·다른 탭 저장으로 모드가 바뀌지 않게 할 때 씁니다. */
  /* 전용 주소(?role=)에서는 저장된 기록의 모드와 상관없이 그 주소의 모드로 맞춥니다 */
  function applyRoleMode(opts) {
    if (childOnly()) { S.mode = 'child'; S.actor = null; return; }
    /* ?role=parent 는 언제나 부모님 모드 — 누구인지는 열 때 팝업으로 다시 묻습니다 */
    if (parentOnly() && !(opts && opts.keepMode)) S.mode = 'parent';
  }

  function applyState(raw, opts) {
    var keep = (opts && opts.keepMode && S) ? { mode: S.mode, actor: S.actor } : null;
    S = normalize(raw);
    if (keep) { S.mode = keep.mode; S.actor = keep.actor; }
    applyRoleMode(opts);
    syncTidyFromState();      /* 다른 기기에서 시작·정지한 정리시간을 이 화면에도 반영 */
    return S;
  }

  function needParent(message) {
    if (S.mode === 'parent') return true;
    /* ?role=child 패드에서 가족 입장 코드를 넣고 연 설정 화면은 부모님 권한으로 */
    if (settingsUnlocked) return true;
    UI.toast(message || '부모님 모드에서 할 수 있어요', { emoji: '🔒', kind: 'warn' });
    return false;
  }

  /* ================= 이 기기 · 알림 설정 ================= */
  function device() {
    try {
      var d = JSON.parse(localStorage.getItem(DEV_KEY) || 'null');
      if (!d || !d.id) {
        d = { id: 'dev-' + Math.random().toString(36).slice(2, 8), name: '이 기기' };
        localStorage.setItem(DEV_KEY, JSON.stringify(d));
      }
      return d;
    } catch (e) { return { id: 'dev', name: '이 기기' }; }
  }
  function deviceName() { return device().name || '이 기기'; }
  function setDeviceName(name) {
    var d = device();
    d.name = String(name || '').trim().slice(0, 20) || '이 기기';
    try { localStorage.setItem(DEV_KEY, JSON.stringify(d)); } catch (e) {}
  }
  function alerts() {
    var a = null;
    try { a = JSON.parse(localStorage.getItem(ALERT_KEY) || 'null'); } catch (e) {}
    return Object.assign({}, ALERT_DEFAULT, a || {});
  }
  function setAlert(key, val) {
    var a = alerts(); a[key] = !!val;
    try { localStorage.setItem(ALERT_KEY, JSON.stringify(a)); } catch (e) {}
  }
  function chime() {
    if (!alerts().sound) return;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      var ctx = new AC();
      var t0 = ctx.currentTime;
      [880, 1174].forEach(function (f, i) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t0 + i * 0.16);
        g.gain.exponentialRampToValueAtTime(0.16, t0 + i * 0.16 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.16 + 0.34);
        o.connect(g); g.connect(ctx.destination);
        o.start(t0 + i * 0.16); o.stop(t0 + i * 0.16 + 0.4);
      });
      setTimeout(function () { try { ctx.close(); } catch (e) {} }, 1400);
    } catch (e) {}
  }
  function speakAlert(text) {
    if (!alerts().speak) return;
    UI.speak(text);
  }
  function pushAlert(title, body) {
    if (!alerts().push) return;
    try {
      if (!('Notification' in window) || window.Notification.permission !== 'granted') return;
      new window.Notification(title, { body: body, tag: 'family-dashboard' });
    } catch (e) {}
  }

  /* ================= 📲 폰·패드 잠금화면 알림 (ntfy) =================
     엄마 아이폰·아이들 갤럭시 패드의 ntfy 앱으로 잠금화면 알림을 보냅니다.
     가족 토픽은 가족 열쇠 ID로만 만들어지고, 발송은 ntfy.sh JSON 발송을 씁니다.
     발송이 실패해도 저장(Firestore)은 그대로 진행되도록 promise를 삼킵니다. */
  var NT = window.Ntfy || null;
  function ntfyOn() { return !S || S.ntfyPush !== false; }
  function ntfyTopicName() { return NT ? NT.topic() : ''; }
  function ntfyShort(text, n) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    n = n || 120;
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function pushToPhones(title, body, extra) {
    if (!NT) return Promise.resolve({ ok: false, error: 'ntfy 모듈 없음' });
    if (!ntfyOn()) return Promise.resolve({ ok: false, skipped: 'off' });
    var p;
    try {
      p = NT.notify(Object.assign({ title: title, message: body }, extra || {}));
    } catch (e) {
      return Promise.resolve({ ok: false, error: String((e && e.message) || e) });
    }
    return Promise.resolve(p).catch(function (e) {
      return { ok: false, error: String((e && e.message) || e) };
    });
  }
  /* ① 우체통 가족방에 새 메시지(그림 편지·답장)가 저장된 뒤에 부릅니다. */
  function sendMailboxMessage(kind, data) {
    data = data || {};
    var to = data.toName ? ' → ' + data.toName : '';
    if (kind === 'letter') {
      var body = data.hand
        ? ('손글씨 편지' + (data.text ? ' · ' + ntfyShort(data.text, 60) : ''))
        : data.text ? ntfyShort(data.text, 80)
        : (data.count ? '그림 ' + data.count + '개를 보냈어요' : '그림 편지를 보냈어요');
      return pushToPhones((data.hand ? '✍️ ' : '💌 ') + (data.fromName || '가족') + '이 편지를 보냈어요', body + to);
    }
    var who = data.by || '부모님';
    return pushToPhones('💬 ' + who + '의 답장이 도착했어요', ntfyShort(data.text, 120) + to);
  }
  /* ② 📢 태블릿에 한마디 [띄우기] */
  function sendBannerMessage(text, to) {
    return pushToPhones('📢 ' + (S.actor || '부모님') + '의 한마디',
      ntfyShort(text, 120) + ' · ' + bannerTargetLabel(to));
  }
  function toggleNtfyPush() {
    if (!needParent('알림 설정은 부모님 모드에서 바꿀 수 있어요')) return;
    if (!ntfyTopicName()) { UI.toast('가족 열쇠가 없어 알림 주소를 만들 수 없어요', { kind: 'warn' }); return; }
    S.ntfyPush = !ntfyOn();
    save();
    render({ keepScroll: true });
    UI.toast(S.ntfyPush ? '잠금화면 알림을 켰어요' : '잠금화면 알림을 껐어요',
      { emoji: '📲', kind: S.ntfyPush ? 'good' : 'warn' });
  }
  function copyNtfyTopic() {
    var t = ntfyTopicName();
    if (!t) { UI.toast('아직 가족 열쇠가 없어요. 입장 코드를 먼저 넣어 주세요', { kind: 'warn' }); return; }
    var okToast = function () {
      UI.toast('알림 주소를 복사했어요. ntfy 앱에 붙여넣으세요', { emoji: '📋', kind: 'good', duration: 3600 });
    };
    var fail = function () {
      UI.toast('자동 복사가 안 됐어요. 주소를 길게 눌러 복사해 주세요', { kind: 'warn', duration: 4200 });
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(okToast).catch(function () { if (legacyCopy(t)) okToast(); else fail(); });
    } else if (legacyCopy(t)) okToast();
    else fail();
  }
  function sendTestPush() {
    if (!needParent('알림 테스트는 부모님 모드에서 보낼 수 있어요')) return;
    if (!ntfyTopicName()) { UI.toast('가족 열쇠가 없어 알림 주소를 만들 수 없어요', { kind: 'warn' }); return; }
    if (!ntfyOn()) { UI.toast('잠금화면 알림이 꺼져 있어요. 먼저 켜 주세요', { emoji: '📲', kind: 'warn' }); return; }
    UI.toast('테스트 알림을 보내는 중...', { emoji: '📲', duration: 2200 });
    pushToPhones('📲 우리집 다모아 테스트', '이 알림이 잠금화면에 보이면 연결 성공이에요!', { tags: ['bell'] })
      .then(function (res) {
        if (res && res.ok) UI.toast('보냈어요! 폰·패드 잠금화면을 확인해 주세요', { emoji: '🔔', kind: 'good', duration: 4200 });
        else UI.toast('알림을 보내지 못했어요: ' + ((res && res.error) || '인터넷을 확인해 주세요'), { kind: 'warn', duration: 5000 });
      });
  }

  /* ================= 엄마·아빠 지금 상태 ================= */
  function statusTextClean(v) {
    return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, STATUS_TEXT_MAX);
  }
  function statusOf(id) { return (S.parentStatus && S.parentStatus[id]) || null; }
  function statusOption(key) {
    return D.statusOptions.filter(function (o) { return o.key === key; })[0] || null;
  }
  /* 화면에 보여 줄 한 줄 — 프리셋이면 '🏠 집에 있어요', 직접 적었으면 적은 그대로 */
  function statusLabel(st) {
    if (!st) return '';
    if (st.key === STATUS_CUSTOM_KEY) return statusTextClean(st.text);
    var o = statusOption(st.key);
    return o ? (o.emoji + ' ' + o.label) : '';
  }
  function setStatus(id, key, text) {
    S.parentStatus = S.parentStatus || {};
    var p = D.parents.filter(function (x) { return x.id === id; })[0] || { name: '부모님' };
    var label = '';
    if (!key) {
      delete S.parentStatus[id];
    } else if (key === STATUS_CUSTOM_KEY) {
      var t = statusTextClean(text);
      if (!t) { UI.toast('상태 문구를 적어 주세요', { emoji: '✏️', kind: 'warn' }); return false; }
      S.parentStatus[id] = { key: key, text: t, at: Date.now(), by: S.actor || '부모님' };
      label = t;
    } else {
      var o = statusOption(key);
      if (!o) return false;
      S.parentStatus[id] = { key: key, at: Date.now(), by: S.actor || '부모님' };
      label = o.emoji + ' ' + o.label;
    }
    saveNow();                       // 가족 클라우드로 바로 올려 태블릿에도 즉시 보이게
    render({ keepScroll: true });
    UI.toast(label ? (p.name + ' · ' + label) : '상태를 지웠어요', { emoji: '📍', kind: 'good' });
    return true;
  }
  function pickStatusModal(parentId) {
    if (!needParent('상태는 부모님 모드에서 바꿀 수 있어요')) return;
    var p = D.parents.filter(function (x) { return x.id === parentId; })[0];
    if (!p) return;
    var cur = statusOf(parentId);
    var curCustom = (cur && cur.key === STATUS_CUSTOM_KEY) ? statusTextClean(cur.text) : '';
    UI.modal({
      title: p.emoji + ' ' + p.name + '는 지금?',
      focus: false,   // 태블릿에서 열자마자 키보드가 올라오지 않게
      bodyHTML: '<p class="help" style="margin-bottom:12px">한 번만 누르면 태블릿에도 몇 초 안에 보여요.</p>' +
        '<div class="chip-row">' + D.statusOptions.map(function (o) {
          return '<button type="button" class="chip ' + p.color + (cur && cur.key === o.key ? ' active' : '') + '" data-st="' + o.key + '">' + o.emoji + ' ' + esc(o.label) + '</button>';
        }).join('') + '</div>' +
        '<div class="status-write' + (curCustom ? ' on' : '') + '">' +
          '<label class="status-write-label" for="statusWriteInput">✏️ 내가 직접 적기</label>' +
          '<div class="status-write-row">' +
            '<input class="input" id="statusWriteInput" type="text" maxlength="' + STATUS_TEXT_MAX + '" autocomplete="off" ' +
              'enterkeyhint="done" placeholder="예: 회의 중 📞 · 마트 갔다 올게 🛒" aria-label="상태 직접 적기" value="' + esc(curCustom) + '">' +
            '<button type="button" class="btn btn-primary btn-sm" id="statusWriteSave">저장</button>' +
          '</div>' +
          '<p class="status-write-help">짧은 말이나 이모지를 그대로 적으면 홈 상태 칩에 그대로 보여요.</p>' +
        '</div>' +
        (cur ? '<button type="button" class="btn btn-ghost btn-sm" data-st="__clear" style="margin-top:14px">상태 지우기</button>' : ''),
      actions: [{ label: '닫기', kind: 'ghost' }],
      onOpen: function (wrap, close) {
        var inp = wrap.querySelector('#statusWriteInput');
        function saveCustom() {
          var t = statusTextClean(inp ? inp.value : '');
          if (!t) {
            UI.toast('상태 문구를 적어 주세요', { emoji: '✏️', kind: 'warn' });
            if (inp) inp.focus();
            return;
          }
          close();
          setStatus(parentId, STATUS_CUSTOM_KEY, t);
        }
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-st]');
          if (b) {
            var key = b.getAttribute('data-st');
            close();
            setStatus(parentId, key === '__clear' ? null : key);
            return;
          }
          if (e.target.closest('#statusWriteSave')) { e.preventDefault(); saveCustom(); }
        });
        if (inp) {
          inp.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); saveCustom(); }
          });
        }
      }
    });
  }

  /* ================= 🛒 장보기 ================= */
  function addShopping(text) {
    var t = String(text || '').trim();
    if (!t) { UI.toast('품목을 적어 주세요', { emoji: '🛒', kind: 'warn' }); return false; }
    S.shopping = S.shopping || [];
    if (S.shopping.some(function (i) { return !i.done && i.text === t; })) {
      UI.toast('이미 목록에 있어요', { emoji: '🛒' });
      return false;
    }
    var by = S.mode === 'parent' ? (S.actor || '부모님') : childById(routineChild).name;
    S.shopping.push({ id: UI.uid('shop'), text: t.slice(0, 30), done: 0, by: by, ts: Date.now() });
    save();
    render({ keepScroll: true });
    UI.toast('장보기에 담았어요 · ' + t, { emoji: '🛒', kind: 'good' });
    return true;
  }
  function addShoppingFromInput() {
    var inp = document.getElementById('shopInput');
    var ok = addShopping(inp ? inp.value : '');
    if (ok) { var again = document.getElementById('shopInput'); if (again) again.focus(); }
  }
  function toggleShopping(id) {
    var it = (S.shopping || []).filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    it.done = it.done ? 0 : 1;
    save();
    render({ keepScroll: true });
    UI.toast(it.done ? '샀어요! ' + it.text + ' ✓' : it.text + '를 다시 담았어요',
      { emoji: it.done ? '🧺' : '🛒', kind: 'good', duration: 1600 });
  }
  function removeShopping(id) {
    var it = (S.shopping || []).filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    S.shopping = S.shopping.filter(function (x) { return x.id !== id; });
    save();
    render({ keepScroll: true });
    UI.toast('목록에서 지웠어요', { emoji: '🗑️' });
  }

  /* ================= 📢 태블릿에 한마디 (빵! 메시지) ================= */
  function bannerObj() { return (S && S.bannerPopup) || null; }
  function bannerTargetLabel(to) {
    if (!to || to === 'all') return '전체에게';
    var c = D.children.filter(function (x) { return x.id === to; })[0];
    return c ? c.name + '에게' : '전체에게';
  }
  function bannerAckNames(b) {
    return ((b && b.ackedBy) || []).map(function (a) {
      return typeof a === 'string' ? a : (a && a.name);
    }).filter(Boolean);
  }
  function sendBanner(text, to) {
    var msg = String(text || '').trim();
    if (!msg) { UI.toast('한 줄 적어 주세요', { kind: 'warn' }); return false; }
    S.bannerPopup = {
      id: UI.uid('bn'),
      from: S.actor || '부모님',
      to: to || 'all',
      message: msg.slice(0, 80),
      createdAt: Date.now(),
      ackedBy: []
    };
    shownBanner = S.bannerPopup.id;   // 보낸 기기에서는 바로 안 띄웁니다
    save();
    render({ keepScroll: true });
    UI.confetti(16);
    UI.toast('태블릿에 띄웠어요 · ' + msg, { emoji: '📢', kind: 'good', duration: 3200 });
    /* 📲 폰·패드 잠금화면에도 알림 (실패해도 저장은 이미 끝났어요) */
    sendBannerMessage(msg, to || 'all');
    return true;
  }
  function sendBannerFromCompose() {
    if (!needParent()) return;
    var inp = document.getElementById('bannerInput');
    var sel = document.getElementById('bannerTo');
    sendBanner(inp ? inp.value : '', sel ? sel.value : 'all');
  }
  function fillBannerInput(text) {
    var inp = document.getElementById('bannerInput');
    if (!inp) return;
    inp.value = text;
    try { inp.focus(); } catch (e) {}
  }
  function clearBanner() {
    if (!needParent()) return;
    if (!S.bannerPopup) { UI.toast('지금 떠 있는 메시지가 없어요', { emoji: '📴' }); return; }
    S.bannerPopup = null;
    save();
    render({ keepScroll: true });
    hideBannerPopup();
    UI.toast('태블릿 메시지를 내렸어요', { emoji: '📴' });
  }
  function ackBanner() {
    var b = S && S.bannerPopup;
    if (!b) { hideBannerPopup(); return; }
    var d = device();
    var kid = b.to && b.to !== 'all' ? D.children.filter(function (c) { return c.id === b.to; })[0] : null;
    var name = kid ? kid.name : d.name;
    b.ackedBy = Array.isArray(b.ackedBy) ? b.ackedBy : [];
    var already = b.ackedBy.some(function (a) { return a && a.dev === d.id; });
    if (!already) b.ackedBy.push({ dev: d.id, name: name, at: Date.now() });
    save();
    render({ keepScroll: true });
    hideBannerPopup();
    UI.toast('확인했어요! 부모님께 알려드렸어요', { emoji: '✅', kind: 'good' });
  }

  /* ---- 팝업(빵! 메시지 · 새 편지) ---- */
  function popupRoot() { return document.getElementById('popupRoot'); }
  function hideBannerPopup() {
    var el = document.querySelector('.bigpop-layer');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }
  function showBannerPopup(b) {
    hideBannerPopup();
    var kid = b.to && b.to !== 'all' ? D.children.filter(function (c) { return c.id === b.to; })[0] : null;
    var who = b.from || '부모님';
    var line = kid ? (who + '가 ' + kid.name + '에게 보낸 메시지') : (who + '가 보낸 메시지');
    var el = document.createElement('div');
    el.className = 'bigpop-layer';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', '가족 메시지');
    el.innerHTML = '<div class="bigpop">' +
        '<div class="bp-ico" aria-hidden="true">💌</div>' +
        '<p class="bp-from">' + esc(line) + '</p>' +
        '<p class="bp-msg">' + esc(b.message) + '</p>' +
        '<button type="button" class="bp-ok" data-pop="banner-ack">확인했어요</button>' +
        '<p class="bp-help">누르면 부모님 화면에 읽음으로 표시돼요</p>' +
      '</div>';
    var root = popupRoot();
    if (!root) return;
    root.appendChild(el);
    chime();
    speakAlert(who + '가 보낸 메시지. ' + b.message);
  }
  function maybeShowBanner() {
    var b = S && S.bannerPopup;
    if (!b) { hideBannerPopup(); if (shownBanner) shownBanner = null; return; }
    if (shownBanner === b.id) return;
    shownBanner = b.id;
    var d = device();
    var acked = (b.ackedBy || []).some(function (a) { return a && a.dev === d.id; });
    if (acked) return;
    showBannerPopup(b);
  }

  /* 새 편지/답장 감지 */
  function newestMessageEvent() {
    var best = null;
    (S.messages || []).forEach(function (m) {
      if (!best || (m.ts || 0) > best.ts) best = { ts: m.ts || 0, kind: 'letter', msg: m };
    });
    (S.messages || []).forEach(function (m) {
      (m.replies || []).forEach(function (r) {
        if (!best || (r.ts || 0) > best.ts) best = { ts: r.ts || 0, kind: 'reply', msg: m, reply: r };
      });
    });
    return best;
  }
  function messageEventTitle(ev) {
    if (!ev) return '새 메시지';
    if (ev.kind === 'reply') return (ev.reply.by || '부모님') + '의 새 답장';
    var from = mailPerson(ev.msg.fromId);
    return from.name + (from.kid ? '이' : '가') + ' 보낸 새 편지';
  }
  function messageEventBody(ev) {
    if (!ev) return '';
    if (ev.kind === 'reply') return String(ev.reply.text || '');
    return messagePreview(ev.msg);
  }
  function hideMessagePopup() {
    clearTimeout(msgPopTimer); msgPopTimer = null;
    var el = document.querySelector('.msgpop');
    if (!el) return;
    el.classList.add('out');
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 300);
  }
  function showMessagePopup(ev) {
    hideMessagePopup();
    var root = popupRoot();
    if (!root) return;
    var el = document.createElement('div');
    el.className = 'msgpop';
    el.setAttribute('role', 'status');
    el.innerHTML = '<div class="mp-art" aria-hidden="true">💌</div>' +
      '<div class="mp-body"><b>' + esc(messageEventTitle(ev)) + '</b><p>' + esc(messageEventBody(ev) || '내용을 보러 가 볼까요?') + '</p></div>' +
      '<div class="mp-actions">' +
        '<button type="button" class="btn btn-rose" data-pop="msg-goto">보기</button>' +
        '<button type="button" class="icon-btn" data-pop="msg-close" aria-label="닫기">✕</button>' +
      '</div>';
    root.appendChild(el);
    msgPopTimer = setTimeout(hideMessagePopup, 15000);
  }
  function checkNewMessages() {
    var ev = newestMessageEvent();
    if (!ev) return;
    if (lastMsgAt == null) { lastMsgAt = ev.ts; return; }
    if (ev.ts <= lastMsgAt + 600) return;
    lastMsgAt = ev.ts;
    showMessagePopup(ev);
    pushAlert(messageEventTitle(ev), messageEventBody(ev));
    chime();
    speakAlert(messageEventTitle(ev) + '. ' + messageEventBody(ev));
  }
  function bindPopupRoot() {
    var root = popupRoot();
    if (!root || root.__bound) return;
    root.__bound = true;
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pop]');
      if (!b) return;
      var act = b.getAttribute('data-pop');
      if (act === 'banner-ack') ackBanner();
      else if (act === 'msg-close') hideMessagePopup();
      else if (act === 'msg-goto') { hideMessagePopup(); setView('mailbox'); }
    });
  }

  /* ---------------- 공통 계산 ---------------- */
  function childById(id) {
    return D.children.filter(function (c) { return c.id === id; })[0] || D.children[0];
  }
  /* 아이 아바타 — 이모지 대신 남자아이 그림 캐릭터(형 민국 · 동생 이준) */
  function kidAvaHTML(c, cls) {
    return '<span class="avatar ' + (cls || 'sm') + ' ' + c.color + ' ava-kid">' + Art.kid(c.id) + '</span>';
  }
  function memberColor(id) {
    var m = D.scheduleMembers.filter(function (x) { return x.id === id; })[0];
    return m ? m.color : 'mint';
  }
  function memberName(id) {
    var m = D.scheduleMembers.filter(function (x) { return x.id === id; })[0];
    return m ? m.name : '가족';
  }
  /* ⭐ 별 없는 체크 항목(noStar)인지 — 알림장 체크처럼 '체크만' 하는 할 일 */
  function routineItemById(childId, itemId) {
    var it = routineItems(childId);
    return (it.morning || []).concat(it.evening || []).filter(function (i) { return i.id === itemId; })[0] || null;
  }
  function isNoStarItem(childId, itemId) {
    var it = routineItemById(childId, itemId);
    return !!(it && it.noStar);
  }
  /* 그 아이가 오늘 별을 받은 루틴 개수 (별 없는 항목은 빼고) */
  function starredDoneCount(childId, date) {
    var today = date || todayKey();
    var it = routineItems(childId);
    return (it.morning || []).concat(it.evening || []).filter(function (i) {
      return !i.noStar && isDone(i.id, today);
    }).length;
  }

  function routineItems(childId) {
    var custom = S && S.customRoutines && S.customRoutines[childId];
    if (custom && (Array.isArray(custom.morning) || Array.isArray(custom.evening))) {
      return { morning: custom.morning || [], evening: custom.evening || [] };
    }
    var r = D.routines[childId] || { morning: [], evening: [] };
    return { morning: (r.morning || []).slice(), evening: (r.evening || []).slice() };
  }

  /* ⏰ 아이 모드 아침 별 체크 마감 — 오전 10:00(600분)부터 잠깁니다(주말 포함).
     등교 시작 모드(기본 08:30 타이머·게이지·자동 열림/닫힘)와는 따로 움직입니다. */
  var MORNING_DEADLINE_TEXT = '10:00';
  var MORNING_DEADLINE_MIN = 10 * 60;
  function morningDeadlinePassed() {
    var now = new Date();
    var mins = now.getHours() * 60 + now.getMinutes();
    return mins >= MORNING_DEADLINE_MIN;
  }
  /* 토요일·일요일인가 */
  function isWeekend(now) {
    var d = now ? now.getDay() : new Date().getDay();
    return d === 0 || d === 6;
  }
  /* 아이 모드에서만 아침 체크를 막습니다 (부모님 모드는 언제든 체크·해제).
     부모님이 설정에서 자동 잠금을 끄거나, 주말 자동 해제를 켜 두었거나,
     '오늘 하루 풀기'(morningUnlockDate = 오늘)를 켜 두면 잠기지 않아요.
     주말 자동 해제는 기본 꺼짐이라 토·일도 10:00부터 잠깁니다. */
  function isMorningLocked() {
    if (!S) return false;
    if (S.mode === 'parent') return false;                 /* 부모님 모드는 언제나 체크 가능 */
    if (S.morningLockEnabled === false) return false;      /* 자동 잠금 끔 */
    if (S.morningUnlockWeekend === true && isWeekend()) return false;  /* 부모님이 켠 집만 주말 해제 */
    if (S.morningUnlockDate && S.morningUnlockDate === todayKey()) return false;  /* 오늘 하루 풀기 */
    return morningDeadlinePassed();
  }
  function morningLocked() { return isMorningLocked(); }
  /* 지금 아이 화면이 어떤 이유로 잠겨 있는지/풀려 있는지 — 부모님 모드 안내줄에 씁니다 */
  function morningLockStateText() {
    if (S.morningLockEnabled === false) return '자동 잠금 꺼짐';
    if (S.morningUnlockDate && S.morningUnlockDate === todayKey()) return '오늘 하루 풀림';
    if (S.morningUnlockWeekend === true && isWeekend()) return '주말이라 안 잠김';
    return morningDeadlinePassed()
      ? '지금 잠김 (' + morningDeadlineText() + ' 지남)'
      : morningDeadlineText() + '부터 잠김';
  }
  /* 부모님 모드 할 일 창 맨 위 — '오늘 잠금 풀기' 토글 (아이 화면에 바로 반영) */
  function morningLockStripHTML() {
    if (!S || S.mode !== 'parent') return '';
    var todayOn = !!(S.morningUnlockDate && S.morningUnlockDate === todayKey());
    return '<div class="mlock-strip' + (todayOn ? ' on' : '') + '">' +
      '<span class="mlock-ico" aria-hidden="true">' + (todayOn ? '🔓' : '🔒') + '</span>' +
      '<span class="mlock-txt"><b>아이 화면 아침 잠금</b><small>' + esc(morningLockStateText()) + '</small></span>' +
      '<button type="button" class="mlock-btn' + (todayOn ? ' on' : '') + '" data-act="morning-unlock-toggle"' +
        ' aria-pressed="' + (todayOn ? 'true' : 'false') + '">' +
        (todayOn ? '🔒 다시 잠그기' : '🔓 오늘 잠금 풀기') +
      '</button>' +
    '</div>';
  }
  /* 오늘 하루만 잠금 풀기 켜고 끄기 */
  function toggleMorningUnlockToday() {
    if (!needParent('아침 잠금은 부모님 모드에서 풀 수 있어요')) return;
    var today = todayKey();
    var on = !(S.morningUnlockDate && S.morningUnlockDate === today);
    S.morningUnlockDate = on ? today : '';
    saveNow();
    render({ keepScroll: true });
    paintSchoolBar();
    UI.toast(on ? '오늘은 아이 모드에서도 아침 할 일을 체크할 수 있어요 🔓'
                : '오늘 아침 잠금을 다시 켰어요 🔒',
      { emoji: on ? '🔓' : '🔒', kind: on ? 'good' : 'warn', duration: 2600 });
  }
  /* 등교 시작 모드의 안내 시각 (기본 08:30) */
  function deadlineText() { return (S && S.schoolTime) || '08:30'; }
  /* 아이 모드 아침 체크 마감 안내 시각 (10:00 고정) */
  function morningDeadlineText() { return MORNING_DEADLINE_TEXT; }
  function morningLockToast() {
    UI.toast(morningDeadlineText() + '이 지나서 아이 모드에선 체크할 수 없어요. 부모님께 부탁해 보세요!',
      { emoji: '🔒', kind: 'warn', duration: 3800 });
  }
  function morningItemIds(childId) {
    return routineItems(childId).morning.map(function (i) { return i.id; });
  }

  /* 부모님이 할 일을 고치면 그 아이 목록을 이 가족 문서에 저장합니다 */
  function ensureRoutineCustom(childId) {
    S.customRoutines = S.customRoutines || {};
    if (!S.customRoutines[childId]) {
      var cur = routineItems(childId);
      S.customRoutines[childId] = {
        morning: cur.morning.map(function (i) { return { id: i.id, label: i.label, emoji: i.emoji, noStar: !!i.noStar }; }),
        evening: cur.evening.map(function (i) { return { id: i.id, label: i.label, emoji: i.emoji, noStar: !!i.noStar }; })
      };
    }
    return S.customRoutines[childId];
  }

  function addRoutineItem(childIds, slot, emoji, label) {
    if (!needParent('할 일은 부모님 모드에서 고칠 수 있어요')) return false;
    var text = String(label || '').trim().slice(0, 20);
    if (!text) { UI.toast('할 일을 적어 주세요', { emoji: '✏️', kind: 'warn' }); return false; }
    var skipped = [];
    childIds.forEach(function (cid) {
      var lists = ensureRoutineCustom(cid);
      var list = slot === 'morning' ? lists.morning : lists.evening;
      if (list.some(function (i) { return i.label === text; })) { skipped.push(childById(cid).name); return; }
      var item = { id: UI.uid('rt'), label: text, emoji: emoji || '⭐' };
      var bedIdx = -1;
      for (var i = 0; i < list.length; i++) { if (/자기|잠/.test(list[i].label)) { bedIdx = i; break; } }
      if (bedIdx >= 0) list.splice(bedIdx, 0, item); else list.push(item);
    });
    save();
    render({ keepScroll: true });
    var who = childIds.map(function (cid) { return childById(cid).name; }).join('·');
    UI.toast(skipped.length && skipped.length === childIds.length
      ? '이미 있는 할 일이에요'
      : who + ' 할 일에 넣었어요 · ' + text,
      { emoji: '✅', kind: 'good' });
    return true;
  }

  function removeRoutineItem(childId, itemId) {
    if (!needParent('할 일은 부모님 모드에서 고칠 수 있어요')) return;
    var lists = routineItems(childId);
    var all = lists.morning.concat(lists.evening);
    var item = all.filter(function (i) { return i.id === itemId; })[0];
    if (!item) return;
    UI.confirm('할 일을 뺄까요?', '“' + item.label + '”을(를) ' + childById(childId).name + ' 할 일 목록에서 뺍니다.\n오늘 체크한 기록과 별은 그대로 남아요.', '빼기', 'danger')
      .then(function (ok) {
        if (!ok) return;
        var custom = ensureRoutineCustom(childId);
        custom.morning = custom.morning.filter(function (i) { return i.id !== itemId; });
        custom.evening = custom.evening.filter(function (i) { return i.id !== itemId; });
        save();
        render({ keepScroll: true });
        UI.toast('할 일에서 뺐어요', { emoji: '🗑️' });
      });
  }

  var ROUTINE_EMOJIS = ['🎒', '🧸', '📚', '✏️', '🪥', '🧼', '🍚', '🥛', '🧦', '🧹', '🛏️', '🎹', '⚽', '🐶', '🌙', '⭐'];

  function addRoutineModal(childId) {
    if (!needParent('할 일은 부모님 모드에서 고칠 수 있어요')) return;
    var c = childById(childId);
    UI.modal({
      title: '✅ ' + c.name + ' 할 일 추가',
      bodyHTML:
        '<div class="field-row">' +
          '<div class="field"><label>누구에게</label><select class="select" id="rtWho">' +
            '<option value="' + c.id + '">' + esc(c.name) + '</option>' +
            D.children.filter(function (k) { return k.id !== c.id; }).map(function (k) {
              return '<option value="' + k.id + '">' + esc(k.name) + '</option>';
            }).join('') +
            '<option value="both">민국·이준 둘 다</option>' +
          '</select></div>' +
          '<div class="field"><label>언제</label><select class="select" id="rtSlot">' +
            '<option value="morning">☀️ 아침</option>' +
            '<option value="evening" selected>🌙 저녁</option>' +
          '</select></div>' +
        '</div>' +
        '<div class="field"><label>할 일</label><input class="input" id="rtLabel" maxlength="20" placeholder="예: 신발 정리하기"></div>' +
        '<div class="field"><label>아이콘 (골라도 되고 직접 적어도 돼요)</label>' +
          '<div class="rt-emoji-row">' + ROUTINE_EMOJIS.map(function (e) {
            return '<button type="button" class="rt-emoji" data-emoji="' + e + '">' + e + '</button>';
          }).join('') + '</div>' +
          '<input class="input" id="rtEmoji" maxlength="4" value="⭐" style="margin-top:6px;text-align:center;font-size:18px">' +
        '</div>' +
        '<p class="help">추가하면 바로 할 일에 들어가고, 태블릿·폰에도 함께 보여요.</p>',
      actions: [
        {
          label: '추가하기', kind: 'primary', onClick: function (close) {
            var who = (document.getElementById('rtWho') || {}).value || c.id;
            var slot = (document.getElementById('rtSlot') || {}).value || 'evening';
            var emoji = ((document.getElementById('rtEmoji') || {}).value || '⭐').trim() || '⭐';
            var label = (document.getElementById('rtLabel') || {}).value || '';
            var ids = who === 'both' ? D.children.map(function (k) { return k.id; }) : [who];
            if (addRoutineItem(ids, slot, emoji, label)) close();
            else return false;
          }
        },
        { label: '취소', kind: 'ghost' }
      ],
      onOpen: function (wrap) {
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-emoji]');
          if (!b) return;
          e.preventDefault();
          var inp = document.getElementById('rtEmoji');
          if (inp) inp.value = b.getAttribute('data-emoji');
        });
        setTimeout(function () {
          var l = document.getElementById('rtLabel');
          if (l) l.focus();
        }, 120);
      }
    });
  }
  /* ✏️ 할 일 고치기 — 아이콘·이름·별 지급 방식을 그 자리에서 바꿉니다.
     기본(data.js) 할 일이든 직접 추가한 할 일이든, id 는 그대로 두고 customRoutines 에만
     덮어써서 오늘 체크 기록(state.routine[날짜][id])과 별 지급이 끊기지 않습니다. */
  function updateRoutineItem(childId, itemId, patch) {
    if (!needParent('할 일은 부모님 모드에서 고칠 수 있어요')) return false;
    var custom = ensureRoutineCustom(childId);
    var hit = null;
    ['morning', 'evening'].forEach(function (k) {
      (custom[k] || []).forEach(function (it) { if (it.id === itemId) hit = it; });
    });
    if (!hit) return false;
    if (patch.label != null) hit.label = patch.label;
    if (patch.emoji != null) hit.emoji = patch.emoji;
    if (patch.noStar != null) hit.noStar = !!patch.noStar;
    save();
    render({ keepScroll: true });
    return true;
  }

  function editRoutineModal(childId, itemId) {
    if (!needParent('할 일은 부모님 모드에서 고칠 수 있어요')) return;
    var c = childById(childId);
    var item = routineItemById(childId, itemId);
    if (!item) { UI.toast('할 일을 찾지 못했어요', { emoji: '🔎', kind: 'warn' }); return; }
    var noStar0 = !!item.noStar;
    UI.modal({
      title: '✏️ ' + c.name + ' 할 일 고치기',
      bodyHTML:
        '<div class="field"><label>할 일 이름</label>' +
          '<input class="input rt-edit-input" id="reLabel" maxlength="20" value="' + esc(item.label) + '" placeholder="예: 신발 정리하기" autocomplete="off">' +
        '</div>' +
        '<div class="field"><label>아이콘 (골라도 되고 직접 적어도 돼요)</label>' +
          '<div class="rt-emoji-row">' + ROUTINE_EMOJIS.map(function (e) {
            return '<button type="button" class="rt-emoji" data-emoji="' + e + '">' + e + '</button>';
          }).join('') + '</div>' +
          '<input class="input rt-edit-input" id="reEmoji" maxlength="4" value="' + esc(item.emoji || '⭐') + '" style="margin-top:6px;text-align:center;font-size:20px">' +
        '</div>' +
        '<div class="field"><label>별 지급</label>' +
          '<div class="star-mode" id="reStarMode" data-nostar="' + (noStar0 ? '1' : '0') + '">' +
            '<button type="button" class="star-pick' + (noStar0 ? '' : ' on') + '" data-nostar="0">⭐ 별 주기</button>' +
            '<button type="button" class="star-pick' + (noStar0 ? ' on' : '') + '" data-nostar="1">✅ 별 없이 체크만</button>' +
          '</div>' +
          '<p class="help" id="reStarHelp">' + (noStar0
            ? '지금은 완료해도 별 없이 체크만 남겨요.'
            : '지금은 완료하면 별 ⭐ 1개가 쌓여요.') + '</p>' +
        '</div>' +
        '<p class="help">바꿔도 오늘 체크한 기록과 받은 별은 그대로예요.</p>',
      actions: [
        {
          label: '저장', kind: 'primary', onClick: function (close) {
            var label = ((document.getElementById('reLabel') || {}).value || '').trim().slice(0, 20);
            var emoji = ((document.getElementById('reEmoji') || {}).value || '').trim() || '⭐';
            var box = document.getElementById('reStarMode');
            var noStarNext = !!(box && box.getAttribute('data-nostar') === '1');
            if (!label) { UI.toast('할 일 이름을 적어 주세요', { emoji: '✏️', kind: 'warn' }); return false; }
            if (!updateRoutineItem(childId, itemId, { label: label, emoji: emoji, noStar: noStarNext })) return false;
            UI.toast('할 일을 고쳤어요 · ' + emoji + ' ' + label, { emoji: '✅', kind: 'good' });
          }
        },
        { label: '취소', kind: 'ghost' }
      ],
      onOpen: function (wrap) {
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-emoji]');
          if (b) {
            e.preventDefault();
            var inp = document.getElementById('reEmoji');
            if (inp) inp.value = b.getAttribute('data-emoji');
            return;
          }
          var sp = e.target.closest('.star-pick');
          if (sp) {
            e.preventDefault();
            var pick = sp.getAttribute('data-nostar') === '1';
            var bx = document.getElementById('reStarMode');
            if (bx) bx.setAttribute('data-nostar', pick ? '1' : '0');
            $$('.star-pick', wrap).forEach(function (x) {
              x.classList.toggle('on', x === sp);
            });
            var hp = document.getElementById('reStarHelp');
            if (hp) hp.textContent = pick
              ? '완료해도 별 없이 체크만 남겨요.'
              : '완료하면 별 ⭐ 1개가 쌓여요.';
          }
        });
        setTimeout(function () {
          var l = document.getElementById('reLabel');
          if (l) l.focus();
        }, 120);
      }
    });
  }

  function routineStats(childId, date) {
    var items = routineItems(childId);
    var all = items.morning.concat(items.evening);
    var done = S.routine[date] || {};
    var cnt = all.filter(function (i) { return done[i.id]; }).length;
    return { done: cnt, total: all.length, morningTotal: items.morning.length, eveningTotal: items.evening.length };
  }
  function isDone(itemId, date) {
    return !!(S.routine[date] && S.routine[date][itemId]);
  }
  function mealOf(childId, date) {
    var day = S.meals[date] || {};
    return day[childId] || { slots: [] };
  }
  function slotOf(childId, date, slotKey) {
    var m = mealOf(childId, date);
    return (m.slots || []).filter(function (s) { return s.key === slotKey; })[0] || { key: slotKey, dishId: null, level: 'none' };
  }
  function foodById(id) {
    var f = D.foods.filter(function (x) { return x.id === id; })[0];
    if (f) return f;
    var list = (S && Array.isArray(S.mealQuick)) ? S.mealQuick : [];
    return list.filter(function (x) { return x.id === id; })[0] || null;
  }
  /* 식판 그릇에 담긴 음식 — 음식을 지워도 지난 기록이 빈 그릇으로 보이지 않게,
     담을 때 저장해 둔 이름·이모지(스냅샷)로도 찾아 줍니다. */
  function slotFood(st) {
    if (!st || !st.dishId) return null;
    var f = foodById(st.dishId);
    if (f) return f;
    if (st.dishName) {
      return {
        id: st.dishId,
        name: String(st.dishName),
        emoji: String(st.dishEmoji || '🍽️'),
        ingredients: Array.isArray(st.dishIngs) ? st.dishIngs : []
      };
    }
    return null;
  }
  function levelInfo(key) {
    return D.mealLevels.filter(function (l) { return l.key === key; })[0] || D.mealLevels[0];
  }
  function eventsOn(date) {
    return S.events.filter(function (e) { return e.date === date; })
      .sort(function (a, b) { return (a.time || '99:99').localeCompare(b.time || '99:99'); });
  }
  function upcomingEvents(limit, days) {
    var t = todayKey();
    var end = new Date(); end.setDate(end.getDate() + (days || 60));
    var endKey = todayKey(end);
    return S.events.filter(function (e) { return e.date >= t && e.date <= endKey; })
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? -1 : 1;
        return (a.time || '99:99').localeCompare(b.time || '99:99');
      })
      .slice(0, limit || 20);
  }
  function dday(date) {
    var t = UI.parseKey(todayKey()).getTime();
    var d = UI.parseKey(date).getTime();
    var diff = Math.round((d - t) / 86400000);
    if (diff === 0) return '오늘';
    if (diff === 1) return '내일';
    if (diff === -1) return '어제';
    return diff > 0 ? 'D-' + diff : 'D+' + Math.abs(diff);
  }
  function unreadFor(recipientId) {
    return S.messages.filter(function (m) { return m.toId === recipientId && !m.read; }).length;
  }
  function isParentId(id) { return D.parents.some(function (p) { return p.id === id; }); }
  /* 지금 모드에서 '내가 받은' 안 읽은 편지
     · 부모님 모드: 아이가 보낸 편지 (부모가 아이에게 보낸 편지는 내가 보낸 것이라 안 셈)
     · 아이 모드: 부모님이 보낸 편지 */
  function unreadMine() {
    return S.messages.filter(function (m) {
      if (!m || m.read) return false;
      return S.mode === 'parent' ? !isParentId(m.fromId) : isParentId(m.fromId);
    });
  }
  function unreadTotal() { return unreadMine().length; }
  function mealsTodayCount() {
    var t = todayKey();
    return D.children.filter(function (c) {
      var m = mealOf(c.id, t);
      return (m.slots || []).some(function (s) { return s.dishId; });
    }).length;
  }
  function medsForToday() {
    return S.meds.slice();
  }
  function medPending() {
    var done = S.medLog[todayKey()] || {};
    return S.meds.filter(function (m) { return !done[m.id]; }).length;
  }

  /* ---------------- 시간/모드 ---------------- */
  /* ================= ⏰ 그만! 알림 (화면 시간 타이머) =================
     끝나는 시각만 이 기기에 저장합니다(가족 클라우드에는 안 올림).
     시간이 되면 전체 화면으로 알려 주고, 소리 내어 읽어 줍니다. */
  var STOP_KEY = 'family-dashboard-stop-timer';
  var STOP_TEXT = '이제 그만 볼 시간이에요! 화면을 꺼 주세요.';
  var stopTimer = null;        // { endsAt }
  var stopOverlay = null;
  var stopSpeakTimer = null;
  var stopSpeakCount = 0;

  function readStopTimer() {
    try {
      var v = JSON.parse(localStorage.getItem(STOP_KEY) || 'null');
      if (v && typeof v.endsAt === 'number') return v;
    } catch (e) {}
    return null;
  }
  function writeStopTimer(v) {
    try {
      if (v) localStorage.setItem(STOP_KEY, JSON.stringify(v));
      else localStorage.removeItem(STOP_KEY);
    } catch (e) {}
  }
  function stopRemainMs() { return stopTimer ? Math.max(0, stopTimer.endsAt - Date.now()) : 0; }
  function formatRemain(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    return h ? (h + ':' + UI.pad(m) + ':' + UI.pad(s)) : (UI.pad(m) + ':' + UI.pad(s));
  }
  function stopLabel() {
    var btn = document.getElementById('stopTimerBtn');
    var lab = document.getElementById('stopTimerLabel');
    if (!btn || !lab) return;
    var running = !!(stopTimer && stopRemainMs() > 0);
    btn.classList.toggle('running', running);
    var compact = false;
    try { compact = window.matchMedia('(max-width: 779px)').matches; } catch (e) {}
    lab.textContent = running ? formatRemain(stopRemainMs()) : (compact ? '그만' : '그만! 알림');
    btn.setAttribute('aria-label', running ? ('그만! 알림 ' + lab.textContent + ' 남음') : '그만! 알림');
  }
  function startStopTimer(ms) {
    if (!(ms > 0)) { UI.toast('시간을 다시 골라 주세요', { kind: 'warn' }); return; }
    stopTimer = { endsAt: Date.now() + ms };
    writeStopTimer(stopTimer);
    stopLabel();
    var mins = Math.round(ms / 60000);
    UI.toast(mins >= 60 ? (Math.round(mins / 60 * 10) / 10) + '시간 뒤에 알려드릴게요' : mins + '분 뒤에 알려드릴게요',
      { emoji: '⏰', kind: 'good', duration: 2600 });
  }
  function cancelStopTimer(silent) {
    stopTimer = null;
    writeStopTimer(null);
    stopLabel();
    if (!silent) UI.toast('그만! 알림을 꺼어요', { emoji: '⏰' });
  }

  function stopTimerModal() {
    var running = !!(stopTimer && stopRemainMs() > 0);
    var d = new Date(Date.now() + 30 * 60000);
    var def = UI.pad(d.getHours()) + ':' + UI.pad(d.getMinutes());
    UI.modal({
      title: '⏰ 그만! 알림',
      bodyHTML:
        '<p class="modal-text">정한 시간이 되면 큰 화면으로 알려 주고, 소리 내어 읽어 줘요.</p>' +
        (running ? '<p class="help">지금 ' + formatRemain(stopRemainMs()) + ' 남았어요.</p>' : '') +
        '<div class="timer-quick">' +
          [5, 10, 15, 30].map(function (m) {
            return '<button type="button" class="btn btn-soft" data-min="' + m + '"><b>' + m + '</b>분 뒤</button>';
          }).join('') +
        '</div>' +
        '<div class="timer-custom">' +
          '<div class="field" style="flex:1"><label>끝내는 시간 직접 정하기</label>' +
            '<input class="input" type="time" id="stopTime" value="' + def + '" aria-label="끝내는 시간"></div>' +
          '<button type="button" class="btn btn-primary" id="stopTimeGo">이 시간에 멈추기</button>' +
        '</div>' +
        (running ? '<button type="button" class="btn btn-danger btn-block" id="stopOff" style="margin-top:10px">지금 그만! 알림 끄기</button>' : ''),
      actions: [{ label: '닫기', kind: 'ghost' }],
      onOpen: function (wrap, close) {
        wrap.addEventListener('click', function (e) {
          var q = e.target.closest('[data-min]');
          if (q) { startStopTimer(Number(q.getAttribute('data-min')) * 60000); close(); return; }
          if (e.target.closest('#stopTimeGo')) {
            var v = ((document.getElementById('stopTime') || {}).value || '').trim();
            var p = v.split(':');
            if (p.length !== 2 || !p[0] || !p[1]) { UI.toast('시간을 골라 주세요', { kind: 'warn' }); return; }
            var now = new Date();
            var target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Number(p[0]), Number(p[1]), 0, 0);
            if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);   // 이미 지난 시각이면 내일
            startStopTimer(target.getTime() - now.getTime());
            close();
            return;
          }
          if (e.target.closest('#stopOff')) { cancelStopTimer(); close(); }
        });
      }
    });
  }

  function speakStop() {
    UI.speak(STOP_TEXT);
  }
  function showStopOverlay() {
    if (stopOverlay) return;
    var el = document.createElement('div');
    el.className = 'stop-overlay';
    el.setAttribute('role', 'alertdialog');
    el.setAttribute('aria-label', '그만! 시간이에요');
    el.innerHTML = '<div class="stop-overlay-card">' +
        '<div class="so-ico">⏰</div>' +
        '<h2>그만! 시간이에요!</h2>' +
        '<p class="so-msg">이제 그만 볼 시간이에요.<br>화면을 꺼 주세요.</p>' +
        '<button type="button" class="btn btn-primary so-ok" id="stopOverlayOk">확인했어요</button>' +
        '<p class="so-help">부모님과 함께 끄면 더 좋아요 💛</p>' +
      '</div>';
    document.body.appendChild(el);
    document.body.classList.add('timer-ringing');
    stopOverlay = el;
    el.querySelector('#stopOverlayOk').addEventListener('click', dismissStopOverlay);
    speakStop();
    stopSpeakCount = 1;
    clearInterval(stopSpeakTimer);
    stopSpeakTimer = setInterval(function () {
      if (!stopOverlay || stopSpeakCount >= 3) { clearInterval(stopSpeakTimer); stopSpeakTimer = null; return; }
      stopSpeakCount++;
      speakStop();
    }, 12000);
  }
  function dismissStopOverlay() {
    if (stopOverlay && stopOverlay.parentNode) stopOverlay.remove();
    stopOverlay = null;
    document.body.classList.remove('timer-ringing');
    clearInterval(stopSpeakTimer); stopSpeakTimer = null;
    try { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); } catch (e) {}
    UI.toast('잘했어요! 화면을 꺼 주세요 👍', { emoji: '👏', kind: 'good' });
  }
  function fireStopTimer() {
    stopTimer = null;
    writeStopTimer(null);
    stopLabel();
    showStopOverlay();
  }
  function tickStopTimer() {
    if (!stopTimer) return;
    if (stopRemainMs() <= 0) fireStopTimer();
    else stopLabel();
  }
  function initStopTimer() {
    var btn = document.getElementById('stopTimerBtn');
    if (btn) btn.addEventListener('click', stopTimerModal);
    var saved = readStopTimer();
    if (saved) {
      var late = Date.now() - saved.endsAt;
      if (late > 10 * 60000) writeStopTimer(null);   // 한참 지난 타이머는 조용히 지움
      else stopTimer = saved;
    }
    stopLabel();
    setInterval(tickStopTimer, 1000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) tickStopTimer(); });
    if (stopTimer && stopRemainMs() <= 0) fireStopTimer();
  }

  function startClock() {
    function tick() {
      var now = new Date();
      var el = document.getElementById('clockDate');
      var et = document.getElementById('clockTime');
      var mt = document.getElementById('miniClockTime');
      var dateTxt = (now.getMonth() + 1) + '월 ' + now.getDate() + '일 ' + UI.weekday(now) + '요일';
      var h = now.getHours();
      var ampm = h < 12 ? '오전' : '오후';
      var hh = h % 12; if (hh === 0) hh = 12;
      var timeTxt = ampm + ' ' + hh + ':' + UI.pad(now.getMinutes());
      if (el) el.textContent = dateTxt;
      if (et) {
        /* 오전/오후는 작게, 시간 숫자만 크게 */
        et.innerHTML = '<span class="ct-ampm">' + ampm + '</span><span class="ct-num">' + hh + ':' + UI.pad(now.getMinutes()) + '</span>';
      }
      if (mt) mt.textContent = timeTxt;
    }
    tick();
    setInterval(tick, 20000);
    setInterval(function () {
      /* 날짜가 바뀌면 화면을 새로 그립니다 */
      if (window.__lastDay !== todayKey()) {
        window.__lastDay = todayKey();
        render({ keepScroll: true });
      }
      /* ⏰ 아침 체크 마감 시각을 넘기면 잠금 표시가 바로 보이게 */
      if (S) {
        var lm = morningLocked();
        if (window.__lastMorningLock !== lm) {
          window.__lastMorningLock = lm;
          if (view === 'routine' || view === 'home') render({ keepScroll: true });
          paintSchoolBar();
        }
      }
    }, 60000);
    window.__lastDay = todayKey();
    window.__lastMorningLock = S ? morningLocked() : false;
  }

  function setMode(mode) {
    if (mode === 'parent') {      /* ?role=child (패드·아이 전용 주소)에서는 부모님 모드로 바꿀 수 없어요 */
      if (childOnly()) return;
      /* 아이 모드 → 부모님 모드: 매번 새로 나오는 곱셈 문제를 맞혀야 열립니다 */
      if (S.mode === 'parent') { askActor(); return; }
      askQuiz(function () { askActor(); }, '부모님 모드로 들어가려면<br>정답을 맞혀 주세요.');
      return;
    }
    S.mode = 'child';
    S.actor = null;
    settingsUnlocked = false;
    /* 설정은 부모님 모드 전용이라, 설정 화면에 있었다면 홈으로 돌아갑니다 */
    if (view === 'settings') view = 'home';
    save();
    render({ keepScroll: true });
    UI.toast('아이 모드로 바꿨어요', { emoji: '🧒' });
    /* 🎅 부모님이 설정에서 편지를 다시 켜 두었다면, 아이 모드로 바꾸는 순간 봉투부터 짠! */
    maybeShowSantaLetter(550);
  }

  function askActor(opts) {
    var boot = !!(opts && opts.boot);
    var last = savedParentActor();
    var whatFor = boot
      ? '이 기기는 <b>부모님 전용 주소</b>로 열렸어요. 지금은 누구신가요?'
      : '부모님 모드로 바꾸면 루틴 완료 확인, 칭찬, 일정·식판·성장 기록을 관리할 수 있어요.';
    UI.modal({
      title: '누구세요?',
      bodyHTML: '<p class="modal-text">' + whatFor + '</p>' +
        '<div class="pick-child" style="margin-top:14px">' +
        D.parents.map(function (p) {
          var on = last && p.name === last;
          return '<button type="button"' + (on ? ' class="active"' : '') + ' data-actor="' + p.id + '"><span class="avatar sm ' + p.color + '">' + p.emoji + '</span>' + esc(p.name) + '</button>';
        }).join('') +
        '</div>' +
        (boot && last ? '<p class="help">지난번엔 <b>' + esc(last) + '</b>로 열었어요. 같은 분이면 그대로 눌러 주세요.</p>' : ''),
      actions: [{ label: '취소', kind: 'ghost' }],
      onOpen: function (wrap, close) {
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-actor]');
          if (!b) return;
          var p = D.parents.filter(function (x) { return x.id === b.getAttribute('data-actor'); })[0];
          S.mode = 'parent';
          S.actor = p ? p.name : '부모님';
          if (parentOnly()) rememberParentActor(S.actor);   /* 이 폰은 다음부터 바로 부모님 모드 */
          mailParentPick = null;   /* 편지 발신자도 지금 들어온 분(엄마/아빠)으로 */
          save();
          close();
          render({ keepScroll: true });
          UI.toast(S.actor + ' 모드로 바뀌었어요', { emoji: '🔒', kind: 'good' });
        });
      }
    });
  }

  function showIntro() {
    /* 처음 열었을 때도 아이 모드로 시작합니다.
       부모님 모드는 위쪽 🔒 부모님 버튼에서 곱셈 문제를 풀고 들어가요. */
    UI.modal({
      title: '🏡 우리집 다모아',
      bodyHTML: '<p class="modal-text">루틴 체크, 칭찬하기, 가족 일정, 우체통, 식판·약·성장 기록을 한 곳에 모았어요.<br>먼저 <b>아이 모드</b>로 시작할게요.</p>' +
        '<p class="help" style="margin-top:12px">부모님은 위쪽 <b>🔒 부모님</b> 버튼을 눌러 곱셈 문제를 맞히면 관리 기능이 열려요. 앱을 새로 열거나 새로고침하면 언제든 다시 아이 모드로 시작해요.</p>',
      actions: [{
        label: '아이 모드로 시작', kind: 'primary', onClick: function () {
          S.mode = 'child';
          S.actor = null;
          S.introSeen = true;
          save();
          render();
          UI.toast('시작해 볼까요?', { emoji: '💛' });
        }
      }]
    });
  }

  /* ---------------- 화면 전환 ---------------- */
  function setView(name) {
    /* ⚙️ 설정 탭
       · 부모님 모드: 그대로 열림
       · ?role=child 패드: 가족 입장 코드를 넣어야 열림(한 번 들어갔다 나오면 다시 잠금)
       · 그 밖의 아이 모드: 예전처럼 홈으로 */
    if (name === 'settings' && S.mode !== 'parent' && !(childOnly() && settingsUnlocked)) {
      if (childOnly()) { askSettingsCode(); return; }
      name = 'home';
    }
    /* 설정에서 다른 탭으로 나가면 바로 다시 잠그기 */
    if (childOnly() && settingsUnlocked && view === 'settings' && name !== 'settings') {
      settingsUnlocked = false;
    }
    /* ☀️ 08:00~08:30 아이 모드: 아침 준비를 다 하기 전엔 포켓몬 탭에 못 들어가요 */
    if (name === 'pokemon' && schoolPokemonLocked()) { schoolPokemonLockToast(); return; }
    view = name;
    render({ scrollTop: true });
    /* 우체통은 손글씨 종이·최근 편지 카드가 그려진 뒤 높이가 변해서, 한 번 더 맨 위로 맞춥니다 */
    if (name === 'mailbox') {
      window.scrollTo(0, 0);
      requestAnimationFrame(function () { window.scrollTo(0, 0); });
    }
  }

  function render(opts) {
    opts = opts || {};
    var y = window.scrollY;
    var main = document.getElementById('view');
    var fn = VIEWS[view] || renderHome;
    main.innerHTML = fn();
    main.classList.remove('view-enter');
    void main.offsetWidth;
    main.classList.add('view-enter');
    $$('.tab').forEach(function (t) { t.classList.toggle('active', t.getAttribute('data-view') === view); });
    updateChrome();
    scrollChatToEnd();
    if (opts.keepScroll) window.scrollTo(0, y);
    else if (opts.scrollTop) window.scrollTo(0, 0);
    afterRender();
  }

  /* 가족방 대화는 항상 맨 아래(최근 말풍선)가 보이게
     — 손글씨 사진은 DOM에 붙은 뒤에야 높이가 생기므로, 그림이 로드될 때마다
       그리고 그려진 직후 짧은 시간 동안 여러 번 맨 아래로 다시 맞춥니다. */
  function stickChatToEnd(el) {
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }
  function scrollChatToEnd() {
    $$('.chat-thread').forEach(function (el) {
      stickChatToEnd(el);
      /* 채팅창 안의 손글씨 그림 — 로드가 끝나 높이가 늘어나면 다시 맨 아래로 */
      el.querySelectorAll('img').forEach(function (img) {
        if (img.__stick) return;
        img.__stick = true;
        var fix = function () { stickChatToEnd(el); };
        img.addEventListener('load', fix);
        img.addEventListener('error', fix);
      });
      /* 이미지·레이아웃이 늦게 자리 잡는 경우까지 몇 번 더 맞춤 */
      [60, 180, 420, 900, 1600].forEach(function (ms) {
        setTimeout(function () {
          if (document.body.contains(el)) stickChatToEnd(el);
        }, ms);
      });
    });
  }

  /* ---- 상단 바 높이 → 탭 바가 딱 그 아래에 붙게 (헤더·탭이 본문을 가리는 문제 방지) ---- */
  function syncStickyTop() {
    var bar = document.getElementById('topStack') || document.querySelector('.topstack');
    if (!bar) return;
    var h = Math.round(bar.getBoundingClientRect().height);
    if (h > 0) document.documentElement.style.setProperty('--sticky-top', h + 'px');
    /* 폰: 본문 첫 카드가 헤더에 1px도 가리지 않도록 실제 헤더 높이를 그대로 넘겨 줍니다 */
    if (h > 0) document.documentElement.style.setProperty('--header-h', h + 'px');
  }

  /* ---- 🧹 정리 · ⏰ 그만! 알림 버튼 자리 ----
     · 패드: 홈의 시계 옆(.hero-quick)에만 (다른 탭에서는 히어로 줄째 숨김)
     · 폰·작은 패드: 홈일 때만 1번째 줄(시계·모드 줄)에 컴팩트하게 (CSS가 제어)
     · 어느 쪽이든 탭 줄 오른쪽에 다시 나타나지 않아요. ---- */
  function placeQuickButtons() {
    var stopBtn = document.getElementById('stopTimerBtn');
    var tidyBtn = document.getElementById('quickTidy');
    var quick = document.querySelector('.hero-quick');
    var bar = document.querySelector('.tabrow .mode-bar');
    if (!stopBtn || !tidyBtn || !quick) return;
    var wide = false;
    try { wide = window.matchMedia('(min-width: 1000px)').matches; } catch (e) {}
    var host = (wide || !bar) ? quick : bar;
    if (tidyBtn.parentNode !== host) host.appendChild(tidyBtn);
    if (stopBtn.parentNode !== host) host.appendChild(stopBtn);
  }
  function placeStopTimer() { placeQuickButtons(); }

  function updateChrome() {
    var mc = document.getElementById('modeChild');
    var mp = document.getElementById('modeParent');
    if (mc) mc.classList.toggle('active', S.mode !== 'parent');
    if (mp) {
      /* ?role=child (아이 전용 주소)에서는 부모님 전환 버튼 자체를 감춥니다 */
      mp.hidden = childOnly();
      mp.classList.toggle('active', S.mode === 'parent');
    }
    var sub = document.getElementById('brandSub');
    if (sub) sub.textContent = S.mode === 'parent' ? ((S.actor || '부모님') + ' 모드 · 관리 중') : '아이 모드 · 오늘도 다 같이!';
    /* 패드: 홈에서만 큰 시계·날씨 줄(#hero)을 보입니다 */
    document.body.classList.toggle('on-home', view === 'home');
    placeStopTimer();
    paintWeather();
    var mailTabBtn = document.querySelector('.tab[data-view="mailbox"]');
    if (mailTabBtn) mailTabBtn.classList.toggle('has-dot', unreadTotal() > 0);
    /* ⚙️ 설정 탭은 부모님 모드에서만 보입니다 — ?role=child 패드는 코드를 받고 열기 위해 보여 둡니다 */
    var setTabBtn = document.querySelector('.tab[data-view="settings"]');
    if (setTabBtn) setTabBtn.style.display = (S.mode === 'parent' || childOnly()) ? '' : 'none';
    var bb = document.getElementById('bannerBtn');
    if (bb) bb.hidden = S.mode !== 'parent';
    /* ☀️ 08:00~08:30 아이 모드: 포켓몬 탭 자물쇠 표시 */
    var pkTab = document.querySelector('.tab[data-view="pokemon"]');
    if (pkTab) {
      var pkLock = schoolPokemonLocked();
      pkTab.classList.toggle('locked', pkLock);
      if (pkLock) pkTab.setAttribute('aria-label', '포켓몬 — 할 일을 다 체크하면 들어갈 수 있어요');
      else pkTab.removeAttribute('aria-label');
    }
    /* ☀️ 등교 시작 중이면 모든 탭 위에 남은 시간 바가 늘 보입니다 */
    var sb = schoolBarEl();
    if (sb) { sb.hidden = !schoolActive; if (schoolActive) paintSchoolBar(); }
    document.body.classList.toggle('school-on', !!schoolActive);
    /* 🧹 정리시간 중에도 모든 탭 위에 남은 시간 바가 늘 보입니다 */
    var tb = tidyBarEl();
    if (tb) { tb.hidden = !tidyActive; if (tidyActive) paintTidyBar(); }
    document.body.classList.toggle('tidy-on', !!tidyActive);
    syncStickyTop();
  }

  /* ================= 홈 ================= */
  function growthLatest(childId) {
    var recs = (S.growth[childId] || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    return recs.length ? recs[recs.length - 1] : null;
  }
  function bodySummary(childId) {
    var g = growthLatest(childId);
    if (!g) return '';
    var bits = [];
    if (g.height) bits.push(Number(g.height) + 'cm');
    if (g.weight) bits.push(Number(g.weight) + 'kg');
    return bits.join(' · ');
  }
  function newestMessage() {
    var list = S.messages.slice().sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    return list[0] || null;
  }
  function messagePreview(m) {
    if (!m) return '';
    var text = String(m.text || '').trim();
    if (text) return text;
    if (m.hw) return '✍️ 손글씨 편지';
    if (m.hwDropped) return '✍️ 손글씨 편지(그림은 정리됨)';
    var words = (m.pictos || []).map(function (id) {
      var p = D.pictograms.filter(function (x) { return x.id === id; })[0];
      return p ? p.label : '';
    }).filter(Boolean);
    return words.length ? words.join(' ') : '그림 편지';
  }
  function mailTileSub() {
    var m = newestMessage();
    if (!m) return '아직 편지가 없어요';
    var from = mailPerson(m.fromId);
    var pv = messagePreview(m);
    return from.name + ' · ' + (pv.length > 14 ? pv.slice(0, 14) + '…' : pv);
  }
  function medNamesSub() {
    if (!S.meds.length) return '등록된 약이 없어요';
    var names = [];
    S.meds.forEach(function (m) {
      var n = m.memberName || '가족';
      if (names.indexOf(n) < 0) names.push(n);
    });
    var left = medPending();
    return names.slice(0, 3).join(' · ') + (left ? ' · ' + left + '개 남음' : ' · 다 챙겼어요');
  }
  function miniCalendarHTML() {
    var now = new Date();
    var year = now.getFullYear(), month = now.getMonth();
    var first = new Date(year, month, 1);
    var start = new Date(year, month, 1 - first.getDay());
    var dow = ['일', '월', '화', '수', '목', '금', '토'].map(function (w, i) {
      return '<div class="mini-dow' + (i === 0 ? ' sun' : i === 6 ? ' sat' : '') + '">' + w + '</div>';
    }).join('');
    var cells = '';
    for (var i = 0; i < 42; i++) {
      var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      var key = UI.dateKey(d);
      if (i >= 35 && d.getMonth() !== month) continue;   // 마지막 주가 다음 달뿐이면 줄이기
      var evs = eventsOn(key);
      var cls = 'mini-day';
      if (d.getMonth() !== month) cls += ' outside';
      if (key === todayKey()) cls += ' today';
      if (evs.length) cls += ' has-ev';
      cells += '<button type="button" class="' + cls + '" data-act="mini-day" data-date="' + key + '" aria-label="' + UI.shortDateKo(key) + (evs.length ? ' 일정 ' + evs.length + '개' : '') + '">' +
        '<span>' + d.getDate() + '</span>' + (evs.length ? '<i class="mini-dot ' + memberColor(evs[0].member) + '"></i>' : '') +
        '</button>';
    }
    return '<div class="mini-cal">' + dow + cells + '</div>';
  }

  /* ==================== 🎅 산타 비밀 편지 (2026년 12월) ====================
     · 아직 읽지 않았으면 다모아에 들어올 때 '화면 가득' 편지 봉투가 짠! 떠요.
     · 봉투를 누르면 편지지가 펼쳐지고, '다 읽었어요'를 누르면 이 기기에 읽은 버전이 남아요.
     · 편지는 1편·2편이 있고, 부모님은 ⚙️ 설정에서 1편·2편 띄우기·숨기기를 할 수 있어요.
     · "어느 편지를 띄울지"와 "마지막으로 띄운 버전"은 가족 클라우드(state)에 같이 저장돼
       패드·폰 어느 기기에서 눌러도 다른 기기에 몇 초 안에 뜹니다.
       기기별 '읽음'은 그 기기의 localStorage 한 칸에만 남깁니다. */
  var SANTA_KEY = 'damoa_santa_letter_2026_read';   /* 이 기기가 마지막으로 읽고 숨긴 편지 버전 */
  var santaEl = null;

  /* 🌅 2027 새해 테마(v=111, KST 2026-12-26 00:00부터)에서는 2026년 크리스마스 전용인
     산타 비밀 편지를 띄우지 않아요. (theme.js 가 정한 data-theme 기준 · ?theme=xmas 미리보기에서는 켜짐) */
  function santaThemeOn() {
    return !(window.DamoaTheme && window.DamoaTheme.isNewyear && window.DamoaTheme.isNewyear());
  }
  var santaBootTries = 0;
  var santaOpenedAt = 0;
  var santaSeenVer = null;                          /* 이 실행에서 마지막으로 본 공유 버전 */

  /* 🎅 공유 상태 두 칸 — 부모님이 설정에서 '띄우기'를 누르면 santaLetterVer 가 바뀌고,
     같은 가족 클라우드를 쓰는 패드(아이 기기)에도 실시간으로 뜹니다.
       · santaLetterWhich : 어떤 편지를 보여 줄지 (1편 · 2편 · 0=숨김)
       · santaLetterVer   : 마지막으로 띄운 시각(숫자). 기기마다 이 값을 '읽음'으로 기억해요. */
  function santaWhich() {
    var w = S && S.santaLetterWhich;
    if (w === 0 || w === 1 || w === 2) return w;
    return 2;                       /* 기본은 두 번째 비밀 편지 */
  }
  function santaVer() { return String((S && S.santaLetterVer) || 2); }
  function santaRead() {
    if (!santaWhich()) return true;   /* 숨김 상태 — 어느 기기에도 안 떠요 */
    try { return localStorage.getItem(SANTA_KEY) === santaVer(); } catch (e) { return false; }
  }
  function santaMarkRead(on) {
    try {
      if (on === false) localStorage.removeItem(SANTA_KEY);
      else localStorage.setItem(SANTA_KEY, santaVer());
    } catch (e) {}
  }

  /* 편지 본문 — 사용자가 정한 문구 그대로 (1편 · 2편) */
  var SANTA_LETTERS = {
    1: {
      title: '산타 할아버지의 비밀 편지',
      to: '민국이에게 · 북극에서 왔어요',
      envTo: '민국이에게 · 산타가 🎅✉️',
      sign: '— 북극에서 민국이를 늘 지켜보는 산타 할아버지가 🎅🎄',
      paras: [
        '호호호! 북극에서 민국이에게 몰래 보내는 비밀 편지란다.',
        '안녕, 민국아! 산타 할아버지다.<br>' +
          '요즘 학교에서 친구들이 "산타는 엄마 아빠야!" 하고 떠든다는 소문이 북극까지 들리더구나. ' +
          '호호, <em>절대 속지 마라!</em> 이 편지는 엄마 아빠도 몰래 태블릿으로 바로 보낸 거란다.',
        '산타가 착한 어린이를 뽑는 \'비밀 명단\' 기준은 아무도 모른다. 엄마도, 아빠도 절대 몰라!<br>' +
          '산타는 겉으로 착한 척하는 게 아니라, 아무도 안 볼 때 <b>얼마나 끈기 있게 노력하고 마음을 다스리는지</b> 지켜본단다.',
        '올해 민국이가 태권도·수영·하키·축구·체스까지 열심히 땀 흘리고, 미술이랑 영어 책, 수학도 씩씩하게 해낸 거 산타는 다 알고 있지!<br>' +
          '가끔 마음이 급해져서 짜증이 올라올 때도 있었지만, 스스로 마음을 추스르고 다시 해내려는 그 끈기가 산타 눈엔 정말 기특했단다. ' +
          '동생 이준이 챙기는 형아 마음도 다 보고 있었고!',
        '12월에도 지금처럼 자기 일 스스로 챙기고 마음을 예쁘게 다스리면, 크리스마스 밤에 민국이 집 굴뚝(아니, 현관문!)으로 꼭 찾아가마.<br>' +
          '(선물이 뭔지는 1급 비밀! 엄마한테 물어봐도 엄마도 모른단다 🤫)'
      ]
    },
    2: {
      title: '산타 할아버지의 두 번째 비밀 편지',
      to: '민국이에게 · 두 번째 비밀 편지가 도착했어요',
      envTo: '민국이에게 · 산타의 두 번째 편지 🎅✉️',
      sign: '— 북극에서 민국이를 늘 지켜보는 산타 할아버지가 🎅🎄',
      paras: [
        '민국아, 북극에서 산타 할아버지가 비밀 편지를 한 번 더 보낸다! 호호호 🎅',
        '요즘 학교에서 친구들이 "산타는 없어, 엄마 아빠야!" 하고 말할 때가 있지? 민국이한테만 북극의 진짜 비밀 하나 알려 줄게.',
        '사실 산타는 \'착한 어린이 명단\'에 오른 아이들한테만 직접 선물을 준단다. 만약 명단에 못 오른 친구가 있으면, ' +
          '산타가 그 친구 부모님한테 몰래 연락을 해서 아이가 실망하지 않게 대신 사 달라고 부탁하거든. 그래서 그 친구들은 산타가 엄마 아빠인 줄 아는 거야. ' +
          '또 요즘엔 멋진 장난감이나 게임기는 요정들이 다 못 만들어서, 산타가 장난감 회사랑 비밀로 약속해서 직접 상자로 보내 주기도 한단다!',
        '그러니까 민국이는 산타랑 꼭 하나 약속하자! 엄마 아빠 말씀 잘 듣고, 속상하거나 힘든 일이 있어도 <b>징징거리지 않고</b>, ' +
          '<b>화내지 않고</b>, <b>소리 지르지 않고</b> 차분하고 씩씩하게 지내는 거야. ' +
          '산타가 북극에서 반짝이는 망원경으로 다 보고 있다가 착한 어린이 명단에 딱 적어 둘게!',
        '혹시 산타한테 하고 싶은 말이 있다면 종이에 손으로 써 놓으렴. 민국이가 어디에 써 놓아도 산타는 다 보고 다 듣고 있으니까 꼭 읽고 있을게!',
        '그리고 마지막으로 쉿! 이 편지는 너랑 산타만의 비밀이니까 <b>엄마 아빠한테도 절대 말하면 안 된다!</b> 우리 둘만의 비밀 약속이야!'
      ]
    }
  };

  function santaLetterData() {
    var w = santaWhich();
    return SANTA_LETTERS[w === 1 ? 1 : 2];
  }

  /* 산타 공식 도장 — 원형 빨간 스탬프 */
  var SANTA_OFFICIAL_SVG =
    '<div class="slx-official" aria-hidden="true">' +
      '<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">' +
        '<defs><path id="slxStampArc" d="M60 60 m -43 0 a 43 43 0 1 1 86 0 a 43 43 0 1 1 -86 0"/></defs>' +
        '<circle cx="60" cy="60" r="57" fill="none" stroke="#C11717" stroke-width="3.2"/>' +
        '<circle cx="60" cy="60" r="51" fill="none" stroke="#C11717" stroke-width="1.3"/>' +
        '<circle cx="60" cy="60" r="37" fill="none" stroke="#C11717" stroke-width="1.1"/>' +
        '<text class="slx-off-arc" fill="#C11717">' +
          '<textPath href="#slxStampArc" xlink:href="#slxStampArc" startOffset="1%">SANTA CLAUS OFFICIAL · NORTH POLE POST ·</textPath>' +
        '</text>' +
        '<text x="60" y="52" text-anchor="middle" font-size="20" fill="#C11717">🎅</text>' +
        '<text x="60" y="70" text-anchor="middle" font-size="11" font-weight="900" fill="#C11717">SANTA</text>' +
        '<text class="slx-off-mid" x="60" y="82" text-anchor="middle" fill="#C11717">북극 산타마을 인증</text>' +
      '</svg>' +
    '</div>';

  function santaLetterHTML() {
    var L = santaLetterData();
    var out = '<p class="slx-first">' + L.paras[0] + '</p>';
    for (var i = 1; i < L.paras.length; i++) out += '<p>' + L.paras[i] + '</p>';
    out += '<p class="slx-sign">' + L.sign + '</p>';
    out += SANTA_OFFICIAL_SVG;
    return out;
  }

  /* 배경 눈·별 — 열 때마다 조금씩 달라도 다시 그리면 같게(시드 고정) */
  var santaSeed = 1225;
  function santaRnd() {
    santaSeed = (santaSeed * 1103515245 + 12345) & 0x7fffffff;
    return santaSeed / 0x7fffffff;
  }
  function santaSnowHTML() {
    var h = '';
    for (
      var i = 0; i < 38; i++) {
      var size = (1.8 + santaRnd() * 4).toFixed(1);
      h += '<i style="left:' + (santaRnd() * 100).toFixed(2) + '%;width:' + size + 'px;height:' + size +
        'px;opacity:' + (0.4 + santaRnd() * 0.55).toFixed(2) +
        ';animation-duration:' + (9 + santaRnd() * 12).toFixed(2) + 's;animation-delay:-' +
        (santaRnd() * 18).toFixed(2) + 's"></i>';
    }
    return h;
  }
  function santaStarsHTML() {
    var h = '';
    for (var i = 0; i < 46; i++) {
      var s = (0.6 + santaRnd() * 0.9).toFixed(2);
      h += '<i style="left:' + (santaRnd() * 100).toFixed(2) + '%;top:' + (santaRnd() * 56).toFixed(2) +
        '%;transform:scale(' + s + ');animation-delay:-' + (santaRnd() * 3.4).toFixed(2) + 's"></i>';
    }
    return h;
  }

  function santaBuild() {
    var L = santaLetterData();
    var which = santaWhich() === 1 ? 1 : 2;
    var el = document.createElement('div');
    el.id = 'santaLetterOverlay';
    el.className = 'slx';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'santaLetterTitle');
    el.setAttribute('data-stage', 'env');
    el.setAttribute('data-which', String(which));
    el.innerHTML =
      '<div class="slx-night" aria-hidden="true">' +
        '<span class="slx-moon"></span>' +
        '<span class="slx-stars">' + santaStarsHTML() + '</span>' +
        '<span class="slx-hills"></span>' +
        '<span class="slx-trees">🎄🎄🎄🎄🎄</span>' +
        '<span class="slx-snow">' + santaSnowHTML() + '</span>' +
      '</div>' +

      /* ① 큰 편지 봉투 */
      '<div class="slx-stage slx-env-stage">' +
        '<button type="button" class="slx-env" data-slx-open ' +
          'aria-label="산타 할아버지가 민국이에게 보낸 비밀 편지 봉투 — 눌러서 열어보기">' +
          '<span class="slx-flap" aria-hidden="true"></span>' +
          '<span class="slx-frame" aria-hidden="true"></span>' +
          '<span class="slx-shine" aria-hidden="true"></span>' +
          '<span class="slx-stamp" aria-hidden="true">' +
            '<b>NORTH POLE</b><em>AIRMAIL</em><i>❄️</i><u>12.25</u>' +
          '</span>' +
          '<span class="slx-flap-deco" aria-hidden="true"><i>❄</i><i>❅</i><i>❆</i><i>❄</i></span>' +
          '<span class="slx-seal" aria-hidden="true">🎅</span>' +
          '<span class="slx-env-body">' +
            '<span class="slx-env-holly" aria-hidden="true">🎁 🎄 ✨ 🎄 🎁</span>' +
            '<span class="slx-to">' + L.envTo + '</span>' +
            '<span class="slx-secret">엄마아빠한테는 비밀이야 쉿 🤫</span>' +
            '<span class="slx-tap">봉투를 눌러서 열어봐! 👆</span>' +
          '</span>' +
          '<span class="slx-env-foot" aria-hidden="true">🎁 MERRY CHRISTMAS 🎁</span>' +
        '</button>' +
        '<button type="button" class="slx-later" data-slx-later>나중에 볼래 · 편지는 그대로 두기</button>' +
      '</div>' +

      /* ② 화면 가득 편지지 */
      '<div class="slx-stage slx-letter-stage">' +
        '<article class="slx-paper">' +
          '<span class="slx-paper-band" aria-hidden="true"></span>' +
          '<button type="button" class="slx-x" data-slx-x aria-label="편지 닫기">✕</button>' +
          '<header class="slx-paper-head">' +
            '<span class="slx-airmail" aria-hidden="true">✈️ NORTH POLE · SANTA POST' + (which === 2 ? ' · 2ND LETTER' : '') + '</span>' +
            '<span class="slx-paper-stamp" aria-hidden="true"><i>❄️</i><b>1급 비밀</b></span>' +
            '<span class="slx-paper-seal" aria-hidden="true">🎅</span>' +
            '<h2 id="santaLetterTitle">' + L.title + '</h2>' +
            '<p class="slx-paper-to">' + L.to + '</p>' +
          '</header>' +
          '<div class="slx-letter" id="santaLetterBody">' + santaLetterHTML() + '</div>' +
          '<div class="slx-paper-foot">' +
            '<button type="button" class="slx-done" data-slx-done>다 읽었어요 · 비밀 편지 숨기기 🤫</button>' +
            '<p class="slx-hint">숨기면 다시 들어와도 이 봉투가 안 떠요 · ⚙️ 설정에서 다시 띄울 수 있어요</p>' +
          '</div>' +
        '</article>' +
      '</div>';

    el.addEventListener('click', function (e) {
      /* 여는 데 쓴 그 손가락/클릭이 곧바로 닫지 않게 아주 잠깐은 무시해요 */
      if (Date.now() - santaOpenedAt < 380) return;
      var t = e.target;
      if (!t || !t.closest) t = e.target.parentNode;
      if (t.closest('[data-slx-open]')) { santaStage('letter'); return; }
      if (t.closest('[data-slx-later]')) { santaClose(false); return; }
      if (t.closest('[data-slx-done]') || t.closest('[data-slx-x]')) { santaClose(true); return; }
      /* 편지지 바깥(밤하늘)을 눌러도 닫혀요 */
      if (t.closest('.slx-letter-stage') && !t.closest('.slx-paper')) santaClose(true);
    });

    document.body.appendChild(el);
    return el;
  }

  function santaKeyHandler(e) {
    if (e.key !== 'Escape' || !santaEl || santaEl.hidden) return;
    santaClose(santaEl.getAttribute('data-stage') === 'letter');
  }

  /* 봉투 → 편지지 */
  function santaStage(which) {
    if (!santaEl) return;
    var toLetter = which === 'letter';
    santaEl.setAttribute('data-stage', toLetter ? 'letter' : 'env');
    var envBtn = santaEl.querySelector('.slx-env');
    if (envBtn) {
      if (toLetter) envBtn.setAttribute('tabindex', '-1');
      else envBtn.removeAttribute('tabindex');
    }
    var body = santaEl.querySelector('.slx-letter');
    if (toLetter && body) body.scrollTop = 0;
    if (toLetter) {
      setTimeout(function () {
        var done = santaEl && santaEl.querySelector('.slx-done');
        if (done && window.innerWidth > 640) { try { done.focus({ preventScroll: true }); } catch (e2) {} }
      }, 380);
    }
  }

  function santaOpen(stage) {
    var which = String(santaWhich() === 1 ? 1 : 2);
    /* 1편 ↔ 2편이 바뀌었으면 속지를 새로 그립니다 */
    if (santaEl && santaEl.getAttribute('data-which') !== which) {
      try { if (santaEl.parentNode) santaEl.parentNode.removeChild(santaEl); } catch (e) {}
      santaEl = null;
    }
    var el = santaEl || santaBuild();
    santaEl = el;
    if (!document.body.contains(el)) document.body.appendChild(el);
    el.hidden = false;
    /* 다시 띄울 때는 언제나 '편지 봉투'부터 */
    var startLetter = stage === 'letter';
    el.setAttribute('data-stage', startLetter ? 'letter' : 'env');
    var envBtn = el.querySelector('.slx-env');
    if (envBtn) { if (startLetter) envBtn.setAttribute('tabindex', '-1'); else envBtn.removeAttribute('tabindex'); }
    var body = el.querySelector('.slx-letter');
    if (body) body.scrollTop = 0;
    document.body.classList.add('modal-open');
    santaOpenedAt = Date.now();
    void el.offsetWidth;
    el.classList.add('show');
    document.removeEventListener('keydown', santaKeyHandler);
    document.addEventListener('keydown', santaKeyHandler);
    setTimeout(function () {
      if (!santaEl || santaEl.hidden) return;
      var target = startLetter ? santaEl.querySelector('.slx-done') : santaEl.querySelector('.slx-env');
      if (target) { try { target.focus({ preventScroll: true }); } catch (e) {} }
    }, 420);
  }

  function santaClose(markRead) {
    if (!santaEl) return;
    var el = santaEl;
    el.classList.remove('show');
    document.body.classList.remove('modal-open');
    document.removeEventListener('keydown', santaKeyHandler);
    if (markRead) santaMarkRead(true);
    setTimeout(function () {
      el.hidden = true;
      el.setAttribute('data-stage', 'env');
      var envBtn = el.querySelector('.slx-env');
      if (envBtn) envBtn.removeAttribute('tabindex');
      var body = el.querySelector('.slx-letter');
      if (body) body.scrollTop = 0;
    }, 380);
    /* 설정 탭이면 '지금은 보임/숨김' 상태 문구를 바로 갱신 */
    if (view === 'settings') render({ keepScroll: true });
  }

  /* 다모아에 들어올 때 — 아직 안 읽었으면 봉투를 띄웁니다.
     소개 창·엄마/아빠 선택 같은 다른 팝업이 떠 있으면 그게 닫힌 뒤에요.
     가족 잠금 화면(#gate)이 떠 있는 동안은 재시도를 계속하되 횟수를 쓰지 않습니다. */
  function maybeShowSantaLetter(delay) {
    /* 아이 모드에서만 자동으로 떠요 — 부모님 모드에서는 조용히 */
    if (!santaThemeOn()) return;            /* 🌅 2027 새해 테마에서는 산타 편지가 뜨지 않아요 */
    if (!S || S.mode === 'parent') return;
    if (santaRead()) return;
    if (santaEl && !santaEl.hidden) return;
    var gateNow = document.getElementById('gate');
    if (gateNow && gateNow.hidden === false) {
      santaBootTries = 0;          /* 잠금 화면 대기는 실패가 아니에요 — 횟수를 돌려놓고 계속 기다립니다 */
      setTimeout(function () { maybeShowSantaLetter(700); }, 700);
      return;
    }
    santaBootTries++;
    if (santaBootTries > 400) return;      /* 넉넉히 — 다른 팝업이 오래 떠 있어도 놓치지 않게 */
    setTimeout(function () {
      if (!S || S.mode === 'parent') return;
      if (santaRead()) return;
      if (santaEl && !santaEl.hidden) return;
      var gate = document.getElementById('gate');
      if (gate && gate.hidden === false) {
        santaBootTries = Math.max(0, santaBootTries - 1);   /* 잠금 화면 대기는 횟수에서 빼 줍니다 */
        maybeShowSantaLetter(700);
        return;
      }
      var busy = document.querySelector('#modalRoot .modal-wrap') || document.querySelector('.bigpop-layer');
      if (busy) { maybeShowSantaLetter(800); return; }
      santaOpen('env');
    }, delay == null ? 700 : delay);
  }

  /* 부모님이 다른 기기(폰)에서 '띄우기'를 누르면 공유 상태(santaLetterVer)가 바뀝니다.
     그걸 이 기기(패드)가 알아채면 아이 모드에서 산타 봉투가 바로 뜨지요. */
  function santaCheckShared() {
    if (!santaThemeOn()) return;            /* 🌅 2027 새해 테마에서는 산타 편지가 뜨지 않아요 */
    var v = santaVer();
    if (santaSeenVer === null) { santaSeenVer = v; return; }
    if (v === santaSeenVer) return;
    santaSeenVer = v;
    if (!S || S.mode === 'parent') {          /* 부모님 기기: 자동으로 띄우지 않고 설정 화면만 새로 */
      if (view === 'settings') render({ keepScroll: true });
      return;
    }
    if (!santaWhich()) {                      /* 부모님이 '숨기기'를 눌렀어요 */
      if (santaEl && !santaEl.hidden) santaClose(false);
      return;
    }
    if (santaEl && !santaEl.hidden) { santaOpen('env'); return; }   /* 이미 떠 있으면 새 편지 봉투로 */
    maybeShowSantaLetter(400);
  }

  function renderHome() {
    var today = todayKey();
    ensureWeather();

    /* 2026-11-19 확정 개편 (참고 대시보드 IMG_7873 배치)
       · 위: 탭 1줄 → 홈에서만 큰 시계 + 📮우체통/🧹정리 + 2줄 날씨 (헤더 안)
       · 아래 두 열 — 왼쪽: 이번 달 미니 달력 → 오늘·내일 일정 → 민국·이준 현황
                     오른쪽: 🏫 민국이 알림장(크게) → 엄마는 지금 · 아빠는 지금 네모 카드
       · 홈 아래 타일·약·장보기는 걷어냈습니다 (각 탭/상단 바로가기/식판·건강에 있음). */
    return '' +
      '<div class="wx-slot" id="wxSlot">' + heroWeatherHTML() + '</div>' +

      '<div class="home-main2">' +
        '<div class="hm-col hm-left">' +
          '<div class="hm-cal">' + homeMonthCardHTML() + '</div>' +
          '<div class="hm-day">' + homeDayCardHTML() + '</div>' +
          '<div class="kids-compact" role="group" aria-label="민국·이준 현황">' + D.children.map(kidCompactHTML).join('') + '</div>' +
        '</div>' +
        '<div class="hm-col hm-right">' +
          noticeCardHTML() +
          '<div class="parents-grid" role="group" aria-label="엄마·아빠 지금">' + D.parents.map(parentSquareHTML).join('') + '</div>' +
        '</div>' +
      '</div>';
  }

  /* ---- 홈: 오늘 날씨 · 옷차림 · 시간대별 ---- */
  function wxEmoji(kind, isDay, hour) {
    /* is_day(해가 떠 있는지) 값이 오면 그걸 쓰고, 없으면 시각으로 판단해요 */
    var night = isDay === true ? false : isDay === false ? true
      : (typeof hour === 'number' && (hour < 7 || hour >= 18));
    if (kind === 'rain') return '🌧️';
    if (kind === 'snow') return '🌨️';
    if (kind === 'sun') return night ? '🌙' : '☀️';
    return night ? '☁️' : '⛅';
  }
  function wxHourlyHTML(w) {
    if (!w.hours || !w.hours.length) return '';
    return '<div class="wx-hours" role="list" aria-label="시간대별 날씨">' +
      w.hours.map(function (h) {
        return '<div class="wx-hr' + (h.now ? ' now' : '') + '" role="listitem">' +
          '<span class="wx-hr-t">' + (h.now ? '지금' : h.hour + '시') +
            (h.tomorrow ? '<i>내일</i>' : '') + '</span>' +
          '<span class="wx-hr-i" aria-hidden="true">' + wxEmoji(h.kind, h.day, h.hour) + '</span>' +
          '<b class="wx-hr-tp">' + (h.temp == null ? '—' : h.temp + '°') + '</b>' +
          '<span class="wx-hr-pop">' + (h.pop == null ? '&nbsp;' : '☔ ' + h.pop + '%') + '</span>' +
        '</div>';
      }).join('') + '</div>';
  }
  /* ---- 홈: 날씨 한 줄 띠 (폰 전용) ----
     예전의 큰 날씨 카드(지역·습도·강수·시간대 6칸·옷차림)를
     현재 기온 + 최저/최고 + 미세먼지 + 시간대 4칸 + 옷차림 한 줄로 줄였습니다.
     패드(≥1000px)에서는 헤더의 2줄 날씨(#wxHead)로 옮겨 가고 이 띠는 숨김니다. */
  function heroWeatherHTML() {
    var w = homeWeather;
    if (!w) {
      return '<div class="wx-hero loading"><span class="wx-load">🌤 오늘 날씨 불러오는 중…</span></div>';
    }
    var g10 = w.pm10Grade;
    var val = function (v, unit) { return v == null ? '—' : v + (unit || ''); };
    var hours = (w.hours || []).slice(0, 4);
    /* 2026-11-19 확정: 왼쪽에 미세먼지 세로 풀 배지, 오른쪽 위에 기온·맑음·최저/최고 + 시간대 4칸,
       그 아래에 👕 옷차림 한 줄. 블록은 오른쪽에 붙박아 컴팩트하게. */
    return '<div class="wx-hero ' + (w.kind || 'cloud') + '">' +
        (g10
          ? '<div class="wx-dust-col ' + g10.cls + '" aria-label="미세먼지 ' + esc(g10.label) + '">' +
              '<i aria-hidden="true">🌫</i><b>미세먼지</b><em>' + esc(g10.label) + '</em></div>'
          : '') +
        '<div class="wx-hero-main">' +
          '<div class="wx-hero-row">' +
            '<span class="wx-h-now">' +
              '<span class="wx-h-art" aria-hidden="true">' + wxEmoji(w.kind, true, new Date().getHours()) + '</span>' +
              '<b class="wx-h-temp">' + val(w.temp) + '<small>°</small></b>' +
              '<span class="wx-h-txt"><b>' + esc(w.label || '') + '</b>' +
                '<small><span>최저 ' + val(w.tmin, '°') + ' ·</span> <span>최고 ' + val(w.tmax, '°') + '</span></small></span>' +
            '</span>' +
            (hours.length
              ? '<span class="wx-h-hours">' + hours.map(function (h) {
                  return '<span class="wx-h-hr' + (h.now ? ' now' : '') + '">' +
                      '<i>' + (h.now ? '지금' : h.hour + '시') + '</i>' +
                      '<em aria-hidden="true">' + wxEmoji(h.kind, h.day, h.hour) + '</em>' +
                      '<b>' + (h.temp == null ? '—' : h.temp + '°') + '</b>' +
                    '</span>';
                }).join('') + '</span>'
              : '') +
          '</div>' +
          (w.tip ? '<div class="wx-hero-tip">👕 ' + esc(w.tip) + '</div>' : '') +
        '</div>' +
      '</div>';
  }
  /* 헤더 날씨 칸(#wxHead)을 채웁니다 — 패드 전용, 다른 탭에서도 계속 보여요 */
  function paintWeather() {
    var el = document.getElementById('wxHead');
    if (!el) return;
    var html = heroWeatherHTML();
    if (el.__html === html) return;
    el.__html = html;
    el.innerHTML = html;
  }

  function weatherStripHTML() {
    var w = homeWeather;
    if (!w) {
      return '<div class="wx-strip loading"><span class="wx-load">🌤 오늘 날씨 불러오는 중…</span></div>';
    }
    var g10 = w.pm10Grade;
    var val = function (v, unit) { return v == null ? '—' : v + (unit || ''); };
    var hours = (w.hours || []).slice(0, 4);
    return '<section class="wx-strip ' + (w.kind || 'cloud') + '" aria-label="오늘 날씨">' +
        '<div class="wx-s-now">' +
          '<span class="wx-s-art" aria-hidden="true">' + Art.weatherArt(w.kind) + '</span>' +
          '<span class="wx-s-temp">' + val(w.temp) + '<small>°</small></span>' +
          '<span class="wx-s-txt">' +
            '<b>' + esc(w.label) + '</b>' +
            '<small>최저 ' + val(w.tmin, '°') + ' · 최고 ' + val(w.tmax, '°') + '</small>' +
          '</span>' +
          '<span class="wx-s-place">📍 ' + esc(w.place || '도곡동') + '</span>' +
        '</div>' +
        (g10 ? '<span class="wx-s-dust dust ' + g10.cls + '"><i aria-hidden="true">🌫</i>미세먼지 <b>' + g10.ico + ' ' + esc(g10.label) + '</b></span>' : '') +
        (hours.length
          ? '<div class="wx-s-hours">' + hours.map(function (h) {
              return '<span class="wx-s-hr' + (h.now ? ' now' : '') + '">' +
                  '<i>' + (h.now ? '지금' : h.hour + '시') + '</i>' +
                  '<em aria-hidden="true">' + wxEmoji(h.kind, h.day, h.hour) + '</em>' +
                  '<b>' + (h.temp == null ? '—' : h.temp + '°') + '</b>' +
                '</span>';
            }).join('') + '</div>'
          : '') +
        (w.tip ? '<span class="wx-s-tip">👕 ' + esc(w.tip) + '</span>' : '') +
      '</section>';
  }

  function weatherCardHTML() {
    var w = homeWeather;
    if (!w) {
      return '<div class="wx-card loading"><span class="wx-load">🌤 오늘 날씨 불러오는 중…</span></div>';
    }
    var g10 = w.pm10Grade, g25 = w.pm25Grade;
    var val = function (v, unit) { return v == null ? '—' : v + (unit || ''); };
    return '<div class="wx-card ' + (w.kind || 'cloud') + '">' +
        '<div class="wx-head">' +
          '<div class="wx-place"><span aria-hidden="true">📍</span><b>' + esc(w.place || '도곡동') + '</b><small>서울 강남구</small></div>' +
          '<div class="wx-now">' +
            '<span class="wx-art">' + Art.weatherArt(w.kind) + '</span>' +
            '<div class="wx-now-txt">' +
              '<div class="wx-temp-line">' +
                '<span class="wx-temp">' + val(w.temp) + '<small>°</small></span>' +
                '<span class="wx-state">' + esc(w.label) + '</span>' +
              '</div>' +
              '<div class="wx-range">' +
                '<span>최저 <b>' + val(w.tmin, '°') + '</b></span>' +
                '<span>최고 <b>' + val(w.tmax, '°') + '</b></span>' +
                '<span>체감 <b>' + val(w.feels, '°') + '</b></span>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="wx-badges">' +
          '<span class="wx-badge"><i aria-hidden="true">💧</i>습도 <b>' + val(w.hum, '%') + '</b></span>' +
          '<span class="wx-badge"><i aria-hidden="true">☔</i>강수 <b>' + val(w.pop, '%') + '</b></span>' +
          (g10 ? '<span class="wx-badge dust ' + g10.cls + '"><i aria-hidden="true">🌫</i>미세먼지 <b>' + g10.ico + ' ' + esc(g10.label) + '</b></span>' : '') +
          (g25 ? '<span class="wx-badge dust ' + g25.cls + '"><i aria-hidden="true">😷</i>초미세먼지 <b>' + g25.ico + ' ' + esc(g25.label) + '</b></span>' : '') +
        '</div>' +
        wxHourlyHTML(w) +
        '<div class="wx-tip"><b>오늘 옷차림</b>' + esc(w.tip) + '</div>' +
      '</div>';
  }

  function ensureWeather() {
    if (weatherAsked || !window.Weather) return;
    weatherAsked = true;
    setTimeout(function () {
      Weather.load(function (d) {
        if (!d) return;
        homeWeather = d;
        paintWeather();
        if (view === 'home') render({ keepScroll: true });
      });
    }, 0);
  }

  /* ---- 홈: 엄마·아빠 지금 상태 ---- */
  function statusChipHTML(p) {
    var st = statusOf(p.id);
    var label = statusLabel(st);
    return '<button type="button" class="status-chip ' + p.id + (label ? ' set' : '') + '" data-act="pick-status" data-id="' + p.id + '">' +
        '<span class="sc-ava ' + p.color + '">' + p.emoji + '</span>' +
        '<span class="sc-txt"><b>' + esc(p.name) + '는 지금</b>' +
          '<small>' + (label ? esc(label) : '상태를 알려 주세요') + '</small>' +
        '</span>' +
        (st && st.at ? '<span class="sc-time">' + UI.ago(st.at) + '</span>' : '') +
      '</button>';
  }

  /* ---- 홈: 타일 4개 ---- */
  function homeTilesHTML(left, upcoming) {
    var today = todayKey();
    var kids = D.children.map(function (c) {
      var st = routineStats(c.id, today);
      var rest = st.total - st.done;
      return '<span class="tk-badge ' + c.color + '"><i>' + c.emoji + '</i>' + esc(c.name) +
        ' ' + (rest > 0 ? '오늘 ' + rest : '완료 ✓') + '</span>';
    }).join('');
    var body = bodySummary(routineChild);
    var meals = mealsTodayCount();
    var unread = unreadTotal();
    return '' +
      '<button type="button" class="tile t-lav" data-act="goto" data-view="routine">' +
        (left ? '<span class="q-badge">' + left + '</span>' : '') +
        Art.routineIcon() +
        '<strong>할 일</strong>' +
        '<small>' + (left > 0 ? '오늘 ' + left + '개 남았어요' : '오늘 다 했어요! 🎉') + '</small>' +
        '<span class="tile-kids">' + kids + '</span>' +
      '</button>' +
      '<button type="button" class="tile t-rose" data-act="goto" data-view="mailbox">' +
        (unread ? '<span class="q-badge">' + unread + '</span>' : '') +
        Art.mailboxIcon() +
        '<strong>우체통</strong>' +
        '<small>' + esc(mailTileSub()) + '</small>' +
      '</button>' +
      '<button type="button" class="tile t-sun" data-act="goto" data-view="health">' +
        Art.trayIcon() +
        '<strong>골고루 먹자</strong>' +
        '<small>' + meals + '/' + D.children.length + '명 기록' + (meals ? ' · 오늘 식판' : ' · 메뉴를 골라 주세요') + '</small>' +
      '</button>' +
      '<button type="button" class="tile giraffe t-sky" data-act="goto" data-view="health">' +
        '<span class="giraffe-wrap">' + Art.giraffeCard() + '</span>' +
        '<span class="giraffe-txt"><strong>이만큼 자랐어요!</strong>' +
          '<small>' + esc(body ? childById(routineChild).name + ' ' + body : '키·몸무게 기록하기') + '</small>' +
        '</span>' +
      '</button>';
  }

  /* ---- 홈: 이번 달 일정 ---- */
  /* ---- 홈: 오늘·내일 미니 달력 카드 (카드를 누르면 우리 가족 일정 탭) ---- */
  function dayEvRowHTML(label, e) {
    var type = eventTypeInfo(e.type);
    return '<button type="button" class="day-ev ' + memberColor(e.member) + '" data-act="goto" data-view="calendar"' +
        ' aria-label="' + esc(label) + ' ' + esc(e.title) + ' · 우리 가족 일정으로 이동">' +
        '<span class="de-time">' + (e.time ? esc(e.time) : '종일') + '</span>' +
        '<span class="de-title">' + esc(e.title) + '</span>' +
        '<span class="de-type" aria-hidden="true">' + type.emoji + '</span>' +
      '</button>';
  }
  function dayBlockHTML(label, key, evs) {
    return '<div class="day-block">' +
      '<div class="day-head"><b>' + label + '</b><span>' + esc(UI.dateKo(key)) + '</span></div>' +
      (evs.length
        ? evs.slice(0, 3).map(function (e) { return dayEvRowHTML(label, e); }).join('') +
          (evs.length > 3 ? '<p class="day-more">+' + (evs.length - 3) + '개 더 있어요</p>' : '')
        : '<p class="day-none">일정이 없어요' + (label === '오늘' ? ' 🍃' : '') + '</p>') +
    '</div>';
  }
  /* ---- 홈: 이번 달 미니 달력 카드 (누르면 우리 가족 일정 탭) ---- */
  function homeMonthCardHTML() {
    var now = new Date();
    var monthLabel = now.getFullYear() + '년 ' + (now.getMonth() + 1) + '월';
    return '<div class="card soft-sun month-card">' +
      cardHead('📅', '이번 달 달력', monthLabel,
        '<button type="button" class="link-btn" data-act="goto" data-view="calendar">달력 크게 ›</button>') +
      '<div class="month-cal" aria-label="이번 달 미니 달력">' + miniCalendarHTML() + '</div>' +
    '</div>';
  }

  /* ---- 홈: 오늘 · 내일 일정 ---- */
  function homeDayCardHTML() {
    var tKey = todayKey();
    var tmr = new Date(); tmr.setDate(tmr.getDate() + 1);
    var mKey = todayKey(tmr);
    var tEvs = eventsOn(tKey), mEvs = eventsOn(mKey);
    return '<div class="card soft-mint day-card">' +
      cardHead('🗓️', '오늘 · 내일 일정', '',
        '<button type="button" class="link-btn" data-act="goto" data-view="calendar">전체 보기 ›</button>') +
      '<div class="day-cols">' +
        '<div class="day-list">' +
          dayBlockHTML('오늘', tKey, tEvs) +
          dayBlockHTML('내일', mKey, mEvs) +
        '</div>' +
      '</div>' +
    '</div>';
  }

  /* ---- 홈: 민국·이준 현황 (아담한 콤팩트 카드) ---- */
  function kidCompactHTML(c) {
    var today = todayKey();
    var st = routineStats(c.id, today);
    var p = pkOf(c.id);
    var sp = p.line ? pkSpecies(p) : null;
    var lvl = pkLevel(p);
    var pkName = p.line ? ((sp ? sp.ko : '🥚 알') + ' Lv.' + lvl) : '알 받기';
    var per = pkPerLevel() || 100;
    var prog = pkComplete(p) ? per : Math.max(0, Math.min(per, pkProg(p.fed)));
    var pkPct = Math.round(prog / per * 100);
    return '<button type="button" class="kid-mini ' + c.color + '" data-act="pick-kid" data-id="' + c.id + '" aria-pressed="false"' +
        ' aria-label="' + esc(c.name) + ' 오늘 ' + st.done + '/' + st.total + ' · ' + esc(c.name) + ' 할 일 보기">' +
        '<span class="km-ava">' + Art.kid(c.id) + '</span>' +
        '<span class="km-body">' +
          '<span class="km-top">' +
            '<b class="km-name">' + esc(c.name) + '</b>' +
            '<span class="km-star">⭐ ' + (S.stars[c.id] || 0) + '</span>' +
            '<span class="km-do">✅ ' + st.done + '/' + st.total + '</span>' +
          '</span>' +
          '<span class="km-pk">' + (Number(p.partner) && PK.species[Number(p.partner)] ? '<img class="kc-pk-dot" src="' + pkIcon(Number(p.partner)) + '" alt="" aria-hidden="true">' : '') + '⚡ ' + esc(pkName) + (Number(p.partner) && PK.species[Number(p.partner)] ? ' · ⭐' + esc(PK.species[Number(p.partner)].ko) : '') + '</span>' +
          (p.line
            ? '<span class="km-pk-line"><i class="km-pk-bar"><b style="width:' + pkPct + '%"></b></i><small>' + prog + '/' + per + '</small></span>'
            : '') +
        '</span>' +
      '</button>';
  }

  /* ---- 홈: 엄마는 지금 · 아빠는 지금 네모 카드 ---- */
  function firstEmoji(s) {
    var m = String(s || '').match(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{1F000}-\u{1F0FF}\u{FE0F}]/u);
    return m ? m[0] : '';
  }
  function parentSquareHTML(p) {
    var st = statusOf(p.id);
    var label = statusLabel(st);
    var opt = (st && st.key !== STATUS_CUSTOM_KEY) ? statusOption(st.key) : null;
    var big = opt ? opt.emoji : (firstEmoji(st && st.text) || '💬');
    var txt = st ? (opt ? opt.label : statusTextClean(st.text).replace(firstEmoji(st.text), '').trim() || statusTextClean(st.text)) : '상태를 말해 주세요';
    return '<button type="button" class="parent-sq ' + p.id + (label ? ' set' : '') + '" data-act="pick-status" data-id="' + p.id + '"' +
        ' aria-label="' + esc(p.name) + '는 지금 ' + esc(label || '상태를 알려 주세요') + '">' +
        '<span class="ps-top">' +
          '<span class="ps-ava" aria-hidden="true">' + p.emoji + '</span>' +
          '<b class="ps-name">' + esc(p.name) + '는 지금</b>' +
        '</span>' +
        '<span class="ps-big" aria-hidden="true">' + esc(big) + '</span>' +
        '<span class="ps-foot"><span class="ps-txt">' + esc(txt) + '</span>' +
          (st && st.at ? '<span class="ps-ago">' + UI.ago(st.at) + '</span>' : '') + '</span>' +
      '</button>';
  }

  function homeTodayCardHTML() {
    var tKey = todayKey();
    var tmr = new Date(); tmr.setDate(tmr.getDate() + 1);
    var mKey = todayKey(tmr);
    var tEvs = eventsOn(tKey), mEvs = eventsOn(mKey);
    return '<div class="card soft-sun day-card">' +
      cardHead('📅', '오늘·내일 일정', UI.dateKo(tKey),
        '<button type="button" class="link-btn" data-act="goto" data-view="calendar">달력 크게</button>') +
      '<div class="day-cols">' +
        '<div class="day-cal" aria-label="이번 달 미니 달력">' + miniCalendarHTML() + '</div>' +
        '<div class="day-list">' +
          dayBlockHTML('오늘', tKey, tEvs) +
          dayBlockHTML('내일', mKey, mEvs) +
          (tEvs.length + mEvs.length
            ? '<button type="button" class="day-go" data-act="goto" data-view="calendar">우리 가족 일정 전체 보기 →</button>'
            : '') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function homeCalendarCardHTML(monthLabel, upcoming) {
    return '<div class="card soft-sun home-cal-card">' +
        cardHead('⏳', '다가오는 일정', monthLabel,
          '<button type="button" class="link-btn" data-act="goto" data-view="calendar">달력 크게</button>') +
        (upcoming.length
          ? '<div class="ev-list">' + upcoming.map(function (e) { return evItemHTML(e, true); }).join('') + '</div>'
          : '<div class="empty"><span class="big">🗓️</span>아직 등록된 일정이 없어요.<br>부모님 모드에서 일정을 추가해 보세요.</div>') +
      '</div>';
  }

  /* ---- 홈: 약 먹고 있는 사람 ---- */
  function medHomeCardHTML() {
    var today = todayKey();
    var pending = medPending();
    var sub = S.meds.length ? (pending ? pending + '개 남았어요' : '다 챙겼어요 ✓') : '등록된 약이 없어요';
    var head = cardHead('💊', '약 먹고 있는 사람', sub,
      '<button type="button" class="link-btn" data-act="goto" data-view="health">보기</button>');
    if (!S.meds.length) {
      return '<div class="card med-home">' + head +
        '<div class="empty notice-empty"><span class="big">💊</span>지금 먹는 약이 없어요.<br>필요하면 식판·건강에서 등록해요.</div></div>';
    }
    return '<div class="card med-home">' + head + '<div class="med-mini-list">' + S.meds.slice(0, 4).map(function (md) {
      var done = !!(S.medLog[today] && S.medLog[today][md.id]);
      var t = (D.medTimes.filter(function (x) { return x.key === md.time; })[0] || {}).label || '';
      var face = md.memberId === 'mom' ? '👩' : md.memberId === 'dad' ? '👨' : md.memberId === 'ijun' ? '👦' : '🧒';
      return '<div class="med-mini' + (done ? ' done' : '') + '">' +
          '<span class="mm-ava">' + face + '</span>' +
          '<span class="mm-name">' + esc(md.memberName || '가족') + ' · ' + esc(md.name) + '</span>' +
          '<span class="mm-time">' + (done ? '✓ ' : '') + esc(t) + '</span>' +
        '</div>';
    }).join('') + '</div></div>';
  }

  /* ---- 홈: 장보기 ---- */
  function shoppingCardHTML() {
    var list = (S.shopping || []).slice().sort(function (a, b) {
      return (a.done ? 1 : 0) - (b.done ? 1 : 0) || (a.ts || 0) - (b.ts || 0);
    });
    var left = list.filter(function (i) { return !i.done; }).length;
    var sub = left ? left + '개 남았어요' : (list.length ? '다 샀어요! 🎉' : '필요한 걸 적어 두세요');
    return '<div class="card shop-card">' +
        cardHead('🛒', '장보기', sub, '') +
        '<div class="shop-add">' +
          '<input class="input" id="shopInput" maxlength="30" placeholder="예: 우유, 계란" aria-label="장보기 품목" enterkeyhint="done">' +
          '<button type="button" class="btn btn-primary btn-sm" data-act="shop-add">추가</button>' +
        '</div>' +
        (list.length
          ? '<div class="shop-list">' + list.map(function (it) {
              return '<div class="shop-item' + (it.done ? ' done' : '') + '">' +
                  '<button type="button" class="shop-check" data-act="shop-toggle" data-id="' + esc(it.id) + '" aria-label="' + (it.done ? '되돌리기' : '샀어요') + '">✓</button>' +
                  '<span class="shop-text">' + esc(it.text) + '</span>' +
                  (it.by ? '<span class="shop-by">' + esc(it.by) + '</span>' : '') +
                  '<button type="button" class="shop-del" data-act="shop-del" data-id="' + esc(it.id) + '" aria-label="지우기">✕</button>' +
                '</div>';
            }).join('') + '</div>'
          : '<div class="empty notice-empty"><span class="big">🛒</span>장보기 목록이 비어 있어요.<br>우유, 계란처럼 적어 두면 태블릿에도 같이 보여요.</div>') +
      '</div>';
  }

  /* ---- 📢 태블릿에 한마디 (부모님) ---- */
  function bannerComposeHTML() {
    var b = bannerObj();
    var names = bannerAckNames(b);
    var stateHTML = b
      ? '<div class="bc-state">📢 지금 떠 있어요: “' + esc(b.message) + '”' +
          '<span class="badge rose">' + esc(bannerTargetLabel(b.to)) + '</span>' +
          (names.length
            ? '<span class="badge mint">읽음 ' + names.length + ' · ' + esc(names.slice(0, 3).join(', ')) + '</span>'
            : '<span class="badge sun">아직 확인 전</span>') +
        '</div>'
      : '<div class="bc-state empty">아직 띄운 메시지가 없어요 · 한 줄 적고 <b>띄우기</b>를 눌러 보세요</div>';
    return '<div class="card banner-compose">' +
        '<div class="bc-head">' +
          '<span class="bc-ico" aria-hidden="true">📢</span>' +
          '<div><h2>태블릿에 한마디</h2><p>거실 태블릿에 크게 “빵!” 하고 떠요. 아이가 확인하면 읽음으로 표시돼요.</p></div>' +
        '</div>' +
        '<div class="bc-row">' +
          '<select class="select" id="bannerTo" aria-label="받을 사람">' +
            '<option value="all">전체에게</option>' +
            D.children.map(function (c) { return '<option value="' + c.id + '">' + esc(c.name) + '에게</option>'; }).join('') +
          '</select>' +
          '<input class="input" id="bannerInput" maxlength="60" placeholder="예: 이제 그만 자자 🌙" aria-label="띄울 한 줄" enterkeyhint="send">' +
          '<button type="button" class="btn btn-sun" data-act="banner-send">띄우기</button>' +
          '<button type="button" class="btn btn-ghost" data-act="banner-clear">내리기</button>' +
        '</div>' +
        '<div class="bc-quick">' + D.bannerQuick.map(function (q) {
          return '<button type="button" class="chip" data-act="banner-quick" data-text="' + esc(q) + '">' + esc(q) + '</button>';
        }).join('') + '</div>' +
        stateHTML +
      '</div>';
  }

  /* ---- 📲 폰·패드 잠금화면 알림 카드 (설정 탭) ---- */
  function ntfyCardHTML() {
    var t = ntfyTopicName();
    var on = ntfyOn();
    return '<div class="card span-2 ntfy-card">' +
      cardHead('📲', '폰·패드 잠금화면 알림', '앱을 꺼 두어도 잠금화면에 떠요 (ntfy)') +
      '<button type="button" class="ntfy-row' + (on ? ' on' : '') + '" data-act="ntfy-toggle" aria-pressed="' + (on ? 'true' : 'false') + '">' +
        '<span class="tg-ico">🔔</span>' +
        '<span class="tg-txt"><b>잠금화면 알림 보내기</b><small>가족방 새 편지·답장, 태블릿 한마디를 폰으로 보내요</small></span>' +
        '<span class="tg-state">' + (on ? '켜짐' : '꺼짐') + '</span>' +
      '</button>' +
      '<div class="ntfy-topic">' +
        '<div class="ntfy-topic-head"><b>우리 가족 전용 알림 주소</b><span class="badge mint">ntfy 토픽</span></div>' +
        (t
          ? '<div class="ntfy-topic-line">' +
              '<code id="ntfyTopic">' + esc(t) + '</code>' +
              '<button type="button" class="btn btn-soft btn-sm" data-act="copy-ntfy-topic">📋 복사</button>' +
            '</div>' +
            '<p class="help">가족 코드가 같으면 이 주소도 같아요. 이 주소를 아는 사람만 우리 가족 알림을 받을 수 있어요.</p>'
          : '<p class="help">가족 입장 코드를 넣으면 우리 가족 전용 알림 주소가 여기에 생겨요.</p>') +
      '</div>' +
      '<div class="btn-row"><button type="button" class="btn btn-primary" data-act="ntfy-test">🔔 테스트 알림 보내기</button></div>' +
      '<ol class="ntfy-steps">' +
        '<li><b>앱 설치</b> — 아이폰은 <b>앱스토어</b>, 갤럭시 패드는 <b>플레이스토어</b>에서 <b>ntfy</b>를 받아요. (무료)</li>' +
        '<li><b>주소 넣기</b> — 앱에서 <b>+</b> → <b>Subscribe to topic</b>에 위 주소를 붙여넣고 <b>Subscribe</b>를 눌러요.</li>' +
        '<li><b>알림 허용</b> — 알림을 허용하면 잠금화면에 떠요. (아이폰은 설정 › 알림 › ntfy › 잠금 화면 표시 켜기)</li>' +
      '</ol>' +
      '<p class="help">폰마다 처음 한 번만 해 두면 돼요. 알림이 안 오면 ntfy 앱을 한 번 열어 주세요.</p>' +
    '</div>';
  }

  function cardHead(ico, title, sub, right) {
    return '<div class="card-head"><span class="ico">' + ico + '</span>' +
      '<div><h2>' + esc(title) + '</h2>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>' +
      '<div class="spacer"></div>' + (right || '') + '</div>';
  }

  /* ---- 알림 설정 ---- */
  function alertToggleHTML(key, ico, title, sub) {
    var on = !!alerts()[key];
    return '<button type="button" class="toggle-row' + (on ? ' on' : '') + '" data-act="alert-toggle" data-key="' + key + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
      '<span class="tg-ico">' + ico + '</span>' +
      '<span class="tg-txt"><b>' + esc(title) + '</b><small>' + esc(sub) + '</small></span>' +
      '<span class="tg-state">' + (on ? '켜짐' : '꺼짐') + '</span>' +
    '</button>';
  }
  function toggleAlert(key) {
    var a = alerts();
    if (key === 'push') {
      if (a.push) {
        setAlert('push', false); render({ keepScroll: true });
        UI.toast('브라우저 알림을 껐어요', { emoji: '📱' });
        return;
      }
      if (!('Notification' in window)) {
        UI.toast('이 브라우저는 알림을 지원하지 않아요', { kind: 'warn' });
        return;
      }
      var done = function (perm) {
        if (perm === 'granted') {
          setAlert('push', true); render({ keepScroll: true });
          UI.toast('브라우저 알림을 켰어요', { emoji: '📱', kind: 'good' });
          pushAlert('우리집 다모아', '이렇게 알려드릴게요 🔔');
        } else {
          UI.toast('알림 권한이 허용되지 않았어요. 브라우저 설정에서 허용해 주세요', { kind: 'warn', duration: 4400 });
        }
      };
      try {
        if (window.Notification.permission === 'granted') { done('granted'); return; }
        var r = window.Notification.requestPermission(done);
        if (r && r.then) r.then(done);
      } catch (e) { UI.toast('알림을 켜지 못했어요', { kind: 'warn' }); }
      return;
    }
    setAlert(key, !a[key]);
    render({ keepScroll: true });
    var label = key === 'sound' ? '알림 소리' : '소리 내어 읽기';
    UI.toast(label + (alerts()[key] ? '를 켰어요' : '를 껐어요'), { emoji: key === 'sound' ? '🔔' : '🗣️' });
    if (key === 'sound' && alerts()[key]) chime();
  }

  /* ---- 📢 한마디 (상단 버튼 → 모달) ---- */
  function bannerComposeModal() {
    if (!needParent('한마디는 부모님 모드에서 띄울 수 있어요')) return;
    var b = bannerObj();
    var names = bannerAckNames(b);
    UI.modal({
      title: '📢 태블릿에 한마디',
      bodyHTML: '<p class="help">한 줄 적고 <b>띄우기</b>를 누르면 거실 태블릿 화면 가운데에 크게 “빵!” 하고 떠요.</p>' +
        '<div class="field" style="margin-top:10px"><label>받을 사람</label>' +
          '<select class="select" id="bnTo"><option value="all">전체에게</option>' +
            D.children.map(function (c) {
              return '<option value="' + c.id + '"' + (b && b.to === c.id ? ' selected' : '') + '>' + esc(c.name) + '에게</option>';
            }).join('') +
          '</select></div>' +
        '<div class="field"><label>한 줄 메시지</label>' +
          '<input class="input" id="bnMsg" maxlength="60" value="' + esc(b ? b.message : '') + '" placeholder="예: 이제 그만 자자 🌙"></div>' +
        (b ? '<p class="help">지금 떠 있는 메시지 · ' + esc(bannerTargetLabel(b.to)) +
          (names.length ? ' · 읽음 ' + names.length + '명' : ' · 아직 확인 전') + '</p>' : ''),
      actions: [
        {
          label: '띄우기', kind: 'sun', onClick: function (close) {
            var msg = ((document.getElementById('bnMsg') || {}).value) || '';
            var to = ((document.getElementById('bnTo') || {}).value) || 'all';
            if (sendBanner(msg, to)) close();
            else return false;
          }
        },
        { label: '내리기', kind: 'ghost', onClick: function (close) { close(); clearBanner(); } },
        { label: '닫기', kind: 'ghost' }
      ]
    });
  }

  /* ---------------- 민국이 알림장 ---------------- */
  function noticeObj() {
    return S.schoolNotice || { title: '', date: '', speech: '', message: '', items: [], updatedAt: 0 };
  }
  /* 노란 칸에 크게 띄우는 한마디 — speech 가 없으면 예전 message 를 그대로 씁니다 */
  function noticeSpeechText(n) {
    n = n || noticeObj();
    return String(n.speech || '').trim() || String(n.message || '').trim();
  }
  function noticeHasContent(n) {
    n = n || noticeObj();
    return !!(String(n.title || '').trim() || noticeSpeechText(n) || (n.items && n.items.length));
  }
  function noticeIsNumbered(it) {
    return /^\s*\d+\s*\./.test(String((it && it.text) || ''));
  }
  function noticeItemHTML(it, isSub) {
    if (isSub) {
      return '<div class="notice-sub-item">' +
          '<span class="notice-sub-text">' + esc(it.text) + '</span>' +
        '</div>';
    }
    var imp = !!it.important;
    return '<button type="button" class="notice-item' + (imp ? ' imp' : '') + (it.done ? ' done' : '') + '"' +
        ' data-act="notice-check" data-id="' + esc(it.id) + '" aria-pressed="' + (it.done ? 'true' : 'false') + '">' +
        '<span class="notice-check" aria-hidden="true">' + (it.done ? '✓' : '') + '</span>' +
        '<span class="notice-text">' + esc(it.text) + '</span>' +
        (imp ? '<span class="notice-tag">📝<span class="nt-word"> 숙제</span></span>' : '') +
      '</button>';
  }
  function noticeCardHTML() {
    var n = noticeObj();
    var items = n.items || [];
    var isParent = S.mode === 'parent';
    var sub = n.date ? UI.dateKo(n.date) : '서울언주초 1학년 3반';
    var head = cardHead('🏫', '민국이 알림장', sub,
      isParent ? '<button type="button" class="link-btn" data-act="edit-notice">✏️ 알림장 고치기</button>' : '');

    if (!noticeHasContent(n)) {
      return '<div class="card notice-card">' + head +
        '<div class="empty notice-empty"><span class="big">🏫</span>' +
          (isParent
            ? '아직 등록된 알림장이 없어요.<br>위쪽 <b>알림장 고치기</b>를 눌러 적어 주세요.'
            : '아직 등록된 알림장이 없어요.<br>엄마가 적으면 여기에 보여요.') +
        '</div></div>';
    }

    var speech = noticeSpeechText(n);
    var impItems = items.filter(function (it) { return it.important; });
    var restItems = items.filter(function (it) { return !it.important; });
    var hasNumbered = restItems.some(noticeIsNumbered);
    var checkableItems = impItems.concat(hasNumbered ? restItems.filter(noticeIsNumbered) : restItems);
    var done = checkableItems.filter(function (i) { return i.done; }).length;
    var impDone = impItems.filter(function (it) { return it.done; }).length;
    /* 노란 칸(speech)이 있으면 제목은 카드 머리 둘째 줄로 올려 날짜 줄과 겹치지 않게 합니다
       — 같은 날짜를 두 번 쓰지 않고, 그만큼 꼭 할 거에 높이를 씁니다 */
    var titleText = String(n.title || '').trim();
    if (speech && titleText) {
      head = cardHead('🏫', '민국이 알림장', titleText,
        isParent ? '<button type="button" class="link-btn" data-act="edit-notice">✏️ 알림장 고치기</button>' : '');
    }
    return '<div class="card notice-card' + (isParent ? '' : ' kid') + '">' + head +
      (!speech && titleText ? '<p class="notice-title">' + esc(titleText) + '</p>' : '') +
      (speech ? '<div class="notice-speech">' +
          '<span class="ns-badge">⭐ 꼭 할 거!!</span> ' +
          '<span class="ns-text">' + esc(speech) + '</span>' +
        '</div>' : '') +
      '<div class="notice-list">' +
        (impItems.length
          ? '<div class="nt-group imp">' + impItems.map(function (it) { return noticeItemHTML(it, false); }).join('') + '</div>'
          : '') +
        (restItems.length
          ? '<div class="nt-group rest' + (impItems.length ? ' after-imp' : '') + '">' +
              restItems.map(function (it) { return noticeItemHTML(it, hasNumbered && !noticeIsNumbered(it)); }).join('') +
            '</div>'
          : '') +
      '</div>' +
      '<div class="notice-foot">' +
        '<span class="hint">' + (checkableItems.length
          ? (impItems.length ? '<b class="imp-count">🔥 꼭 할 거 ' + impDone + '/' + impItems.length + '</b>' : '') +
            (impItems.length ? ' · ' : '') + done + '/' + checkableItems.length + '개 챙겼어요'
          : '') + '</span>' +
        (n.updatedAt ? '<span class="hint">' + UI.ago(n.updatedAt) + '에 적었어요</span>' : '') +
      '</div>' +
    '</div>';
  }

  function editNoticeModal() {
    if (!needParent('알림장은 부모님 모드에서 적을 수 있어요')) return;
    var n = noticeObj();
    var impLines = (n.items || []).filter(function (it) { return it.important; })
      .map(function (it) { return it.text; }).join('\n');
    var lines = (n.items || []).filter(function (it) { return !it.important; })
      .map(function (it) { return it.text; }).join('\n');
    UI.modal({
      title: '🏫 민국이 알림장',
      size: 'wide',
      bodyHTML:
        '<div class="field-row">' +
          '<div class="field"><label>제목</label><input class="input" id="ntTitle" value="' + esc(n.title || '') + '" placeholder="예: 11/13(금) 알림장"></div>' +
          '<div class="field"><label>알림장 날짜</label><input class="input" type="date" id="ntDate" value="' + esc(n.date || '') + '"></div>' +
        '</div>' +
        '<div class="field"><label>⭐ 꼭 할 거 (노란 칸에 크게)</label><input class="input" id="ntSpeech" value="' + esc(noticeSpeechText(n)) + '" placeholder="예: 받아쓰기 사인 받기 + 수학익힘 70~71쪽 꼭 풀기!!"></div>' +
        '<div class="field"><label>📝 꼭 할 숙제 · 사인 (한 줄에 하나씩 · 크고 진하게)</label>' +
          '<textarea class="input" id="ntImp" rows="3" placeholder="예: 수학익힘 70~71쪽 풀고 채점 받기">' + esc(impLines) + '</textarea>' +
        '</div>' +
        '<div class="field"><label>그 밖에 챙길 것 (한 줄에 하나씩)</label>' +
          '<textarea class="input" id="ntItems" rows="4" placeholder="예: 책가방 챙기기: 우체통·물통·읽을 책 1권">' + esc(lines) + '</textarea>' +
        '</div>' +
        '<p class="help">노란 칸은 민국이 화면에 제일 크게 떠요 — 숙제·사인처럼 꼭 해야 할 것만 한두 문장으로 짧게 적어 주세요.</p>' +
        '<p class="help" style="margin-top:6px">위 칸에 적은 숙제는 노란 강조 상자로, 아래 칸은 보통 크기로 보여요. 다 챙긴 항목은 민국이가 직접 눌러 체크할 수 있어요.</p>' +
        '<p class="help" style="margin-top:6px">내용을 모두 지우고 저장하면 알림장이 비워집니다.</p>',
      actions: [
        {
          label: '저장', kind: 'primary', onClick: function (close) {
            applyNotice({
              title: ((document.getElementById('ntTitle') || {}).value || '').trim(),
              date: ((document.getElementById('ntDate') || {}).value || '').trim(),
              speech: ((document.getElementById('ntSpeech') || {}).value || '').trim(),
              impText: ((document.getElementById('ntImp') || {}).value || ''),
              itemsText: ((document.getElementById('ntItems') || {}).value || '')
            });
            close();
          }
        },
        { label: '취소', kind: 'ghost' }
      ]
    });
  }

  function applyNotice(data) {
    var prev = noticeObj();
    /* 줄 앞에 ! 나 ⭐ 를 붙여도 '꼭 할 거'로 넣어 줍니다 */
    /* 띄어쓰기·문장부호만 손본 경우에도 이미 체크한 항목을 알아보도록 글자를 다듬어 비교합니다 */
    function plain(t) {
      return String(t || '').replace(/\s+/g, '').replace(/[.!?~,·、。'"“”‘’()\[\]:;]/g, '');
    }
    function toItems(text, important) {
      return String(text || '').split('\n')
        .map(function (s) { return s.trim(); })
        .filter(Boolean)
        .map(function (text) {
          var mark = text.charAt(0);
          var forced = (mark === '!' || mark === '⭐');
          if (forced) text = text.slice(1).trim();
          var pool = prev.items || [];
          var old = pool.filter(function (it) { return it.text === text; })[0] ||
                    pool.filter(function (it) { return plain(it.text) === plain(text); })[0];
          return old
            ? { id: old.id, text: text, done: old.done || 0, important: forced ? true : important }
            : { id: UI.uid('nt'), text: text, done: 0, important: forced ? true : important };
        })
        .filter(function (it) { return it.text; });
    }
    var items = toItems(data.impText, true).concat(toItems(data.itemsText, false));
    var speech = String(data.speech || '').trim();
    S.schoolNotice = {
      title: data.title || '',
      date: data.date || '',
      speech: speech,
      /* 예전 '민국이에게 한 줄'(message)은 노란 칸(speech)으로 합칩니다 */
      message: '',
      items: items,
      updatedAt: (data.title || speech || items.length) ? Date.now() : 0
    };
    save();
    render({ keepScroll: true });
    UI.toast(noticeHasContent(S.schoolNotice) ? '민국이 알림장을 저장했어요' : '알림장을 비웠어요',
      { emoji: '🏫', kind: 'good' });
  }

  function toggleNoticeItem(id) {
    var n = S.schoolNotice;
    if (!n || !Array.isArray(n.items)) return;
    var it = n.items.filter(function (x) { return x.id === id; })[0];
    if (!it) return;
    it.done = it.done ? 0 : Date.now();
    save();
    render({ keepScroll: true });
    if (it.done) UI.toast('챙겼어요! 👍', { emoji: '✅', kind: 'good', duration: 1600 });
  }

  /* ---- 홈 아이 카드: ⚡ 포켓몬 진행 한 줄 ---- */
  function pokemonLineHTML(childId) {
    var p = pkOf(childId);
    if (!p.line) {
      return '<span class="kc-pk"><em>⚡ 알을 받아 주세요</em></span>';
    }
    var sp = pkSpecies(p);
    var lvl = pkLevel(p);
    var per = pkPerLevel() || 100;
    var prog = pkComplete(p) ? per : Math.max(0, Math.min(per, pkProg(p.fed)));
    var pct = Math.round(prog / per * 100);
    var partner = Number(p.partner) ? PK.species[Number(p.partner)] : null;
    return '<span class="kc-pk">' +
        (partner ? '<img class="kc-pk-dot" src="' + pkIcon(partner.id) + '" alt="" aria-hidden="true">' : '') +
        '<em>⚡ ' + (sp ? esc(sp.ko) : '🥚 알') + ' <b>Lv.' + lvl + '</b>' + (partner ? ' · ⭐' + esc(partner.ko) : '') + '</em>' +
        '<i class="kc-pk-bar" aria-hidden="true"><b style="width:' + pct + '%"></b></i>' +
        '<small>별 ' + (per - prog) + '</small>' +
      '</span>';
  }

  function kidCardHTML(c) {
    var today = todayKey();
    var st = routineStats(c.id, today);
    var pct = st.total ? Math.round(st.done / st.total * 100) : 0;
    var isActive = c.id === routineChild;
    var body = bodySummary(c.id);
    var C = 2 * Math.PI * 30;
    var rest = st.total - st.done;
    var ring = '<span class="kc-ring" aria-hidden="true">' +
        '<svg viewBox="0 0 72 72">' +
          '<circle class="ring-bg" cx="36" cy="36" r="30"/>' +
          '<circle class="ring-fg" cx="36" cy="36" r="30" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + (C * (1 - pct / 100)).toFixed(1) + '"/>' +
        '</svg>' +
        '<span class="kc-ring-txt"><b>' + (rest > 0 ? rest : '✓') + '</b><small>' + (rest > 0 ? '개 남음' : '다 했어요') + '</small></span>' +
      '</span>';
    return '<button type="button" class="kid-card ' + c.color + (isActive ? ' is-active' : '') + '" data-act="pick-kid" data-id="' + c.id + '" aria-pressed="' + (isActive ? 'true' : 'false') + '">' +
      '<span class="kc-top">' +
        '<span class="kc-ava">' + Art.kid(c.id) + '</span>' +
        '<span class="kc-info">' +
          '<span class="kc-name"><strong>' + esc(c.name) + '</strong><small>' + esc(c.tag) + '</small></span>' +
          '<span class="kc-star">⭐ <span class="kc-star-num">' + (S.stars[c.id] || 0) + '</span></span>' +
          '<span class="kc-body">📏 ' + (body ? esc(body) : '키·몸무게 기록 없음') + '</span>' +
          pokemonLineHTML(c.id) +
        '</span>' +
        ring +
      '</span>' +
      '<span class="kc-foot">' +
        '<span>✅ 오늘 <b>' + st.done + '/' + st.total + '</b></span>' +
        '<span>🏅 칭찬 <b>' + (S.praiseCount[c.id] || 0) + '</b></span>' +
        '<span class="kc-go">' + esc(c.name) + ' 할 일 보기 ›</span>' +
      '</span>' +
    '</button>';
  }

  function eventTypeInfo(key) {
    return D.eventTypes.filter(function (t) { return t.key === key; })[0] || D.eventTypes[0];
  }
  function eventPrepHTML(e, compact) {
    var items = e.items || [];
    if (!items.length) return '';
    var done = items.filter(function (i) { return i.done; }).length;
    var state = done >= items.length ? '다 챙겼어요 ✓' : done ? done + '/' + items.length : '';
    return '<div class="prep-row">' +
      '<div class="prep-label">🎒 준비물' + (state ? ' <b>' + state + '</b>' : '') + '</div>' +
      '<div class="prep-chips">' + items.map(function (it) {
        return '<button type="button" class="prep-chip' + (it.done ? ' done' : '') + '" data-act="prep-check" data-ev="' + e.id + '" data-id="' + esc(it.id) + '" aria-pressed="' + (it.done ? 'true' : 'false') + '">' +
          '<span class="prep-box" aria-hidden="true">' + (it.done ? '✓' : '') + '</span>' + esc(it.text) + '</button>';
      }).join('') + '</div>' +
    '</div>';
  }

  function evItemHTML(e, compact) {
    var color = memberColor(e.member);
    var type = eventTypeInfo(e.type);
    return '<div class="ev-item ' + color + ' ev-' + e.type + '">' +
      '<div class="ev-main">' +
        '<div class="ev-title">' + esc(e.title) + '</div>' +
        '<div class="ev-meta">' +
          '<span class="badge ' + color + '">' + esc(memberName(e.member)) + '</span>' +
          '<span class="ev-type">' + type.emoji + ' ' + esc(type.label) + '</span>' +
          '<span>' + (compact ? UI.shortDateKo(e.date) : '') + (e.time ? ' ' + esc(e.time) : '') + '</span>' +
          (e.note ? '<span>· ' + esc(e.note) + '</span>' : '') +
        '</div>' +
        eventPrepHTML(e, compact) +
      '</div>' +
      '<span class="ev-dday' + (dday(e.date) === '오늘' ? ' today' : '') + '">' + dday(e.date) + '</span>' +
      (S.mode === 'parent' && !compact
        ? '<button type="button" class="icon-btn" data-act="del-event" data-id="' + e.id + '" aria-label="일정 삭제">🗑</button>' : '') +
    '</div>';
  }

  function togglePrep(evId, itemId) {
    var ev = S.events.filter(function (e) { return e.id === evId; })[0];
    if (!ev || !Array.isArray(ev.items)) return;
    var it = ev.items.filter(function (x) { return x.id === itemId; })[0];
    if (!it) return;
    it.done = it.done ? 0 : Date.now();
    save();
    render({ keepScroll: true });
    if (it.done) UI.toast('챙겼어요! ' + it.text + ' ✓', { emoji: '🎒', kind: 'good', duration: 1600 });
  }

  /* 예전에 저장된 칭찬 기록도 아이에 맞는 문구로 보여 줍니다 (이준은 형) */
  function praiseLogLabel(l) {
    var text = String((l && l.item) || '');
    if (l && l.childId === 'ijun') text = text.replace(/동생/g, '형');
    return text;
  }

  function recentLogsHTML(limit) {
    var list = S.praiseLog.slice().sort(function (a, b) { return b.ts - a.ts; });
    if (!list.length) {
      return '<div class="empty"><span class="big">🌱</span>아직 칭찬 기록이 없어요.<br>칭찬·별 빼기를 하면 여기에 차곡차곡 쌓여요.</div>';
    }
    return '<div class="log-list">' + list.slice(0, limit).map(function (l) {
      var kid = childById(l.childId);
      var isMinus = l && l.kind === 'minus';
      /* v98 기록은 taken 하나만 있으므로 보유 별에서 뺀 것으로 봅니다 */
      var cutStars = isMinus
        ? Math.max(0, Math.floor(Number(l.takenStars != null ? l.takenStars : (l.taken != null ? l.taken : 0)) || 0))
        : 0;
      var cutFed = isMinus ? Math.max(0, Math.floor(Number(l.takenFed) || 0)) : 0;
      var cut = isMinus ? cutStars + cutFed : Math.max(0, Math.floor(Number(l.star) || 0));
      return logItemHTML({
        emoji: l.emoji || (isMinus ? '➖' : '⭐'),
        main: '<b>' + esc(kid ? kid.name : '아이') + '</b> ' + (isMinus ? '별 빼기 · ' : '칭찬 · ') + esc(praiseLogLabel(l)) +
          (isMinus
            ? (cut
                ? ' <span class="l-cut">별 -' + cut + '</span>' +
                  (cutFed ? ' <span class="l-where">(가진 별 ' + cutStars + ' · 포켓몬 ' + cutFed + ')</span>' : '')
                : ' <span class="l-where">뺀 별이 없어요</span>')
            : (cut > 1 ? ' <span class="l-gain">별 +' + cut + '</span>' : '')),
        by: l.by ? ' · ' + esc(l.by) : '',
        ts: l.ts,
        /* 칭찬·별 빼기 취소는 부모님 모드에서만 보여요 (아이 모드에는 없음) */
        trail: S.mode === 'parent'
          ? '<button type="button" class="log-cancel" data-act="cancel-praise" data-id="' + esc(l.id) + '" aria-label="' +
            esc(kid ? kid.name : '아이') + ' ' + (isMinus ? '별 빼기' : '칭찬') + ' 취소">취소</button>'
          : ''
      });
    }).join('') + '</div>';
  }

  function logItemHTML(o) {
    return '<div class="log-item">' +
      '<span>' + (o.emoji || '•') + '</span>' +
      '<div class="l-main">' + o.main + (o.by || '') + '</div>' +
      '<span class="l-time">' + UI.ago(o.ts) + '</span>' +
      (o.trail || '') +
    '</div>';
  }

  /* ================= 루틴 ================= */
  function timeBannerHTML() {
    var h = new Date().getHours();
    var mood, art, title, sub;
    if (h >= 5 && h < 11) {
      mood = 'morning'; art = Art.morningArt(); title = '아침 루틴';
      sub = '따뜻한 해처럼 기분 좋게 시작해요';
    } else if (h >= 11 && h < 17) {
      mood = 'day'; art = Art.dayArt(); title = '낮 루틴';
      sub = '하나씩 차근차근 해 보아요';
    } else if (h >= 17 && h < 22) {
      mood = 'evening'; art = Art.nightArt(); title = '저녁 루틴';
      sub = '달님이 지켜보고 있어요, 하나씩!';
    } else {
      mood = 'night'; art = Art.nightArt(); title = '밤 루틴';
      sub = '이제 곧 잘 시간이에요';
    }
    var today = todayKey();
    var pills = D.children.map(function (c) {
      var st = routineStats(c.id, today);
      return '<span class="tb-pill">' + c.emoji + ' ' + esc(c.name) + ' ' + st.done + '/' + st.total + '</span>';
    }).join('');
    return '<div class="time-banner ' + mood + '">' + art +
        '<div class="tb-text"><b>' + title + '</b>' +
          '<span>' + esc(UI.dateKo(today)) + ' · ' + sub + '</span></div>' +
        '<div class="tb-right">' + pills + '</div>' +
      '</div>';
  }

  function renderRoutine() {
    /* 🧹 정리시간이 켜져 있으면 '할 일' 탭은 정리 화면으로 동작해요 */
    if (tidyActive) return renderTidyInline();
    /* ☀️ 등교 시작이 켜져 있으면 '할 일' 탭은 등교 화면으로만 동작해요 */
    if (schoolActive) return renderSchoolInline();
    /* 2026-11-19 확정: 시간대 배너 · 정리시간 바 · 전체/아침/저녁 필터를 모두 걷어내고
       민국(왼쪽) · 이준(오른쪽) 카드(아침+저녁 전체)만 바로 보이게 했습니다. */
    routineSlot = 'all';
    return morningLockStripHTML() +
      '<div class="duo-grid">' + D.children.map(routineKidCardHTML).join('') + '</div>' +
      '<div class="lock-note">🔒 완료한 일은 부모님 모드에서 되돌릴 수 있어요. 완료할 때마다 별 ⭐ 1개가 쌓여요.</div>';
  }

  function routineGroupHTML(c, title, emoji, list, slotKey) {
    if (!list.length) {
      return S.mode === 'parent'
        ? '<div class="routine-group"><div class="rg-head"><span class="ico">' + emoji + '</span>' + esc(title) + '</div>' +
            '<div class="empty notice-empty" style="padding:10px">아직 ' + esc(title) + ' 할 일이 없어요. <b>＋ 할 일 추가</b>로 넣어 보세요.</div></div>'
        : '';
    }
    var today = todayKey();
    var parent = S.mode === 'parent';
    /* 아이 모드에서 마감 시각이 지나면 아침 체크는 잠금 (부모님 모드는 그대로) */
    var locked = slotKey === 'morning' && morningLocked();
    var doneCnt = list.filter(function (i) { return isDone(i.id, today); }).length;
    return '<div class="routine-group' + (locked ? ' rg-locked' : '') + '">' +
      '<div class="rg-head"><span class="ico">' + emoji + '</span>' + esc(title) +
        ' <span class="badge mint" style="margin-left:4px">' + doneCnt + '/' + list.length + '</span>' +
        (locked ? '<span class="badge lock" style="margin-left:4px">🔒 ' + esc(morningDeadlineText()) + ' 마감</span>' : '') +
      '</div>' +
      '<div class="routine-list">' + list.map(function (i) {
        var done = isDone(i.id, today);
        var noStar = !!i.noStar;   /* 알림장 체크처럼 별 없는 항목 */
        var noStarTag = noStar ? '<span class="r-nostar">별 없음</span>' : '';
        var ts = done ? S.routine[today][i.id] : null;
        /* 부모님 모드에서만 카드 아래 구석에 ✏️ 고치기 · 🗑️ 지우기 */
        var edit = parent
          ? '<button type="button" class="r-edit" data-act="routine-edit" data-child="' + c.id + '" data-item="' + i.id + '" aria-label="' + esc(i.label) + ' 고치기" title="할 일 고치기">✏️</button>'
          : '';
        var del = parent
          ? '<button type="button" class="r-del" data-act="routine-del" data-child="' + c.id + '" data-item="' + i.id + '" aria-label="' + esc(i.label) + ' 지우기" title="목록에서 지우기">🗑️</button>'
          : '';
        if (done) {
          return '<div class="routine-item done">' +
              '<span class="r-emoji">' + i.emoji + '</span>' +
              '<span class="r-label">' + esc(i.label) + noStarTag +
                '<span class="r-time">' + (ts ? UI.timeKo(ts) + ' 완료' : '완료') + '</span></span>' +
              (parent
                ? '<button type="button" class="icon-btn" data-act="routine-undo" data-child="' + c.id + '" data-item="' + i.id + '" aria-label="되돌리기">↩</button>' : '') +
              '<span class="routine-check on" aria-label="완료함">✓</span>' +
              edit + del +
            '</div>';
        }
        if (locked) {
          return '<button type="button" class="routine-item locked" data-act="morning-locked" data-child="' + c.id + '" data-item="' + i.id + '">' +
              '<span class="r-emoji">' + i.emoji + '</span>' +
              '<span class="r-label">' + esc(i.label) + noStarTag + '</span>' +
              '<span class="routine-check lock" aria-hidden="true">🔒</span>' +
            '</button>';
        }
        if (parent) {
          return '<div class="routine-item">' +
              '<button type="button" class="r-main" data-act="routine-check" data-child="' + c.id + '" data-item="' + i.id + '">' +
                '<span class="r-emoji">' + i.emoji + '</span>' +
                '<span class="r-label">' + esc(i.label) + noStarTag + '</span>' +
              '</button>' +
              '<button type="button" class="routine-check" data-act="routine-check" data-child="' + c.id + '" data-item="' + i.id + '" aria-label="' + esc(i.label) + ' 완료"></button>' +
              edit + del +
            '</div>';
        }
        return '<button type="button" class="routine-item" data-act="routine-check" data-child="' + c.id + '" data-item="' + i.id + '">' +
            '<span class="r-emoji">' + i.emoji + '</span>' +
            '<span class="r-label">' + esc(i.label) + noStarTag + '</span>' +
            '<span class="routine-check" aria-hidden="true"></span>' +
          '</button>';
      }).join('') + '</div>' +
    '</div>';
  }

  function routineKidCardHTML(c) {
    var today = todayKey();
    var items = routineItems(c.id);
    var st = routineStats(c.id, today);
    var pct = st.total ? Math.round(st.done / st.total * 100) : 0;
    var body = '';
    if (routineSlot === 'all' || routineSlot === 'morning') body += routineGroupHTML(c, '아침', '☀️', items.morning, 'morning');
    if (routineSlot === 'all' || routineSlot === 'evening') body += routineGroupHTML(c, '저녁', '🌙', items.evening, 'evening');
    return '<div class="card routine-kid ' + c.color + '">' +
      '<div class="rk-head">' +
        kidAvaHTML(c) +
        '<strong>' + esc(c.name) + '</strong>' +
        '<span class="badge sun">⭐ ' + (S.stars[c.id] || 0) + '</span>' +
        '<span class="rk-spacer"></span>' +
        '<span class="rk-done">' + st.done + '/' + st.total + ' · ' + pct + '%</span>' +
      '</div>' +
      '<div class="progress" style="margin-top:9px"><i style="width:' + pct + '%"></i></div>' +
      body +
      (S.mode === 'parent'
        ? '<button type="button" class="btn btn-soft btn-sm routine-add-btn" data-act="add-routine" data-child="' + c.id + '">＋ ' + esc(c.name) + ' 할 일 추가</button>'
        : '') +
    '</div>';
  }

  /* 부모님 확인 곱셈 문제 (매번 새 문제) — 아이 모드 → 부모님 모드 전환에만 씁니다 */
  function askQuiz(onPass, subHTML) {
    var a = 0, b = 0, product = 0;

    function makeQuestion() {
      var A = [6, 7, 8, 9, 12, 13, 14, 16, 17, 18, 19, 21, 23, 24];
      var B = [3, 4, 5, 6, 7, 8, 9];
      var na, nb, tries = 0;
      do {
        na = A[Math.floor(Math.random() * A.length)];
        nb = B[Math.floor(Math.random() * B.length)];
        tries++;
      } while (tries < 30 && na * nb < 40);
      a = na; b = nb; product = a * b;
    }
    makeQuestion();

    var m = UI.modal({
      title: '부모님 확인 문제',
      bodyHTML: '<div class="quiz-box" id="quizBox">' +
          '<p class="quiz-sub">' + (subHTML || '부모님 확인이 필요해요.') + '</p>' +
          '<div class="quiz-q" id="quizQ"></div>' +
          '<input class="quiz-input" id="quizInput" type="text" inputmode="numeric" autocomplete="off" aria-label="정답">' +
          '<p class="quiz-wrong" id="quizWrong"></p>' +
        '</div>',
      actions: [
        { label: '확인', kind: 'primary' },
        { label: '다른 문제', kind: 'ghost' },
        { label: '취소', kind: 'ghost' }
      ],
      onOpen: function (wrap, close) {
        var qEl = wrap.querySelector('#quizQ');
        var inEl = wrap.querySelector('#quizInput');
        var wEl = wrap.querySelector('#quizWrong');
        var box = wrap.querySelector('#quizBox');
        var attempts = 0;

        function draw() { qEl.textContent = a + ' × ' + b + ' = ?'; }
        draw();

        function submit() {
          var v = (inEl.value || '').replace(/[^0-9]/g, '');
          if (!v) { wEl.textContent = '답을 입력해 주세요.'; return; }
          if (Number(v) === product) {
            close();
            onPass();
            return;
          }
          attempts++;
          box.classList.remove('shake');
          void box.offsetWidth;
          box.classList.add('shake');
          inEl.value = '';
          if (attempts >= 3) {
            wEl.textContent = '부모님과 함께 다시 해 볼까요?';
            setTimeout(function () { close(); }, 900);
            return;
          }
          wEl.textContent = '아쉬워요! 새 문제로 다시 해 보세요.';
          makeQuestion();
          draw();
        }

        inEl.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') { e.preventDefault(); submit(); }
        });
        wrap.querySelectorAll('[data-action-index]')[0].addEventListener('click', function (e) {
          e.stopImmediatePropagation();
          e.preventDefault();
          submit();
        });
        wrap.querySelectorAll('[data-action-index]')[1].addEventListener('click', function (e) {
          e.stopImmediatePropagation();
          e.preventDefault();
          inEl.value = '';
          wEl.textContent = '';
          makeQuestion();
          draw();
        });
        setTimeout(function () { inEl.focus(); }, 120);
      }
    });
    return m;
  }

  function completeRoutine(childId, itemId, quiet) {
    var today = todayKey();
    /* 아이 모드에서 마감 시각이 지난 뒤에는 아침 별을 주지 않습니다 */
    if (morningLocked() && morningItemIds(childId).indexOf(itemId) >= 0) {
      morningLockToast();
      return;
    }
    var noStar = isNoStarItem(childId, itemId);   /* 알림장 체크처럼 별 없는 항목 */
    var item = routineItemById(childId, itemId);
    S.routine[today] = S.routine[today] || {};
    if (S.routine[today][itemId]) return;
    S.routine[today][itemId] = Date.now();
    if (!noStar) S.stars[childId] = (S.stars[childId] || 0) + 1;
    save();
    render({ keepScroll: true });

    var st = routineStats(childId, today);
    var key = today + ':' + childId;
    /* quiet: 등교 화면의 큰 그림 카드는 카드 자체가 ✓로 바뀌므로 알림을 띄우지 않아요
       (미션 성공 화면이 알림에 가려지지 않게) */
    if (noStar) {
      if (!quiet) UI.toast((item ? item.label : '체크') + ' 완료!', { emoji: '✅', kind: 'good', duration: 1800 });
    } else if (st.done >= st.total && !S.celebrated[key]) {
      S.celebrated[key] = true;
      save();
      if (!quiet) {
        UI.confetti(46);
        UI.toast('오늘 루틴을 모두 마쳤어요! 별 ' + starredDoneCount(childId, today) + '개 획득 ⭐', { emoji: '🎉', kind: 'good', duration: 3600 });
      }
    } else if (!quiet) {
      UI.toast('별 1개를 받았어요! ⭐', { emoji: '✅', kind: 'good' });
    }
  }

  /* ⭐ 별 돌려받기 — 보유 별에서 먼저 빼고, 모자라면 키우는 포켓몬에게 먹인 별에서 이어서 뺀다.
     부모님이 잘못 누른 별을 되돌릴 때 '실제로 나간 별'이 같이 사라지도록 하는 장치예요.
     포켓몬 단계·레벨은 먹인 별(fed)에서 다시 계산되니, 단계를 넘게 빠지면
     저절로 이전 단계로 내려가고 경험치도 그 만큼 이어집니다. */
  function spendStars(childId, n) {
    n = Math.max(0, Math.floor(Number(n) || 0));
    var out = { held: 0, pokemon: 0 };
    if (!n) return out;
    var have = Math.max(0, Math.floor(S.stars[childId] || 0));
    out.held = Math.min(have, n);
    S.stars[childId] = have - out.held;
    var rest = n - out.held;
    if (rest > 0) {
      var p = pkOf(childId);
      var fed = Math.max(0, Math.floor(p.fed));
      out.pokemon = Math.min(rest, fed);
      p.fed = fed - out.pokemon;
    }
    return out;
  }
  function takeStarsNote(childId, n) {
    var r = spendStars(childId, n);
    var name = childById(childId).name;
    if (r.pokemon > 0) {
      UI.toast(r.held > 0
          ? name + ' 보유 별 ' + r.held + '개가 모자라 포켓몬에게 먹인 별에서 ' + r.pokemon + '개도 뺐어요'
          : name + ' 보유 별이 없어 포켓몬에게 먹인 별에서 ' + r.pokemon + '개 뺐어요',
        { emoji: '⚡', kind: 'warn', duration: 3400 });
    }
    return r;
  }

  function undoRoutine(childId, itemId) {
    if (!needParent()) return;
    var today = todayKey();
    if (S.routine[today] && S.routine[today][itemId]) {
      delete S.routine[today][itemId];
      if (!isNoStarItem(childId, itemId)) takeStarsNote(childId, 1);   /* 별 없는 항목은 그대로 */
      var key = today + ':' + childId;
      delete S.celebrated[key];
      /* ☀️ 등교 준비 항목을 풀어서 '다 못 한' 상태가 되면 그날 받은 보너스 별도 회수 */
      var wasPrep = schoolPrepItems(childId).some(function (i) { return i.id === itemId; });
      var back = wasPrep ? revokeSchoolBonus(childId) : 0;
      /* v105: 둘 다 완료가 풀리면 두 아이가 받았던 '둘 다 완료' 추가 별도 함께 회수
         (다른 아이가 아직 4개를 다 마쳤다면 그 아이의 개인 보너스는 그대로 남습니다) */
      var backBoth = wasPrep ? revokeSchoolBothBonus() : 0;
      save();
      render({ keepScroll: true });
      if (back > 0) {
        UI.toast(childById(childId).name + ' 등교 준비가 풀려서 보너스 별 ' + back + '개' +
          (backBoth > 0 ? '와 둘 다 완료 별 ' + backBoth + '개씩' : '') + '도 함께 회수했어요',
          { emoji: '↩️', kind: 'warn', duration: 3600 });
      } else if (backBoth > 0) {
        UI.toast('둘 다 완료가 풀려서 추가 별 ' + backBoth + '개씩도 함께 회수했어요',
          { emoji: '↩️', kind: 'warn', duration: 3200 });
      } else {
        UI.toast('완료를 되돌렸어요');
      }
    }
  }

  /* 칭찬 항목 문구: 아이마다 다를 수 있어요 (이준은 형, 민국은 동생) */
  function praiseLabel(item, childId) {
    if (item && item.labels && item.labels[childId]) return item.labels[childId];
    return item ? item.label : '';
  }

  /* ---------------- ⭐ 칭찬 · 별 빼기 항목 목록 ----------------
     부모님이 고친 목록은 state.praiseCfg 에 저장되어 Firestore 로 함께 동기화됩니다.
     저장된 목록이 없으면(null) data.js 기본값을 그대로 씁니다 — 예전 가족 문서도 그대로 열려요. */
  function praiseItemStar(it) {
    var n = Math.floor(Number(it && it.star));
    if (!isFinite(n) || n < 1) n = 1;
    return Math.min(10, n);
  }
  /* ---------------- 적용 대상 (둘 다 / 민국이만 / 이준이만 · v103) ----------------
     항목마다 target 하나를 가집니다 — 'both'(기본) · 'minguk' · 'ijun'.
     target 이 없는 예전 항목은 'both' 로 읽혀서 민국·이준 두 카드에 그대로 나옵니다. */
  function praiseTargetOf(it) {
    var t = it && it.target;
    return (t === 'minguk' || t === 'ijun') ? t : 'both';
  }
  function praiseTargetTitle(t) {            /* '둘 다' · '민국' · '이준' */
    if (t !== 'minguk' && t !== 'ijun') return '둘 다';
    var k = childById(t);
    return k ? k.name : '아이';
  }
  function praiseTargetOnly(t) {             /* '둘 다' · '민국이만' · '이준이만' */
    if (t !== 'minguk' && t !== 'ijun') return '둘 다';
    var k = childById(t);
    if (!k) return '둘 다';
    var code = k.name.charCodeAt(k.name.length - 1) - 0xAC00;
    var hasFinal = code >= 0 && (code % 28) !== 0;   /* 받침이 있으면 '이만', 없으면 '만' */
    return k.name + (hasFinal ? '이만' : '만');
  }
  function praiseApplies(it, childId) {
    var t = praiseTargetOf(it);
    return t === 'both' || t === childId;
  }
  function praiseItemsFor(kind, childId) {   /* 그 아이 카드에 보여 줄 항목만 */
    return praiseList(kind).filter(function (it) { return praiseApplies(it, childId); });
  }
  function praiseListCopy(it) {
    var o = { id: it.id, label: it.label, emoji: it.emoji, star: praiseItemStar(it), target: praiseTargetOf(it) };
    if (it.labels) o.labels = Object.assign({}, it.labels);
    return o;
  }
  function praiseList(kind) {
    var isMinus = kind === 'minus';
    var cfg = S && S.praiseCfg;
    var key = isMinus ? 'minus' : 'plus';
    if (cfg && Array.isArray(cfg[key])) return cfg[key];
    var defs = isMinus ? (D.praiseMinusItems || []) : (D.praiseItems || []);
    return defs.map(function (it) { return praiseListCopy(it); });
  }
  function ensurePraiseCfg() {
    if (!S.praiseCfg || typeof S.praiseCfg !== 'object') S.praiseCfg = {};
    if (!Array.isArray(S.praiseCfg.plus)) S.praiseCfg.plus = praiseList('plus').map(praiseListCopy);
    if (!Array.isArray(S.praiseCfg.minus)) S.praiseCfg.minus = praiseList('minus').map(praiseListCopy);
    return S.praiseCfg;
  }
  function praiseItemById(kind, itemId) {
    return praiseList(kind).filter(function (i) { return i.id === itemId; })[0] || null;
  }

  /* ================= 칭찬 ================= */
  function renderPraise() {
    var total = 0;
    D.children.forEach(function (k) { total += (S.praiseCount[k.id] || 0); });
    if (S.mode !== 'parent') { praiseEdit.plus = false; praiseEdit.minus = false; }
    return '<div class="duo-grid">' + D.children.map(praiseKidCardHTML).join('') + '</div>' +
      (S.mode === 'parent' ? '' : '<div class="lock-note">🔒 칭찬과 별 빼기는 부모님 모드에서 할 수 있어요.</div>') +
      '<div class="card" style="margin-top:12px">' +
        cardHead('🧾', '최근 칭찬 기록', total ? '지금까지 ' + total + '번 칭찬했어요' : '칭찬한 만큼 차곡차곡') +
        recentLogsHTML(20) +
      '</div>';
  }

  /* ---------------- 부모님이 주고 빼는 자리에서 바로 고치기 (v102) ----------------
     섹션 헤더의 '✏️ 수정' 을 켜면 그 자리의 버튼들이 고치기 버튼으로 바뀝니다.
     화면 상태일 뿐이라 저장하지 않고, 부모님 모드에서만 켜집니다. */
  var praiseEdit = { plus: false, minus: false };

  function praiseSectionHeadHTML(kind) {
    var isMinus = kind === 'minus';
    var parent = S.mode === 'parent';
    var editing = parent && !!praiseEdit[kind];
    return '<div class="pm-head ' + (isMinus ? 'minus' : 'plus') + (editing ? ' editing' : '') + '">' +
      '<span aria-hidden="true">' + (isMinus ? '➖' : '⭐') + '</span> ' + (isMinus ? '별 빼기' : '칭찬') +
      (parent
        ? '<span class="rk-spacer"></span>' +
          '<button type="button" class="pm-head-btn" data-act="praise-item-add" data-kind="' + kind + '">＋ 추가</button>' +
          '<button type="button" class="pm-head-btn edit' + (editing ? ' on' : '') + '" data-act="praise-edit-toggle"' +
            ' data-kind="' + kind + '" aria-pressed="' + (editing ? 'true' : 'false') + '">' +
            (editing ? '✓ 완료' : '✏️ 수정') + '</button>'
        : '') +
    '</div>';
  }

  function praiseItemBtnHTML(c, kind, it) {
    var isMinus = kind === 'minus';
    var editing = S.mode === 'parent' && !!praiseEdit[kind];
    var n = praiseItemStar(it);
    var scope = praiseTargetOf(it);
    var act = editing ? 'praise-item-edit' : (isMinus ? 'praise-minus' : 'praise');
    /* ✏️ 수정 중에는 이 항목이 누구 것인지 배지로 보여 줍니다 (둘 다면 ✏️ 그대로) */
    var editBadge = scope === 'both'
      ? '<i class="pi-edit" aria-hidden="true">✏️</i>'
      : '<i class="pi-scope ' + esc(scope) + '" title="' + esc(praiseTargetOnly(scope)) + '">' +
        esc(praiseTargetTitle(scope)) + '</i>';
    return '<button type="button" class="praise-item' + (isMinus ? ' minus' : '') + (editing ? ' edit' : '') + '"' +
      ' data-act="' + act + '" data-child="' + c.id + '" data-item="' + esc(it.id) + '"' +
      (editing ? ' data-kind="' + kind + '"' : '') +
      ' aria-label="' + (scope === 'both' ? '' : esc(praiseTargetOnly(scope)) + ' · ') +
        esc(praiseLabel(it, c.id)) + ' ' + (editing ? '고치기' : (isMinus ? '별 빼기' : '칭찬하기')) + '">' +
      '<span aria-hidden="true">' + esc(it.emoji) + '</span>' +
      '<span class="pi-label">' + esc(praiseLabel(it, c.id)) + '</span>' +
      (editing
        ? editBadge
        : (isMinus ? '<i class="pi-cut">-' + n + '</i>' : (n > 1 ? '<i class="pi-gain">+' + n + '</i>' : ''))) +
      '</button>';
  }

  function praiseKidCardHTML(c) {
    /* 이 아이에게 보여 줄 항목만 — '둘 다' + 이 아이 전용(v103) */
    var plusItems = praiseItemsFor('plus', c.id);
    var minusItems = praiseItemsFor('minus', c.id);
    var parent = S.mode === 'parent';
    var plusHTML = '<div class="praise-plus">' + praiseSectionHeadHTML('plus') +
      (plusItems.length
        ? '<div class="praise-items">' + plusItems.map(function (p) { return praiseItemBtnHTML(c, 'plus', p); }).join('') + '</div>'
        : '<div class="pm-empty">' + (parent
            ? esc(c.name) + '에게 보여 줄 칭찬 항목이 없어요. 옆의 <b>＋ 추가</b>로 넣어 보세요.'
            : esc(c.name) + ' 칭찬 항목이 없어요.') + '</div>') +
      '</div>';
    var minusHTML = '<div class="praise-minus">' + praiseSectionHeadHTML('minus') +
      (minusItems.length
        ? '<div class="praise-items minus">' + minusItems.map(function (m) { return praiseItemBtnHTML(c, 'minus', m); }).join('') + '</div>'
        : '<div class="pm-empty">' + (parent
            ? esc(c.name) + '에게 보여 줄 별 빼기 항목이 없어요. 옆의 <b>＋ 추가</b>로 넣어 보세요.'
            : esc(c.name) + ' 별 빼기 항목이 없어요.') + '</div>') +
      '</div>';
    return '<div class="card praise-kid ' + c.color + '">' +
      '<div class="rk-head">' +
        kidAvaHTML(c) +
        '<strong>' + esc(c.name) + '</strong>' +
        '<span class="badge sun">⭐ ' + (S.stars[c.id] || 0) + '</span>' +
        '<span class="rk-spacer"></span>' +
        '<span class="badge rose">🏅 ' + (S.praiseCount[c.id] || 0) + '</span>' +
      '</div>' +
      plusHTML + minusHTML +
    '</div>';
  }

  /* ✏️ 수정 ↔ ✓ 완료 */
  function togglePraiseEdit(kind) {
    if (!needParent('항목 고치기는 부모님 모드에서 할 수 있어요')) return;
    var key = kind === 'minus' ? 'minus' : 'plus';
    praiseEdit[key] = !praiseEdit[key];
    render({ keepScroll: true });
    UI.toast(praiseEdit[key]
        ? '고칠 항목을 눌러 주세요 · 다 고치면 ✓ 완료'
        : '다 고쳤어요 · 이제 눌러서 별을 주고 뺄 수 있어요',
      { emoji: praiseEdit[key] ? '✏️' : '✅', duration: 2400 });
  }

  function addPraise(childId, itemId) {
    if (!needParent('칭찬은 부모님 모드에서 할 수 있어요')) return;
    var item = praiseItemById('plus', itemId);
    if (!item) return;
    var n = praiseItemStar(item);
    S.praiseLog.unshift({
      id: UI.uid('praise'), childId: childId, kind: 'plus', item: praiseLabel(item, childId),
      emoji: item.emoji, star: n, by: S.actor || '부모님', ts: Date.now()
    });
    S.stars[childId] = Math.max(0, Math.floor(S.stars[childId] || 0)) + n;
    S.praiseCount[childId] = (S.praiseCount[childId] || 0) + 1;
    save();
    render({ keepScroll: true });
    UI.confetti(14);
    UI.toast(childById(childId).name + '이를 칭찬했어요! 별 ⭐ ' + n + '개', { emoji: item.emoji, kind: 'good' });
  }

  /* ➖ 별 빼기 — 보유 별에서 먼저 빼고, 모자라면 키우는 포켓몬에게 먹인 별에서 이어서 뺍니다.
     0개 아래로는 내려가지 않고, 실제로 뺀 별은 보유 별(takenStars)·먹인 별(takenFed)로 나눠
     기록에 남겨 두어 취소하면 그 자리 그대로 돌려줍니다(v99). */
  function addPraiseMinus(childId, itemId) {
    if (!needParent('별 빼기는 부모님 모드에서 할 수 있어요')) return;
    var item = praiseItemById('minus', itemId);
    if (!item) return;
    var kid = childById(childId);
    if (!kid) return;
    var want = praiseItemStar(item);
    var r = spendStars(childId, want);   /* 보유 별에서 → 모자라면 포켓몬 먹인 별에서 */
    var takenStars = r.held, takenFed = r.pokemon;
    var taken = takenStars + takenFed;
    S.praiseLog.unshift({
      id: UI.uid('praise'), childId: childId, kind: 'minus', item: praiseLabel(item, childId),
      emoji: item.emoji, star: want, taken: taken, takenStars: takenStars, takenFed: takenFed,
      by: S.actor || '부모님', ts: Date.now()
    });
    save();
    render({ keepScroll: true });
    if (!taken) {
      UI.toast(kid.name + '은(는) 뺄 별이 없어 기록만 남겼어요 · ' + item.label, { emoji: '➖', kind: 'warn', duration: 3000 });
      return;
    }
    var where = takenFed
      ? (takenStars
          ? '가진 별 ' + takenStars + '개 + 포켓몬에게 먹인 별 ' + takenFed + '개'
          : '포켓몬에게 먹인 별에서 ' + takenFed + '개')
      : '가진 별에서 ' + takenStars + '개';
    UI.toast(kid.name + ' 별 ' + taken + '개를 뺐어요 · ' + item.label + ' (' + where +
      (taken < want ? ' · 뺄 별이 ' + (want - taken) + '개 모자라요' : '') + ')',
      { emoji: takenFed ? '⚡' : '➖', kind: 'warn', duration: 3600 });
  }

  /* 칭찬 취소 — 잘못 누른 칭찬 · 별 빼기를 되돌립니다.
     · 칭찬: 기록·칭찬 수를 되돌리고 그때 준 별도 함께 뺍니다(보유 별이 모자라면 먹인 별에서).
     · 별 빼기: 기록을 지우고 그때 실제로 뺐던 별을 그대로 돌려줍니다. */
  function cancelPraise(logId) {
    if (!needParent('칭찬 취소는 부모님 모드에서 할 수 있어요')) return;
    var idx = -1, i;
    for (i = 0; i < S.praiseLog.length; i++) {
      if (S.praiseLog[i] && S.praiseLog[i].id === logId) { idx = i; break; }
    }
    if (idx < 0) {
      UI.toast('이미 지운 기록이에요', { emoji: '🧾', duration: 1800 });
      render({ keepScroll: true });
      return;
    }
    var log = S.praiseLog[idx];
    var childId = log.childId;
    var kid = childById(childId);
    var name = kid ? kid.name : '아이';

    if (log.kind === 'minus') {
      S.praiseLog.splice(idx, 1);
      /* v98 기록은 taken 하나만 있으므로 그 값을 보유 별에서 뺀 것으로 봅니다 */
      var backStars = Math.max(0, Math.floor(Number(
        log.takenStars != null ? log.takenStars : (log.taken != null ? log.taken : 0)) || 0));
      var backFed = Math.max(0, Math.floor(Number(log.takenFed) || 0));
      S.stars[childId] = Math.max(0, Math.floor(Number(S.stars[childId]) || 0)) + backStars;
      if (backFed > 0) {
        var p = pkOf(childId);
        p.fed = Math.max(0, Math.floor(Number(p.fed) || 0)) + backFed;
      }
      save();
      render({ keepScroll: true });
      var backMsg;
      if (backFed > 0) {
        backMsg = backStars
          ? '가진 별 ' + backStars + '개 + 포켓몬에게 먹인 별 ' + backFed + '개를 돌려줬어요'
          : '포켓몬에게 먹인 별 ' + backFed + '개를 돌려줬어요';
      } else if (backStars > 0) {
        backMsg = '별 ' + backStars + '개를 돌려줬어요';
      } else {
        backMsg = '뺀 별은 없어 기록만 지웠어요';
      }
      UI.toast(name + ' 별 빼기를 취소했어요 · ' + backMsg,
        { emoji: '↩️', kind: 'warn', duration: 2800 });
      return;
    }

    var n = praiseItemStar({ star: log.star });
    S.praiseLog.splice(idx, 1);
    S.praiseCount[childId] = Math.max(0, (S.praiseCount[childId] || 0) - 1);
    var r = spendStars(childId, n);   /* 보유 별에서 → 모자라면 포켓몬 먹인 별에서 */
    save();
    render({ keepScroll: true });
    if (r.pokemon > 0) {
      UI.toast(name + ' 칭찬을 취소했어요 · 보유 별이 없어 포켓몬에게 먹인 별에서 ' + r.pokemon + '개 뺐어요',
        { emoji: '⚡', kind: 'warn', duration: 3600 });
    } else if (r.held > 0) {
      UI.toast(name + ' 칭찬을 취소했어요 · 별 ' + r.held + '개도 함께 뺐어요',
        { emoji: '↩️', kind: 'warn', duration: 2600 });
    } else {
      UI.toast(name + ' 칭찬을 취소했어요 · 뺄 별이 없어 기록만 지웠어요',
        { emoji: '↩️', kind: 'warn', duration: 2600 });
    }
  }

  /* ---------------- 항목 추가 · 고치기 · 빼기 ---------------- */
  var PRAISE_EMOJIS = ['🙌', '🙇', '💬', '🤝', '📚', '🧺', '🥗', '🤙', '📖', '💛', '✨', '🎉', '🏆', '🫶'];
  var PRAISE_MINUS_EMOJIS = ['🙊', '✋', '📢', '😠', '😭', '🙅', '💢', '🚫', '😤', '👊'];

  function savePraiseItem(kind, itemId, data) {
    if (!needParent('칭찬·별 빼기 항목은 부모님 모드에서 고칠 수 있어요')) return false;
    var isMinus = kind === 'minus';
    var label = String((data && data.label) || '').replace(/\s+/g, ' ').trim().slice(0, 16);
    if (!label) { UI.toast('문구를 적어 주세요', { emoji: '✏️', kind: 'warn' }); return false; }
    var emoji = String((data && data.emoji) || '').trim().slice(0, 8) || (isMinus ? '🙊' : '✨');
    var star = clampNum(data && data.star, 1, 10, 1);
    var target = praiseTargetOf({ target: data && data.target });
    var cfg = ensurePraiseCfg();
    var list = isMinus ? cfg.minus : cfg.plus;
    if (itemId) {
      var hit = list.filter(function (i) { return i.id === itemId; })[0];
      if (!hit) { UI.toast('항목을 찾지 못했어요', { emoji: '🔎', kind: 'warn' }); return false; }
      if (hit.label !== label) { hit.label = label; delete hit.labels; }
      hit.emoji = emoji;
      hit.star = star;
      hit.target = target;
      /* 문구를 그대로 두면 그 아이의 예전 문구(labels)는 그대로 살립니다 —
         문구를 바꿀 때만 위에서 labels 를 정리합니다. */
    } else {
      if (list.length >= 30) { UI.toast('항목은 30개까지 넣을 수 있어요', { emoji: '🧩', kind: 'warn' }); return false; }
      list.push({ id: UI.uid(isMinus ? 'pm' : 'pp'), label: label, emoji: emoji, star: star, target: target });
    }
    save();
    render({ keepScroll: true });
    return true;
  }

  function removePraiseItem(kind, itemId) {
    if (!needParent('칭찬·별 빼기 항목은 부모님 모드에서 고칠 수 있어요')) return;
    var isMinus = kind === 'minus';
    var item = praiseItemById(kind, itemId);
    if (!item) return;
    UI.confirm((isMinus ? '별 빼기' : '칭찬') + ' 항목을 뺄까요?',
        '“' + item.label + '”을(를) 목록에서 뺍니다.\n이미 남은 기록과 별은 그대로예요.', '빼기', 'danger')
      .then(function (ok) {
        if (!ok) return;
        var cfg = ensurePraiseCfg();
        if (isMinus) cfg.minus = cfg.minus.filter(function (i) { return i.id !== itemId; });
        else cfg.plus = cfg.plus.filter(function (i) { return i.id !== itemId; });
        save();
        render({ keepScroll: true });
        UI.toast('항목을 뺐어요', { emoji: '🗑️' });
      });
  }

  /* ---------------- 누구에게 보여 줄지 고르기 (v103) ---------------- */
  function praiseTargetSegHTML(sel) {
    var opts = [{ key: 'both', emoji: '', label: '둘 다' }];
    (D.children || []).forEach(function (k) { opts.push({ key: k.id, emoji: k.emoji || '', label: praiseTargetOnly(k.id) }); });
    return opts.map(function (o) {
      var on = o.key === sel;
      return '<button type="button" class="pt-btn' + (on ? ' on' : '') + '" data-ptarget="' + esc(o.key) + '"' +
        ' aria-pressed="' + (on ? 'true' : 'false') + '">' +
        (o.emoji ? '<span class="pt-emoji" aria-hidden="true">' + esc(o.emoji) + '</span>' : '') +
        esc(o.label) + '</button>';
    }).join('');
  }
  function praiseTargetHelp(t) {
    if (t !== 'minguk' && t !== 'ijun') return '민국·이준 두 아이 카드에 함께 보여요.';
    return praiseTargetTitle(t) + ' 카드에만 따로 보여요.';
  }
  function praiseLabelHelp(t, cur) {
    if (t !== 'minguk' && t !== 'ijun') {
      if (cur && cur.labels) {
        var otherNames = D.children.filter(function (k) { return cur.labels[k.id]; })
          .map(function (k) { return esc(k.name + '에게는 “' + cur.labels[k.id] + '”'); }).join(' · ');
        if (otherNames) return '바꾼 문구는 민국·이준 화면에 함께 보여요. (' + otherNames + '로 보이던 항목이에요)';
      }
      return '바꾼 문구는 민국·이준 두 아이 화면에 함께 보여요.';
    }
    var nm = esc(praiseTargetTitle(t));
    if (cur && cur.labels && cur.labels[t]) {
      return '바꾼 문구는 ' + nm + ' 카드에만 보여요. (원래 “' + esc(cur.labels[t]) + '”로 보이던 항목이에요)';
    }
    return '바꾼 문구는 ' + nm + ' 카드에만 보여요.';
  }

  function praiseItemModal(kind, itemId) {
    if (!needParent('칭찬·별 빼기 항목은 부모님 모드에서 고칠 수 있어요')) return;
    var isMinus = kind === 'minus';
    var cur = itemId ? praiseItemById(kind, itemId) : null;
    if (itemId && !cur) { UI.toast('항목을 찾지 못했어요', { emoji: '🔎', kind: 'warn' }); return; }
    var label0 = cur ? cur.label : '';
    var emoji0 = cur ? cur.emoji : (isMinus ? '🙊' : '✨');
    var star0 = praiseItemStar(cur || { star: 1 });
    var targetSel = cur ? praiseTargetOf(cur) : 'both';   /* 새 항목은 예전처럼 둘 다로 시작 */
    var emojis = isMinus ? PRAISE_MINUS_EMOJIS : PRAISE_EMOJIS;
    var starOpts = '';
    for (var n = 1; n <= 10; n++) {
      starOpts += '<option value="' + n + '"' + (n === star0 ? ' selected' : '') + '>' + n + '개</option>';
    }
    var labelNote = praiseLabelHelp(targetSel, cur);
    var actions = [];
    if (cur) {
      actions.push({
        label: '🗑️ 빼기', kind: 'danger', onClick: function (close) {
          close(null);
          /* 이 창을 닫은 뒤 기존 확인 창으로 한 번 더 물어봅니다 */
          setTimeout(function () { removePraiseItem(kind, itemId); }, 240);
        }
      });
    }
    actions.push({
      label: cur ? '저장' : '추가하기', kind: 'primary', onClick: function (close) {
        var label = (document.getElementById('piLabel') || {}).value || '';
        var emoji = (document.getElementById('piEmoji') || {}).value || '';
        var star = Number((document.getElementById('piStar') || {}).value || 1);
        if (!savePraiseItem(kind, itemId, { label: label, emoji: emoji, star: star, target: targetSel })) return false;
        UI.toast((isMinus ? '별 빼기' : '칭찬') + ' 항목을 ' + (cur ? '고쳤어요' : '넣었어요') + ' · ' + emoji + ' ' + label.trim() +
            (targetSel === 'both' ? '' : ' (' + praiseTargetOnly(targetSel) + ')'),
          { emoji: '✅', kind: 'good' });
      }
    });
    actions.push({ label: '취소', kind: 'ghost' });
    UI.modal({
      title: (cur ? '✏️ ' : '＋ ') + (isMinus ? '별 빼기' : '칭찬') + ' 항목',
      bodyHTML:
        '<div class="field"><label>문구 (아이 화면에 그대로 보여요)</label>' +
          '<input class="input pi-input" id="piLabel" maxlength="16" value="' + esc(label0) + '" placeholder="' +
            (isMinus ? '예: 욕을 했어요' : '예: 동생을 도와줬어요') + '" autocomplete="off">' +
          '<p class="help" id="piLabelHelp">' + labelNote + '</p>' +
        '</div>' +
        '<div class="field"><label>누구에게 보여 줄까요?</label>' +
          '<div class="pt-seg" role="group" aria-label="적용 대상">' + praiseTargetSegHTML(targetSel) + '</div>' +
          '<p class="help" id="piTargetHelp">' + praiseTargetHelp(targetSel) + '</p>' +
        '</div>' +
        '<div class="field"><label>이모지 (골라도 되고 직접 적어도 돼요)</label>' +
          '<div class="rt-emoji-row pm-emoji-row">' + emojis.map(function (e) {
            return '<button type="button" class="rt-emoji" data-emoji="' + e + '">' + e + '</button>';
          }).join('') + '</div>' +
          '<input class="input pi-input" id="piEmoji" maxlength="4" value="' + esc(emoji0) + '" style="margin-top:6px;text-align:center;font-size:20px">' +
        '</div>' +
        '<div class="field"><label>' + (isMinus ? '뺄 별 개수' : '줄 별 개수') + '</label>' +
          '<select class="select" id="piStar">' + starOpts + '</select>' +
          '<p class="help">' + (isMinus
            ? '누르면 이만큼 별을 뺏어요. 보유 별이 모자라면 0개까지만 줄고, 그만큼만 기록에 남아요.'
            : '누르면 이만큼 별이 쌓여요.') + '</p>' +
        '</div>',
      actions: actions,
      onOpen: function (wrap) {
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-emoji]');
          if (b) {
            e.preventDefault();
            var inp = document.getElementById('piEmoji');
            if (inp) inp.value = b.getAttribute('data-emoji');
            return;
          }
          var tb = e.target.closest('[data-ptarget]');
          if (!tb) return;
          e.preventDefault();
          var t = tb.getAttribute('data-ptarget') || 'both';
          targetSel = (t === 'minguk' || t === 'ijun') ? t : 'both';
          Array.prototype.forEach.call(wrap.querySelectorAll('[data-ptarget]'), function (btn) {
            var on = btn.getAttribute('data-ptarget') === targetSel;
            if (on) btn.classList.add('on'); else btn.classList.remove('on');
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          var th = document.getElementById('piTargetHelp');
          if (th) th.innerHTML = praiseTargetHelp(targetSel);
          var lh = document.getElementById('piLabelHelp');
          if (lh) lh.innerHTML = praiseLabelHelp(targetSel, cur);
        });
        setTimeout(function () {
          var l = document.getElementById('piLabel');
          if (l) l.focus();
        }, 120);
      }
    });
  }

  /* ================= 일정 ================= */
  function renderCalendar() {
    var cursor = calCursor;
    var year = cursor.getFullYear(), month = cursor.getMonth();
    var first = new Date(year, month, 1);
    var startDow = first.getDay();
    var start = new Date(year, month, 1 - startDow);
    var cells = [];
    for (var i = 0; i < 42; i++) {
      var d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      var key = UI.dateKey(d);
      var evs = eventsOn(key);
      var cls = 'cal-day';
      if (d.getMonth() !== month) cls += ' outside';
      if (key === todayKey()) cls += ' today';
      if (key === calSelected) cls += ' selected';
      cells.push('<button type="button" class="' + cls + '" data-act="pick-day" data-date="' + key + '">' +
        '<span class="cal-num">' + d.getDate() + '</span>' +
        '<span class="cal-dots">' + evs.slice(0, 3).map(function (e) {
          return '<i class="cal-dot ' + memberColor(e.member) + '"></i>';
        }).join('') + '</span>' +
        '</button>');
    }
    var dows = ['일', '월', '화', '수', '목', '금', '토'].map(function (w, i) {
      return '<div class="cal-dow ' + (i === 0 ? 'sun' : i === 6 ? 'sat' : '') + '">' + w + '</div>';
    }).join('');

    var sel = eventsOn(calSelected);
    var upcoming = upcomingEvents(8, 90);

    return '<div class="two-col">' +
      '<div class="card soft-sun">' +
        '<div class="cal-head">' +
          '<button type="button" class="icon-btn" data-act="cal-prev" aria-label="이전 달">‹</button>' +
          '<div class="cal-title">' + year + '년 ' + (month + 1) + '월</div>' +
          '<button type="button" class="icon-btn" data-act="cal-next" aria-label="다음 달">›</button>' +
          '<button type="button" class="btn btn-soft btn-sm" data-act="cal-today">오늘</button>' +
        '</div>' +
        '<div class="cal-grid">' + dows + cells.join('') + '</div>' +
        '<div style="display:flex;gap:8px;align-items:center;margin-top:12px;flex-wrap:wrap">' +
          '<strong style="font-size:13.5px">' + UI.dateKo(calSelected) + '</strong>' +
          '<span style="flex:1"></span>' +
          (S.mode === 'parent'
            ? '<button type="button" class="btn btn-primary btn-sm" data-act="add-event">＋ 일정·준비물</button>'
            : '<span class="badge lav">🔒 추가는 부모님 모드</span>') +
        '</div>' +
        '<div class="ev-list" style="margin-top:10px">' +
          (sel.length ? sel.map(function (e) { return evItemHTML(e, false); }).join('')
            : '<div class="empty"><span class="big">📭</span>이 날은 일정이 없어요.</div>') +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        cardHead('⏰', '다가오는 일정', '앞으로 3개월') +
        (upcoming.length ? '<div class="ev-list">' + upcoming.map(function (e) { return evItemHTML(e, false); }).join('') + '</div>'
          : '<div class="empty"><span class="big">🗓️</span>등록된 일정이 없어요.<br>달력에서 날짜를 고르고 추가해 보세요.</div>') +
      '</div>' +
    '</div>';
  }

  function addEventModal(presetDate) {
    if (!needParent('일정은 부모님 모드에서 추가할 수 있어요')) return;
    UI.modal({
      title: '📅 일정 · 준비물 추가',
      size: 'wide',
      bodyHTML:
        '<div class="field-row">' +
          '<div class="field"><label>누구 일정인가요?</label><select class="select" id="evMember">' +
            D.scheduleMembers.map(function (m) {
              return '<option value="' + m.id + '">' + esc(m.name) + '</option>';
            }).join('') + '</select></div>' +
          '<div class="field"><label>종류</label><select class="select" id="evType">' +
            D.eventTypes.map(function (t) {
              return '<option value="' + t.key + '">' + t.emoji + ' ' + esc(t.label) + '</option>';
            }).join('') + '</select></div>' +
        '</div>' +
        '<div class="field"><label>일정 이름</label><input class="input" id="evTitle" placeholder="예: 현장학습, 수영 대회"></div>' +
        '<div class="field-row">' +
          '<div class="field"><label>날짜</label><input class="input" id="evDate" type="date" value="' + (presetDate || calSelected) + '"></div>' +
          '<div class="field"><label>시간 (선택)</label><input class="input" id="evTime" type="time"></div>' +
        '</div>' +
        '<div class="field"><label>🎒 준비물 (한 줄에 하나씩)</label>' +
          '<textarea class="input" id="evItems" rows="4" placeholder="예: 실내화\n색종이\n물통"></textarea>' +
          '<p class="help">적어 두면 홈·달력 다가오는 일정에 <b>🎒 준비물</b> 칩으로 보이고, 챙길 때마다 누르면 체크돼요.</p>' +
        '</div>' +
        '<div class="field"><label>메모 (선택)</label><input class="input" id="evNote" placeholder="장소 등"></div>',
      actions: [
        {
          label: '추가하기', kind: 'primary', onClick: function (close) {
            var title = document.getElementById('evTitle').value.trim();
            var date = document.getElementById('evDate').value;
            if (!title) { UI.toast('일정 이름을 적어 주세요', { kind: 'warn' }); return false; }
            if (!date) { UI.toast('날짜를 골라 주세요', { kind: 'warn' }); return false; }
            var items = String((document.getElementById('evItems') || {}).value || '')
              .split('\n').map(function (s) { return s.trim(); }).filter(Boolean)
              .map(function (text) { return { id: UI.uid('prep'), text: text.slice(0, 30), done: 0 }; });
            S.events.push({
              id: UI.uid('ev'),
              title: title,
              date: date,
              time: document.getElementById('evTime').value || '',
              member: document.getElementById('evMember').value,
              type: (document.getElementById('evType') || {}).value || 'family',
              items: items,
              note: document.getElementById('evNote').value.trim(),
              createdBy: S.actor || '부모님',
              ts: Date.now()
            });
            calSelected = date;
            calCursor = UI.parseKey(date);
            save();
            close();
            render({ keepScroll: true });
            UI.toast(items.length ? '일정과 준비물을 추가했어요' : '일정을 추가했어요', { emoji: '📅', kind: 'good' });
          }
        },
        { label: '취소', kind: 'ghost' }
      ]
    });
  }

  function deleteEvent(id) {
    if (!needParent()) return;
    var ev = S.events.filter(function (e) { return e.id === id; })[0];
    if (!ev) return;
    UI.confirm('일정을 지울까요?', '“' + ev.title + '” (' + UI.shortDateKo(ev.date) + ') 일정을 삭제합니다.', '지우기', 'danger')
      .then(function (ok) {
        if (!ok) return;
        S.events = S.events.filter(function (e) { return e.id !== id; });
        save();
        render({ keepScroll: true });
        UI.toast('일정을 지웠어요');
      });
  }

  /* ================= 우체통 ================= */
  /* 편지 보내는 사람·받는 사람은 모드에 따라 달라요.
     · 아이 모드: 그 아이가 부모님께 → 보내는 사람 = 아이, 받는 사람 = 엄마/아빠
     · 부모님 모드: 엄마(아빠)가 아이에게 → 보내는 사람 = 엄마/아빠, 받는 사람 = 민국/이준 */
  function parentIdByActor() {
    var p = D.parents.filter(function (x) { return x.name === S.actor; })[0];
    return p ? p.id : D.parents[0].id;
  }
  function mailSenderId() {
    if (S.mode === 'parent') return mailParentPick || parentIdByActor();
    return mailSender;
  }
  function mailSenderList() { return S.mode === 'parent' ? D.parents : D.children; }
  function mailPickList() { return S.mode === 'parent' ? D.children : D.mailRecipients; }
  function mailPickId() { return S.mode === 'parent' ? mailKidRecipient : mailRecipient; }
  function isKidId(id) { return D.children.some(function (k) { return k.id === id; }); }
  /* 편지에 적힌 사람 id(아이·부모님 모두)를 이름·그림으로 풀어 줍니다 */
  function mailPerson(id) {
    var c = D.children.filter(function (k) { return k.id === id; })[0];
    if (c) return { id: c.id, name: c.name, emoji: c.emoji, color: c.color, kid: true };
    var p = D.parents.filter(function (x) { return x.id === id; })[0];
    if (p) return { id: p.id, name: p.name, emoji: p.emoji, color: p.color, kid: false };
    return { id: id || '', name: '가족', emoji: '👪', color: 'sun', kid: false };
  }
  /* 그 아이 방에 들어가는 편지 — 그 아이가 보낸 것과 그 아이에게 온 것 모두 */
  function mailInRoom(m, id) { return !!m && (m.fromId === id || m.toId === id); }

  /* 그 편지·답장 말풍선으로 이동하고 잠깐 반짝입니다 */
  function scrollToMailBubble(letterId, replyId) {
    var m = S.messages.filter(function (x) { return x.id === letterId; })[0];
    if (m && mailFilter !== 'all' && !mailInRoom(m, mailFilter)) {
      mailFilter = 'all';
      render({ keepScroll: true });
    }
    var rowId = 'mailrow-' + (replyId || letterId);
    var focus = function () {
      var el = document.getElementById(rowId);
      if (!el) return false;
      var r = el.getBoundingClientRect();
      var off = (r.top < 96 || r.bottom > window.innerHeight - 16);
      if (off) {
        try { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
        catch (e) { el.scrollIntoView(); }
      }
      el.classList.add('mail-flash');
      setTimeout(function () { el.classList.remove('mail-flash'); }, 1800);
      return true;
    };
    var ok = focus();
    if (ok) setTimeout(focus, 340);   /* 손글씨 종이 높이가 잡힌 뒤 한 번 더 맞춥니다 */
    return ok;
  }
  function renderMailbox() {
    /* 우체통을 열면 지금 모드로 받은 안 읽은 편지를 바로 읽음 처리 → 빨간 점·숫자 배지가 즉시 꺼져요 */
    var mine = unreadMine();
    if (mine.length) {
      mine.forEach(function (m) { m.read = true; });
      save();
    }

    var events = mailEvents();
    var senderId = mailSenderId();
    var pickId = mailPickId();
    var shown = events.filter(function (ev) {
      return mailFilter === 'all' ? true : (ev.letter && mailInRoom(ev.letter, mailFilter));
    });
    var isAll = mailFilter === 'all';
    var roomTitle = isAll ? '전체 가족방' : (childById(mailFilter).name + '와 나눈 편지');
    var roomSub = isAll
      ? '엄마·아빠·민국·이준이 한 방에서 시간순으로 이야기해요'
      : childById(mailFilter).name + '이 보내고 받은 편지와 답장을 모아 봐요';

    return (S.mode === 'parent' ? bannerComposeHTML() : '') +
      '<div class="mail-layout">' +
      '<div class="card soft-rose mail-compose-card">' +
        /* ✏️ 편지 쓰기 제목 오른쪽 빈자리에 보내는 사람(앞) → 받는 사람(뒤) 칩을 나란히 */
        '<div class="card-head mail-head">' +
          '<span class="ico">✏️</span>' +
          '<div class="mail-head-title"><h2>편지 쓰기</h2>' +
            '<div class="sub">' + (S.mode === 'parent' ? '부모님이 아이에게 마음을 보내요' : '손글씨로도, 그림으로도 보내요') + '</div></div>' +
          '<div class="mail-who">' +
            '<div class="mail-who-row"><span class="mail-who-label">보내는 사람</span>' +
              '<div class="mail-who-btns">' + mailSenderList().map(function (k) {
                var on = k.id === senderId;
                return '<button type="button" class="mail-who-btn sender' + (on ? ' active' : '') + '" data-act="pick-mail-sender" data-id="' + k.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
                  '<span class="mw-ico">' + (isKidId(k.id) ? kidAvaHTML(k, 'sm') : k.emoji) + '</span>' + esc(k.name) + '</button>';
              }).join('') + '</div>' +
            '</div>' +
            '<div class="mail-who-row"><span class="mail-who-label">받는 사람</span>' +
              '<div class="mail-who-btns">' + mailPickList().map(function (r) {
                var on = r.id === pickId;
                return '<button type="button" class="mail-who-btn recip' + (on ? ' active' : '') + '" data-act="pick-mail-recipient" data-id="' + r.id + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
                  '<span class="mw-ico">' + r.emoji + '</span>' + esc(r.name) + '</button>';
              }).join('') + '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        /* 넓은 화면: 왼쪽 글쓰기·음성·그림 / 오른쪽 손글씨 캔버스 (모바일은 위에서 아래로) */
        '<div class="mail-compose-grid">' +
          '<div class="mail-compose-left">' +
            /* 글 칸 + 🎤 한 묶음 — 말한 내용이 바로 위 칸에 적힙니다 */
            '<div class="mail-say">' +
              '<textarea class="input mail-text" id="mailText" maxlength="40" rows="2" placeholder="짧은 말도 함께 보낼 수 있어요 (선택)">' + esc(mailDraft) + '</textarea>' +
              '<button type="button" class="mic-btn" id="mailMic" data-act="mail-mic" aria-pressed="false">' +
                '<span class="mic-ico" aria-hidden="true">🎤</span>' +
                '<span class="mic-text"><b>눌러서 말하기</b><small id="mailMicHint" aria-live="polite">말하면 위 칸에 그대로 적혀요</small></span>' +
              '</button>' +
            '</div>' +
            '<div class="mail-ornament"><span>🖼️ 그림 편지</span><small>골라서 보내요</small></div>' +
            '<div class="picto-grid">' + D.pictograms.map(function (p) {
              return '<button type="button" class="picto" data-act="pick-picto" data-id="' + p.id + '">' +
                '<span class="emoji">' + p.emoji + '</span>' + esc(p.label) + '</button>';
            }).join('') + '</div>' +
          '</div>' +
          '<div class="mail-compose-right">' +
            handLetterHTML() +
          '</div>' +
        '</div>' +
        '<div class="mail-compose-foot">' +
          '<span class="counter" id="mailCounter">' + mailDraftSummary() + '</span>' +
          '<button type="button" class="btn btn-rose" data-act="send-mail">편지 보내기 💌</button>' +
        '</div>' +
      '</div>' +

      '<div class="card mail-room">' +
        cardHead('📮', roomTitle, roomSub,
          '<span class="badge rose">' + shown.length + '개</span>') +
        '<div class="room-filter">' + roomFilterHTML() + '</div>' +
        (shown.length
          ? '<div class="chat-thread family">' + shown.map(function (ev) { return ev.html; }).join('') + '</div>'
          : '<div class="empty notice-empty"><span class="big">📭</span>' +
              (isAll ? '아직 가족방에 편지가 없어요.<br>아이가 그림 편지를 보내면 여기에 쌓여요.'
                     : childById(mailFilter).name + '의 편지가 아직 없어요.') + '</div>') +
        chatReplyBarHTML() +
      '</div>' +
    '</div>';
  }

  /* [전체 가족방] [민국] [이준] 필터 칩 */
  function roomFilterHTML() {
    var chips = [{ id: 'all', label: '전체 가족방', emoji: '💬' }].concat(D.children.map(function (c) {
      return { id: c.id, label: c.name, emoji: c.emoji };
    }));
    return chips.map(function (c) {
      var n = c.id === 'all' ? S.messages.length : S.messages.filter(function (m) { return mailInRoom(m, c.id); }).length;
      return '<button type="button" class="room-chip' + (mailFilter === c.id ? ' active' : '') + '" data-act="mail-filter" data-id="' + c.id + '" aria-pressed="' + (mailFilter === c.id ? 'true' : 'false') + '">' +
        '<span>' + c.emoji + '</span>' + esc(c.label) + '<i>' + n + '</i></button>';
    }).join('');
  }

  /* 전체 가족방: 모든 편지와 답장을 시간순으로 */
  function mailEvents() {
    var items = [];
    S.messages.forEach(function (m) {
      items.push({ ts: m.ts || 0, letter: m, html: letterBubbleHTML(m) });
      (m.replies || []).forEach(function (r) {
        items.push({ ts: r.ts || 0, letter: m, reply: r, html: replyBubbleHTML(m, r) });
      });
    });
    items.sort(function (a, b) { return a.ts - b.ts; });
    return items;
  }

  function parentFace(name) {
    return name === '아빠' ? '👨' : name === '엄마' ? '👩' : '👪';
  }

  function pictoChatChips(m) {
    return (m.pictos || []).map(function (id) {
      var p = D.pictograms.filter(function (x) { return x.id === id; })[0];
      return p ? '<span class="chat-picto"><span class="emoji">' + p.emoji + '</span>' + esc(p.label) + '</span>' : '';
    }).join('');
  }

  /* 아이가 보낸 그림 편지 (왼쪽 말풍선) + 바로 답장 버튼 */
  function letterBubbleHTML(m) {
    var from = mailPerson(m.fromId);
    var pictos = pictoChatChips(m);
    return '<div class="chat-row them" id="mailrow-' + esc(m.id) + '">' +
      '<span class="chat-ava ' + (from.kid ? from.color : 'parent') + '">' + from.emoji + '</span>' +
      '<div class="chat-col">' +
        '<div class="chat-meta"><b>' + esc(from.name) + '</b><span class="chat-arrow">→</span><span>' + esc(m.toName) + '</span>' +
          '<span class="chat-time">' + UI.ago(m.ts) + '</span></div>' +
        '<div class="chat-bubble them">' +
          (pictos ? '<div class="chat-pictos">' + pictos + '</div>' : '') +
          (m.hw
            ? '<button type="button" class="chat-hw-btn" data-act="view-hw" data-id="' + m.id + '" aria-label="손글씨 편지 크게 보기"><img class="chat-hw" src="' + m.hw + '" alt="' + esc(from.name) + '의 손글씨 편지" loading="lazy"></button>'
            : (m.hwDropped ? '<div class="chat-hw-gone">✍️ 손글씨 편지 (그림은 오래되어 정리했어요)</div>' : '')) +
          (m.text ? '<div class="chat-text">' + esc(m.text) + '</div>' : '') +
          '<button type="button" class="chat-speak" data-act="read-letter" data-id="' + m.id + '" aria-label="소리 내어 읽어주기" title="읽어주기">🔊</button>' +
        '</div>' +
        quickReplyRowHTML(m) +
      '</div>' +
    '</div>';
  }

  /* 말풍선 아래 빠른 답장 (부모님 모드) */
  function quickReplyRowHTML(m) {
    if (S.mode !== 'parent') return '';
    /* 답장은 아이가 보낸 편지에만 (내가 보낸 편지에 답장하지 않도록) */
    if (!isKidId(m.fromId)) return '';
    return '<div class="chat-quick">' + D.quickReplies.map(function (q) {
      return '<button type="button" class="qreply" data-act="quick-reply" data-id="' + m.id + '" data-text="' + esc(q.label) + '" data-emoji="' + esc(q.emoji) + '">' +
        q.emoji + ' ' + esc(q.label) + '</button>';
    }).join('') + '</div>';
  }

  /* 부모님 답장 (오른쪽 말풍선) — 엄마 → 민국 처럼 방향을 함께 */
  function replyBubbleHTML(m, r) {
    var kid = mailPerson(m && m.fromId);
    return '<div class="chat-row me" id="mailrow-' + esc(r.id) + '">' +
      '<div class="chat-col right">' +
        '<div class="chat-meta right"><span class="chat-time">' + UI.ago(r.ts) + '</span>' +
          '<b>' + esc(r.by) + '</b><span class="chat-arrow">→</span><span>' + esc(kid.name) + '</span></div>' +
        '<div class="chat-bubble me">' + (r.emoji && r.emoji !== '💬' ? r.emoji + ' ' : '') + esc(r.text) + '</div>' +
      '</div>' +
      '<span class="chat-ava parent">' + parentFace(r.by) + '</span>' +
    '</div>';
  }
  /* 가족방처럼 고정된 답장창 (지금 보고 있는 방의 가장 최근 편지에 답장) */
  function chatReplyBarHTML() {
    var all = S.messages.slice()
      .filter(function (m) {
        if (!isKidId(m.fromId)) return false;   /* 아이가 보낸 편지에만 답장 */
        return mailFilter === 'all' || mailInRoom(m, mailFilter);
      })
      .sort(function (a, b) { return (b.ts || 0) - (a.ts || 0); });
    var target = all[0] || null;
    if (!target) {
      return '<div class="chat-replybar"><p class="help">아이가 그림 편지를 보내면 여기서 바로 답장할 수 있어요.</p></div>';
    }
    if (S.mode !== 'parent') {
      return '<div class="chat-replybar"><p class="help">🔒 답장은 부모님 모드에서 보낼 수 있어요.</p></div>';
    }
    var from = mailPerson(target.fromId);
    return '<div class="chat-replybar">' +
      '<div class="crb-to">' + from.emoji + ' <b>' + esc(from.name) + '</b>의 마지막 편지에 답장해요 · <span>→ ' + esc(target.toName) + '</span></div>' +
      '<div class="chip-row crb-quick">' + D.quickReplies.map(function (q) {
        return '<button type="button" class="chip" data-act="quick-reply" data-id="' + target.id + '" data-text="' + esc(q.label) + '" data-emoji="' + esc(q.emoji) + '">' +
          q.emoji + ' ' + esc(q.label) + '</button>';
      }).join('') + '</div>' +
      '<div class="crb-input">' +
        '<input class="input" id="replyInput" maxlength="60" placeholder="답장을 적어 주세요">' +
        '<button type="button" class="btn btn-primary" data-act="send-reply" data-id="' + target.id + '">보내기</button>' +
      '</div>' +
    '</div>';
  }

  /* 🎤 말해서 쓰기 (Web Speech API, 한국어) */
  var micRec = null;
  var micOn = false;
  function mailMicToggle() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var btn = document.getElementById('mailMic');
    var hint = document.getElementById('mailMicHint');
    if (!SR) {
      UI.toast('이 브라우저는 말해서 쓰기를 지원하지 않아요. 글자로 적어 주세요', { emoji: '🎤', kind: 'warn', duration: 3400 });
      return;
    }
    if (micOn && micRec) { try { micRec.stop(); } catch (e) {} return; }
    var input = document.getElementById('mailText');
    var base = input ? (input.value || '') : '';
    try {
      micRec = new SR();
    } catch (e) {
      UI.toast('마이크를 쓸 수 없어요. 글자로 적어 주세요', { emoji: '🎤', kind: 'warn' });
      return;
    }
    micRec.lang = 'ko-KR';
    micRec.interimResults = true;
    micRec.continuous = false;
    micRec.maxAlternatives = 1;

    micRec.onstart = function () {
      micOn = true;
      if (btn) { btn.classList.add('on'); btn.setAttribute('aria-pressed', 'true'); }
      if (hint) hint.textContent = '듣고 있어요… 말해 주세요. (다시 누르면 끝)';
    };
    micRec.onresult = function (ev) {
      var said = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) said += ev.results[i][0].transcript;
      said = said.trim();
      if (!input || !said) return;
      input.value = ((base ? base + ' ' : '') + said).slice(0, 40);
    };
    micRec.onerror = function (ev) {
      var code = ev && ev.error;
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        UI.toast('마이크 사용을 하락해 주세요 (브라우저 설정)', { emoji: '🎤', kind: 'warn', duration: 3400 });
      } else if (code === 'no-speech') {
        UI.toast('말이 잘 안 들렸어요. 다시 해 볼까요?', { emoji: '🎤', kind: 'warn' });
      } else if (code !== 'aborted') {
        UI.toast('말해서 쓰기가 안 됐어요. 글자로 적어 주세요', { emoji: '🎤', kind: 'warn' });
      }
    };
    micRec.onend = function () {
      micOn = false;
      if (btn) { btn.classList.remove('on'); btn.setAttribute('aria-pressed', 'false'); }
      if (hint) hint.textContent = '말하면 위 칸에 그대로 적혀요';
    };
    try {
      micRec.start();
      UI.toast('듣고 있어요 🎤 또박또박 말해 주세요', { emoji: '🎤', duration: 2000 });
    } catch (e) {
      UI.toast('말해서 쓰기를 시작하지 못했어요', { emoji: '🎤', kind: 'warn' });
    }
  }

  /* 하단 한 줄: 지금 담긴 내용(그림·손글씨·글)을 알려 줍니다 */
  function mailDraftSummary() {
    var parts = [];
    var n = (window.__pictos || []).length;
    if (n) parts.push('그림 ' + n + '개');
    if (HW.ink) parts.push('손글씨');
    var t = ((document.getElementById('mailText') || {}).value || '').trim();
    if (t) parts.push('짧은 글');
    if (!parts.length) return '그림·글·손글씨를 한 번에 보내요';
    return parts.join(' · ') + ' 담았어요';
  }
  function refreshMailCounter() {
    var el = document.getElementById('mailCounter');
    if (el) el.textContent = mailDraftSummary();
  }

  function sendLetter() {
    var pictos = (window.__pictos || []).slice();
    var text = ((document.getElementById('mailText') || {}).value || '').trim();
    var hw = HW.ink ? hwExport() : '';
    if (!pictos.length && !text && !hw) {
      UI.toast('보낼 그림·글·손글씨 중 하나는 있어야 해요', { emoji: '💌', kind: 'warn' }); return;
    }
    var rec = mailPickList().filter(function (r) { return r.id === mailPickId(); })[0] || mailPickList()[0];
    var sender = mailPerson(mailSenderId());
    var letter = {
      id: UI.uid('letter'),
      fromId: sender.id, fromName: sender.name,
      toId: rec.id, toName: rec.name,
      pictos: pictos, text: text,
      ts: Date.now(), read: false, replies: []
    };
    if (hw) letter.hw = hw;                    /* 그려 둔 손글씨도 함께 첨부 */
    S.messages.unshift(letter);
    var newId = letter.id;
    window.__pictos = [];
    mailDraft = '';
    var tIn = document.getElementById('mailText');
    if (tIn) tIn.value = '';
    if (hw) {                                  /* 보낸 손글씨는 종이에서 지움 */
      HW.ink = false;
      hwEnsure();
      HW.dctx.fillStyle = '#FFFFFF';
      HW.dctx.fillRect(0, 0, HW_W, HW_H);
    }
    lastMsgAt = Date.now();
    save();
    render();
    scrollToMailBubble(newId);
    UI.confetti(18);
    UI.toast(rec.name + '에게 편지를 보냈어요', { emoji: '💌', kind: 'good' });
    /* 📲 가족 폰·패드 잠금화면 알림 */
    sendMailboxMessage('letter', { fromName: sender.name, toName: rec.name, text: text, count: pictos.length, hand: !!hw });
  }

  function sendReply(id, text, emoji) {
    if (!needParent('답장은 부모님 모드에서 보낼 수 있어요')) return;
    var m = S.messages.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    var t = (text || '').trim();
    var input = document.getElementById('replyInput');
    if (!t && input) t = input.value.trim();
    if (!t) { UI.toast('답장 내용을 적어 주세요', { kind: 'warn' }); return; }
    m.replies = m.replies || [];
    var reply = { id: UI.uid('reply'), by: S.actor || '부모님', text: t, emoji: emoji || '💬', ts: Date.now() };
    m.replies.push(reply);
    lastMsgAt = Date.now();
    save();
    render();
    scrollToMailBubble(m.id, reply.id);
    UI.toast('답장을 보냈어요', { emoji: '💬', kind: 'good' });
    /* 📲 가족 폰·패드 잠금화면 알림 */
    sendMailboxMessage('reply', { by: S.actor || '부모님', text: t, emoji: emoji || '💬', toName: m.fromName });
  }

  function readLetter(id) {
    var m = S.messages.filter(function (x) { return x.id === id; })[0];
    if (!m) return;
    var from = mailPerson(m.fromId);
    var words = (m.pictos || []).map(function (pid) {
      var p = D.pictograms.filter(function (x) { return x.id === pid; })[0];
      return p ? p.label : '';
    }).filter(Boolean).join(', ');
    var lead = m.hw ? '손글씨 편지예요. ' : '';
    UI.speak(from.name + (from.kid ? '이' : '가') + ' 보낸 편지. ' + lead + (words ? words + '. ' : '') + (m.text || ''));
    UI.toast(m.hw ? '손글씨 편지를 읽어줄게요' : '편지를 읽어줄게요', { emoji: '🔊' });
  }

  /* ================= 식판 · 약 · 성장 ================= */
  function renderHealth() {
    var today = todayKey();
    var c = childById(growthChild);
    var stats = mealStats(14);

    return '<div class="card soft-sun" style="margin-bottom:12px">' +
        '<div class="routine-head">' +
          '<strong style="font-size:15px">🍱 오늘의 식판 메뉴</strong>' +
          '<span style="flex:1"></span>' +
          '<span class="badge ' + (S.mode === 'parent' ? 'mint' : 'lav') + '">' + (S.mode === 'parent' ? '부모님이 기록해요' : '🔒 부모님 모드에서 기록') + '</span>' +
        '</div>' +
        '<p class="help" style="margin:6px 0 8px">메뉴는 두 아이가 같아요. 그릇을 눌러 오늘 음식을 골라 주세요.</p>' +
        trayMenuHTML(today) +
        quickMenuRowHTML() +
      '</div>' +

      '<div class="duo-grid" style="margin-bottom:12px">' +
        D.children.map(function (k) { return kidMealHTML(k, today); }).join('') +
      '</div>' +

      '<div class="two-col" style="margin-bottom:12px">' +
        '<div class="card">' +
          cardHead('🥗', '재료 통계', '최근 14일') +
          '<p class="help">잘 먹은 재료와 다음에 도전할 음식을 모아 봤어요.</p>' +
          '<div class="ingredient-cloud">' +
            (stats.eaten.length ? stats.eaten.map(function (x) {
              return '<span class="ing-chip">' + esc(x.name) + ' ' + x.count + '번</span>';
            }).join('') : '<span class="help">기록이 쌓이면 여기에 보여요.</span>') +
          '</div>' +
          (stats.challenge.length ? '<p class="help" style="margin-top:12px">다음에 도전!</p><div class="ingredient-cloud">' +
            stats.challenge.map(function (n) { return '<span class="ing-chip warn">' + esc(n) + '</span>'; }).join('') + '</div>' : '') +
          (stats.top.length ? '<p class="help" style="margin-top:12px">자주 나온 메뉴: ' +
            stats.top.map(function (x) { return esc(x.name) + ' ' + x.count + '번'; }).join(' · ') + '</p>' : '') +
        '</div>' +

        '<div class="card">' +
          cardHead('💊', '약 복용 체크', UI.dateKo(today), S.mode === 'parent' ? '<button type="button" class="btn btn-soft btn-sm" data-act="add-med">＋ 약 추가</button>' : '') +
          (S.meds.length ? '<div class="med-list">' + S.meds.map(function (md) {
            var done = !!(S.medLog[today] && S.medLog[today][md.id]);
            var timeLabel = (D.medTimes.filter(function (t) { return t.key === md.time; })[0] || {}).label || '';
            return '<div class="med-item' + (done ? ' done' : '') + '">' +
              '<div class="med-info"><div class="med-name">' + esc(md.name) + '</div>' +
                '<div class="med-meta">' + esc(md.memberName) + ' · ' + esc(timeLabel) + '</div></div>' +
              (done
                ? '<span class="badge mint">먹었어요 ' + UI.timeKo(S.medLog[today][md.id]).replace('오전 ', '').replace('오후 ', '') + '</span>' +
                  '<button type="button" class="icon-btn" data-act="med-undo" data-id="' + md.id + '" aria-label="되돌리기">↩</button>'
                : '<button type="button" class="btn btn-primary btn-sm" data-act="med-check" data-id="' + md.id + '">먹었어요</button>') +
              (S.mode === 'parent' ? '<button type="button" class="icon-btn" data-act="del-med" data-id="' + md.id + '" aria-label="약 삭제">🗑</button>' : '') +
            '</div>';
          }).join('') + '</div>'
            : '<div class="empty"><span class="big">💊</span>등록된 약이 없어요.' + (S.mode === 'parent' ? '<br>‘약 추가’로 등록해 주세요.' : '') + '</div>') +
        '</div>' +
      '</div>' +

      '<div class="health-bottom">' +
        '<div class="card soft-lav growth-card">' +
          '<div class="routine-head">' +
            '<strong style="font-size:15px">📏 키 · 몸무게</strong>' +
            D.children.map(function (k) {
              return '<button type="button" class="chip ' + k.color + (k.id === growthChild ? ' active' : '') + '" data-act="pick-growth-child" data-id="' + k.id + '">' +
                k.emoji + ' ' + esc(k.name) + '</button>';
            }).join('') +
            '<span style="flex:1"></span>' +
            '<div class="growth-toggle">' +
              '<button type="button" class="chip' + (growthMetric === 'height' ? ' active' : '') + '" data-act="growth-metric" data-metric="height">키</button>' +
              '<button type="button" class="chip' + (growthMetric === 'weight' ? ' active' : '') + '" data-act="growth-metric" data-metric="weight">몸무게</button>' +
            '</div>' +
            (S.mode === 'parent' ? '<button type="button" class="btn btn-soft btn-sm" data-act="add-growth">＋ 기록</button>' : '') +
          '</div>' +
          growthBlock(c, growthMetric) +
        '</div>' +
        shoppingCardHTML() +
      '</div>';
  }

  /* 오늘의 식판 메뉴 (두 아이 공통) */
  function trayMenuHTML(date) {
    var first = D.children[0].id;
    return '<div class="tray">' + D.traySlots.map(function (slot) {
      var st = slotOf(first, date, slot.key);
      var food = slotFood(st);
      var area = { rice: 'rice', soup: 'soup', side1: 's1', side2: 's2', side3: 's3' }[slot.key] || 's1';
      return '<div class="tray-slot ' + area + '">' +
        '<span class="slot-label">' + esc(slot.label) + '</span>' +
        '<button type="button" class="dish-btn" data-act="pick-dish" data-slot="' + slot.key + '">' +
          '<span class="dish">' + (food ? food.emoji : '➕') + '</span>' +
          '<span class="dish-name' + (food ? '' : ' none') + '">' + (food ? esc(food.name) : '음식 고르기') + '</span>' +
        '</button>' +
      '</div>';
    }).join('') + '</div>';
  }

  /* ⭐ 자주 쓰는 식판 퀵메뉴 (부모님이 등록·삭제) */
  function quickMenuRowHTML() {
    var list = (S && Array.isArray(S.mealQuick)) ? S.mealQuick : [];
    var parent = S.mode === 'parent';
    var head = '<div class="qm-head">' +
        '<strong>⭐ 퀵메뉴</strong>' +
        '<span class="qm-hint">' + (list.length ? '한 번 누르면 오늘 식판에 들어가요' : '자주 먹는 반찬·메뉴는 퀵메뉴로 저장해 두세요') + '</span>' +
      '</div>';
    var chips = list.map(function (q) {
      return '<span class="qm-item">' +
        '<button type="button" class="qm-chip" data-act="quick-use" data-id="' + esc(q.id) + '">' +
          '<span class="qm-emoji">' + esc(q.emoji) + '</span>' + esc(q.name) +
        '</button>' +
        (parent ? '<button type="button" class="qm-x" data-act="quick-del" data-id="' + esc(q.id) + '" aria-label="' + esc(q.name) + ' 퀵메뉴 지우기">✕</button>' : '') +
      '</span>';
    }).join('');
    var body;
    if (!list.length && !parent) {
      body = '<p class="help qm-empty">🔒 부모님 모드에서 자주 먹는 메뉴를 등록할 수 있어요.</p>';
    } else {
      var addBtns = parent
        ? '<button type="button" class="qm-add-chip once" data-act="dish-once">＋ 오늘만 넣기</button>' +
          '<button type="button" class="qm-add-chip quick" data-act="quick-add">＋ 퀵메뉴 등록</button>'
        : '';
      body = '<div class="qm-row">' + chips + addBtns + '</div>' +
        (parent
          ? '<p class="help qm-empty">🍽️ <b>오늘만 넣기</b>는 저장 없이 오늘 식판에만 · ⭐ <b>퀵메뉴 등록</b>은 저장해서 다음에도 한 번에</p>'
          : '');
    }
    return '<div class="qm-wrap">' + head + body + '</div>';
  }

  /* 아이 한 명의 먹은 정도 (두 아이 나란히) */
  function kidMealHTML(c, date) {
    var m = mealOf(c.id, date);
    var picked = (m.slots || []).filter(function (s) { return s.dishId; });
    var rows = D.traySlots.map(function (slot) {
      var st = slotOf(c.id, date, slot.key);
      var food = slotFood(st);
      if (!food) return '';
      return '<div class="mk-row' + (st.level && st.level !== 'none' ? ' eaten' : '') + '">' +
        '<div class="mk-dish"><span>' + food.emoji + '</span>' + esc(food.name) + '</div>' +
        '<div class="level-row">' + D.mealLevels.map(function (lv) {
          var active = st.level === lv.key;
          return '<button type="button" class="level-pill' + (active ? ' active' : '') + '" data-act="set-level" data-child="' + c.id + '" data-slot="' + slot.key + '" data-level="' + lv.key + '">' + esc(lv.label) + '</button>';
        }).join('') + '</div>' +
      '</div>';
    }).filter(Boolean);

    return '<div class="card meal-kid ' + c.color + '">' +
      '<div class="rk-head">' +
        kidAvaHTML(c) +
        '<strong>' + esc(c.name) + '</strong>' +
        '<span class="rk-spacer"></span>' +
        '<span class="badge mint">먹은 음식 ' + picked.length + '가지</span>' +
      '</div>' +
      (rows.length ? rows.join('') : '<div class="empty" style="margin-top:8px"><span class="big">🍽️</span>위에서 오늘 식판 메뉴를 골라 주세요.</div>') +
    '</div>';
  }

  function mealStats(days) {
    var out = { eaten: [], challenge: [], top: [], records: 0 };
    var ingCount = {}, dishCount = {}, badDish = {};
    var from = new Date(); from.setDate(from.getDate() - (days - 1));
    for (var i = 0; i < days; i++) {
      var d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + i);
      var key = UI.dateKey(d);
      var day = S.meals[key];
      if (!day) continue;
      Object.keys(day).forEach(function (childId) {
        (day[childId].slots || []).forEach(function (s) {
          if (!s.dishId) return;
          var f = slotFood(s);
          if (!f) return;
          out.records++;
          var sc = levelInfo(s.level).score;
          if (sc >= 2) {
            dishCount[f.name] = (dishCount[f.name] || 0) + 1;
            f.ingredients.forEach(function (ing) { ingCount[ing] = (ingCount[ing] || 0) + 1; });
          } else {
            badDish[f.name] = true;
          }
        });
      });
    }
    out.eaten = Object.keys(ingCount).map(function (k) { return { name: k, count: ingCount[k] }; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 8);
    out.top = Object.keys(dishCount).map(function (k) { return { name: k, count: dishCount[k] }; })
      .sort(function (a, b) { return b.count - a.count; }).slice(0, 3);
    out.challenge = Object.keys(badDish).filter(function (k) { return !dishCount[k]; }).slice(0, 8);
    return out;
  }

  /* 오늘의 식판 메뉴는 두 아이 공통이라 한 번에 같이 넣습니다 */
  function pickDishModal(slotKey) {
    if (!needParent('식판은 부모님 모드에서 기록할 수 있어요')) return;
    var slot = D.traySlots.filter(function (s) { return s.key === slotKey; })[0];
    var traySlot = slot ? slot.label : '음식';
    var quick = (S.mealQuick || []);
    UI.modal({
      title: traySlot + ' 고르기',
      size: 'wide',
      bodyHTML: '<p class="help">고른 음식은 민국·이준 식판에 같이 들어가요.</p>' +
        '<div class="qm-pick">' +
          '<div class="qm-pick-head"><strong>⭐ 자주 쓰는 퀵메뉴</strong>' +
            '<span class="qm-hint">' + (quick.length ? '한 번 누르면 바로 들어가요' : '아직 등록한 퀵메뉴가 없어요') + '</span>' +
          '</div>' +
          (quick.length ? '<div class="qm-row">' + quick.map(function (q) {
            return '<button type="button" class="qm-chip" data-quick="' + esc(q.id) + '">' +
              '<span class="qm-emoji">' + esc(q.emoji) + '</span>' + esc(q.name) + '</button>';
          }).join('') + '</div>' : '') +
          '<div class="qm-pick-actions">' +
            '<button type="button" class="btn btn-soft btn-sm" data-add-once="1">＋ 오늘만 넣기</button>' +
            '<button type="button" class="btn btn-soft btn-sm" data-add-quick="1">⭐ 퀵메뉴 등록</button>' +
          '</div>' +
        '</div>' +
        '<p class="help" style="margin-top:14px">기본 음식에서도 골라요</p>' +
        '<div class="picto-grid" style="grid-template-columns:repeat(3,1fr);margin-top:6px">' +
        D.foods.map(function (f) {
          return '<button type="button" class="picto" data-food="' + f.id + '">' +
            '<span class="emoji">' + f.emoji + '</span>' + esc(f.name) + '</button>';
        }).join('') + '</div>' +
        '<div style="margin-top:12px;display:flex;gap:6px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-clear="1">비우기</button>' +
        '</div>',
      actions: [{ label: '닫기', kind: 'soft' }],
      onOpen: function (wrap, close) {
        wrap.addEventListener('click', function (e) {
          var addQ = e.target.closest('[data-add-quick]');
          if (addQ) {
            e.preventDefault();
            close();
            setTimeout(function () { addQuickMenuModal(slotKey); }, 230);
            return;
          }
          var addOnce = e.target.closest('[data-add-once]');
          if (addOnce) {
            e.preventDefault();
            close();
            setTimeout(function () { addOneOffDishModal(slotKey); }, 230);
            return;
          }
          var qb = e.target.closest('[data-quick]');
          var fb = e.target.closest('[data-food]');
          var clear = e.target.closest('[data-clear]');
          if (!qb && !fb && !clear) return;
          assignDish(slotKey, clear ? null : (qb ? qb.getAttribute('data-quick') : fb.getAttribute('data-food')));
          close();
          render({ keepScroll: true });
          if (qb) UI.toast('퀵메뉴를 ' + traySlot + '에 넣었어요', { emoji: '⭐', kind: 'good' });
        });
      }
    });
  }

  /* 고른 음식을 오늘 두 아이 식판 한 그릇에 넣습니다 (dishId 가 없으면 비우기)
     담을 때 이름·이모지(·재료)를 같이 적어 두어, 나중에 퀵메뉴를 지우거나
     오늘만 넣은 메뉴여도 지난 기록이 빈 그릇으로 보이지 않습니다. */
  function assignDish(slotKey, dishId, snap) {
    var date = todayKey();
    var food = dishId ? (foodById(dishId) || snap || null) : null;
    var knownFood = dishId ? !!foodById(dishId) : false;
    S.meals[date] = S.meals[date] || {};
    D.children.forEach(function (c) {
      S.meals[date][c.id] = S.meals[date][c.id] || { slots: [] };
      if (!Array.isArray(S.meals[date][c.id].slots)) S.meals[date][c.id].slots = [];
      var slots = S.meals[date][c.id].slots;
      var cur = slots.filter(function (s) { return s.key === slotKey; })[0];
      if (!cur) { cur = { key: slotKey, dishId: null, level: 'half' }; slots.push(cur); }
      if (!dishId) {
        cur.dishId = null; cur.level = 'none';
        delete cur.dishName; delete cur.dishEmoji; delete cur.dishIngs;
      } else {
        cur.dishId = dishId;
        cur.dishName = food ? food.name : '';
        cur.dishEmoji = food ? food.emoji : '🍽️';
        if (!knownFood && food && Array.isArray(food.ingredients) && food.ingredients.length) {
          cur.dishIngs = food.ingredients.slice(0, 6);
        } else {
          delete cur.dishIngs;
        }
        if (cur.level === 'none') cur.level = 'half';
      }
    });
    save();
  }

  /* 식판 위 퀵메뉴를 눌렀을 때 — 보통 쓰는 그릇이 비어 있으면 바로 넣고,
     다른 음식이 이미 있으면 어느 그릇에 넣을지 물어봅니다. */
  function useQuickMenu(id) {
    if (!needParent('식판은 부모님 모드에서 기록할 수 있어요')) return;
    var q = (S.mealQuick || []).filter(function (x) { return x.id === id; })[0];
    if (!q) return;
    var slotKey = q.slot || 'side1';
    var cur = slotOf(D.children[0].id, todayKey(), slotKey);
    var other = cur.dishId && cur.dishId !== q.id;
    if (!other) {
      assignDish(slotKey, q.id);
      render({ keepScroll: true });
      UI.toast(q.emoji + ' ' + q.name + ' → ' + slotLabel(slotKey) + '에 넣었어요', { kind: 'good' });
      return;
    }
    quickSlotModal(q);
  }
  function slotLabel(key) {
    return (D.traySlots.filter(function (s) { return s.key === key; })[0] || {}).label || '식판';
  }

  /* 어느 그릇에 넣을지 고르는 작은 창 */
  function quickSlotModal(q) {
    UI.modal({
      title: q.emoji + ' ' + q.name + ' 넣기',
      bodyHTML: '<p class="help">' + esc(slotLabel(q.slot)) + '에 다른 음식이 있어요. 어느 그릇에 넣을까요?</p>' +
        '<div class="qm-slot-grid">' + D.traySlots.map(function (s) {
          return '<button type="button" class="qm-slot' + (s.key === q.slot ? ' usual' : '') + '" data-slot="' + s.key + '">' +
            '<span>' + s.emoji + '</span>' + esc(s.label) + '</button>';
        }).join('') + '</div>',
      actions: [{ label: '닫기', kind: 'ghost' }],
      onOpen: function (wrap, close) {
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-slot]');
          if (!b) return;
          var key = b.getAttribute('data-slot');
          assignDish(key, q.id);
          close();
          render({ keepScroll: true });
          UI.toast(q.emoji + ' ' + q.name + ' → ' + slotLabel(key) + '에 넣었어요', { kind: 'good' });
        });
      }
    });
  }

  var QUICK_EMOJIS = ['🍳', '🍚', '🍲', '🥘', '🍗', '🥩', '🐟', '🍥', '🥦', '🥕', '🥬', '🍙', '🌿', '🥔', '🍅', '🍎', '🍌', '🥛', '🧀', '🍮', '🥣', '🌱', '🐠', '🍜', '🥗', '🍽️'];

  /* ⭐ 자주 먹는 메뉴를 퀵메뉴로 등록 (저장해서 다음에도 씁니다) */
  function addQuickMenuModal(slotKey) { dishEntryModal(slotKey, 'quick'); }
  /* 🍽️ 오늘 한 번만 식판에 올리기 (퀵메뉴에는 저장하지 않습니다) */
  function addOneOffDishModal(slotKey) { dishEntryModal(slotKey, 'once'); }

  function dishEntryModal(slotKey, mode) {
    var once = mode === 'once';
    if (!needParent(once ? '식판은 부모님 모드에서 기록할 수 있어요' : '식판 퀵메뉴는 부모님 모드에서 등록할 수 있어요')) return;
    var thereIsSlot = D.traySlots.some(function (s) { return s.key === slotKey; });
    /* 그릇을 안 골랐으면 오늘 비어 있는 첫 그릇을 미리 골라 둡니다 */
    var emptySlot = D.traySlots.filter(function (s) {
      return !slotOf(D.children[0].id, todayKey(), s.key).dishId;
    })[0];
    var defSlot = thereIsSlot ? slotKey
      : ((emptySlot || D.traySlots[2] || D.traySlots[0] || {}).key || 'side1');
    UI.modal({
      title: once ? '🍽️ 오늘 식판에만 넣기' : '⭐ 퀵메뉴 등록',
      bodyHTML:
        '<div class="field"><label>메뉴 이름</label><input class="input" id="qmName" maxlength="16" placeholder="예: 어묵볶음, 계란말이"></div>' +
        '<div class="field-row">' +
          '<div class="field"><label>' + (once ? '어느 그릇에' : '보통 어느 그릇에') + '</label><select class="select" id="qmSlot">' +
            D.traySlots.map(function (s) {
              return '<option value="' + s.key + '"' + (s.key === defSlot ? ' selected' : '') + '>' + s.emoji + ' ' + esc(s.label) + '</option>';
            }).join('') +
          '</select></div>' +
          '<div class="field"><label>아이콘</label><input class="input" id="qmEmoji" maxlength="8" value="🍽️" style="text-align:center;font-size:18px"></div>' +
        '</div>' +
        '<div class="qm-emoji-wrap"><div class="rt-emoji-row">' + QUICK_EMOJIS.map(function (em) {
          return '<button type="button" class="rt-emoji" data-qm-emoji="' + em + '">' + em + '</button>';
        }).join('') + '</div></div>' +
        '<div class="field"><label>재료 (선택)</label><input class="input" id="qmIng" maxlength="80" placeholder="예: 어묵, 양파 — 쉼표로 나눠 적어요"></div>' +
        (once
          ? '<p class="help">오늘 식판에만 들어가요. ⭐ 퀵메뉴 목록에는 <b>저장되지 않아요</b>.<br>자주 먹는 메뉴라면 <b>＋ 퀵메뉴 등록</b>으로 넣어 두면 다음에 한 번에 쓸 수 있어요.</p>'
          : '<p class="help">⭐ 퀵메뉴에 <b>저장</b>되고 오늘 식판에도 바로 들어가요. 다음부터는 퀵메뉴 칩을 한 번만 누르면 돼요.<br>오늘만 먹는 메뉴는 <b>＋ 오늘만 넣기</b>를 써 주세요.</p>'),
      actions: [
        {
          label: once ? '오늘 식판에 넣기' : '퀵메뉴 등록하고 식판에 넣기', kind: 'primary', onClick: function (close) {
            var nameEl = document.getElementById('qmName');
            var name = ((nameEl || {}).value || '').replace(/\s+/g, ' ').trim();
            if (!name) {
              UI.toast('메뉴 이름을 적어 주세요', { kind: 'warn' });
              if (nameEl) nameEl.focus();
              return false;
            }
            var slotEl = document.getElementById('qmSlot');
            var slot = (slotEl && D.traySlots.some(function (s) { return s.key === slotEl.value; })) ? slotEl.value : 'side1';
            var emoji = (((document.getElementById('qmEmoji') || {}).value || '') + '').trim().slice(0, 8) || '🍽️';
            var ing = (((document.getElementById('qmIng') || {}).value || '') + '')
              .split(',').map(function (x) { return x.replace(/\s+/g, ' ').trim().slice(0, 10); })
              .filter(Boolean).slice(0, 6);
            if (once) {
              /* 퀵메뉴에 저장하지 않고 오늘 식판에만 — 이름·아이콘·재료를 그릇에 함께 적어 둡니다 */
              assignDish(slot, UI.uid('once'), { name: name.slice(0, 16), emoji: emoji, ingredients: ing });
              render({ keepScroll: true });
              UI.toast('오늘 ' + slotLabel(slot) + '에 넣었어요 · 퀵메뉴엔 저장 안 했어요',
                { emoji: '🍽️', kind: 'good', duration: 3400 });
              return;
            }
            S.mealQuick = (S.mealQuick || []).concat([{
              id: UI.uid('qm'), name: name.slice(0, 16), emoji: emoji, slot: slot, ingredients: ing
            }]).slice(-40);
            assignDish(slot, S.mealQuick[S.mealQuick.length - 1].id);
            render({ keepScroll: true });
            UI.toast('퀵메뉴에 등록하고 오늘 ' + slotLabel(slot) + '에 넣었어요', { emoji: '⭐', kind: 'good', duration: 3200 });
          }
        },
        { label: '닫기', kind: 'ghost' }
      ],
      onOpen: function (wrap) {
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-qm-emoji]');
          if (!b) return;
          e.preventDefault();
          var inp = document.getElementById('qmEmoji');
          if (inp) inp.value = b.getAttribute('data-qm-emoji');
        });
        setTimeout(function () {
          var n = document.getElementById('qmName');
          if (n && window.innerWidth > 640) n.focus();
        }, 140);
      }
    });
  }

  /* ⭐ 퀵메뉴 지우기 — 이미 오늘 식판에 넣은 기록은 그대로 남깁니다 */
  function deleteQuickMenu(id) {
    if (!needParent('퀵메뉴는 부모님 모드에서 지울 수 있어요')) return;
    var q = (S.mealQuick || []).filter(function (x) { return x.id === id; })[0];
    if (!q) return;
    UI.confirm('퀵메뉴를 지울까요?', '“' + q.name + '” 메뉴를 퀵메뉴 목록에서 지웁니다. 오늘·지난 식판에 이미 넣은 기록은 그대로 남아요.', '지우기', 'danger')
      .then(function (ok) {
        if (!ok) return;
        S.mealQuick = (S.mealQuick || []).filter(function (x) { return x.id !== id; });
        save();
        render({ keepScroll: true });
        UI.toast('퀵메뉴에서 지웠어요', { emoji: '🗑️' });
      });
  }

  function setMealLevel(childId, slotKey, level) {
    if (!needParent('식판은 부모님 모드에서 기록할 수 있어요')) return;
    var date = todayKey();
    var st = slotOf(childId, date, slotKey);
    if (!st.dishId) { UI.toast('먼저 음식을 골라 주세요', { emoji: '🍽️', kind: 'warn' }); return; }
    S.meals[date] = S.meals[date] || {};
    S.meals[date][childId] = S.meals[date][childId] || { slots: [] };
    var slots = S.meals[date][childId].slots;
    var cur = slots.filter(function (s) { return s.key === slotKey; })[0];
    if (!cur) { cur = { key: slotKey, dishId: st.dishId, level: level }; slots.push(cur); }
    cur.level = level;
    save();
    render({ keepScroll: true });
  }

  function addMedModal() {
    if (!needParent()) return;
    UI.modal({
      title: '약 추가',
      bodyHTML: '<div class="field"><label>누구 약인가요?</label><select class="select" id="medMember">' +
          D.children.concat(D.parents).map(function (m) {
            return '<option value="' + m.id + '">' + esc(m.name) + '</option>';
          }).join('') + '</select></div>' +
        '<div class="field"><label>약 이름</label><input class="input" id="medName" placeholder="예: 유산균, 비타민D"></div>' +
        '<div class="field"><label>먹는 때</label><select class="select" id="medTime">' +
          D.medTimes.map(function (t) { return '<option value="' + t.key + '">' + esc(t.label) + '</option>'; }).join('') +
        '</select></div>',
      actions: [
        {
          label: '추가하기', kind: 'primary', onClick: function (close) {
            var name = document.getElementById('medName').value.trim();
            if (!name) { UI.toast('약 이름을 적어 주세요', { kind: 'warn' }); return false; }
            var mid = document.getElementById('medMember').value;
            var who = D.children.concat(D.parents).filter(function (m) { return m.id === mid; })[0];
            S.meds.push({
              id: UI.uid('med'), name: name, memberId: mid, memberName: who ? who.name : '가족',
              time: document.getElementById('medTime').value
            });
            save();
            close();
            render({ keepScroll: true });
            UI.toast('약을 등록했어요', { emoji: '💊', kind: 'good' });
          }
        },
        { label: '취소', kind: 'ghost' }
      ]
    });
  }

  function growthBlock(c, metric) {
    var recs = (S.growth[c.id] || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; });
    var unit = metric === 'height' ? 'cm' : 'kg';
    var latest = recs.length ? recs[recs.length - 1] : null;

    var chart = '<div class="empty"><span class="big">📏</span>' + esc(c.name) + '의 기록이 아직 없어요.' +
      (S.mode === 'parent' ? '<br>‘기록’을 눌러 키와 몸무게를 남겨 주세요.' : '') + '</div>';

    if (recs.length) {
      var pts = recs.map(function (r) { return { date: r.date, value: Number(r[metric]) }; })
        .filter(function (p) { return p.value > 0; });
      if (pts.length) chart = growthChart(pts, metric, c.color);
    }

    var rows = recs.slice().reverse().map(function (r) {
      return '<tr><td>' + UI.shortDateKo(r.date) + '</td>' +
        '<td>' + (r.height ? r.height + 'cm' : '-') + '</td>' +
        '<td>' + (r.weight ? r.weight + 'kg' : '-') + '</td>' +
        (S.mode === 'parent' ? '<td><button type="button" class="icon-btn" style="width:24px;height:24px" data-act="del-growth" data-child="' + c.id + '" data-date="' + r.date + '" aria-label="삭제">🗑</button></td>' : '') +
        '</tr>';
    }).join('');

    return '<div class="chart-wrap">' + chart + '</div>' +
      (latest ? '<p class="help" style="margin-top:8px">최근 기록 ' + UI.shortDateKo(latest.date) + ' · ' +
        (latest.height ? latest.height + 'cm' : '') + (latest.weight ? ' / ' + latest.weight + 'kg' : '') + '</p>' : '') +
      (recs.length ? '<table class="growth-table"><thead><tr><th>날짜</th><th>키</th><th>몸무게</th>' +
        (S.mode === 'parent' ? '<th></th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table>' : '');
  }

  function growthChart(pts, metric, color) {
    var W = 640, H = 240, padL = 40, padR = 18, padT = 22, padB = 32;
    var vals = pts.map(function (p) { return p.value; });
    var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
    var span = Math.max(max - min, metric === 'height' ? 8 : 4);
    var lo = Math.max(0, min - span * 0.35), hi = max + span * 0.35;
    var times = pts.map(function (p) { return UI.parseKey(p.date).getTime(); });
    var t0 = Math.min.apply(null, times), t1 = Math.max.apply(null, times);

    function X(i) {
      if (t1 === t0) return padL + (W - padL - padR) / 2;
      return padL + (times[i] - t0) / (t1 - t0) * (W - padL - padR);
    }
    function Y(v) { return padT + (hi - v) / (hi - lo) * (H - padT - padB); }

    var stroke = color === 'coral' ? '#FF977F' : color === 'lav' ? '#9E8FE0' : '#5FBF98';
    var unit = metric === 'height' ? 'cm' : 'kg';
    var grid = '', labels = '';
    for (var g = 0; g <= 3; g++) {
      var v = lo + (hi - lo) * g / 3;
      var y = Y(v);
      grid += '<line class="grid-line" x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '"/>';
      labels += '<text class="axis-text" x="' + (padL - 6) + '" y="' + (y + 3).toFixed(1) + '" text-anchor="end">' + Math.round(v) + '</text>';
    }

    var path = '', dots = '', lastLabel = '';
    pts.forEach(function (p, i) {
      var x = X(i), y = Y(p.value);
      path += (i === 0 ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1) + ' ';
      dots += '<circle class="point" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4.5" fill="' + stroke + '"/>';
      if (i === pts.length - 1) {
        lastLabel = '<text class="axis-text" x="' + x.toFixed(1) + '" y="' + (y - 11).toFixed(1) + '" text-anchor="middle" style="font-weight:800;fill:' + stroke + '">' +
          p.value + unit + '</text>';
      }
    });

    var xlabels = '';
    var idxs = pts.length === 1 ? [0] : [0, Math.floor((pts.length - 1) / 2), pts.length - 1];
    idxs.filter(function (v, i, a) { return a.indexOf(v) === i; }).forEach(function (i) {
      xlabels += '<text class="axis-text" x="' + X(i).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle">' + UI.shortDateKo(pts[i].date) + '</text>';
    });

    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (metric === 'height' ? '키' : '몸무게') + ' 성장 그래프">' +
      grid + labels +
      (t1 === t0 ? '<line class="grid-line" x1="' + padL + '" y1="' + Y(pts[0].value).toFixed(1) + '" x2="' + (W - padR) + '" y2="' + Y(pts[0].value).toFixed(1) + '" stroke-dasharray="4 4"/>' : '') +
      '<path class="line" d="' + path + '" stroke="' + stroke + '"/>' +
      dots + lastLabel + xlabels +
    '</svg>';
  }

  function addGrowthModal() {
    if (!needParent()) return;
    var c = childById(growthChild);
    var last = (S.growth[c.id] || []).slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).pop();
    UI.modal({
      title: c.name + ' 성장 기록',
      bodyHTML: '<div class="field"><label>날짜</label><input class="input" id="grDate" type="date" value="' + todayKey() + '"></div>' +
        '<div class="field-row">' +
          '<div class="field"><label>키 (cm)</label><input class="input" id="grHeight" type="number" step="0.1" inputmode="decimal" placeholder="' + (last && last.height ? last.height : '128') + '"></div>' +
          '<div class="field"><label>몸무게 (kg)</label><input class="input" id="grWeight" type="number" step="0.1" inputmode="decimal" placeholder="' + (last && last.weight ? last.weight : '27') + '"></div>' +
        '</div>',
      actions: [
        {
          label: '저장', kind: 'primary', onClick: function (close) {
            var date = document.getElementById('grDate').value;
            var h = parseFloat(document.getElementById('grHeight').value);
            var w = parseFloat(document.getElementById('grWeight').value);
            if (!date) { UI.toast('날짜를 골라 주세요', { kind: 'warn' }); return false; }
            if (!h && !w) { UI.toast('키나 몸무게를 적어 주세요', { kind: 'warn' }); return false; }
            S.growth[c.id] = S.growth[c.id] || [];
            var ex = S.growth[c.id].filter(function (r) { return r.date === date; })[0];
            if (ex) { if (h) ex.height = h; if (w) ex.weight = w; }
            else S.growth[c.id].push({ date: date, height: h || null, weight: w || null });
            save();
            close();
            render({ keepScroll: true });
            UI.toast('성장 기록을 저장했어요', { emoji: '📏', kind: 'good' });
          }
        },
        { label: '취소', kind: 'ghost' }
      ]
    });
  }

  /* ================= 설정 ================= */
  function renderSettings() {
    var st = Storage.status;
    var isFb = st.mode === 'firebase';
    var keyId = st.familyId ? (st.familyId.slice(0, 10) + '…' + st.familyId.slice(-4)) : '—';
    var lastSync = st.lastSyncAt ? UI.timeKo(st.lastSyncAt) : '아직 없어요';
    var cfg = Storage.config || {};
    /* 🎅 산타 편지 지금 상태 — 어느 편지가 떠 있는지 */
    var sWhich = santaWhich();
    var sSantaTxt = sWhich
      ? (santaRead() ? (sWhich + '편 뜸 · 이 기기에서는 이미 읽음') : (sWhich + '편 뜸 · 지금 보임'))
      : '숨김 · 어느 기기에도 안 떠요';

    return '<div class="settings-grid">' +

      '<div class="card span-2 soft-lav">' +
        cardHead('🔐', '우리집 입장 코드', '가족만 들어오는 열쇠') +
        '<div class="status-line' + (isFb ? '' : ' local') + '">' +
          (isFb ? '☁️ 가족 클라우드와 실시간으로 연결돼 있어요' : '📱 지금은 이 기기에만 저장하고 있어요') +
        '</div>' +
        '<dl class="key-info">' +
          '<div><dt>가족 열쇠 ID</dt><dd><code>' + esc(keyId) + '</code>' +
            '<button type="button" class="link-btn copy-btn" data-act="copy-key">📋 전체 ID 복사</button>' +
          '</dd></div>' +
          '<div><dt>마지막 동기화</dt><dd>' + esc(lastSync) + '</dd></div>' +
        '</dl>' +
        '<div class="key-full" id="keyFull" hidden>' +
          '<label for="keyFullText">전체 가족 열쇠 ID (상자를 길게 눌러 복사)</label>' +
          '<input class="input" id="keyFullText" readonly value="' + esc(st.familyId || '') + '">' +
        '</div>' +
        (st.error ? '<p class="help err-text">연결 오류: ' + esc(st.error) + '</p>' : '') +
        '<p class="help">같은 코드를 넣은 기기끼리 같은 집(같은 열쇠 ID)으로 연결돼요.<br>코드를 모르는 사람은 우리 가족 데이터가 있는 곳을 찾을 수도, 열어 볼 수도 없어요.</p>' +
        '<div class="code-change">' +
          '<div class="field" style="margin:0"><label>새 가족 입장 코드</label>' +
            '<input class="input" id="newGateCode" type="text" inputmode="text" autocomplete="off" placeholder="4자 이상 (숫자·단어)"></div>' +
          '<button type="button" class="btn btn-lav" data-act="change-code">코드 바꾸기</button>' +
        '</div>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn btn-ghost" data-act="lock-device">🔒 이 기기 잠그기 (로그아웃)</button>' +
          (isFb ? '' : '<button type="button" class="btn btn-soft" data-act="fb-retry">☁️ 클라우드 다시 연결</button>') +
        '</div>' +
      '</div>' +

      (santaThemeOn() ?
      '<div class="card span-2 soft-sun">' +
        cardHead('🎅', '산타 비밀 편지', '민국이 몫 · 패드에도 함께 떠요') +
        '<p class="help">민국이에게 보내는 산타 할아버지의 비밀 편지예요.<br>' +
        '<b>띄우기</b>를 누르면 <b>패드(아이 기기)에도 몇 초 안에</b> 화면 가득 봉투가 떠요.<br>' +
        '읽음은 기기마다 따로 기억해서, 엄마 폰에서 닫아도 패드 봉투는 그대로 남아 있어요.</p>' +
        '<p class="help" style="margin:10px 0 8px"><b>지금: ' + sSantaTxt + '</b></p>' +
        '<div class="btn-row" style="align-items:center;gap:8px;flex-wrap:wrap">' +
          '<button type="button" class="btn btn-soft btn-sm" data-act="santa-letter-send" data-which="1">✉️ 1편 띄우기</button>' +
          '<button type="button" class="btn btn-soft btn-sm" data-act="santa-letter-send" data-which="2">✉️ 2편 띄우기</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-act="santa-letter-hide">🙈 숨기기</button>' +
        '</div>' +
        '<p class="help" style="margin-top:8px">1편은 태권도·수영·수학 잘한 이야기, 2편은 엄마 아빠 말 잘 듣기·비밀 약속·손편지 답장 이야기예요.</p>' +
      '</div>' : '') +

      '<div class="card">' +
        cardHead('💾', '저장 방식', isFb ? 'Firebase 실시간 동기화' : '이 기기 저장') +
        '<p class="help">가족 데이터는 우리 가족 Firebase(' + esc(st.projectId || 'family-dashboard') + ') 한 곳에 모여 있어요.<br>' +
        '태블릿·엄마 폰·아빠 폰이 같은 열쇠로 들어오면 바뀐 내용이 몇 초 안에 서로에게 나타나요.<br>' +
        '잠깐 인터넷이 끊겨도 이 기기에 먼저 저장했다가 다시 연결되면 올려 보내요.</p>' +
        '<details class="more"><summary>고급: Firebase 설정 직접 바꾸기</summary>' +
          '<p class="help">보통은 건드릴 필요 없어요. 프로젝트를 옮길 때만 쓰세요.</p>' +
          '<div class="field"><label>apiKey</label><input class="input" id="fbApiKey" value="' + esc(cfg.apiKey || '') + '"></div>' +
          '<div class="field"><label>authDomain</label><input class="input" id="fbAuthDomain" value="' + esc(cfg.authDomain || '') + '"></div>' +
          '<div class="field"><label>projectId</label><input class="input" id="fbProjectId" value="' + esc(cfg.projectId || '') + '"></div>' +
          '<div class="field"><label>appId</label><input class="input" id="fbAppId" value="' + esc(cfg.appId || '') + '"></div>' +
          '<button type="button" class="btn btn-soft btn-sm" data-act="fb-connect">이 설정으로 연결</button>' +
        '</details>' +
      '</div>' +

      '<div class="card">' +
        cardHead('🧭', '기기 잠금 안내', 'Public 저장소에 올라가는 앱') +
        '<p class="help">앱 코드는 GitHub에 공개돼 있지만, 가족 데이터는 코드에 없어요.<br>' +
        '가족 데이터는 <b>입장 코드로 만든 열쇠 ID</b>의 문서에만 들어 있고, 그 코드는 이 기기들에만 있어요.<br>' +
        '태블릿을 잃어버리면 다른 기기에서 <b>코드를 바꾸기</b>만 해도 이전 열쇠로는 더 이상 들어올 수 없어요.</p>' +
        '<p class="help" style="margin-top:8px">집 주소·전화번호·이메일·생년월일 같은 정보는 앱에 넣지 마세요. 이름과 아이 키·몸무게만 기록해요.</p>' +
      '</div>' +

      '<div class="card">' +
        cardHead('🔔', '알림 · 소리', '메시지가 오면 알려 주는 방법') +
        '<div class="toggle-list">' +
          alertToggleHTML('sound', '🔔', '알림 소리', '새 편지·태블릿 메시지가 오면 딩동') +
          alertToggleHTML('speak', '🗣️', '소리 내어 읽기', '받은 메시지를 한국어로 읽어 줘요') +
          alertToggleHTML('push', '📱', '브라우저 알림', '화면 밖에서도 알림 (권한 허용 필요)') +
        '</div>' +
        '<div class="field" style="margin-top:12px"><label>이 기기 이름</label>' +
          '<input class="input" id="deviceName" value="' + esc(deviceName()) + '" maxlength="20" placeholder="예: 거실 태블릿, 엄마 폰">' +
          '<p class="help">태블릿 메시지를 확인하면 이 이름이 부모님 화면에 보여요.</p>' +
        '</div>' +
        '<button type="button" class="btn btn-soft btn-sm" data-act="alert-test">🔔 알림 미리 듣기</button>' +
      '</div>' +

      ntfyCardHTML() +

      '<div class="card">' +
        cardHead('🎛️', '새 기능 관리', '등교 시작 · 정리시간 · 포켓몬') +
        '<p class="help">등교 시각과 등교 준비 항목, 정리시간 버튼·노래, 포켓몬 레벨업 별을 여기서 바로 고쳐요.<br>' +
        '저장하면 <b>아이 태블릿에도 새로고침 없이</b> 바로 보여요.</p>' +
        '<div class="admin-grid">' +
          '<button type="button" class="admin-btn" data-act="school-settings"><span>☀️</span><b>등교 시작 설정</b><small>' + esc(S.schoolTime) + ' · 준비 ' + schoolPrepItems(D.children[0].id).length + '개 · 아침 ' + (S.morningLockEnabled === false ? '잠금 끔' : '잠금 ' + morningDeadlineText()) + '</small></button>' +
          '<button type="button" class="admin-btn" data-act="tidy-settings"><span>🧹</span><b>정리시간 설정</b><small>' + ((S.tidyCfg && S.tidyCfg.mins) || [5, 10, 15]).join('·') + '분 · 보상 없이 축하만</small></button>' +
          '<button type="button" class="admin-btn" data-act="pk-settings"><span>⚡</span><b>포켓몬 관리</b><small>별 ' + pkPerLevel() + '개 = 진화 1단계</small></button>' +
          '<button type="button" class="admin-btn" data-act="edit-routines"><span>✅</span><b>아침·저녁 할 일</b><small>할 일 탭에서 바로 고치기</small></button>' +
        '</div>' +
      '</div>' +

      '<div class="card">' +
        cardHead('🧰', '데이터 관리', '내보내기 · 가져오기') +
        '<p class="help">기기를 바꾸거나 백업할 때 써요.</p>' +
        '<div class="btn-row">' +
          '<button type="button" class="btn btn-soft" data-act="export">내보내기 (JSON)</button>' +
          '<button type="button" class="btn btn-soft" data-act="import">가져오기</button>' +
          '<button type="button" class="btn btn-danger" data-act="reset">전체 초기화</button>' +
        '</div>' +
        '<input type="file" id="importFile" accept="application/json,.json" hidden>' +
      '</div>' +

      '<div class="card span-2">' +
        cardHead('🏡', '우리집 다모아', '가족 대시보드 v2') +
        '<p class="help">아이 루틴 · 칭찬하기 · 가족 일정 · 우체통 · 식판/약/성장 기록을 한 곳에 모은 웹앱이에요.<br>' +
        '모드: ' + (S.mode === 'parent' ? '🔒 부모님 모드(' + esc(S.actor || '부모님') + ')' : '🧒 아이 모드') + ' · 연결: ' + (isFb ? '가족 클라우드' : '이 기기') + '</p>' +
        '<p class="help" style="margin-top:8px">앱 주소: ' + esc(location.origin + location.pathname) + '</p>' +
      '</div>' +
    '</div>';
  }

  /* ---- 가족 입장 코드: 변경 / 이 기기 잠금 / 클라우드 재연결 ---- */
  /* ---- 가족 열쇠 ID 전체 복사 ---- */
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '0';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (e) { return false; }
  }

  function showFullKey() {
    var box = document.getElementById('keyFull');
    var input = document.getElementById('keyFullText');
    if (box) box.hidden = false;
    return input;
  }

  function copyFamilyId() {
    var id = Storage.familyId();
    if (!id) {
      UI.toast('아직 가족 열쇠가 없어요. 입장 코드를 먼저 넣어 주세요', { kind: 'warn' });
      return;
    }
    var input = showFullKey();
    var okToast = function () {
      UI.toast('가족 열쇠 ID 전체를 복사했어요', { emoji: '📋', kind: 'good', duration: 2600 });
    };
    var fail = function () {
      if (input) { try { input.focus(); input.select(); } catch (e) {} }
      UI.toast('자동 복사가 안 됐어요. 아래 전체 ID 상자를 길게 눌러 복사해 주세요', { kind: 'warn', duration: 4500 });
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(id).then(okToast).catch(function () {
        if (legacyCopy(id)) okToast(); else fail();
      });
    } else if (legacyCopy(id)) {
      okToast();
    } else {
      fail();
    }
  }

  /* ---- ⚙️ ?role=child 패드: 설정을 가족 입장 코드로 잠그기 ---- */
  /* 넣은 코드가 지금 이 집의 가족 입장 코드와 같은지 — 코드는 기기 밖으로 나가지 않고,
     storage.js 의 docIdFor(입장 코드 → 열쇠 ID 해시)로 이 기기에 저장된 열쇠 ID 와 비교만 합니다.
     (Firebase 를 건드리지 않는 로붠 계산이라 오프라인에서도 맞아요. 1111 같은 임의 번호는 없습니다.) */
  async function matchesFamilyCode(code) {
    var norm = String(code == null ? '' : code).replace(/\s+/g, '');
    if (norm.length < Storage.MIN_CODE_LEN) return false;
    var gid = Storage.familyId();
    if (!gid) return false;
    try {
      var id = await Storage.docIdFor(code);
      return id === gid;
    } catch (e) { return false; }
  }

  function askSettingsCode() {
    if (settingsAsking) return null;
    settingsAsking = true;
    var busy = false;
    var m = UI.modal({
      title: '⚙️ 설정 열기',
      bodyHTML: '<p class="modal-text">설정은 부모님만 열 수 있어요.<br><b>가족 입장 코드</b>를 넣어 주세요.</p>' +
        '<div class="field" style="margin-top:12px"><label for="settingsCode">가족 입장 코드</label>' +
        '<input class="input" id="settingsCode" type="password" inputmode="text" autocomplete="off" placeholder="가족 입장 코드"></div>' +
        '<p class="help err-text" id="settingsCodeErr" hidden></p>',
      actions: [
        { label: '취소', kind: 'ghost' },
        { label: '열기', kind: 'primary', onClick: function (close) { submit(close); return false; } }
      ],
      onOpen: function (wrap, close) {
        var inp = wrap.querySelector('#settingsCode');
        if (inp) inp.addEventListener('keydown', function (e) {
          if (e.key !== 'Enter') return;
          e.preventDefault();
          submit(close);
        });
      },
      onClose: function () { settingsAsking = false; }
    });

    async function submit(close) {
      if (busy) return;
      var inp = document.getElementById('settingsCode');
      var errEl = document.getElementById('settingsCodeErr');
      var code = ((inp && inp.value) || '').trim();
      function err(text) {
        if (errEl) { errEl.textContent = text; errEl.hidden = false; }
        if (inp) { inp.focus(); inp.select(); }
      }
      if (!code) { err('가족 입장 코드를 넣어 주세요'); return; }
      busy = true;
      var ok = await matchesFamilyCode(code);
      busy = false;
      if (!ok) { err('코드가 맞지 않아요. 다시 넣어 주세요.'); return; }
      settingsAsking = false;
      close(null);
      settingsUnlocked = true;
      S.mode = 'child';            /* 화면은 아이 모드 그대로, 설정만 열어 줍니다 */
      view = 'settings';
      render({ scrollTop: true });
      UI.toast('설정을 열었어요 · 나가면 다시 잠겨요', { emoji: '⚙️', kind: 'good', duration: 2600 });
    }
    return m;
  }

  function changeGateCode() {
    var input = document.getElementById('newGateCode');
    var code = ((input && input.value) || '').trim();
    if (code.replace(/\s+/g, '').length < Storage.MIN_CODE_LEN) {
      UI.toast('가족 입장 코드는 4자 이상으로 정해 주세요', { kind: 'warn' });
      if (input) input.focus();
      return;
    }
    UI.modal({
      title: '가족 입장 코드를 바꿀까요?',
      bodyHTML: '<p class="modal-text">코드를 바꾸면 <b>새 열쇠</b>가 만들어져요. 태블릿·가족 폰에는 <b>새 코드를 똑같이</b> 넣어 주셔야 다시 연결됩니다.<br><br>지금 기록은 어떻게 할까요?</p>',
      actions: [
        { label: '지금 기록 그대로 옮기기', kind: 'primary', onClick: function () { doChangeCode(code, true); } },
        { label: '빈 집으로 새로 시작', kind: 'ghost', onClick: function () { doChangeCode(code, false); } }
      ]
    });
  }

  function doChangeCode(code, migrate) {
    UI.toast('새 열쇠로 연결하는 중...', { emoji: '🔄', duration: 2200 });
    Storage.changeCode(code).then(function () {
      if (migrate) {
        Storage.save(stateForSave(S), { immediate: true });
      } else {
        applyState(defaultState(), { keepMode: true });
        S.introSeen = true;
        Storage.save(stateForSave(S), { immediate: true });
      }
      setSyncBanner(null);
      render({ keepScroll: true });
      UI.confetti(18);
      UI.toast('가족 입장 코드를 바꿨어요. 다른 기기에도 새 코드를 넣어 주세요', { emoji: '🔑', kind: 'good', duration: 4200 });
    }).catch(function (err) {
      UI.toast('코드를 바꾸지 못했어요: ' + shortErr(err), { kind: 'warn', duration: 5000 });
    });
  }

  function lockDevice() {
    var isFb = Storage.mode === 'firebase';
    UI.confirm(
      '이 기기를 잠글까요?',
      isFb
        ? '이 기기에서 가족 열쇠를 지우고 저장된 기록도 지웁니다. 클라우드에 있는 가족 기록은 그대로 남아요. 다시 들어오려면 가족 입장 코드가 필요해요.'
        : '이 기기에서 가족 열쇠를 지우고 저장된 기록도 지웁니다. 아직 클라우드에 올리지 못한 기록은 사라져요.',
      '잠그기', 'danger'
    ).then(function (ok) {
      if (!ok) return;
      Storage.lock({ clearLocal: true });
      location.reload();
    });
  }

  function retryCloud() {
    UI.toast('가족 클라우드에 다시 연결하는 중...', { emoji: '🔄', duration: 2200 });
    Storage.init(onRemoteState).then(function (res) {
      if (res.mode === 'firebase') {
        setSyncBanner(null);
        applyState(res.state, { keepMode: true });
        render({ keepScroll: true });
        UI.toast('가족 클라우드에 연결됐어요', { emoji: '☁️', kind: 'good', duration: 3000 });
      } else {
        setSyncBanner(res.error || '연결 정보를 확인해 주세요');
        render({ keepScroll: true });
      }
    });
  }

  function shortErr(err) {
    var t = (err && (err.message || err.code)) || String(err || '알 수 없는 오류');
    return t.length > 120 ? t.slice(0, 120) + '…' : t;
  }

  function setSyncBanner(err) {
    var el = document.getElementById('syncBanner');
    var txt = document.getElementById('syncBannerText');
    if (!el || !txt) return;
    if (!err) { el.hidden = true; txt.textContent = ''; return; }
    txt.textContent = '☁️ 가족 클라우드에 연결하지 못했어요 — 지금 기록은 이 기기에만 저장돼요. (' + shortErr(err) + ')';
    el.hidden = false;
  }

  /* =========================================================
     ☀️ 등교 시작 모드 (오전 8:30 기준 남은 시간)
     ---------------------------------------------------------
     · '등교 시작' 버튼 → 화면 전체가 등교 준비 모드로 열립니다.
     · 오늘 등교 시간(기본 08:30)까지 남은 시간 + 남은 시간 막대 + 준비 체크리스트.
     · 체크리스트는 그 아이의 '아침 할 일'과 그대로 연동되고, 하나 누를 때 별 1개,
       아침 할 일을 다 끝내면 하루 한 번 보너스 별(기본 1개)을 더 줍니다.
       v105: 민국·이준 둘 다 끝내면 두 아이 모두에게 '둘 다 완료' 별 1개씩을 또 더 줍니다.
     ========================================================= */
  function hhmmOk(v) {
    return typeof v === 'string' && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v);
  }
  function clampNum(v, min, max, dflt) {
    var n = Number(v);
    if (!isFinite(n)) return dflt;
    n = Math.round(n);
    return Math.max(min, Math.min(max, n));
  }
  /* 부모님이 바꾼 설정은 바로 클라우드에 올려 아이 태블릿에도 바로 보이게 */
  function saveNow() {
    pruneHandwriting();
    Storage.save(stateForSave(S), { immediate: true });
  }
  function hhmmMin(v, fallback) {
    if (!hhmmOk(v)) return fallback;
    var p = v.split(':');
    return Number(p[0]) * 60 + Number(p[1]);
  }
  function minHHMM(m) {
    m = ((Math.round(m) % 1440) + 1440) % 1440;
    return UI.pad(Math.floor(m / 60)) + ':' + UI.pad(m % 60);
  }
  function schoolTargetMin() { return hhmmMin(S.schoolTime, hhmmMin(D.school && D.school.targetTime, 510)); }
  function schoolStartMin() {
    var t = schoolTargetMin();
    var st = hhmmMin(S.schoolStart, null);
    if (st == null || st >= t) st = t - 90;
    return Math.max(0, st);
  }
  /* 오늘 등교 시간까지 남은 ms (이미 지났으면 음수) */
  function msLeftToSchool() {
    var now = new Date();
    var tm = schoolTargetMin();
    var target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(tm / 60), tm % 60, 0, 0);
    return target.getTime() - now.getTime();
  }
  function clockText(ms) {
    var total = Math.floor(Math.max(0, ms) / 1000);
    var h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    return h > 0 ? h + ':' + UI.pad(m) + ':' + UI.pad(s) : UI.pad(m) + ':' + UI.pad(s);
  }
  function leftText(ms) {
    var total = Math.floor(Math.max(0, ms) / 1000);
    var h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    if (h > 0) return h + '시간 ' + m + '분 남았어요';
    if (m > 0) return m + '분 ' + s + '초 남았어요';
    return s + '초 남았어요';
  }

  var schoolInt = null;
  /* ☀️ 등교 시작은 이제 '팝업'이 아니라 '할 일' 탭 안의 화면입니다.
     남은 시간 바(#schoolBar)는 탭 바로 아래(전역)에 있어 어느 탭에서도 보여요. */
  var schoolActive = false;

  /* 등교 준비 체크 = 그 아이의 아침 할 일 (기본 5개, 부모님이 직접 고쳐요) */
  function schoolItems(childId) {
    return routineItems(childId).morning.slice();
  }
  /* 등교 화면에 보이는 준비 = 아침 할 일에서 '스스로 일어나기'를 뺄 나머지(보통 4개).
     일어나기는 일반 할 일 목록에서 그대로 체크해요. */
  function isWakeItem(i) {
    var id = String((i && i.id) || '');
    var label = String((i && i.label) || '');
    return /-wake/.test(id) || /일어나|기상/.test(label);
  }
  function schoolPrepItems(childId) {
    var all = schoolItems(childId);
    var prep = all.filter(function (i) { return !isWakeItem(i); });
    return prep.length ? prep : all;
  }
  function schoolAllDone(childId) {
    var today = todayKey();
    var prep = schoolPrepItems(childId);
    return prep.length > 0 && prep.every(function (i) { return isDone(i.id, today); });
  }
  function schoolBonusGiven(childId) {
    var t = todayKey();
    return !!(S.schoolBonus && S.schoolBonus[t] && S.schoolBonus[t][childId]);
  }
  /* 아침 할 일을 다 끝냈으면 하루 한 번 보너스 별 (기본 1개) */
  function schoolRewardStars() {
    return clampNum(S.schoolReward, 0, 20, 1);
  }
  /* 그날 실제로 지급한 보너스 별 개수.
     v79부터는 { v: 1, amt: n } 으로 적어 두고, v78까지의 flag(숫자 1)는
     '그때 설정값만큼 줬다'로 보고 지금 설정값으로 되돌려 계산합니다. */
  function schoolBonusAmount(childId) {
    var t = todayKey();
    var v = (S.schoolBonus && S.schoolBonus[t]) ? S.schoolBonus[t][childId] : null;
    if (v && typeof v === 'object') return clampNum(v.amt, 0, 20, schoolRewardStars());
    if (v) return schoolRewardStars();   /* v78 이전 flag(1) */
    return 0;
  }
  function grantSchoolBonus(childId) {
    if (!schoolAllDone(childId) || schoolBonusGiven(childId)) return false;
    var t = todayKey();
    var amt = schoolRewardStars();
    S.schoolBonus = S.schoolBonus || {};
    S.schoolBonus[t] = S.schoolBonus[t] || {};
    S.schoolBonus[t][childId] = { v: 1, amt: amt };
    S.stars[childId] = (S.stars[childId] || 0) + amt;
    save();
    return true;
  }
  /* 등교 준비를 하나라도 풀어 '다 못 한' 상태가 되면 그날 받은 보너스 별을 그대로 회수.
     보유 별이 모자라면 spendStars 가 포켓몬에게 먹인 별에서 이어서 뺍니다.
     돌려준 개수를 반환해요 (0이면 회수할 게 없었음). */
  function revokeSchoolBonus(childId) {
    if (!schoolBonusGiven(childId) || schoolAllDone(childId)) return 0;
    var t = todayKey();
    var amt = schoolBonusAmount(childId);
    if (amt > 0) spendStars(childId, amt);
    delete S.schoolBonus[t][childId];
    return amt;
  }

  /* ☀️ v105: 민국·이준 '둘 다' 아침 준비를 마치면 두 아이 모두에게 한 번 더 주는 별 (1개씩).
     개인 보너스(S.schoolBonus)와 따로 적어 두어 서로 섞이지 않아요. */
  var SCHOOL_BOTH_BONUS = 1;
  function schoolBothRewardStars() { return SCHOOL_BOTH_BONUS; }
  function schoolBothBonusGiven() {
    var t = todayKey();
    return !!(S.schoolBothBonus && S.schoolBothBonus[t]);
  }
  function schoolBothBonusAmount() {
    var t = todayKey();
    var v = (S.schoolBothBonus && S.schoolBothBonus[t]) ? S.schoolBothBonus[t] : null;
    if (v && typeof v === 'object') return clampNum(v.amt, 0, 20, schoolBothRewardStars());
    if (v) return schoolBothRewardStars();
    return 0;
  }
  /* 둘 다 끝났으면 두 아이 모두에게 같은 개수를 더 줍니다. 실제로 준 개수를 반환해요 (0이면 이미 줬거나 아직 둘 다 아님). */
  function grantSchoolBothBonus() {
    if (!schoolBothDone() || schoolBothBonusGiven()) return 0;
    var t = todayKey();
    var amt = schoolBothRewardStars();
    if (amt <= 0) return 0;
    S.schoolBothBonus = S.schoolBothBonus || {};
    S.schoolBothBonus[t] = { v: 1, amt: amt };
    D.children.forEach(function (c) { S.stars[c.id] = (S.stars[c.id] || 0) + amt; });
    save();
    return amt;
  }
  /* 둘 다 완료가 풀리면(한 아이가 하나라도 체크 해제) 두 아이에게서 그날 준 '둘 다 추가 별'만 회수.
     다른 아이가 아직 4개를 다 마쳤다면 그 아이의 개인 보너스 별은 그대로 남습니다. */
  function revokeSchoolBothBonus() {
    if (!schoolBothBonusGiven() || schoolBothDone()) return 0;
    var t = todayKey();
    var amt = schoolBothBonusAmount();
    if (amt > 0) D.children.forEach(function (c) { spendStars(c.id, amt); });
    delete S.schoolBothBonus[t];
    return amt;
  }

  /* ---------------- 모든 탭 위 남은 시간 바 ---------------- */
  function schoolBarEl() { return document.getElementById('schoolBar'); }
  function schoolLeftBig(ms) {
    if (ms <= 0) return '학교 갈 시간이에요!';
    var total = Math.floor(ms / 1000);
    var h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    if (h > 0) return h + '시간 ' + m + '분 남았어요';
    if (m > 0) return m + '분 남았어요';
    return s + '초 남았어요';
  }
  function paintSchoolBar() {
    var el = schoolBarEl();
    if (!el) return;
    el.hidden = !schoolActive;
    if (!schoolActive) return;
    var ms = msLeftToSchool();
    var today = todayKey();
    var bothDone = schoolBothDone();
    var counts = D.children.map(function (c) {
      var list = schoolPrepItems(c.id);
      var d = list.filter(function (i) { return isDone(i.id, today); }).length;
      return c.name + ' ' + d + '/' + list.length + (list.length && d >= list.length ? ' ✓' : '');
    });
    /* 민국·이준을 합쳐서 아직 안 끝낸 개수 — 게이지 말풍선에 보여 줍니다 */
    var leftNum = 0;
    D.children.forEach(function (c) {
      schoolPrepItems(c.id).forEach(function (i) { if (!isDone(i.id, today)) leftNum++; });
    });
    var winMs = Math.max(60000, (schoolTargetMin() - Math.max(schoolStartMin(), schoolTargetMin() - 30)) * 60000);
    /* 게이지는 왼쪽(출발) → 오른쪽(🏫 학교)으로 차오릅니다. 시간이 줄수록 더 많이 차요.
       둘 다 준비를 마치면 남은 시간과 상관없이 길이 꽉 차고, 게이지 가운데에
       '다 했다! 학교 가자~' 말풍선이 뜹니다. */
    var prog = bothDone ? 100 : (ms <= 0 ? 100 : Math.max(0, Math.min(100, (1 - ms / winMs) * 100)));
    /* 10분도 안 남으면 주황, 시간이 되면 빨강 */
    var soon = ms > 0 && ms <= 10 * 60000;
    var run = document.getElementById('sbRunner');
    var left = document.getElementById('sbLeft');
    var kids = document.getElementById('sbKids');
    var fill = document.getElementById('sbFill');
    var btn = document.getElementById('schoolBarBtn');
    var badge = document.getElementById('sbBadge');
    var big = schoolLeftBig(ms);
    if (left) {
      left.textContent = big;
      left.className = 'sb-big' + (bothDone ? ' win' : (ms <= 0 ? ' over' : (soon ? ' soon' : '')));
    }
    if (btn) btn.setAttribute('aria-label', '등교 준비 화면 열기 · ' + big + (bothDone ? ' · 다 했어요' : ''));
    if (kids) kids.textContent = counts.join(' · ');
    if (fill) {
      fill.style.width = prog + '%';
      fill.className = 'sb-fill' + (bothDone ? '' : (ms <= 0 ? ' over' : (soon ? ' soon' : '')));
    }
    /* 피카츄는 지나간 진행률 자리에서 학교를 향해 달려요 (양 끝은 살짝 안쪽으로).
       다 하면 피카츄는 학교 앞에 도착해 서 있어요. */
    if (run) run.style.left = (bothDone ? 88 : Math.max(8, Math.min(92, prog))) + '%';
    /* 게이지 가운데 말풍선 — 남았으면 '총 N개 남았어! 힘내!', 다 했으면 '다 했다! 학교 가자~' */
    if (badge) {
      badge.hidden = false;
      badge.className = 'sb-badge' + (bothDone ? ' win' : '');
      badge.textContent = bothDone ? '다 했다! 학교 가자~' : ('총 ' + leftNum + '개 남았어! 힘내!');
    }
    el.classList.toggle('over', ms <= 0);
    el.classList.toggle('done', bothDone);
  }
  function schoolGrantBonuses() {
    var granted = [];
    D.children.forEach(function (c) { if (grantSchoolBonus(c.id)) granted.push(c.id); });
    /* v105: 둘 다 마쳤으면 개인 보너스 위에 '둘 다 완료' 별을 한 번 더 (두 아이 모두) */
    var bothAmt = grantSchoolBothBonus();
    if (!granted.length && !bothAmt) return;
    UI.confetti(36);
    chime();
    if (bothAmt > 0 && schoolBothDone()) {
      /* 둘 다 끝난 순간에는 한 줄로 합쳐서 알려 줘요 (개인 알림 + 둘 다 알림이 겹치지 않게) */
      UI.toast(D.children.map(function (c) { return c.name; }).join('·') +
        ' 둘 다 준비 완료! 둘 다 보너스 별 ' + bothAmt + '개씩 더 받았어요 ⭐',
        { emoji: '🎉', kind: 'good', duration: 4400 });
    } else {
      UI.toast(granted.map(function (id) { return childById(id).name; }).join('·') +
        ' 등교 준비 완료! 보너스 별 ' + schoolRewardStars() + '개 ⭐', { emoji: '🎉', kind: 'good', duration: 3800 });
    }
    render({ keepScroll: true });
  }
  /* 1초마다: 남은 시간·막대 갱신 · 08:30이면 자동 종료 · 둘 다 끝이면 축하하며 종료 */
  function schoolTick() {
    if (!schoolActive) return;
    if (schoolAutoCloseAt && Date.now() >= schoolAutoCloseAt) {
      schoolAutoCloseAt = 0;
      endSchoolMode(deadlineText() + '이 되어 등교 시작을 접었어요');
      return;
    }
    schoolGrantBonuses();
    paintSchoolBar();
    /* 둘 다 마친 뒤에도 저절로 닫지 않아요 — '할 일' 탭에 미션 성공 화면을 그대로 보여 줍니다.
       (등교 시각이 되면 schoolAutoCloseAt 으로 그때 접힘) */
    if (schoolBothDone()) schoolPushDoneOnce();
  }
  function startSchoolTicker() {
    clearInterval(schoolInt);
    paintSchoolBar();
    schoolInt = setInterval(schoolTick, 1000);
  }

  /* ---------------- 할 일 탭 안의 등교 화면 ---------------- */
  /* 할 일 이름으로 어느 그림을 그릴지 고릅니다 (부모님이 이름을 바꿔도 알아보게) */
  function prepKind(item, idx) {
    var id = String((item && item.id) || '');
    var label = String((item && item.label) || '');
    if (/-wake/.test(id) || /일어나|기상/.test(label)) return 'wake';
    if (/-wash/.test(id) || /세수|양치|씻/.test(label)) return 'wash';
    if (/-dress/.test(id) || /옷/.test(label)) return 'dress';
    if (/-break/.test(id) || /밥|아침|식사/.test(label)) return 'eat';
    if (/-bag/.test(id) || /가방|물통|챙/.test(label)) return 'bag';
    return ['wake', 'wash', 'dress', 'eat', 'bag'][idx % 5];
  }
  /* 🎨 v83: 등교 준비 카드 그림을 새 동화풍 일러스트(480px WebP)로.
     그림이 안 열리면 예전 SVG 그림(Art.schoolArt)으로 조용히 돌아갑니다. */
  var SCHOOL_IMG = {
    wash: 'assets/school/wash.webp',
    dress: 'assets/school/dress.webp',
    eat: 'assets/school/breakfast.webp',
    bag: 'assets/school/bag.webp'
  };
  /* 카드 오른쪽 위 귀퉁이에 살짝 얹는 미니 포켓몬
     v84: 보이는 조건은 CSS(.scard.next / .scard.done)가 정해요 — 지금 차례·다 한 카드에만. */
  var SCHOOL_MINI = { wash: 'eevee', dress: 'charmander', eat: 'chikorita', bag: 'pikachu' };
  function schoolArtHTML(kind, childId) {
    var svg = Art.schoolArt(kind, childId);
    var src = SCHOOL_IMG[kind];
    if (!src) return svg;
    var mini = SCHOOL_MINI[kind];
    return '<img class="scard-img" src="' + src + '?v=' + APP_ASSET_VERSION + '" alt="" width="480" height="480" decoding="async"' +
        ' onerror="this.style.display=\'none\';this.parentNode.classList.add(\'img-fail\')">' +
      '<span class="scard-svg-fallback">' + svg + '</span>' +
      (mini
        ? '<span class="scard-mini" aria-hidden="true"><img src="assets/pokemon/' + mini + '.png?v=' + APP_ASSET_VERSION +
          '" alt="" width="96" height="96"></span>'
        : '');
  }
  function schoolCardHTML(c, item, idx, locked, isNext) {
    var today = todayKey();
    var done = isDone(item.id, today);
    var lockThis = locked && !done;
    var nextNow = !!isNext && !done && !lockThis;   /* 지금 차례인 카드 */
    return '<button type="button" class="scard' + (done ? ' done' : '') + (lockThis ? ' locked' : '') + (nextNow ? ' next' : '') + '"' +
        ' data-act="school-step" data-child="' + c.id + '" data-item="' + esc(item.id) + '"' +
        ' aria-pressed="' + (done ? 'true' : 'false') + '"' +
        ' aria-label="' + (idx + 1) + '단계 ' + esc(item.label) + (done ? ' 완료' : (nextNow ? ' · 다음 차례' : '')) + '">' +
        (nextNow ? '<span class="scard-next"><img src="assets/pokemon/25.png" alt="">같이 하자!</span>' : '') +
        '<span class="scard-num" aria-hidden="true">' + (idx + 1) + '</span>' +
        '<span class="scard-art" aria-hidden="true">' + schoolArtHTML(prepKind(item, idx), c.id) +
          (done ? '<span class="scard-check">✓</span>' : '') + '</span>' +
        '<span class="scard-body">' +
          '<b class="scard-title">' + esc(item.label) + '</b>' +
          '<span class="scard-cta">' + (done ? '✓ 다 했어요' : (lockThis ? '🔒 ' + esc(morningDeadlineText()) + ' 마감' : '눌러서 완료')) + '</span>' +
        '</span>' +
      '</button>';
  }
  function schoolRowHTML(c, locked) {
    var today = todayKey();
    var items = schoolPrepItems(c.id);
    var done = items.filter(function (i) { return isDone(i.id, today); }).length;
    var pct = items.length ? Math.round(done / items.length * 100) : 0;
    var all = items.length > 0 && done >= items.length;
    /* 아직 안 끝낸 첫 번째 카드가 '지금 차례' — 노란 테두리 + '같이 하자!' 말풍선 */
    var nextId = null;
    for (var k = 0; k < items.length; k++) {
      if (!isDone(items[k].id, today)) { nextId = items[k].id; break; }
    }
    return '<section class="sc-row ' + c.color + (all ? ' all' : '') + '" aria-label="' + esc(c.name) + ' 등교 준비">' +
      '<header class="sc-rowhead">' +
        kidAvaHTML(c) +
        '<b>' + esc(c.name) + '</b>' +
        (all ? '<span class="sc-row-badge">🎉 다 챙겼어요</span>' : '') +
        '<span class="sc-rowpct">' + done + '/' + items.length + '</span>' +
        '<span class="sc-rowbar" aria-hidden="true"><i style="width:' + pct + '%"></i></span>' +
      '</header>' +
      (items.length
        ? '<div class="sc-cards">' + items.map(function (i, idx) {
            return schoolCardHTML(c, i, idx, locked, i.id === nextId);
          }).join('') + '</div>'
        : '<p class="help">아침 할 일이 없어요. 부모님 모드에서 추가해 주세요.</p>') +
      '</section>';
  }
  function renderSchoolInline() {
    var locked = morningLocked();
    var lockedOpen = S.mode !== 'parent' && inSchoolAutoWindow();
    var bothDone = schoolBothDone();
    /* 🎉 둘 다 4/4를 마치면 카드 목록 대신 '등교 준비 미션 성공!' 화면을 보여 줍니다.
       (예전에는 곧바로 일반 목록으로 빠져 버렸어요) */
    if (bothDone) return schoolWinHTML();
    return '<div class="school-view">' +
      '<div class="sv-mini">' +
        '<span class="sv-mini-txt">☀️ ' + esc(deadlineText()) + '까지 준비' +
          (locked ? ' · 🔒 ' + esc(morningDeadlineText()) + ' 마감' : '') + ' · 카드를 눌러 완료!' + (bothDone ? ' 🎉 다 했어요!' : '') + '</span>' +
        '<div class="sv-actions">' +
          (S.mode === 'parent' ? '<button type="button" class="btn btn-ghost btn-sm" data-act="school-settings">⚙️ 등교 설정</button>' : '') +
          (lockedOpen ? '' : '<button type="button" class="btn btn-ghost btn-sm" data-act="school-close">일반 목록으로</button>') +
        '</div>' +
      '</div>' +
      D.children.map(function (c) { return schoolRowHTML(c, locked); }).join('') +
      (locked
        ? '<div class="sv-foot"><p class="sv-note">🔒 ' + esc(morningDeadlineText()) + '이 지나서 아침 체크는 잠겼어요. 부모님 모드에서는 언제든 체크할 수 있어요.</p></div>'
        : '') +
    '</div>';
  }

  /* ---------------- 🎉 등교 준비 미션 성공 화면 ---------------- */
  /* 민국·이준 둘 다 등교 준비(4/4)를 마친 순간, '할 일' 탭의 등교 화면 자리에
     크게 웃는 피카츄와 함께 보여 주는 축하 화면입니다.
     [놀러 가기 ▶] → 오늘 등교 화면을 접고 ⚡ 포켓몬 탭으로,
     [일반 목록 보기] → 오늘 등교 화면을 접고 할 일 목록으로 돌아갑니다. */
  function schoolWinHTML() {
    var today = todayKey();
    var stars = schoolRewardStars();
    var bothStars = schoolBothBonusGiven() ? schoolBothBonusAmount() : 0;   /* v105 둘 다 완료 추가 별 */
    var kids = D.children.map(function (c) {
      var list = schoolPrepItems(c.id);
      var d = list.filter(function (i) { return isDone(i.id, today); }).length;
      return '<span class="sw-kid ' + c.color + '">' + c.emoji + ' ' + esc(c.name) +
        ' <b>' + d + '/' + list.length + '</b> <i aria-hidden="true">✓</i></span>';
    }).join('');
    return '<div class="school-view school-win">' +
      '<section class="sw-card" aria-label="등교 준비 미션 성공">' +
        '<img class="sw-pika" src="assets/pokemon/25-win.png" alt="활짝 웃는 피카추" ' +
          'onerror="this.onerror=null;this.src=\'assets/pokemon/25.png\'">' +
        '<h2 class="sw-title">등교 준비 미션 성공!</h2>' +
        '<p class="sw-sub">' + (bothStars > 0
          ? '보너스 별 <b>' + stars + '개</b> + 둘 다 완료 <b>' + bothStars + '개</b> = <b>' + (stars + bothStars) + '개씩</b> 받았어요! 갈 때까지 놀아도 돼요 ✨'
          : '보너스 별 <b>' + stars + '개</b>를 받았어요! 갈 때까지 놀아도 돼요 ✨') + '</p>' +
        '<button type="button" class="sw-play" data-act="school-play">놀러 가기 <i aria-hidden="true">▶</i></button>' +
        '<button type="button" class="sw-list" data-act="school-list">일반 목록 보기</button>' +
        '<div class="sw-kids">' + kids + '</div>' +
        (S.mode === 'parent'
          ? '<button type="button" class="sw-settings" data-act="school-settings">⚙️ 등교 설정 · 체크를 풀려면 일반 목록에서</button>'
          : '') +
      '</section>' +
    '</div>';
  }
  /* 오늘 등교 화면 접기 — 오늘은 다시 저절로 열리지 않아요 */
  function schoolDismiss(toPokemon) {
    markSchoolAutoDone();
    schoolAutoCloseAt = 0;
    schoolActive = false;
    clearInterval(schoolInt); schoolInt = null;
    var el = schoolBarEl();
    if (el) el.hidden = true;
    document.body.classList.remove('school-on');
    setView(toPokemon ? 'pokemon' : 'routine');
    if (toPokemon) {
      UI.confetti(30);
      chime();
      UI.toast('다 챙겼으니 신나게 놀다 와! ⚡', { emoji: '🎉', kind: 'good', duration: 2600 });
    } else {
      UI.toast('일반 할 일 목록으로 왔어요', { emoji: '✅', duration: 2200 });
    }
  }
  /* 둘 다 마친 소식은 하루 한 번만 폰·패드 잠금화면으로 보내요 */
  var SCHOOL_PUSH_KEY = 'damoa-school-push';
  function schoolPushDoneOnce() {
    try {
      var v = JSON.parse(localStorage.getItem(SCHOOL_PUSH_KEY) || 'null');
      if (v && v.date === todayKey()) return;
      localStorage.setItem(SCHOOL_PUSH_KEY, JSON.stringify({ date: todayKey(), at: Date.now() }));
    } catch (e) { return; }
    pushToPhones('☀️ 등교 준비 완료!', '민국·이준 둘 다 아침 준비를 마쳤어요 · 둘 다 별 ' + schoolBothRewardStars() + '개씩 더 ✨');
  }

  /* ---------------- 켜기 / 끄기 ---------------- */
  function startSchoolMode(opts) {
    opts = opts || {};
    closeTidyMode();
    schoolActive = true;
    var target = schoolTargetMsToday();
    /* 등교 시각 전에 켠 것만 그 시각에 저절로 끝납니다 (지난 뒤에 켜면 그대로) */
    schoolAutoCloseAt = Date.now() < target ? target : 0;
    if (opts.goTab === false) render({ keepScroll: true });
    else setView('routine');
    startSchoolTicker();
    if (opts.toast !== false) {
      UI.toast('☀️ 등교 시작! ' + deadlineText() + '까지 준비해요', { emoji: '🎒', kind: 'good', duration: 3000 });
    }
  }
  function endSchoolMode(msg) {
    schoolActive = false;
    schoolAutoCloseAt = 0;
    clearInterval(schoolInt); schoolInt = null;
    var el = schoolBarEl();
    if (el) el.hidden = true;
    render({ keepScroll: true });
    if (msg) UI.toast(msg, { emoji: '☀️', duration: 3200 });
  }
  /* 아이 모드 08:00~08:30: 두 아이 아침 5개를 다 챙기기 전에는 ⚡ 포켓몬 탭에 못 들어가요 */
  function schoolPokemonLocked() {
    if (!S) return false;
    if (S.mode === 'parent') return false;      /* 부모님은 언제든 */
    if (!inSchoolAutoWindow()) return false;    /* 평소 시간엔 언제든 자유 */
    return !schoolBothDone();                   /* 다 챙기면 바로 들어갈 수 있어요 */
  }
  function schoolPokemonLockToast() {
    UI.toast('할 일 체크되면 들어갈 수 있어요!', { emoji: '🔒', kind: 'warn', duration: 2600 });
  }

  /* 아이 모드 + 08:00~08:30 자동 실행 구간: 아이가 직접 닫을 수 없어요 */
  function schoolLockedOpen() {
    return !!(S && S.mode !== 'parent' && inSchoolAutoWindow() && schoolActive);
  }
  /* 두 아이 모두 아침 준비를 다 챙겼는가 */
  function schoolBothDone() {
    return D.children.every(function (c) { return schoolAllDone(c.id); });
  }
  /* [놀러 가기 ▶] — 둘 다 챙겼을 때만. 오늘 등교 화면을 접고 포켓몬 탭으로 */
  function schoolGoHome() {
    if (!schoolBothDone()) {
      UI.toast('아직 다 챙기지 않았어요! 하나씩 눌러서 준비해요', { emoji: '🎒', kind: 'warn', duration: 2800 });
      return;
    }
    schoolDismiss(true);
  }

  var SCHOOL_AUTO_KEY = 'damoa-school-auto';   /* { date: 'YYYY-MM-DD' } */
  var schoolAutoCloseAt = 0;                   /* 이 시각(ms)이 되면 자동으로 끝내기 · 0이면 그대로 */

  function schoolAutoDoneToday() {
    try {
      var v = JSON.parse(localStorage.getItem(SCHOOL_AUTO_KEY) || 'null');
      return !!(v && v.date === todayKey());
    } catch (e) { return false; }
  }
  function markSchoolAutoDone() {
    try { localStorage.setItem(SCHOOL_AUTO_KEY, JSON.stringify({ date: todayKey(), at: Date.now() })); } catch (e) {}
  }
  /* 오늘 등교 시각(ms) */
  function schoolTargetMsToday() {
    var tm = schoolTargetMin();
    var now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), Math.floor(tm / 60), tm % 60, 0, 0).getTime();
  }
  /* 지금이 자동 실행 시간대(등교 30분 전 ~ 등교 시각)인가 */
  function inSchoolAutoWindow() {
    var now = Date.now();
    var target = schoolTargetMsToday();
    return now >= target - 30 * 60000 && now < target;
  }
  /* 지금 등교 화면을 저절로 켜도 되는 상황인가 */
  function schoolAutoOpenIdle() {
    if (!S || !Storage.hasGate()) return false;
    if (document.body.classList.contains('gated')) return false;
    if (schoolActive) return false;
    if (tidyActive) return false;          /* 정리시간 중에는 등교 화면이 끼어들지 않아요 */
    if (document.querySelector('.modal-wrap')) return false;
    return true;
  }
  function maybeAutoOpenSchool() {
    if (!S) return;
    if (S.mode === 'parent') return;          /* 부모님 모드에서는 자동으로 켜지지 않아요 */
    if (!inSchoolAutoWindow()) return;
    if (schoolAutoDoneToday()) return;
    if (!schoolAutoOpenIdle()) return;
    startSchoolMode({ goTab: true, toast: true });
  }
  /* 10초마다 자동 실행을 살펴봐요 (앱을 켜 둔 채 08:00이 되면 바로 켜짐) */
  function startSchoolAutoWatch() {
    clearInterval(schoolAutoWatchInt);
    schoolAutoWatchInt = setInterval(maybeAutoOpenSchool, 10000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') maybeAutoOpenSchool();
    });
  }
  var schoolAutoWatchInt = null;
  function schoolStep(childId, itemId) {
    var today = todayKey();
    if (!isDone(itemId, today) && morningLocked() && morningItemIds(childId).indexOf(itemId) >= 0) {
      morningLockToast();
      return;
    }
    if (isDone(itemId, today)) {
      if (S.mode === 'parent') undoRoutine(childId, itemId);
      else UI.toast('이미 끝냈어요! ✓', { emoji: '✅', duration: 1300 });
      return;
    }
    completeRoutine(childId, itemId, true);   // 별 1개 + 저장 + 화면 갱신 (등교 화면은 알림 없이)
    chime();
    paintSchoolBar();
    schoolGrantBonuses();
    if (schoolBothDone()) schoolPushDoneOnce();
  }

  /* =========================================================
     🧹 정리시간 (5 / 10 / 15분)
     ---------------------------------------------------------
     · 팝업이 아니라 '✅ 할 일' 탭 안의 큰 화면입니다 — 위쪽 헤더와 7개 탭이
       그대로 살아 있어서 정리하는 중에도 홈·포켓몬으로 옮겨 다닐 수 있어요.
     · 다른 탭에 있어도 탭 바로 아래 남은 시간 바(#tidyBar)가 늘 보이고,
       누르면 정리 화면으로 바로 돌아옵니다.
     · 게이지 위 미니 포켓몬이 결승 깃발까지 통통 달리고, 가운데 큰 포켓몬이
       살아 움직이며 정리 응원 문구가 돌아가요.
     · 신나는 동요 멜로디는 Web Audio로 직접 연주합니다(외부 음원 없음).
     · '정리 끝! ✓'을 누르면 축하(반짝이·소리·토스트)만 하고, 별은 주지 않습니다
       (정리시간은 보상 없이 스스로 하는 습관으로 둔다고 해서요).
     ========================================================= */
  var tidy = null;
  var tidyInt = null;
  var tidyActive = false;
  var TIDY_CHEERS = [
    '장난감은 상자에 쏙!',
    '책은 책꽂이에 나란히!',
    '옷은 바구니에 쏙!',
    '인형은 침대 위에 폭신!',
    '연필은 필통에 쏙!',
    '바닥에 떨어진 건 주워요!',
    '형이랑 동생이랑 하나둘!',
    '정리하면 마음이 반짝반짝 ✨'
  ];

  var TM = { ctx: null, master: null, timer: null, playing: false, muted: false, paused: false };
  var TM_BEAT = 0.34;
  var TM_NOTES = [
    [523.25, 1], [523.25, 1], [783.99, 1], [783.99, 1], [880, 1], [880, 1], [783.99, 2],
    [698.46, 1], [698.46, 1], [659.25, 1], [659.25, 1], [587.33, 1], [587.33, 1], [523.25, 2],
    [783.99, 1], [783.99, 1], [698.46, 1], [698.46, 1], [659.25, 1], [659.25, 1], [587.33, 2],
    [783.99, 1], [783.99, 1], [698.46, 1], [698.46, 1], [659.25, 1], [659.25, 1], [587.33, 2],
    [523.25, 1], [523.25, 1], [783.99, 1], [783.99, 1], [880, 1], [880, 1], [783.99, 2],
    [698.46, 1], [698.46, 1], [659.25, 1], [659.25, 1], [587.33, 1], [587.33, 1], [523.25, 2]
  ];
  var TM_BASS = [130.81, 174.61, 130.81, 174.61, 130.81, 174.61];
  function tmBeats() {
    var n = 0;
    TM_NOTES.forEach(function (x) { n += x[1]; });
    return n;
  }
  function tmPlayNote(freq, start, dur, type, vol) {
    var ctx = TM.ctx;
    var o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'triangle';
    o.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), start + 0.03);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g);
    g.connect(TM.master);
    o.start(start);
    o.stop(start + dur + 0.03);
  }
  function tmScheduleLoop() {
    if (!TM.ctx || !TM.playing || TM.paused) return;
    var t = TM.ctx.currentTime + 0.1;
    var beat = TM_BEAT;
    TM_NOTES.forEach(function (n) {
      var dur = n[1] * beat;
      tmPlayNote(n[0], t, Math.max(0.12, dur * 0.86), 'triangle', 0.16);
      tmPlayNote(n[0] * 2, t, Math.max(0.1, dur * 0.5), 'sine', 0.05);
      t += dur;
    });
    /* 저음 베이스: 한 마디(8박)마다 */
    var barLen = 8 * beat;
    var total = tmBeats() * beat;
    for (var i = 0; i * barLen < total; i++) {
      var f = TM_BASS[i % TM_BASS.length];
      var st = TM.ctx.currentTime + 0.1 + i * barLen;
      tmPlayNote(f, st, barLen * 0.5, 'sine', 0.12);
      tmPlayNote(f * 1.5, st + barLen * 0.5, barLen * 0.4, 'sine', 0.09);
    }
  }
  function tmStart() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { TM.ctx = TM.ctx || new AC(); } catch (e) { return; }
    if (!TM.ctx) return;
    try { if (TM.ctx.state === 'suspended') TM.ctx.resume(); } catch (e) {}
    if (!TM.master) {
      TM.master = TM.ctx.createGain();
      TM.master.connect(TM.ctx.destination);
    }
    TM.master.gain.value = TM.muted ? 0 : 0.5;
    TM.playing = true;
    TM.paused = false;
    tmScheduleLoop();
    clearInterval(TM.timer);
    var loopMs = Math.round(tmBeats() * TM_BEAT * 1000) - 80;
    TM.timer = setInterval(tmScheduleLoop, Math.max(1000, loopMs));
  }
  function tmStop() {
    clearInterval(TM.timer); TM.timer = null;
    TM.playing = false;
    TM.paused = false;
    if (TM.master) { try { TM.master.gain.value = 0; } catch (e) {} }
    if (TM.ctx) { try { TM.ctx.suspend(); } catch (e) {} }
  }
  /* 노래만 잠깐 멈추기 / 이어서 (타이머와 함께 멈출 때 씁니다) */
  function tmSetPaused(on) {
    if (!TM.ctx || !TM.playing) return;
    TM.paused = !!on;
    if (on) {
      clearInterval(TM.timer); TM.timer = null;
      try { TM.ctx.suspend(); } catch (e) {}
    } else {
      try { if (TM.ctx.state === 'suspended') TM.ctx.resume(); } catch (e) {}
      tmScheduleLoop();
      var loopMs = Math.round(tmBeats() * TM_BEAT * 1000) - 80;
      clearInterval(TM.timer);
      TM.timer = setInterval(tmScheduleLoop, Math.max(1000, loopMs));
    }
  }
  function tmToggleMute() {
    TM.muted = !TM.muted;
    if (TM.master) TM.master.gain.value = TM.muted ? 0 : 0.5;
    UI.toast(TM.muted ? '노래를 껐어요 🔇' : '노래를 켰어요 🔊', { emoji: '🎵', duration: 1400 });
    tidyRepaint();
  }

  /* ---------------- 남은 시간 · 게이지 계산 ---------------- */
  function tidyLeftMs() {
    if (!tidy) return 0;
    var now = tidy.paused ? (tidy.pausedAt || Date.now()) : Date.now();
    return Math.max(0, tidy.endsAt - now);
  }
  function tidyLeftText(ms) {
    var total = Math.floor(Math.max(0, ms) / 1000);
    var m = Math.floor(total / 60), s = total % 60;
    if (m > 0) return UI.pad(m) + '분 ' + UI.pad(s) + '초';
    return s + '초';
  }
  /* 진행률(0 → 100): 포켓몬이 왼쪽에서 오른쪽 결승 깃발까지 달려요 */
  function tidyPct(ms) {
    var total = Math.max(60000, (tidy ? tidy.minutes : 10) * 60000);
    return Math.max(0, Math.min(100, ((total - ms) / total) * 100));
  }
  /* 정리에 맞는 포켓몬: 그 아이가 키우는 포켓몬, 아직 알이면 인기 포켓몬(피카츄) */
  function tidyPokemonId() {
    var cid = (tidy && tidy.childId && tidy.childId !== 'family')
      ? tidy.childId : (D.children[0] && D.children[0].id);
    var raw = (S && S.pokemon && S.pokemon[cid]) || null;
    if (raw) {
      var p = { line: raw.line || '', fed: Math.max(0, Number(raw.fed) || 0), cur: raw.cur || 0 };
      if (!p.line && p.cur && PK.species[p.cur]) p.line = PK.species[p.cur].line;
      if (p.line) {
        var sp = pkSpecies(p);
        if (sp && sp.id) return sp.id;
      }
    }
    return 25;
  }
  function tidyPokeName(id) {
    return (D.pokemonNames && D.pokemonNames[id]) || '포켓몬';
  }
  function tidyWhoName() {
    if (!tidy) return '가족';
    return tidy.childId === 'family' ? '가족 모두' : childById(tidy.childId).name;
  }
  /* '민국' + '이랑', '엄마' + '랑' — 받침에 따라 조사를 붙입니다 */
  function tidyRang(name) {
    var s = String(name || '');
    if (!s) return s + '랑';
    var c = s.charCodeAt(s.length - 1);
    if (c >= 0xAC00 && c <= 0xD7A3) return s + ((c - 0xAC00) % 28 ? '이랑' : '랑');
    return s + '랑';
  }

  /* ---------------- 모든 탭 위 남은 시간 바 ---------------- */
  function tidyBarEl() { return document.getElementById('tidyBar'); }
  function paintTidyBar() {
    var el = tidyBarEl();
    if (!el) return;
    el.hidden = !tidyActive;
    if (!tidyActive || !tidy) return;
    var left = tidyLeftMs();
    var pct = tidyPct(left);
    var lb = document.getElementById('tdBarLeft');
    var fill = document.getElementById('tdBarFill');
    var run = document.getElementById('tdBarRunner');
    var pkm = document.getElementById('tdBarPkm');
    var hint = document.getElementById('tdBarHint');
    if (lb) lb.textContent = left > 0 ? clockText(left) : '00:00';
    if (fill) {
      fill.style.width = pct + '%';
      fill.className = 'tbar-fill' + (left <= 0 ? ' over' : (pct > 82 ? ' soon' : ''));
    }
    if (run) run.style.left = Math.max(4, Math.min(96, pct)) + '%';
    if (pkm) {
      var src = pkIcon(tidyPokemonId());
      if (pkm.getAttribute('src') !== src) pkm.setAttribute('src', src);
    }
    if (hint) hint.textContent = tidy.paused ? '⏸ 멈춤' : (left <= 0 ? '정리 마무리!' : '정리 화면으로');
    el.classList.toggle('over', left <= 0);
  }

  /* ---------------- 할 일 탭 안의 정리시간 화면 ---------------- */
  function renderTidyInline() {
    if (!tidy) return '';
    var left = tidyLeftMs();
    var pct = tidyPct(left);
    var pid = tidyPokemonId();
    var cheer = tidy.paused ? '잠깐 쉬는 중이에요 ⏸'
      : (left <= 0 ? '시간이 다 됐어요! 다 같이 마무리해요 🎉' : (TIDY_CHEERS[tidy.cheerIdx || 0] || TIDY_CHEERS[0]));
    var chips = D.children.map(function (c) {
      return '<button type="button" class="chip ' + c.color + (tidy.childId === c.id ? ' active' : '') +
        '" data-act="tidy-who" data-id="' + c.id + '">' + c.emoji + ' ' + esc(c.name) + '</button>';
    }).join('') + '<button type="button" class="chip' + (tidy.childId === 'family' ? ' active' : '') +
      '" data-act="tidy-who" data-id="family">👪 가족 모두</button>';
    return '<div class="tidy-view' + (tidy.paused ? ' paused' : '') + '">' +
      '<div class="tv-head">' +
        '<div class="tv-h1"><span class="tv-ico" aria-hidden="true">🧹</span>' +
          '<span class="tv-h1t"><b>정리 시간 · ' + tidy.minutes + '분</b>' +
            '<small>' + (tidy.paused ? '일시정지했어요 · [▶️ 계속하기]를 눌러요'
              : '노래가 나와요 · 다 정리하면 [정리 끝! ✓]') + '</small></span></div>' +
        '<div class="tv-who">' + chips + '</div>' +
      '</div>' +
      '<div class="tv-timer">' +
        '<div class="tv-left"><b id="tvLeft">' + tidyLeftText(left) + '</b><span>남았어요</span></div>' +
        '<div class="tv-track" aria-hidden="true">' +
          '<i class="tv-fill' + (left <= 0 ? ' over' : (pct > 82 ? ' soon' : '')) + '" id="tvFill" style="width:' + pct + '%"></i>' +
          '<b class="tv-runner" id="tvRunner" style="left:' + Math.max(4, Math.min(96, pct)) + '%">' +
            '<img src="' + pkIcon(pid) + '" alt=""></b>' +
          '<span class="tv-goal">🏁</span>' +
        '</div>' +
      '</div>' +
      '<div class="tv-stage">' +
        '<div class="tv-bubble" id="tvCheer" aria-live="polite">' + esc(cheer) + '</div>' +
        '<div class="tv-mon"><img src="' + pkArt(pid) + '" alt="' + esc(tidyPokeName(pid)) + '가 정리를 응원해요"></div>' +
        '<div class="tv-floor" aria-hidden="true"></div>' +
        '<p class="tv-say">' + esc(tidyPokeName(pid)) + '가 ' + esc(tidyRang(tidyWhoName())) + ' 같이 정리해요!</p>' +
      '</div>' +
      '<div class="tv-actions">' +
        '<button type="button" class="btn btn-primary tv-finish" data-act="tidy-finish">정리 끝! ✓</button>' +
        '<div class="tv-minis">' +
          '<button type="button" class="tv-mini" data-act="tidy-music" aria-pressed="' + (TM.muted ? 'false' : 'true') + '">' +
            (TM.muted ? '🔇 노래 켜기' : '🔊 노래 끄기') + '</button>' +
          '<button type="button" class="tv-mini" data-act="tidy-pause" aria-pressed="' + (tidy.paused ? 'true' : 'false') + '">' +
            (tidy.paused ? '▶️ 계속하기' : '⏸ 일시정지') + '</button>' +
          '<button type="button" class="tv-mini ghost" data-act="tidy-stop">그만하기</button>' +
        '</div>' +
      '</div>' +
      '<p class="tv-note">정리시간은 별을 주지 않아요 · 다 같이 깨끗하게 정리하고 반짝반짝 축하만!</p>' +
    '</div>';
  }
  /* 화면의 숫자·게이지·응원 문구만 갱신 (화면 전체를 다시 그리지 않아요) */
  function tidyTick() {
    if (!tidyActive || !tidy) return;
    if (tidy.paused) { paintTidyBar(); return; }
    var left = tidyLeftMs();
    var pct = tidyPct(left);
    var box = document.querySelector('.tidy-view');
    var bLeft = document.getElementById('tvLeft');
    var fill = document.getElementById('tvFill');
    var run = document.getElementById('tvRunner');
    var cheer = document.getElementById('tvCheer');
    if (bLeft) bLeft.textContent = tidyLeftText(left);
    if (fill) {
      fill.style.width = pct + '%';
      fill.className = 'tv-fill' + (left <= 0 ? ' over' : (pct > 82 ? ' soon' : ''));
    }
    if (run) run.style.left = Math.max(4, Math.min(96, pct)) + '%';
    var idx = left <= 0 ? -1 : Math.floor((Date.now() - tidy.startedAt) / 3600) % TIDY_CHEERS.length;
    if (cheer && tidy.cheerIdx !== idx) {
      tidy.cheerIdx = idx;
      cheer.textContent = idx < 0 ? '시간이 다 됐어요! 다 같이 마무리해요 🎉' : TIDY_CHEERS[idx];
      cheer.className = 'tv-bubble pop';
      setTimeout(function () { if (cheer) cheer.className = 'tv-bubble'; }, 460);
    }
    if (left <= 0 && !tidy.rang) { tidy.rang = true; tidyOnZero(); }
    /* 남은 시간이 끝나면 화면도 살짝 축하 모드 */
    if (box) box.classList.toggle('over', left <= 0);
    paintTidyBar();
  }
  function tidyOnZero() {
    chime();
    UI.confetti(24);
    UI.toast('시간이 다 됐어요! 정리를 마무리하고 [정리 끝! ✓]을 눌러요', { emoji: '🧹', duration: 3600 });
  }
  function tidyRepaint() {
    if (!tidyActive) return;
    render({ keepScroll: true });
    tidyTick();
  }

  /* ================= 🧹 정리시간을 기기끼리 함께 보게 (공유 상태) =================
     로컬 모델(tidy)은 화면을 그리는 데만 쓰고, 진짜 값은 S.tidyTimer 를 거칩니다.
     · 어느 기기에서 시작·일시정지·이어서·그만하기를 해도 save() → Firestore 로 가서
       다른 기기의 #tidyBar·정리시간 화면에 같은 남은 시간이 바로 나타나요.
     · 노래·음소거는 이 기기 설정대로라서 공유하지 않습니다. */
  var lastTidyShared = null;   /* 마지막으로 화면에 반영한 S.tidyTimer */
  var tidyBooted = false;      /* 앱을 여는 중인지(첫 반영에는 알림을 띄우지 않음) */
  function tidySig(t) {
    return t ? [t.status, t.totalSec, t.endAt, t.remainSec, t.childId, t.updatedAt, t.by].join('|') : '';
  }
  function tidyBy() {
    if (S && S.actor) return String(S.actor).slice(0, 12);
    return '가족';
  }
  /* 공유 값을 이 기기 화면 모델(tidy)로 */
  function tidyFromShared(t) {
    var totalMs = Math.max(60000, (Number(t.totalSec) || 600) * 1000);
    var leftMs = t.status === 'paused'
      ? Math.max(0, (Number(t.remainSec) || 0) * 1000)
      : Math.max(0, (Number(t.endAt) || 0) - Date.now());
    var endsAt = Date.now() + leftMs;
    var elapsed = Math.max(0, totalMs - Math.min(totalMs, leftMs));
    return {
      minutes: Math.max(1, Math.round(totalMs / 60000)),
      startedAt: endsAt - totalMs,
      endsAt: endsAt,
      childId: t.childId || (D.children[0] && D.children[0].id),
      paused: t.status === 'paused',
      pausedAt: t.status === 'paused' ? Date.now() : 0,
      rang: t.status === 'paused' ? false : leftMs <= 0,
      cheerIdx: Math.floor(elapsed / 3600) % TIDY_CHEERS.length
    };
  }
  /* 지금 로컬 모델을 공유 상태로 올리고 바로 저장(Firestore까지) */
  function pushTidyShared() {
    if (!S) return;
    if (!tidy) {
      S.tidyTimer = null;
      lastTidyShared = null;
      pruneHandwriting();
      Storage.save(stateForSave(S), { immediate: true });
      return;
    }
    var totalSec = Math.max(60, Math.round(tidy.minutes * 60));
    S.tidyTimer = tidy.paused
      ? {
        status: 'paused', totalSec: totalSec, endAt: 0,
        remainSec: Math.max(0, Math.min(totalSec, Math.ceil(tidyLeftMs() / 1000))),
        childId: tidy.childId || (D.children[0] && D.children[0].id),
        updatedAt: Date.now(), by: tidyBy()
      }
      : {
        status: 'running', totalSec: totalSec, endAt: tidy.endsAt || (Date.now() + totalSec * 1000),
        remainSec: 0,
        childId: tidy.childId || (D.children[0] && D.children[0].id),
        updatedAt: Date.now(), by: tidyBy()
      };
    lastTidyShared = Object.assign({}, S.tidyTimer);
    pruneHandwriting();
    Storage.save(stateForSave(S), { immediate: true });
  }
  /* 저장된 S.tidyTimer 가 바뀌었으면 화면도 따라가게 (수신·불러오기 공통) */
  function syncTidyFromState() {
    var t = (S && S.tidyTimer) || null;
    if (t && t.status !== 'running' && t.status !== 'paused') t = null;
    var sig = tidySig(t);
    if (sig === tidySig(lastTidyShared)) return;
    var prev = lastTidyShared;
    lastTidyShared = t ? Object.assign({}, t) : null;

    if (!t) {
      if (!tidyActive && !tidy) return;
      clearInterval(tidyInt); tidyInt = null;
      tmStop();
      tidy = null; tidyActive = false;
      var bar = tidyBarEl();
      if (bar) bar.hidden = true;
      document.body.classList.remove('tidy-on');
      if (view === 'routine') render({ keepScroll: true });
      if (prev) UI.toast('정리시간이 끝났어요', { emoji: '🧹', duration: 2400 });
      return;
    }

    var fresh = !prev || prev.status !== t.status;
    tidy = tidyFromShared(t);
    tidyActive = true;
    document.body.classList.add('tidy-on');
    if (!prev && tidyBooted) {
      /* 다른 기기에서 시작된 정리시간: 이 기기에서도 노래를 틀어 봅니다
         (브라우저가 막으면 조용히 넘어가고, 음소거 여부는 각 기기 설정대로 둡니다) */
      try { tmStart(); } catch (e) {}
      UI.toast('정리 시간이 시작됐어요 · ' + tidy.minutes + '분', { emoji: '🧹', kind: 'good', duration: 2800 });
    } else if (fresh && t.status === 'paused') {
      try { tmSetPaused(true); } catch (e) {}
      UI.toast('정리시간을 잠깐 멈췄어요', { emoji: '⏸', duration: 2000 });
    } else if (fresh && t.status === 'running') {
      try { tmSetPaused(false); } catch (e) {}
    }
    clearInterval(tidyInt);
    tidyInt = setInterval(tidyTick, 250);
    paintTidyBar();
    if (view === 'routine') render({ keepScroll: true });
    tidyTick();
  }

  /* ---------------- 켜기 / 잠깐 멈추기 / 끄기 ---------------- */
  function startTidy(minutes, childId) {
    minutes = Number(minutes) || 10;
    if (minutes < 1 || minutes > 60) minutes = 10;
    /* 이미 돌고 있으면 시간을 새로 잡지 않고 정리 화면으로만 데려와요 */
    if (tidyActive) {
      if (view === 'routine') window.scrollTo({ top: 0, behavior: 'smooth' });
      else setView('routine');
      UI.toast('이미 정리 시간이 돌아가고 있어요', { emoji: '🧹', duration: 1800 });
      return;
    }
    if (schoolActive) endSchoolMode(null);
    var now = Date.now();
    var cid = childId && childId !== 'null' && childId !== 'undefined' ? childId : null;
    tidy = {
      minutes: minutes,
      startedAt: now,
      endsAt: now + minutes * 60000,
      childId: cid || routineChild || D.children[0].id,
      paused: false,
      pausedAt: 0,
      rang: false,
      cheerIdx: 0
    };
    tidyActive = true;
    TM.muted = !(S.tidyCfg && S.tidyCfg.music !== false);
    TM.paused = false;
    if (view !== 'routine') setView('routine');
    else render({ scrollTop: true });
    paintTidyBar();
    tmStart();
    clearInterval(tidyInt);
    tidyInt = setInterval(tidyTick, 250);
    tidyTick();
    pushTidyShared();      /* 폰·패드 어느 쪽에서 시작해도 서로 바로 보이게 */
    UI.toast('🧹 정리 시작! ' + minutes + '분 동안 다 같이 정리해요', { emoji: '🎵', kind: 'good', duration: 3000 });
  }
  function tidyPauseToggle() {
    if (!tidy) return;
    if (tidy.paused) {
      /* 멈춰 있던 시간은 빼고 이어서 흘러가요 */
      tidy.endsAt += Date.now() - (tidy.pausedAt || Date.now());
      tidy.paused = false;
      tidy.pausedAt = 0;
      tmSetPaused(false);
      UI.toast('이어서 정리해요! ▶️', { emoji: '🧹', duration: 1500 });
    } else {
      tidy.paused = true;
      tidy.pausedAt = Date.now();
      tmSetPaused(true);
      UI.toast('잠깐 멈췄어요 · [▶️ 계속하기]로 이어가요', { emoji: '⏸', duration: 2000 });
    }
    pushTidyShared();      /* 멈춤·이어서도 다른 기기에 바로 */
    tidyRepaint();
  }
  function closeTidyMode(msg) {
    var had = tidyActive;
    clearInterval(tidyInt); tidyInt = null;
    tmStop();
    tidy = null;
    tidyActive = false;
    /* 공유 타이머도 꺼 두어야 다른 기기의 남은 시간 바도 같이 사라집니다 */
    if (S && S.tidyTimer) {
      S.tidyTimer = null;
      lastTidyShared = null;
      pruneHandwriting();
      Storage.save(stateForSave(S), { immediate: true });
    }
    var el = tidyBarEl();
    if (el) el.hidden = true;
    document.body.classList.remove('tidy-on');
    if (msg && had) UI.toast(msg, { emoji: '🧹', duration: 2600 });
  }
  function finishTidy() {
    if (!tidy) return;
    var left = tidyLeftMs();
    var inTime = left > 0;
    var who = tidy.childId === 'family' ? '가족 모두' : childById(tidy.childId).name;
    closeTidyMode(null);
    render({ keepScroll: true });
    UI.confetti(inTime ? 64 : 28);
    chime();
    UI.toast('정리 끝! ' + who + (inTime ? ' · 시간 안에 아주 깔끔하게 정리했어요 ✨' : ' · 끝까지 정리했어요 ✨'),
      { emoji: inTime ? '🎉' : '👏', kind: 'good', duration: 3400 });
    pushToPhones('🧹 정리 끝!', who + (inTime ? ' · 시간 안에 정리를 마쳤어요 ✨' : ' · 정리를 마무리했어요 ✨'));
  }
  function tidyStop() {
    if (!tidy) return;
    closeTidyMode('정리시간을 그만뒀어요');
    render({ keepScroll: true });
  }
  function tidyWhoPick(id) {
    if (!tidy) return;
    tidy.childId = id || D.children[0].id;
    pushTidyShared();
    tidyRepaint();
  }
  /* 상단 [🧹 정리] 바로가기 — 몇 분 정리할지 고르고 바로 시작 */
  function quickTidyTap() {
    if (tidyActive) {
      if (view === 'routine') window.scrollTo({ top: 0, behavior: 'smooth' });
      else setView('routine');
      UI.toast('정리 시간이 돌아가고 있어요', { emoji: '🧹', duration: 1600 });
      return;
    }
    var mins = (S.tidyCfg && S.tidyCfg.mins && S.tidyCfg.mins.length) ? S.tidyCfg.mins : [5, 10, 15];
    UI.modal({
      title: '🧹 정리시간',
      bodyHTML: '<p class="modal-text">몇 분 동안 정리할까요? 노래가 나오고, 다 정리하면 [정리 끝! ✓]을 눌러요.</p>' +
        '<div class="qt-grid">' + mins.map(function (m) {
          return '<button type="button" class="qt-min" data-qt="' + m + '" aria-label="' + m + '분 정리 시작">' +
            '<b>' + m + '</b><span>분</span></button>';
        }).join('') + '</div>',
      actions: [{ label: '닫기', kind: 'ghost' }],
      onOpen: function (wrap, close) {
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-qt]');
          if (!b) return;
          var m = b.getAttribute('data-qt');
          close(null);
          startTidy(m);
        });
      }
    });
  }

  /* =========================================================
     ✍️ 우체통 손글씨 편지 (스티커 아님 · 진짜 손글씨)
     ---------------------------------------------------------
     · 캔버스에 손가락/마우스로 쓰고, 색·굵기·지우개·처음부터를 고를 수 있어요.
     · 보내면 그림(이미지)으로 가족방에 저장되고 잠금화면 알림도 갑니다.
     · 그림은 JPEG로 작게 압축하고, 문서가 너무 무거워지면 오래된 그림부터 정리합니다.
     ========================================================= */
  var HW_W = 900, HW_H = 560;
  var HW = { draft: null, dctx: null, ink: false, color: '#4A3F35', size: 7, eraser: false, bound: false, op: false, last: null };
  var HW_COLORS = ['#4A3F35', '#E2554B', '#2F8F5B', '#2F7BC4', '#8A5BD0', '#E27AA8'];
  var HW_SIZES = [{ v: 5, label: '얇게' }, { v: 9, label: '보통' }, { v: 16, label: '굵게' }];
  var HW_LIMIT = 480000;   // 손글씨 그림 전체 길이 상한(글자 수)

  function hwEnsure() {
    if (HW.draft) return HW.draft;
    var c = document.createElement('canvas');
    c.width = HW_W; c.height = HW_H;
    var g = c.getContext('2d');
    g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, HW_W, HW_H);
    HW.draft = c; HW.dctx = g; HW.ink = false;
    return c;
  }
  function hwReset() {
    hwEnsure();
    HW.dctx.fillStyle = '#FFFFFF';
    HW.dctx.fillRect(0, 0, HW_W, HW_H);
    HW.ink = false;
    HW.last = null;
    hwMount();
  }
  function hwMount() {
    var cv = document.getElementById('hwCanvas');
    if (!cv) return;
    hwEnsure();
    var wrap = cv.parentNode;
    var cssW = Math.max(240, Math.floor(cv.getBoundingClientRect().width || (wrap && wrap.clientWidth) || 320));
    var cssH = Math.round(cssW * HW_H / HW_W);
    /* 폰에서는 종이를 짧게 — 편지 쓰기가 너무 길어지지 않도록 */
    if (window.innerWidth <= 760) cssH = Math.min(cssH, 170);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.style.height = cssH + 'px';
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
    var g = cv.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, cssW, cssH);
    g.drawImage(HW.draft, 0, 0, cssW, cssH);
    cv.__cssW = cssW; cv.__cssH = cssH;
    hwRefreshHint();
    if (cv.__bound) return;
    cv.__bound = true;

    function norm(ev) {
      var r = cv.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return { x: (ev.clientX - r.left) / r.width, y: (ev.clientY - r.top) / r.height };
    }
    function drawDot(p) {
      var r = cv.getBoundingClientRect();
      var col = HW.eraser ? '#FFFFFF' : HW.color;
      var wCss = HW.eraser ? HW.size * 3 : HW.size;
      var g2 = cv.getContext('2d');
      g2.fillStyle = col;
      g2.beginPath();
      g2.arc(p.x * r.width, p.y * r.height, wCss / 2, 0, Math.PI * 2);
      g2.fill();
      var d = HW.dctx;
      d.fillStyle = col;
      d.beginPath();
      d.arc(p.x * HW_W, p.y * HW_H, (wCss * (HW_W / r.width)) / 2, 0, Math.PI * 2);
      d.fill();
      HW.ink = HW.ink || !HW.eraser;
      hwRefreshHint();
    }
    function drawSeg(a, b) {
      var r = cv.getBoundingClientRect();
      if (!r.width) return;
      var col = HW.eraser ? '#FFFFFF' : HW.color;
      var wCss = HW.eraser ? HW.size * 3 : HW.size;
      var g2 = cv.getContext('2d');
      g2.strokeStyle = col; g2.lineWidth = wCss; g2.lineCap = 'round'; g2.lineJoin = 'round';
      g2.beginPath();
      g2.moveTo(a.x * r.width, a.y * r.height);
      g2.lineTo(b.x * r.width, b.y * r.height);
      g2.stroke();
      var d = HW.dctx;
      d.strokeStyle = col; d.lineWidth = wCss * (HW_W / r.width); d.lineCap = 'round'; d.lineJoin = 'round';
      d.beginPath();
      d.moveTo(a.x * HW_W, a.y * HW_H);
      d.lineTo(b.x * HW_W, b.y * HW_H);
      d.stroke();
      HW.ink = HW.ink || !HW.eraser;
    }
    cv.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      try { cv.setPointerCapture(ev.pointerId); } catch (e) {}
      var p = norm(ev);
      if (!p) return;
      HW.op = true; HW.last = p;
      drawDot(p);
    });
    cv.addEventListener('pointermove', function (ev) {
      if (!HW.op) return;
      ev.preventDefault();
      var p = norm(ev);
      if (!p) return;
      if (HW.last) drawSeg(HW.last, p);
      HW.last = p;
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (k) {
      cv.addEventListener(k, function () { HW.op = false; HW.last = null; hwRefreshHint(); });
    });
  }
  function hwRefreshHint() {
    var hint = document.getElementById('hwHint');
    if (hint) hint.style.display = HW.ink ? 'none' : '';
    var block = document.querySelector('.hw-block');
    if (block) block.classList.toggle('has-ink', !!HW.ink);
    refreshMailCounter();   /* 하단 안내(손글씨 담김)도 함께 갱신 */
  }
  function hwPaintTools() {
    $$('.hw-swatch').forEach(function (b) {
      b.classList.toggle('active', !HW.eraser && b.getAttribute('data-color') === HW.color);
    });
    $$('.hw-size').forEach(function (b) {
      b.classList.toggle('active', !HW.eraser && Number(b.getAttribute('data-size')) === HW.size);
    });
    var er = document.querySelector('.hw-eraser');
    if (er) er.classList.toggle('active', HW.eraser);
  }
  function hwExport() {
    hwEnsure();
    var w = 760, h = Math.round(w * HW_H / HW_W);
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    g.fillStyle = '#FFFFFF';
    g.fillRect(0, 0, w, h);
    g.drawImage(HW.draft, 0, 0, w, h);
    var url = c.toDataURL('image/jpeg', 0.72);
    if (url.length > 100000) url = c.toDataURL('image/jpeg', 0.5);
    return url;
  }
  /* 문서 크기 보호: 손글씨 그림이 많아지면 오래된 것부터 그림만 비웁니다 */
  function pruneHandwriting() {
    if (!S || !Array.isArray(S.messages)) return;
    var total = 0;
    S.messages.forEach(function (m) { if (m && typeof m.hw === 'string') total += m.hw.length; });
    if (total <= HW_LIMIT) return;
    var list = S.messages.filter(function (m) { return m && typeof m.hw === 'string'; })
      .sort(function (a, b) { return (a.ts || 0) - (b.ts || 0); });
    for (var i = 0; i < list.length && total > HW_LIMIT; i++) {
      total -= list[i].hw.length;
      list[i].hw = null;
      list[i].hwDropped = 1;
    }
  }
  function handLetterHTML() {
    return '<div class="hw-block">' +
      '<div class="hw-head"><b>✍️ 손글씨</b><span>적으면 편지에 함께 담겨요</span></div>' +
      '<div class="hw-tools">' +
        '<div class="hw-colors">' + HW_COLORS.map(function (c) {
          return '<button type="button" class="hw-swatch' + (!HW.eraser && HW.color === c ? ' active' : '') + '" style="background:' + c + '" data-act="hw-color" data-color="' + c + '" aria-label="연필 색"></button>';
        }).join('') + '</div>' +
        '<div class="hw-sizes">' + HW_SIZES.map(function (s) {
          return '<button type="button" class="hw-size' + (!HW.eraser && HW.size === s.v ? ' active' : '') + '" data-act="hw-size" data-size="' + s.v + '">' + s.label + '</button>';
        }).join('') + '</div>' +
        '<button type="button" class="hw-eraser' + (HW.eraser ? ' active' : '') + '" data-act="hw-eraser">🧽 지우개</button>' +
        '<button type="button" class="hw-clear" data-act="hw-clear">🔄 처음부터</button>' +
      '</div>' +
      '<div class="hw-stage">' +
        '<canvas id="hwCanvas" class="hw-canvas" aria-label="손글씨 편지 쓰는 종이"></canvas>' +
        '<div class="hw-hint" id="hwHint">여기에 손가락으로 써 보세요 ✍️</div>' +
      '</div>' +
    '</div>';
  }
  function viewHandwriting(id) {
    var m = S.messages.filter(function (x) { return x.id === id; })[0];
    if (!m || !m.hw) return;
    UI.modal({
      title: (m.fromName || '아이') + '의 손글씨 편지',
      bodyHTML: '<img class="hw-big" src="' + m.hw + '" alt="손글씨 편지">' +
        (m.text ? '<p class="help" style="margin-top:8px">' + esc(m.text) + '</p>' : ''),
      actions: [{ label: '닫기', kind: 'ghost' }]
    });
  }

  /* =========================================================
     ⚡ 별 모아서 포켓몬 키우기 (알 → 3단계 진화)
     ---------------------------------------------------------
     · 3단계 진화 라인 20가지. 모두 알(🥚)에서 시작해요.
       단계마다 별 1개 = Lv.1 (별 0개 Lv.0) — 별 100개를 먹이면 다음 단계로
       알 Lv.0~99 → (별 100개) → 1단계 Lv.0~ → 2단계 Lv.0~ → 최종 진화 Lv.100
     · 최종 진화하면 도감에 등록되고 새 알을 고를 수 있어요.
     · 부화·레벨업·진화 순간에는 플래시·꽃가루·효과음과 함께 축하 화면이 떠요.
     ========================================================= */
  var PK = (function () {
    var DEX = window.POKEDEX || { species: {}, moves: {}, lines: [] };
    var species = {};
    var lines = [];
    var lineByKey = {};
    var seen = {};

    function addLine(key, ids, name) {
      ids = (ids || []).map(Number).filter(Boolean);
      if (!ids.length) return;
      var sig = ids.join('-');
      if (seen[sig]) { lineByKey[key] = seen[sig]; return; }   /* 같은 라인은 이름표(key)만 이어 줍니다 */
      var stages = ids.map(function (id) { return [id]; });
      var line = { key: key, name: name || (species[ids[0]] ? species[ids[0]].ko : String(ids[0])), stages: stages, sig: sig };
      lines.push(line);
      lineByKey[key] = line;
      seen[sig] = line;
    }

    /* 1) 전국도감 1~1025 (PokeAPI) */
    Object.keys(DEX.species || {}).forEach(function (k) {
      var s = DEX.species[k];
      species[s.id] = {
        id: s.id, ko: s.ko, en: s.en || '', genus: s.genus || '',
        types: s.types || [], h: s.h || 0, w: s.w || 0,
        dex: s.dex || '', dx: s.dx || '', st: s.st || [0, 0, 0, 0, 0, 0],
        mv: s.mv || [], px: !!s.px, ev: s.ev || null,
        line: '', stage: 0, stageCount: 1, next: [], final: false
      };
    });
    /* 2) 예전 data.js 라인 20가지 — key 를 그대로 살려 기존 저장값과 맞춥니다 */
    (D.pokemonLines || []).forEach(function (l) { addLine(l.key, l.ids, l.name); });
    /* 3) 나머지 진화 라인 */
    (DEX.lines || []).forEach(function (ids) {
      var base = species[ids[0]];
      addLine('l' + ids.join('-'), ids, base ? base.ko : '');
    });
    /* 라인마다 단계·다음 모습·최종 여부를 채웁니다 */
    lines.forEach(function (line) {
      line.stages.forEach(function (ids, si) {
        ids.forEach(function (id) {
          var sp = species[id];
          if (!sp) return;
          if (!sp.line) { sp.line = line.key; sp.stage = si; sp.stageCount = line.stages.length; }
          sp.next = (line.stages[si + 1] || []).slice();
          if (si === line.stages.length - 1) sp.final = true;
        });
      });
    });
    var finals = Object.keys(species).map(Number).filter(function (id) { return species[id].final; });
    return { species: species, lines: lines, lineByKey: lineByKey, finals: finals, moves: DEX.moves || {}, dex: DEX };
  })();
  function pkArt(id) {
    return 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/' + id + '.png';
  }
  function pkIcon(id) {
    return 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/' + id + '.png';
  }
  /* 그 아이가 지금 키우는 포켓몬의 도감 번호 (알이면 25 피츄 기본) */
  function pkSpriteId(childId) {
    var p = pkOf(childId);
    if (p && p.line) {
      var sp = pkSpecies(p);
      if (sp && sp.id) return sp.id;
    }
    return 25;
  }
  function pkPerLevel() {
    return clampNum((S && S.pkCfg && S.pkCfg.perLevel), 10, 1000, 100);
  }
  function pkOf(childId) {
    S.pokemon = S.pokemon || {};
    if (!S.pokemon[childId]) S.pokemon[childId] = { line: '', cur: 0, fed: 0, dex: [] };
    var p = S.pokemon[childId];
    p.fed = Math.max(0, Number(p.fed) || 0);
    if (!Array.isArray(p.dex)) p.dex = [];
    /* 예전(단계 없이 종류만 있던) 값도 알아서 라인으로 옮겨 줍니다 */
    if (!p.line && p.cur && PK.species[p.cur]) p.line = PK.species[p.cur].line;
    if (!p.line) p.cur = 0;
    /* 예전 저장값도 지금 단계까지 거쳐 온 모습이 도감에 남도록 맞춰 둡니다 */
    if (p.line && PK.lineByKey[p.line]) {
      var line0 = PK.lineByKey[p.line];
      var st0 = Math.min(pkStage(p), line0.stages.length);
      for (var si0 = 1; si0 <= st0; si0++) {
        var sid0 = line0.stages[si0 - 1][0];
        if (p.dex.indexOf(sid0) < 0) p.dex.push(sid0);
      }
      if (pkComplete(p)) {
        var fid0 = line0.stages[line0.stages.length - 1][0];
        if (p.dex.indexOf(fid0) < 0) p.dex.push(fid0);
      }
    }
    return p;
  }
  function pkLine(p) {
    if (!p || !p.line) return null;
    return PK.lineByKey[p.line] || null;
  }
  /* 진화 별 기준 — 한 단계당 별 pkPerLevel()(기본 100)개
       · 1단계 라인: 알 0~99 → 부화 100~ (그대로 최종 완성)
       · 2단계 라인: 알 0~99 → 1단계 100~199 → 2단계 200~ (최종 완성)
       · 3단계 라인: 알 0~99 → 1단계 100~199 → 2단계 200~299 → 3단계 300~ (최종 완성)
     라인 길이를 넘는 단계는 없어요 (maxStage = line.stages.length). */
  function pkThresholds(line) {
    var n = Math.max(1, (line && line.stages) ? line.stages.length : 1);
    var per = pkPerLevel();
    var out = [];
    for (var i = 1; i <= n; i++) out.push(per * i);
    return out;
  }
  /* 먹인 별 → Lv. — 그 단계에서 먹인 별 1개가 곧 1레벨!
       · 단계 안: Lv.(먹인 별 % 100) — 별 0개 Lv.0 … 별 99개 Lv.99
       · 다음 단계로 부화·진화하면 새 단계 Lv.0부터 다시 올라가요
       · 라인을 다 키우면(최종 진화·도감 등록) Lv.100 */
  function pkLevel(p) {
    if (typeof p === 'number') p = { fed: p };   /* 숫자만 넘어와도 단계 정보 없이 계산 */
    if (!p) return 0;
    if (pkComplete(p)) return 100;
    return Math.max(0, Math.min(99, Math.floor(pkProg(p.fed))));
  }
  /* 이번 단계에서 먹인 별 (100개 단위로 다시 0부터) */
  function pkProg(fed) { return Math.max(0, Math.floor(Number(fed) || 0)) % pkPerLevel(); }
  /* 0 = 알, 1~라인 길이 = 진화 단계 */
  function pkStage(p) {
    var line = pkLine(p);
    if (!line) return 0;
    var th = pkThresholds(line);
    var fed = Math.max(0, Math.floor(Number(p.fed) || 0));
    var st = 0;
    while (st < th.length && fed >= th[st]) st++;
    return st;
  }
  /* 라인의 마지막 단계까지 다 키웠는가 (3단계 300개 · 2단계 200개 · 1단계 100개) */
  function pkComplete(p) {
    var line = pkLine(p);
    if (!line) return false;
    return pkStage(p) >= line.stages.length;
  }
  /* 다음 진화까지 남은 별 */
  function pkNeed(p) {
    var line = pkLine(p);
    if (!line) return pkPerLevel();
    var th = pkThresholds(line), st = pkStage(p);
    if (st >= line.stages.length) return 0;
    return Math.max(0, th[st] - Math.floor(Number(p.fed) || 0));
  }
  function pkSpecies(p) {
    var line = pkLine(p);
    if (!line) return null;
    var st = pkStage(p);
    if (st <= 0) return null;
    return PK.species[line.stages[st - 1][0]] || null;
  }
  /* 다음에 될 모습 (알이면 부화할 1단계) */
  function pkNextSpecies(p) {
    var line = pkLine(p);
    if (!line) return null;
    var st = pkStage(p);
    if (st >= line.stages.length) return null;
    return PK.species[line.stages[st === 0 ? 0 : st][0]] || null;
  }
  function pkStageName(st, n) {
    n = n || 3;
    if (st <= 0) return '알';
    if (st >= n) return n === 1 ? '부화' : (n === 2 ? '2단계 · 최종' : n + '단계 · 최종');
    return st + '단계';
  }
  /* 아이 화면 문구: 알 단계에서는 어떤 포켓몬인지 절대 말하지 않습니다.
     부모님 관리 화면에서만 reveal=true 로 실제 라인을 함께 봅니다. */
  function pkStateText(childId, reveal) {
    var p = pkOf(childId);
    var line = pkLine(p);
    var sp = pkSpecies(p);
    var stars = S.stars[childId] || 0;
    if (!line) return '아직 알을 안 골랐어요 · 별 ' + stars;
    if (sp) return sp.ko + ' Lv.' + pkLevel(p) + ' · ' + pkStageName(pkStage(p), line.stages.length) + ' · 별 ' + stars;
    return '🥚 신비한 알 Lv.' + pkLevel(p) +
      (reveal && line ? ' (속: ' + line.name + ' 라인)' : '') + ' · 별 ' + stars;
  }
  function pkRegisterDex(childId, id) {
    var p = pkOf(childId);
    id = Number(id) || 0;
    if (!id || p.dex.indexOf(id) >= 0) return false;
    p.dex.push(id);
    return true;
  }
  /* 지금까지 거쳐 온 모습(1단계 → 2단계 → 최종)을 도감에 차곡차곡 등록 */
  function pkSyncDex(p) {
    var line = pkLine(p);
    var added = [];
    if (!line) return added;
    function add(id) {
      id = Number(id) || 0;
      if (id && p.dex.indexOf(id) < 0) { p.dex.push(id); added.push(id); }
    }
    var st = Math.min(pkStage(p), line.stages.length);
    for (var i = 1; i <= st; i++) add(line.stages[i - 1][0]);
    if (pkComplete(p)) add(line.stages[line.stages.length - 1][0]);
    return added;
  }
  /* ---------- 효과음 (Web Audio) ---------- */
  function pkTone(freq, start, dur, type, vol) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!pkTone.ctx) pkTone.ctx = new AC();
      var ctx = pkTone.ctx;
      if (ctx.state === 'suspended') ctx.resume();
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type || 'triangle';
      o.frequency.setValueAtTime(freq, start);
      g.gain.setValueAtTime(0.0001, start);
      g.gain.exponentialRampToValueAtTime(vol || 0.13, start + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(start);
      o.stop(start + dur + 0.02);
    } catch (e) {}
  }
  function pkSound(kind, n) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!pkTone.ctx) pkTone.ctx = new AC();
      var t0 = pkTone.ctx.currentTime + 0.02;
      if (kind === 'feed') {
        pkTone(1046.5, t0, 0.12, 'sine', 0.1);
        pkTone(1568, t0 + 0.07, 0.16, 'sine', 0.08);
        /* 별이 쏟아지는 소리 — 반짝이는 고음이 연달아 (연타할 땐 조금 쉬어요) */
        var now = Date.now();
        if (!pkSound.showerAt || now - pkSound.showerAt > 110) {
          pkSound.showerAt = now;
          var many = Math.max(4, Math.min(14, 4 + Math.round((n || 1) * 0.9)));
          for (var i = 0; i < many; i++) {
            pkTone(1400 + Math.random() * 1400, t0 + 0.03 + i * (0.028 + Math.random() * 0.02), 0.09 + Math.random() * 0.12, 'sine', 0.032);
          }
        }
      } else if (kind === 'level') {
        [784, 988, 1175].forEach(function (f, i) { pkTone(f, t0 + i * 0.09, 0.2, 'triangle', 0.11); });
      } else if (kind === 'poke') {
        /* 톡톡 — 짧고 귀여운 "뽁" 소리 (연타 때는 조금 쉬어요) */
        var pnow = Date.now();
        if (!pkSound.pokeAt || pnow - pkSound.pokeAt > 90) {
          pkSound.pokeAt = pnow;
          pkTone(880, t0, 0.07, 'sine', 0.075);
          pkTone(1320, t0 + 0.045, 0.09, 'sine', 0.05);
        }
      } else if (kind === 'nofeed') {
        /* 별이 없을 때 — 시무룩 내려가는 두 음 */
        pkTone(622, t0, 0.14, 'sine', 0.075);
        pkTone(466, t0 + 0.13, 0.22, 'sine', 0.065);
      } else {
        /* 부화·진화 팡파레 */
        [523, 659, 784, 1046, 1318].forEach(function (f, i) {
          pkTone(f, t0 + i * 0.11, 0.3, 'triangle', 0.13);
          pkTone(f / 2, t0 + i * 0.11, 0.26, 'sine', 0.08);
        });
        pkTone(1568, t0 + 0.62, 0.6, 'sine', 0.12);
      }
    } catch (e) {}
  }
  /* ---------- 별 폭죽 (캔버스 파티클) ----------
     별을 먹일 때마다 수십~수백 개의 ⭐이 분수처럼 솟아 사방으로 쏟아집니다.
     · 캔버스 하나에 모든 별을 그려 빠르게 연타해도 렉이 없어요.
     · 동시에 살아 있는 별은 MAX 개까지만 (넘치면 오래된 별부터 정리). */
  var pkFx = (function () {
    var cv = null, ctx = null, parts = [], raf = 0, W = 0, H = 0, lastT = 0;
    var MAX = 700;
    var COLORS = ['#FFB300', '#FFC61A', '#FF7A00', '#FF5FA2', '#3FA9F5', '#FFD54A', '#FFFFFF'];
    function ensure() {
      if (cv && cv.isConnected) { if (!ctx) ctx = cv.getContext('2d'); return; }
      cv = document.createElement('canvas');
      cv.className = 'pk-fx';
      cv.setAttribute('aria-hidden', 'true');
      document.body.appendChild(cv);
      ctx = cv.getContext('2d');
      window.addEventListener('resize', resize);
      resize();
    }
    function resize() {
      if (!cv || !ctx) return;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.max(1, Math.round(W * dpr));
      cv.height = Math.max(1, Math.round(H * dpr));
      cv.style.width = W + 'px';
      cv.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    function drawStar(x, y, r, rot) {
      ctx.beginPath();
      for (var i = 0; i < 10; i++) {
        var rr = i % 2 ? r * 0.44 : r;
        var a = rot + i * Math.PI / 5 - Math.PI / 2;
        var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
    function add(p) {
      if (parts.length >= MAX) parts.shift();
      parts.push(p);
    }
    function kick() {
      if (raf) return;
      lastT = 0;
      raf = requestAnimationFrame(tick);
    }
    /* 1초 기준으로 움직여요 — 화면 주사율이 달라도 별이 너무 빨리 사라지지 않습니다 */
    function tick(t) {
      raf = 0;
      if (!ctx) return;
      var dt = lastT ? Math.min(0.06, (t - lastT) / 1000) : 0.016;
      lastT = t;
      ctx.clearRect(0, 0, W, H);
      for (var i = parts.length - 1; i >= 0; i--) {
        var p = parts[i];
        p.life += dt;
        p.vy += p.g * dt;
        p.vx *= (1 - 0.8 * dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        /* 화면 밖으로 나가면 살짝 튕겨서 별이 화면 안에 머물게 */
        if (p.x < -24) { p.x = -24; p.vx = Math.abs(p.vx) * 0.55; }
        if (p.x > W + 24) { p.x = W + 24; p.vx = -Math.abs(p.vx) * 0.55; }
        var k = 1 - p.life / p.ttl;
        /* 쏟아지는 별은 화면 아래로 내려가면 위에서 다시 내려오게 (쏟아지는 동안 계속) */
        if (p.recycle && p.y > H + 30) {
          if (Date.now() < p.until) {
            p.x = Math.random() * W;
            p.y = -20 - Math.random() * 70;
            p.vy = 80 + Math.random() * 110;
            p.vx = (Math.random() - 0.5) * 46;
            p.life = 0;
            continue;
          }
          parts.splice(i, 1); continue;
        }
        if (k <= 0) {
          if (p.recycle && Date.now() < p.until) { p.life = 0; k = 1; }
          else { parts.splice(i, 1); continue; }
        }
        if (p.y > H + 30) { parts.splice(i, 1); continue; }
        ctx.globalAlpha = k > 0.55 ? 1 : Math.max(0, k / 0.55);
        ctx.fillStyle = p.color;
        if (p.kind === 'dot') {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r * 0.42, 0, 6.283);
          ctx.fill();
        } else {
          drawStar(p.x, p.y, p.r * (0.6 + 0.4 * k), p.rot);
          if (p.r > 9) {
            ctx.fillStyle = 'rgba(255,255,255,.85)';
            ctx.beginPath();
            ctx.arc(p.x - p.r * 0.18, p.y - p.r * 0.2, p.r * 0.22, 0, 6.283);
            ctx.fill();
          }
        }
      }
      ctx.globalAlpha = 1;
      if (parts.length) raf = requestAnimationFrame(tick);
      else { ctx.clearRect(0, 0, W, H); lastT = 0; }
    }
    function mk(x, y, vx, vy, g, opts) {
      var big = Math.random() < 0.22;
      return {
        x: x, y: y, vx: vx, vy: vy, g: g,
        r: big ? 14 + Math.random() * 9 : 6 + Math.random() * 8,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 6,
        life: 0,
        ttl: (opts && opts.ttl) || 2.6 + Math.random() * 1.2,
        color: COLORS[(Math.random() * COLORS.length) | 0],
        kind: Math.random() < 0.3 ? 'dot' : 'star'
      };
    }
    /* 한 점에서 사방으로 터지는 별 */
    function burst(cx, cy, n, opts) {
      opts = opts || {};
      ensure();
      if (document.hidden) return;
      var power = opts.power || 1;
      for (var i = 0; i < n; i++) {
        var ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 2;
        var sp = (70 + Math.random() * 210) * power;
        add(mk(cx + (Math.random() - 0.5) * 30, cy + (Math.random() - 0.5) * 30,
          Math.cos(ang) * sp, Math.sin(ang) * sp - (opts.up ? 60 : 20),
          360 + Math.random() * 260, { ttl: 2.4 + Math.random() * 1.2 }));
      }
      kick();
    }
    /* 아래에서 위로 솟구치는 별 분수 */
    function fountain(cx, cy, n) {
      ensure();
      if (document.hidden) return;
      for (var i = 0; i < n; i++) {
        var ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.0;
        var sp = 300 + Math.random() * 300;
        add(mk(cx + (Math.random() - 0.5) * 160, cy + Math.random() * 12,
          Math.cos(ang) * sp * 0.6, Math.sin(ang) * sp,
          700 + Math.random() * 240, { ttl: 2.4 + Math.random() * 1.3 }));
      }
      kick();
    }
    /* 화면 위에서 별이 쏟아지는 비 — 쏟아지는 동안은 아래로 내려가면 다시 위에서 내려와요 */
    function rain(n, durationMs) {
      ensure();
      if (document.hidden) return;
      var until = Date.now() + (durationMs || 2600);
      for (var i = 0; i < n; i++) {
        var p = mk(Math.random() * W, -20 - Math.random() * 480,
          (Math.random() - 0.5) * 46, 80 + Math.random() * 110,
          30 + Math.random() * 40, { ttl: 7 });
        p.recycle = true;
        p.until = until;
        add(p);
      }
      kick();
    }
    return { burst: burst, fountain: fountain, rain: rain, resize: resize };
  })();
  /* 별을 먹인 만큼 화면에 별을 마구 뿌립니다 (1개→약 50개, 10개→약 250개)
     한 번에 다 터뜨리지 않고 몇 차례 더 터뜨려 별이 계속 쏟아지는 느낌을 냅니다. */
  function pkStarStorm(artEl, n, big) {
    var box = artEl ? artEl.getBoundingClientRect() : null;
    if (!box || !box.width) {
      var card = document.querySelector('.pk-duo-col.active .pk-card') || document.querySelector('.pk-card');
      box = card ? card.getBoundingClientRect() : null;
    }
    if (!box || !box.width) return;
    var cx = Math.round(box.left + box.width / 2);
    var cy = Math.round(box.top + box.height / 2);
    var base = Math.min(window.innerHeight - 6, box.bottom);
    var amount = Math.max(1, Math.min(30, Number(n) || 1));
    var count = Math.min(180, 34 + Math.round(amount * 15) + (big ? 70 : 0));
    var power = 1 + Math.min(0.6, amount / 22);
    pkFx.rain(Math.min(300, count + 90), 4200);
    pkFx.burst(cx, cy, Math.round(count * 0.5), { power: power, up: true });
    pkFx.fountain(cx, base, Math.round(count * 0.55));
    /* 0.25초 간격으로 카드 위에서 한 번씩 더 터뜨려요 */
    [[260, 0.7], [560, 0.6], [900, 0.5], [1260, 0.4]].forEach(function (wv) {
      setTimeout(function () {
        pkFx.fountain(cx, base, Math.round(count * wv[1] * 0.4));
        pkFx.burst(cx, cy, Math.round(count * wv[1] * 0.35), { power: power * 0.9, up: true });
      }, wv[0]);
    });
  }
  /* ---------- 반짝이 파티클 ---------- */
  function pkSparkle(host, n) {
    if (!host) return;
    var box = host.getBoundingClientRect();
    if (!box.width) return;
    var layer = document.createElement('div');
    layer.className = 'pk-sparks';
    document.body.appendChild(layer);
    var emojis = ['✨', '⭐', '💫', '🌟'];
    for (var i = 0; i < (n || 12); i++) {
      var sp = document.createElement('span');
      sp.textContent = emojis[i % emojis.length];
      sp.style.left = (box.left + Math.random() * box.width) + 'px';
      sp.style.top = (box.top + box.height * (0.15 + Math.random() * 0.6)) + 'px';
      sp.style.fontSize = (11 + Math.random() * 16) + 'px';
      sp.style.animationDelay = (Math.random() * 0.25) + 's';
      sp.style.animationDuration = (0.8 + Math.random() * 0.6) + 's';
      layer.appendChild(sp);
    }
    setTimeout(function () { layer.remove(); }, 2200);
  }
  /* 화면 전체가 번쩍이는 플래시 */
  function pkFlash() {
    var f = document.createElement('div');
    f.className = 'pk-flash';
    document.body.appendChild(f);
    setTimeout(function () { f.remove(); }, 900);
  }
  /* ---------- 💬 알·캐릭터 말풍선 대사 ----------
     알 단계와 부화 뒤를 나눠 두고, 톡톡 칠 때마다 다른 말이 나와요. */
  var PK_EGG_LINES = [
    '꼬물꼬물… 곧 나와!',
    '따뜻해! 별 줘 ⭐',
    '내가 누구게? 🤫',
    '간질간질! ✨',
    '톡톡! 누구세요?',
    '아직 졸려… 💤',
    '포근포근 좋아~ 🥚'
  ];
  /* 알 단계 타입 힌트 — 정체는 숨기고 '무슨 타입일까?'만 살짝 흘려요 */
  var PK_EGG_HINT = {
    '풀': ['풀냄새 솔솔~ 🌿', '초록빛 기운! 🍃'],
    '불꽃': ['왠지 뜨끈해! 🔥', '따뜻한 알이야! 🔥'],
    '물': ['출렁! 시원해 💧', '물방울 소리? 💦'],
    '전기': ['찌릿! 간지러워 ⚡', '작은 번개 느낌! ⚡'],
    '노말': ['평범한 알인데? 🤔', '무난무난~ ⭐'],
    '얼음': ['알이 차가워! ❄️', '싸늘한 기운~ 🧊'],
    '격투': ['알이 단단해! 💪', '꿈틀! 힘이 세! 👊'],
    '독': ['알에서 푸르르~ 💜', '보라색 냄새? 💜'],
    '땅': ['흙 냄새 나! 🌍', '무거운 알이야! 🕳️'],
    '비행': ['알이 가벼워! 🕊️', '바람이 솔솔~ 🍃'],
    '에스퍼': ['알이 반짝반짝! 🔮', '머릿속이 간질~ ✨'],
    '벌레': ['간질간질! 🐛', '알이 조금 부드러워 🍃'],
    '바위': ['돌처럼 단단! 🪨', '묵직한 알이야! ⛰️'],
    '고스트': ['알이 살랑~ 👻', '어디선가 까꿍? 👻'],
    '드래곤': ['알이 뜨거워! 🐉', '크아아… 소리? 🐲'],
    '악': ['알이 으스스~ 🌙', '밤 냄새 나! 🌚'],
    '강철': ['알이 철커덕! ⚙️', '차갑고 단단해 🛡️'],
    '페어리': ['알이 반짝반짝! ✨', '달콤한 냄새~ 🍬']
  };
  /* 알이면 그 알에서 나올 1단계 포켓몬의 타입 힌트를 섞어요 (이름·분류는 절대 안 알려 줍니다) */
  function pkEggLines(p) {
    var out = PK_EGG_LINES.slice();
    var line = pkLine(p);
    var sp = (line && line.stages && line.stages[0]) ? PK.species[line.stages[0][0]] : null;
    ((sp && sp.types) || []).forEach(function (t) {
      (PK_EGG_HINT[t] || []).forEach(function (s) { out.push(s); });
    });
    return pkWithXmas(out);
  }
  /* 타입별 전용 대사 — data/pokedex.json 의 types 값(한국어) 18가지 전부.
     2타입 포켓몬은 두 타입 대사를 모두 후보에 넣어요.
     말풍선이 크게 바뀌어 한 줄에 쏙 들어오는 짧은 대사만 씁니다. */
  var PK_TYPE_LINES = {
    '풀': ['새잎 돋았어! 🌱', '햇빛 최고! ☀️', '풀밭이 좋아~ 🌿', '쑥쑥 자란다! 🍃'],
    '불꽃': ['활활! 뜨거워 🔥', '후~ 불꽃! 🔥', '난로는 나야! 🔥', '타올라라! ✨'],
    '물': ['풍덩! 물놀이 💧', '첨벙첨벙! 💦', '비 오면 신나! ☔', '물 뿜는다! 💙'],
    '전기': ['찌릿찌릿! ⚡', '파직! 빛났지? ⚡', '번개보다 빨라! ⚡', '노랗게 반짝! ✨'],
    '노말': ['든든하지? 💪', '어디든 OK! 🌈', '몸통박치기! 💥', '성실이 장점! ⭐'],
    '얼음': ['뽁뽁 얼음! 🧊', '눈 오면 신나! ⛄', '시려? 불어 줄게 ❄️', '차가워도 따뜻해 ❄️'],
    '격투': ['하압! 펀치! 👊', '운동 중이야! 💪', '힘 대결! 💪', '발차기! 🦵'],
    '독': ['보라 연기~ 💜', '따끔! 미안 💜', '보라색 매력! 💜', '푸르르~ 💜'],
    '땅': ['쑥쑥 땅파기! 🕳️', '모래바람! 🌪️', '흙 냄새 좋아! 🌍', '발밑 조심! 🕳️'],
    '비행': ['한 바퀴 돌고 올게! 🕊️', '바람 솔솔! 🍃', '구름 위에서 잘래 ☁️', '높이 날아! ✈️'],
    '에스퍼': ['마음이 들려! 🔮', '눈 감으면 휙! ✨', '숟가락 구부려! 🥄', '앞일이 보여… ✨'],
    '벌레': ['실뿜기! 🕸️', '잎에서 낮잠~ 🍃', '간질간질! 🐛', '작아도 용감! 🐞'],
    '바위': ['안 부서져! 🪨', '데굴데굴! 🪨', '바위산 출신! ⛰️', '돌보다 튼튼! 🪨'],
    '고스트': ['뒤에서 딱! 👻', '그림자 속에 쏙! 🌑', '까꿍! 👻', '사라진다~ ✨'],
    '드래곤': ['크아아! 나 드래곤! 🐉', '용의 숨결! 🐲', '하늘은 내 땅! 🐉', '비늘 반짝! ✨'],
    '악': ['나쁜 척 재밌어 🌙', '밤엔 신나! 🌚', '이빨 보일까? 😁', '그림자 까꿍! 🌚'],
    '강철': ['철커덕! ⚙️', '자석이 따라와! 🧲', '안 아파! 🛡️', '광나는 몸! ✨'],
    '페어리': ['요정 마법! 🍬', '반짝가루 팡! ✨', '달님 안녕! 🌙', '사랑스럽지? 💕']
  };
  /* 타입 정보가 없을 때만 쓰는 공통 대사 */
  var PK_MON_LINES = ['안녕! 힘내자!', '별 먹으면 쑥쑥!', '너랑 신나! ✨', '하이파이브! 🖐️', '고마워! 💛'];
  /* 별을 먹였을 때 (냠냠) */
  var PK_FEED_LINES = ['냠냠! ⭐', '고마워! ✨', '꿀맛이야! 😋', '더 줘! ⭐', '배불러~ 💛'];
  /* 별이 없는데 먹이기 버튼을 눌렀을 때 (배고파) — 별은 먹지 않아요 */
  var PK_HUNGRY_LINES = ['별이 없어! 모아 줘 ⭐', '배고파… 별 줘! ⭐', '별 하나만! 🥺', '별 모아 오면 먹을게! 🥺'];
  /* 🎄 12월 한정 크리스마스 대사 — christmas2.js 장식과 함께 씁니다 */
  var PK_XMAS_LINES = [
    '메리 크리스마스! 산타 모자 잘 어울려? 🎅',
    '눈밭에서 같이 놀자! ⛄',
    '산타 할아버지가 별을 두고 갔어! ⭐',
    '오늘은 눈이 와! ❄️',
    '루돌프보다 내가 빠르지? 🦌',
    '선물은 별로 받는 거야! 🎁'
  ];
  /* 12월에만 크리스마스 대사를 섞어요 */
  function pkXmasOn() {
    return new Date().getMonth() === 11;    /* 0=1월 … 11=12월 */
  }
  /* 🌅 2027 새해 테마 한정 새해 인사 — christmas2.js 장식 대신 newyear.js 와 함께 */
  var PK_NEWYEAR_LINES = [
    '새해 복 많이 받아! 🌅',
    '2027년에도 같이 놀자! ⭐',
    '해눁이 보러 가자! 🌅',
    '새해 첫 별은 내 거야! ✨'
  ];
  function pkNewyearOn() {
    return !!(window.DamoaTheme && window.DamoaTheme.isNewyear && window.DamoaTheme.isNewyear());
  }
  function pkWithXmas(list) {
    if (pkNewyearOn()) return list.concat(PK_NEWYEAR_LINES);   /* 🌅 새해 테마 — 크리스마스 대사 대신 새해 인사 */
    return pkXmasOn() ? list.concat(PK_XMAS_LINES) : list;
  }
  function pkPickLine(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }
  /* 직전에 한 말은 다시 하지 않아요 (아이별로 기억) */
  var pkLastLine = {};
  function pkPickOnce(childId, pool) {
    var list = (pool || []).filter(function (s) { return !!s; });
    if (!list.length) return '';
    var last = pkLastLine[childId] || '';
    var fresh = list.filter(function (s) { return s !== last; });
    if (!fresh.length) fresh = list;
    var line = fresh[Math.floor(Math.random() * fresh.length)];
    pkLastLine[childId] = line;
    return line;
  }
  /* 대사에 쓰면 무섭거나 어색한 기술 이름은 뺍니다 */
  var PK_MOVE_SKIP = ['자폭', '죽', '멸망', '절대영도', '사슬', '저주', '원한', '복수', '지옥', '분노'];
  var pkMoveCache = {};
  /* 그 포켓몬이 자랑할 기술 하나 — 도감 mv(기술 목록)에서 실제 기술 이름으로 */
  function pkPickMove(sp) {
    if (!sp || !sp.id) return '';
    if (Object.prototype.hasOwnProperty.call(pkMoveCache, sp.id)) return pkMoveCache[sp.id];
    var cand = [];
    var loose = [];
    (sp.mv || []).forEach(function (m) {
      var mv = PK.moves[m[0]];
      if (!mv || !mv.ko) return;
      var ko = String(mv.ko);
      if (ko.length > 9) return;
      if (PK_MOVE_SKIP.some(function (w) { return ko.indexOf(w) >= 0; })) return;
      loose.push(ko);
      if (mv.cls !== '물리' && mv.cls !== '특수') return;   /* 변화 기술은 자랑 대사로 어색해요 */
      if (Number(mv.pow) < 35) return;
      cand.push(ko);
    });
    /* 뒤에 배우는 기술일수록 그 포켓몬다워서 뒤쪽 3개 중에서 고릅니다 */
    var top = cand.length ? cand.slice(-3) : loose.slice(-3);
    var pick = top.length ? top[Math.floor(Math.random() * top.length)] : '';
    pkMoveCache[sp.id] = pick;
    return pick;
  }
  /* 부화한 그 포켓몬만의 대사 후보 — 타입 · 분류(genus) · 기술 · 이름 */
  function pkMonLines(sp) {
    if (!sp) return pkWithXmas(PK_MON_LINES.slice());
    var out = [];
    (sp.types || []).forEach(function (t) {
      (PK_TYPE_LINES[t] || []).forEach(function (s) { out.push(s); });
    });
    if (sp.genus) {
      var g = String(sp.genus).replace(/포켓몬몬$/, '포켓몬');   /* 도감 오타 보정 */
      out.push(g + josaYa(g) + '!');
      out.push(g + ' ' + sp.ko + '!');
    }
    var mv = pkPickMove(sp);
    if (mv) {
      out.push(mv + '! 멋지지? ✨');
      out.push(mv + '! 받아라! 💥');
      out.push('한번 ' + mv + '!');
    }
    out.push(sp.ko + josaYa(sp.ko) + '!');
    out.push(sp.ko + josaGa(sp.ko) + ' 왔다! ⭐');
    out.push(sp.ko + '!');
    if (!out.length) return pkWithXmas(PK_MON_LINES.slice());
    return pkWithXmas(out);
  }
  /* 별을 먹였을 때 — 가끔 자기 이름을 넣어 말해요 */
  function pkFeedLine(childId) {
    var p = pkOf(childId);
    var sp = p.line ? pkSpecies(p) : null;
    if (sp && Math.random() < 0.3) {
      return pkPickOnce(childId, [
        sp.ko + ' 냠냠! ⭐',
        sp.ko + josaGa(sp.ko) + ' 힘났다! ✨',
        '와! ' + sp.ko + ' 최고! 💛'
      ]);
    }
    return pkPickOnce(childId, PK_FEED_LINES);
  }
  /* 말풍선 하나 — 알·캐릭터가 있는 칸(.pk-hero) 아래쪽에 퐁 나타나 2.7초 뒤 사라져요.
     연타하면 앞의 말풍선은 바로 걷어 새 말이 뜨게 합니다. */
  var pkBubbleTimers = {};
  function pkBubble(artEl, text, tone) {
    if (!artEl || !text) return;
    var childId = artEl.getAttribute('data-child') || '';
    /* 히어로 칸 안에 띄워야 카드 밖으로 잘리지 않아요 */
    var host = artEl.closest('.pk-hero') || artEl;
    Array.prototype.forEach.call(host.querySelectorAll('.pk-bubble-wrap'), function (n) { n.remove(); });
    var wrap = document.createElement('span');
    wrap.className = 'pk-bubble-wrap' + (tone === 'hungry' ? ' hungry' : '');
    var bub = document.createElement('span');
    bub.className = 'pk-bubble';
    bub.setAttribute('role', 'status');
    bub.textContent = text;
    wrap.appendChild(bub);
    host.appendChild(wrap);
    /* 꼬리는 알·캐릭터 가운데를 가리키게 (칸 왼쪽 기준) */
    var hb = host.getBoundingClientRect();
    var ab = artEl.getBoundingClientRect();
    var tail = Math.round(ab.left - hb.left + ab.width / 2 - 6);
    var w = bub.offsetWidth;
    if (w) tail = Math.max(20, Math.min(w - 20, tail));
    bub.style.setProperty('--tail', tail + 'px');
    clearTimeout(pkBubbleTimers[childId]);
    pkBubbleTimers[childId] = setTimeout(function () {
      if (!document.body.contains(wrap)) return;
      bub.classList.add('out');
      setTimeout(function () { if (wrap.parentNode) wrap.remove(); }, 320);
    }, 2700);
  }
  /* 알·캐릭터 까딱까딱 + 반짝 — 연타해도 매번 처음부터 다시 재생 */
  function pkArtReact(artEl, opts) {
    if (!artEl) return;
    opts = opts || {};
    artEl.classList.remove('pk-poking');
    void artEl.offsetWidth;                 /* 클래스를 뺐다 붙여 애니메이션을 처음부터 */
    artEl.classList.add('pk-poking');
    clearTimeout(artEl.__pkPokeT);
    artEl.__pkPokeT = setTimeout(function () {
      if (artEl.parentNode) artEl.classList.remove('pk-poking');
    }, 780);
    if (opts.sparkle !== false) pkSparkle(artEl, opts.sparkleN || 9);
  }
  /* 알·캐릭터를 직접 톡톡 — 별은 그대로, 움직임·반짝·말풍선만 */
  function pkPoke(childId) {
    var p = pkOf(childId);
    var art = document.querySelector('.pk-art[data-child="' + childId + '"]');
    if (!art) return;
    var st = p.line ? pkStage(p) : 0;
    var sp = st >= 1 && p.line ? pkSpecies(p) : null;
    /* 부화 뒤에는 그 포켓몬의 타입·분류·기술·이름으로 말해요.
       알 단계 대사는 그대로 — 어떤 포켓몬인지 미리 알려 주지 않습니다. */
    var line = (st >= 1) ? pkPickOnce(childId, pkMonLines(sp)) : pkPickOnce(childId, pkEggLines(p));
    pkArtReact(art, { sparkleN: 10 });
    pkBubble(art, line);
    pkSound('poke');
  }
  /* ---------- 별 먹이기 ---------- */
  function pkFeed(childId, n) {
    var p = pkOf(childId);
    if (!p.line) {
      UI.toast('먼저 알을 받아 주세요 🥚', { emoji: '⚡', kind: 'warn' });
      return;
    }
    n = Math.max(1, Math.min(50, Math.floor(Number(n) || 1)));
    var have = S.stars[childId] || 0;
    if (have < 1) {
      /* 별이 없을 때 — 별은 먹지 않고, 까딱까딱 + '별 모아줘' 말풍선만 */
      var emptyArt = document.querySelector('.pk-art[data-child="' + childId + '"]');
      pkArtReact(emptyArt, { sparkleN: 6 });
      pkBubble(emptyArt, pkPickLine(PK_HUNGRY_LINES), 'hungry');
      pkSound('nofeed');
      return;
    }
    if (have < n) n = have;
    var beforeLv = pkLevel(p);
    var beforeStage = pkStage(p);
    var wasDone = pkComplete(p);
    S.stars[childId] = have - n;
    p.fed += n;
    var afterLv = pkLevel(p);
    var afterStage = pkStage(p);
    var line = pkLine(p);
    /* 거쳐 온 모습을 도감에 등록 (라인의 마지막 단계까지 키우면 최종 진화 도감 등록) */
    var newIds = pkSyncDex(p);
    var nowDone = pkComplete(p) && !wasDone;
    var stageUp = afterStage > beforeStage;
    /* 이번에 새로 된 모습 (도감에 이미 있어도 축하 화면은 띄웁니다) */
    var focusId = 0;
    if (line && afterStage >= 1) {
      focusId = line.stages[Math.min(afterStage, line.stages.length) - 1][0];
      if (nowDone) focusId = line.stages[line.stages.length - 1][0];
    }
    save();
    render({ keepScroll: true });

    var art = document.querySelector('.pk-art[data-child="' + childId + '"]');
    /* 누르는 순간 별이 마구 쏟아져요 (진화·부화 순간엔 더 크게) */
    pkStarStorm(art, n, stageUp || nowDone);
    /* 먹는 반응(까딱까딱)은 어느 경우든 함께 — 반짝임은 아래 갈래에서 따로 */
    pkArtReact(art, { sparkle: false });
    if (stageUp || nowDone) {
      var ids = newIds.length ? newIds : (focusId ? [focusId] : []);
      pkStageCelebrate(childId, beforeStage, afterStage, ids, nowDone);
    } else if (afterLv > beforeLv) {
      pkSound('level', n);
      pkFlash();
      pkSparkle(art, 16);
      UI.confetti(24);
      UI.toast('Lv.' + afterLv + '! 별 ' + pkProg(p.fed) + '/' + pkPerLevel() + ' ⭐', { emoji: '⚡', kind: 'good', duration: 2600 });
      pkBubble(art, pkFeedLine(childId));
    } else {
      pkSound('feed', n);
      pkSparkle(art, 7);
      UI.toast('별 ' + n + '개를 먹였어요 · ' + pkProg(p.fed) + '/' + pkPerLevel() + ' ⭐', { emoji: '⭐', kind: 'good', duration: 1500 });
      pkBubble(art, pkFeedLine(childId));
    }
  }
  /* 부화 · 진화 축하 화면 */
  /* 받침에 맞춰 '이 / 가' */
  function josaI(word) {
    var t = String(word || '');
    var c = t.charCodeAt(t.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '이';
    return ((c - 0xAC00) % 28) ? '이' : '가';
  }
  /* 받침에 맞춰 '이 / 가' (주어) */
  function josaGa(word) {
    var t = String(word || '');
    var c = t.charCodeAt(t.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '가';
    return ((c - 0xAC00) % 28) ? '이' : '가';
  }
  /* 받침에 맞춰 '이야 / 야' */
  function josaYa(word) {
    var t = String(word || '');
    var c = t.charCodeAt(t.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '야';
    return ((c - 0xAC00) % 28) ? '이야' : '야';
  }
  /* 받침에 맞춰 '을 / 를' */
  function josaEul(word) {
    var t = String(word || '');
    var c = t.charCodeAt(t.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '를';
    return ((c - 0xAC00) % 28) ? '을' : '를';
  }
  /* 받침에 맞춰 '로 / 으로' */
  function josaRo(word) {
    var t = String(word || '');
    var c = t.charCodeAt(t.length - 1);
    if (c < 0xAC00 || c > 0xD7A3) return '로';
    return ((c - 0xAC00) % 28) ? '으로' : '로';
  }
  function pkStageCelebrate(childId, beforeStage, afterStage, ids, justDone) {
    var p = pkOf(childId);
    var line = pkLine(p);
    var sp = PK.species[ids[ids.length - 1]];
    var lineN = line ? line.stages.length : 3;
    var isHatch = beforeStage === 0;
    var isFinal = afterStage >= lineN;
    pkSound('evo');
    pkFlash();
    UI.confetti((isFinal || justDone) ? 90 : 60);
    setTimeout(function () { UI.confetti(40); }, 350);
    /* 알부터 지금까지 한 줄로 보여 주기 */
    var chainIds = [];
    if (line) {
      for (var ci = 0; ci < afterStage; ci++) chainIds.push(line.stages[ci][0]);
    }
    var rows = (line ? '<span class="pk-evo-step egg"><i>🥚</i><b>알</b></span><span class="pk-evo-arrow">→</span>' : '') +
      chainIds.map(function (id, i) {
        var last = i === chainIds.length - 1;
        return '<span class="pk-evo-step' + (last ? ' now' : '') + '"><img src="' + pkArt(id) + '" alt="' + esc(PK.species[id].ko) + '"><b>' + esc(PK.species[id].ko) + '</b></span>';
      }).join('<span class="pk-evo-arrow">→</span>');
    var prev = (line && beforeStage >= 1) ? PK.species[line.stages[beforeStage - 1][0]] : null;
    var lead = justDone
      ? esc(childById(childId).name) + '의 ' + (line ? esc(line.name) : '') + ' 라인을 다 키웠어요! 🏅'
      : isHatch
        ? esc(childById(childId).name) + '의 ' + (line ? esc(line.name) : '') + ' 알이 깨어났어요!'
        : esc(childById(childId).name) + '의 ' + (prev ? esc(prev.ko) : '') + '가 ' + esc(sp.ko) + josaRo(sp.ko) + ' ' + (isFinal ? '최종 진화했어요!' : '진화했어요!');
    UI.modal({
      title: justDone ? '🏅 도감에 등록했어요!' : isHatch ? '🐣 알이 부화했어요!' : (isFinal ? '✨ 최종 진화!' : '⚡ 진화했어요!'),
      bodyHTML: '<div class="pk-evo-modal">' +
          '<p class="pk-evo-lead">' + lead + '</p>' +
          '<div class="pk-evo-stage"><img class="pk-evo-big" src="' + pkArt(sp.id) + '" alt="' + esc(sp.ko) + '"></div>' +
          '<p class="pk-evo-name">' + esc(sp.ko) + '</p>' +
          '<div class="pk-evo-chain">' + rows + '</div>' +
          '<p class="help">Lv.' + pkLevel(p) + ' · ' + pkStageName(afterStage, lineN) + '</p>' +
          (justDone ? '<p class="pk-evo-final">🏅 도감 상자에 등록됐어요! 이제 새 알을 받아 다른 친구도 키울 수 있어요.</p>' : '') +
        '</div>',
      actions: [{ label: '좋아! 🎉', kind: 'primary' }]
    });
  }
  /* ---------- 신비한 알: 어떤 포켓몬이 나올지 화면에는 안 보이게 하고
     알을 받는 순간 안에서 랜덤으로 정합니다 ---------- */
  function pkRandomLine(childId) {
    var p = pkOf(childId);
    var got = {};
    (p.dex || []).forEach(function (id) { got[id] = 1; });
    function finalId(l) { return l.stages[l.stages.length - 1][0]; }
    var pool = PK.lines.filter(function (l) { return !got[finalId(l)] && l.key !== p.line; });
    if (!pool.length) pool = PK.lines.filter(function (l) { return l.key !== p.line; });
    if (!pool.length) pool = PK.lines.slice();
    return pool[Math.floor(Math.random() * pool.length)] || null;
  }
  function pkNewCount(childId) {
    var p = pkOf(childId);
    var got = {};
    (p.dex || []).forEach(function (id) { got[id] = 1; });
    return PK.lines.filter(function (l) { return !got[l.stages[l.stages.length - 1][0]]; }).length;
  }
  function pkPick(childId) {
    /* 알 그림은 다 똑같고, 실제 포켓몬은 여기서 랜덤으로 정해집니다 */
    var line = pkRandomLine(childId);
    if (!line) return;
    var p = pkOf(childId);
    if (p.line && pkStage(p) > 0) {
      UI.confirm('새 신비한 알을 받을까요?', '지금 키우고 있는 ' + (pkSpecies(p) ? pkSpecies(p).ko : '포켓몬') +
        '(Lv.' + pkLevel(p) + ')가 알로 돌아가요. 새 알은 어떤 포켓몬일지 부화할 때까지 비밀이에요. 지금 별 진행(' +
        pkProg(p.fed) + '/' + pkPerLevel() + ')은 처음부터 다시 쌓여요.', '새 알 받기', 'danger')
        .then(function (ok) { if (ok) pkApplyPick(childId, pkRandomLine(childId).key); });
      return;
    }
    pkApplyPick(childId, line.key);
  }
  /* 먹인 별을 그대로 둔 채 라인만 바꿀 때, 새 라인의 지금 단계 모습을 p.cur 에 맞춰 둡니다
     (별이 100개 이상이라 이미 부화·진화한 단계라면 그 단계 모습부터 이어서 키워요) */
  function pkCurOfLine(p) {
    var line = pkLine(p);
    if (!line) return 0;
    var st = Math.min(pkStage(p), line.stages.length);
    return st >= 1 ? line.stages[st - 1][0] : 0;
  }
  /* opts.keepFed — 부모님 모드 '🥚 파트너 바꾸기'에서만 씁니다.
     먹인 별(fed)을 그대로 두고 라인만 바꾸고, 새 라인의 같은 단계 모습부터 이어서 키워요. */
  function pkApplyPick(childId, lineKey, opts) {
    var keepFed = !!(opts && opts.keepFed);
    var p = pkOf(childId);
    var fed0 = p.fed;
    p.line = lineKey;
    p.fed = keepFed ? fed0 : 0;
    p.cur = keepFed ? pkCurOfLine(p) : 0;
    if (keepFed) pkSyncDex(p);   /* 이미 부화·진화한 단계면 새 라인 도감도 그만큼 등록 */
    saveNow();
    render({ keepScroll: true });
    UI.confetti(keepFed ? 44 : 24);
    pkSound('level');
    var lineN = (lineKey && PK.lineByKey[lineKey]) ? PK.lineByKey[lineKey] : null;
    if (keepFed) {
      UI.toast('새 파트너로 바꿨어요! 먹인 별 ' + fed0 + '개는 그대로예요' +
        (lineN ? ' (부모님만 보임: ' + lineN.name + ' 라인)' : ''), { emoji: '🥚', kind: 'good', duration: 4200 });
      return;
    }
    var hatchNeed = lineN ? pkThresholds(lineN)[0] : pkPerLevel();
    UI.toast(childById(childId).name + '에게 신비한 알이 도착했어요 🥚 별 ' + hatchNeed + '개를 모으면 부화해요!', { emoji: '⚡', kind: 'good', duration: 3600 });
  }
  /* 부모님 모드 '🥚 파트너 바꾸기': 먹인 별은 그대로 두고 알 속 포켓몬(라인)만 다른 친구로
     — 아직 부화 전인 알(st === 0)일 때만 바꿀 수 있어요. 부화한 뒤에는 막아요. */
  function pkSwapPartner(childId) {
    if (!needParent('파트너 바꾸기는 부모님 모드에서만 돼요')) return;
    var p = pkOf(childId);
    if (pkStage(p) >= 1) {
      UI.toast('부화 전 알일 때만 파트너를 바꿀 수 있어요', { emoji: '🥚', kind: 'warn', duration: 2800 });
      return;
    }
    var fed0 = p.fed;
    var lv0 = pkLevel(p);
    var st0 = pkStage(p);
    UI.confirm('다른 파트너로 바꿀까요?',
      childById(childId).name + '이 지금까지 먹인 별 ' + fed0 + '개는 그대로 유지돼요! ' +
      '알 속 포켓몬만 다른 친구로 바뀌고, 별 진행(' + pkProg(fed0) + '/' + pkPerLevel() +
      (st0 >= 1 ? ' · Lv.' + lv0 : '') + ')은 지금 그대로 이어서 키워요. ' +
      '어떤 포켓몬이 나올지는 부화하는 순간까지 비밀이고, 도감 기록은 그대로 남아요.',
      '파트너 바꾸기', 'primary')
      .then(function (ok) {
        if (!ok) return;
        var line = pkRandomLine(childId);
        if (!line) return;
        pkApplyPick(childId, line.key, { keepFed: true });
      });
  }
  function pkEggGridHTML(childId) {
    var left = pkNewCount(childId);
    return '<div class="pk-mystery">' +
      '<button type="button" class="pk-mystery-egg" data-act="pk-pick" data-child="' + childId + '" aria-label="신비한 알 받기">' +
        '<span class="pk-mystery-emoji" aria-hidden="true">🥚</span>' +
        '<b>신비한 알 받기</b>' +
        '<small>무슨 포켓몬이 나올까?<br>아직 만나지 못한 ' + left + '가지 중에서 와요</small>' +
      '</button></div>';
  }
  function pkChooserModal(childId) {
    var c = childById(childId);
    UI.modal({
      size: 'wide',
      title: '🥚 신비한 알 받기',
      bodyHTML: '<p class="help" style="margin-bottom:10px">' + esc(c.name) +
        josaI(c.name) + ' 새 신비한 알을 받아요. 어떤 포켓몬이 나올지는 <b>부화하는 순간까지 비밀</b>이에요!<br>' +
        '별 ' + pkPerLevel() + '개를 모으면 부화하고, 그때 정체가 짠 하고 나타나요.</p>' +
        pkEggGridHTML(childId),
      actions: [{ label: '닫기', kind: 'ghost' }],
      /* 모달은 #view 밖에 붙어서 data-act 클릭이 위임되지 않아요 — 여기서 직접 받습니다 */
      onOpen: function (wrap, close) {
        wrap.addEventListener('click', function (e) {
          if (!e.target.closest('[data-act="pk-pick"]')) return;
          close();
          setTimeout(function () { pkPick(childId); }, 200);
        });
      }
    });
  }
  /* ---------- 카드 ---------- */
  function pkTrackHTML(p) {
    var line = pkLine(p);
    if (!line) return '';
    var st = pkStage(p);
    var cells = ['<span class="pk-tr' + (st === 0 ? ' on' : '') + '"><i>🥚</i><em>알</em></span>'];
    line.stages.forEach(function (ids, i) {
      var sp = PK.species[ids[0]];
      var on = st === i + 1;
      var done = st > i + 1;
      /* 아직 도달하지 않은 단계는 이름을 가리고, 모습은 까만 실루엣으로만 보여 줍니다.
         (알 단계에서는 실루엣도 보이지 않고 물음표만) */
      if (!on && !done) {
        if (st === 0) {
          cells.push('<span class="pk-tr locked"><i>❔</i><em>???</em></span>');
        } else {
          cells.push('<span class="pk-tr locked">' +
            '<img src="' + pkIcon(sp.id) + '" alt="" loading="lazy" aria-hidden="true">' +
            '<em>???</em></span>');
        }
        return;
      }
      cells.push('<span class="pk-tr' + (on ? ' on' : '') + (done ? ' done' : '') + '">' +
        '<img src="' + pkIcon(sp.id) + '" alt="' + esc(sp.ko) + '" loading="lazy">' +
        '<em>' + esc(sp.ko) + '</em></span>');
    });
    return '<div class="pk-track">' + cells.join('') + '</div>';
  }
  function pkCardHTML(c) {
    var p = pkOf(c.id);
    var stars = S.stars[c.id] || 0;
    var per = pkPerLevel();
    /* 머리줄: 아이 + 이름 + ⭐ 보유 별 + (알이 있으면) 오른쪽에 큰 '별 먹이기' 버튼 1개
       · 별이 없어도 버튼은 살아 있어요 — 누르면 별은 안 줄고 '별 모아줘' 반응만 보여 줍니다 */
    var head = '<div class="rk-head">' +
      kidAvaHTML(c) + '<strong>' + esc(c.name) + '</strong>' +
      '<span class="rk-spacer"></span>' +
      '<span class="badge sun pk-star-badge">⭐ ' + stars + '</span>' +
      (p.line
        ? '<button type="button" class="pk-feed-one' + (stars > 0 ? '' : ' empty') + '" data-act="pk-feed" data-child="' + c.id + '" data-n="1" ' +
            'aria-label="' + esc(c.name) + ' 포켓몬에게 별 1개 먹이기">' +
            '<span class="pk-feed-one-ico" aria-hidden="true">⭐</span><span class="pk-feed-one-txt">별 먹이기</span>' +
          '</button>'
        : '') +
      '</div>';

    if (!p.line) {
      return '<div class="card pk-card ' + c.color + '">' + head +
        '<div class="pk-choose-help"><b>🥚 알을 누르면 시작!</b> ' + esc(c.name) + '이랑 함께할 신비한 알이 와요</div>' +
        pkEggGridHTML(c.id) + '</div>';
    }

    var line = pkLine(p);
    var st = pkStage(p);
    var sp = pkSpecies(p);
    var next = pkNextSpecies(p);
    var lvl = pkLevel(p);
    var maxed = pkComplete(p);
    var prog = maxed ? per : pkProg(p.fed);
    var need = pkNeed(p);
    var artInner;
    if (st === 0) {
      artInner = '<div class="pk-egg-art"><span class="pk-egg-emoji">🥚</span><span class="pk-egg-shine">✨</span></div>';
    } else {
      artInner = '<img class="pk-mon" src="' + pkArt(sp.id) + '" alt="' + esc(sp.ko) + '" loading="lazy" ' +
        'onerror="this.onerror=null;this.src=\'' + pkIcon(sp.id) + '\'">';
    }
    var nextBlock = next
      ? ''
      : '<div class="pk-next done"><span class="pk-next-label">최종 진화 완료</span><b>🏅 도감 등록</b></div>';

    return '<div class="card pk-card ' + c.color + (maxed ? ' maxed' : '') + '">' + head +
      '<div class="pk-hero">' +
        '<div class="pk-aura" aria-hidden="true"></div>' +
        '<div class="pk-art" data-child="' + c.id + '" data-act="pk-poke" role="button" tabindex="0" ' +
          'aria-label="' + esc(c.name) + ' 포켓몬 톡톡 치기">' + artInner + '</div>' +
        '<div class="pk-hero-info">' +
          '<div class="pk-name">' + (sp ? esc(sp.ko) : '신비한 알') + '<span class="pk-lv">Lv.' + lvl + '</span></div>' +
          '<div class="pk-sub">' + (st === 0 ? '무슨 포켓몬이 나올까? · 알' : esc(line.name) + ' 라인 · ' + pkStageName(st, line.stages.length)) + '</div>' +
          '<div class="pk-bar"><i style="width:' + Math.round(prog / per * 100) + '%"></i></div>' +
          '<div class="pk-progtxt"><span>' + (maxed ? '라인 완성! 🏅' : (st === 0 ? '부화까지 ' + need + '개' : '다음 진화까지 ' + need + '개')) + '</span><span>먹인 별 ' + prog + ' / ' + per + ' ⭐</span></div>' +
        '</div>' +
      '</div>' +
      pkTrackHTML(p) +
      nextBlock +
      (maxed ? '<button type="button" class="btn btn-soft btn-sm pk-new" data-act="pk-chooser" data-child="' + c.id + '">🥚 새 알 받기</button>' : '') +
      '</div>';
  }
  /* ---------- 🏡 포켓몬 마을 ----------
     도감에 모은 포켓몬이 초원에서 아장아장 걸어 다녀요.
     · 도감 번호에서 뽑은 값(속도·폭·높이·통통 높이·방향)으로 한 마리도 같은 움직임이 없어요.
     · 걷기(좌우 이동)·방향 반전·통통 튀기를 CSS 애니메이션만으로 굴러가게 합니다. */
  /* 마을에 세울 수 있는 최대 마릿수 (초원이 너무 빽빽해지지 않게) */
  var PK_VILLE_MAX = 30;
  var pkVillePick = {};      /* childId -> { sig, ids } — 도감이 늘기 전까지 같은 친구들이 놀아요 */
  function pkVillageAll(childId) {
    var p = pkOf(childId);
    var out = [];
    (p.dex || []).forEach(function (id) {
      var sp = PK.species[id];
      if (sp && out.indexOf(id) < 0) out.push(id);
    });
    return out;
  }
  /* 파트너가 있으면 맨 앞에, 나머지는 모은 친구 중에서 골라 최대 30마리 */
  function pkVillageList(childId) {
    var p = pkOf(childId);
    var all = pkVillageAll(childId);
    var partner = Number(p.partner) || 0;
    if (partner && PK.species[partner] && all.indexOf(partner) < 0) all = [partner].concat(all);
    if (all.length <= PK_VILLE_MAX) {
      return all.slice().sort(function (a, b) {
        return (b === partner ? 1 : 0) - (a === partner ? 1 : 0);
      });
    }
    var sig = childId + '|' + all.join(',');
    var cached = pkVillePick[childId];
    if (!cached || cached.sig !== sig) {
      /* 도감 번호를 섞어서 매번 같은 순서가 나오게 (새로 모으면 다시 섞여요) */
      var pool = all.filter(function (id) { return id !== partner; });
      var seed = 0;
      pool.forEach(function (id) { seed = (seed * 31 + id * 7 + 11) % 1000003; });
      for (var i = pool.length - 1; i > 0; i--) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        var j = seed % (i + 1);
        var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
      }
      cached = { sig: sig, ids: pool.slice(0, PK_VILLE_MAX) };
      pkVillePick[childId] = cached;
    }
    var ids = cached.ids.slice(0, PK_VILLE_MAX);
    if (partner && ids.indexOf(partner) < 0) { ids.unshift(partner); ids = ids.slice(0, PK_VILLE_MAX); }
    ids.sort(function (a, b) { return (b === partner ? 1 : 0) - (a === partner ? 1 : 0); });
    return ids;
  }
  function pkVilleMotion(id, i, n, partnerId) {
    n = Math.max(1, n || 1);
    var seed = (id * 37 + i * 53) % 97;
    /* 마릿수에 맞춰 줄·칸을 늘려 서로 겹치지 않게 배치 (최대 30마리) */
    var cols = n <= 6 ? 3 : n <= 12 ? 4 : n <= 20 ? 5 : 6;
    var rows = Math.max(1, Math.ceil(n / cols));
    var col = i % cols;
    var lane = Math.floor(i / cols) % rows;
    var bandW = 100 / cols;
    var laneH = rows > 1 ? 62 / rows : 0;
    var durNum = 8 + (seed % 4) * 1.3 + lane * 0.7;
    var big = Number(id) === Number(partnerId);
    var size = n <= 12 ? 52 : n <= 20 ? 46 : 40;
    return {
      dur: durNum.toFixed(2),
      left: (col * bandW + bandW * 0.12 + (seed % 3)).toFixed(1),
      travel: Math.max(8, bandW - 16),                 /* 자기 칸 안에서만 걷기 */
      bottom: (5 + lane * laneH + (seed % 3)).toFixed(1),
      hop: (0.58 + (seed % 4) * 0.15).toFixed(2),
      face: (seed % 2) ? -1 : 1,
      delay: (-(durNum * (0.16 + i * 0.29 + (seed % 5) * 0.03))).toFixed(2),
      size: big ? size + 8 : size + ((seed + lane) % 3) * 4
    };
  }
  function pkVilleMonHTML(id, i, arr) {
    var sp = PK.species[id];
    if (!sp) return '';
    var p = pkOf(routineChild);
    var m = pkVilleMotion(id, i, (arr && arr.length) || 1, p.partner);
    var isPartner = Number(p.partner) === Number(id);
    return '<span class="ville-mon' + (isPartner ? ' is-partner' : '') + '" style="--dur:' + m.dur + 's;--travel:' + m.travel + '%;--delay:' + m.delay + 's;left:' + m.left + '%;bottom:' + m.bottom + '%;">' +
      '<span class="ville-hop" style="--hop:' + m.hop + 's;">' +
        '<img class="ville-img" src="' + pkIcon(id) + '" alt="' + esc(sp.ko) + '" loading="lazy" ' +
          'style="--face:' + m.face + ';width:' + m.size + 'px;height:' + m.size + 'px" ' +
          'onerror="this.onerror=null;this.src=\'' + pkArt(id) + '\'">' +
        (isPartner ? '<i class="ville-star" aria-hidden="true">⭐</i>' : '') +
        '<em class="ville-tag">' + esc(sp.ko) + '</em>' +
      '</span>' +
    '</span>';
  }
  function pkVilleSceneHTML(childId) {
    var list = pkVillageList(childId);
    var scene = '<span class="ville-sun" aria-hidden="true"></span>' +
      '<span class="ville-cloud c1" aria-hidden="true"></span>' +
      '<span class="ville-cloud c2" aria-hidden="true"></span>' +
      '<span class="ville-hill h1" aria-hidden="true"></span>' +
      '<span class="ville-hill h2" aria-hidden="true"></span>' +
      '<span class="ville-grass" aria-hidden="true"></span>' +
      '<span class="ville-fence" aria-hidden="true"></span>';
    return '<div class="ville-scene' + (list.length ? '' : ' is-empty') + (list.length > 16 ? ' dense' : '') + '">' + scene +
      (list.length
        ? list.map(pkVilleMonHTML).join('')
        : '<div class="ville-empty"><span class="ve-ico" aria-hidden="true">🌱</span>' +
            '<b>첫 포켓몬을 다 키우면 마을에 놀러 와요!</b>' +
            '<small>도감에 모은 포켓몬이 이 초원에서 아장아장 걸어 다녀요</small></div>') +
    '</div>';
  }
  function pkVillePaneHTML(k) {
    var all = pkVillageAll(k.id).length;
    var n = pkVillageList(k.id).length;
    if (all < n) all = n;
    return '<div class="ville-pane ' + k.color + '">' +
      '<div class="ville-top"><span class="ville-name">' + k.emoji + ' <b>' + esc(k.name) + '</b> 포켓몬 마을</span>' +
        '<span class="ville-count">' + n + ' / ' + all + '마리' + (all > n ? ' · 최대 ' + PK_VILLE_MAX + '마리' : '') + '</span></div>' +
      pkVilleSceneHTML(k.id) +
    '</div>';
  }

  /* ---------- 📦 도감 상자 ----------
     · 한 상자에 30마리(6×5)씩. 모은 포켓몬만 보여 주고 남는 자리는 빈 칸으로 둡니다.
     · 30마리를 넘으면 BOX 2, BOX 3 … 으로 늘어나 ◀ ▶ 로 넘겨요. */
  var PK_BOX_MAX = 30;
  var pkBoxPage = {};        /* childId -> 지금 보고 있는 상자 번호(0부터) */
  var pkBoxSort = {};        /* childId -> 'num' | 'get' */
  var PK_TYPE_COLOR = {
    '노말': '#A8A77A', '불꽃': '#EE8130', '물': '#6390F0', '전기': '#F2C53D',
    '풀': '#7AC74C', '얼음': '#6FCFD6', '격투': '#C22E28', '독': '#A33EA1',
    '땅': '#D8B45A', '비행': '#A98FF3', '초능력': '#F95587', '벌레': '#9BAF1F',
    '바위': '#B6A136', '고스트': '#735797', '드래곤': '#6F35FC', '악': '#705746',
    '강철': '#9DA3B4', '페어리': '#D685AD'
  };
  function pkTypeColor(t) { return PK_TYPE_COLOR[t] || '#98A2B3'; }
  function pkTypeInk(t) {
    var c = pkTypeColor(t).replace('#', '');
    var r = parseInt(c.slice(0, 2), 16), g = parseInt(c.slice(2, 4), 16), b = parseInt(c.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 > 165 ? '#4a3b12' : '#fff';
  }
  function pkNo(id) { return ('00' + (Number(id) || 0)).slice(-3); }
  function pkTypeBadges(types, cls) {
    return (types || []).map(function (t) {
      return '<i class="tp ' + (cls || '') + '" style="--tp:' + pkTypeColor(t) + ';color:' + pkTypeInk(t) + '">' + esc(t) + '</i>';
    }).join('');
  }
  function pkBoxList(childId) {
    var p = pkOf(childId);
    var list = (p.dex || []).filter(function (id) { return !!PK.species[id]; });
    if (pkBoxSort[childId] === 'get') return list.slice();
    return list.slice().sort(function (a, b) { return a - b; });
  }
  function pkBoxHTML(childId) {
    var p = pkOf(childId);
    var list = pkBoxList(childId);
    var total = Math.max(1, Math.ceil(list.length / PK_BOX_MAX));
    var page = Math.max(0, Math.min(total - 1, pkBoxPage[childId] || 0));
    pkBoxPage[childId] = page;
    var slice = list.slice(page * PK_BOX_MAX, page * PK_BOX_MAX + PK_BOX_MAX);
    var cells = [];
    for (var i = 0; i < PK_BOX_MAX; i++) {
      var id = slice[i];
      if (!id) { cells.push('<span class="bx-cell empty" aria-hidden="true"></span>'); continue; }
      var sp = PK.species[id];
      var partner = Number(p.partner) === id;
      cells.push('<button type="button" class="bx-cell has' + (partner ? ' partner' : '') + '" data-act="pk-detail" data-child="' + childId + '" data-id="' + id + '" aria-label="No.' + pkNo(id) + ' ' + esc(sp.ko) + ' 설명 보기">' +
        '<img src="' + pkIcon(id) + '" alt="" loading="lazy" onerror="this.onerror=null;this.src=\'' + pkArt(id) + '\'">' +
        (partner ? '<i class="bx-star" aria-hidden="true">⭐</i>' : '') +
        '<em>' + pkNo(id) + '</em></button>');
    }
    return '<div class="bx">' +
      '<div class="bx-nav">' +
        '<button type="button" class="bx-arrow" data-act="pk-box-prev" data-child="' + childId + '" aria-label="이전 상자"' + (page <= 0 ? ' disabled' : '') + '>◀</button>' +
        '<span class="bx-name">BOX ' + (page + 1) + '</span>' +
        '<button type="button" class="bx-arrow" data-act="pk-box-next" data-child="' + childId + '" aria-label="다음 상자"' + (page >= total - 1 ? ' disabled' : '') + '>▶</button>' +
        '<button type="button" class="bx-sort" data-act="pk-box-sort" data-child="' + childId + '" aria-label="정렬 바꾸기">' + (pkBoxSort[childId] === 'get' ? '획득 순' : '번호 순') + '</button>' +
      '</div>' +
      '<div class="bx-grid">' + cells.join('') + '</div>' +
      '<p class="bx-cap"><b>' + list.length + ' / 1025 종류</b> · 상자 ' + (page + 1) + '/' + total + ' · 눌러서 설명 보기</p>' +
      '<p class="bx-empty-help">' + (list.length ? '빈 칸은 아직 만나지 못한 포켓몬 자리예요' : '아직 모은 포켓몬이 없어요 · 별을 모아 첫 포켓몬을 키워 보세요!') + '</p>' +
    '</div>';
  }
  function pkBoxRefresh(childId) {
    var host = document.querySelector('.pk-box-pane[data-child="' + childId + '"]');
    if (!host) { render({ keepScroll: true }); return; }
    host.innerHTML = pkBoxHTML(childId);
  }
  function pkBoxNav(childId, dir) {
    var total = Math.max(1, Math.ceil(pkBoxList(childId).length / PK_BOX_MAX));
    var page = Math.max(0, Math.min(total - 1, (pkBoxPage[childId] || 0) + dir));
    if (page === (pkBoxPage[childId] || 0)) return;
    pkBoxPage[childId] = page;
    pkBoxRefresh(childId);
  }
  function pkBoxSortToggle(childId) {
    pkBoxSort[childId] = pkBoxSort[childId] === 'get' ? 'num' : 'get';
    pkBoxPage[childId] = 0;
    pkBoxRefresh(childId);
    UI.toast((pkBoxSort[childId] === 'get' ? '획득한 순서' : '도감 번호 순') + '로 보여 줘요', { emoji: '📦', kind: 'good', duration: 1500 });
  }
  /* 라인 안에서 이 종이 몇 번째 단계인지 (가지가 갈라지는 라인은 자기 줄 기준) */
  function pkEvoPath(sp) {
    var ev = sp && sp.ev;
    if (ev && ev.p && ev.p.length) return ev.p.map(Number);
    return sp ? [sp.id] : [];
  }
  function pkEvoStageOf(sp) {
    var path = pkEvoPath(sp);
    var i = path.indexOf(sp.id);
    return { path: path, idx: i < 0 ? 0 : i, len: path.length };
  }
  /* ---------- 포켓몬 상세 카드 ---------- */
  function pkDetailModal(childId, id) {
    var p = pkOf(childId);
    var sp = PK.species[id];
    if (!sp) return;
    id = Number(id) || sp.id;
    var isPartner = Number(p.partner) === Number(id);
    var line = pkLine(p);
    var curSt = pkStage(p);
    var curId = (line && curSt >= 1) ? line.stages[curSt - 1][0] : 0;
    var isCur = curId === Number(id);
    var lvl = pkLevel(p);
    var evo = pkEvoStageOf(sp);
    var types = sp.types || [];
    var accent = pkTypeColor(types[0] || '노말');
    var ink = pkTypeInk(types[0] || '노말');
    var badge = isCur ? 'Lv.' + lvl : (evo.len > 1 ? (evo.idx + 1) + '/' + evo.len + '단계' : '1단계');
    var dots = '';
    for (var di = 0; di < Math.max(1, evo.len); di++) dots += '<i class="' + (di <= evo.idx ? 'on' : '') + '"></i>';
    /* 다음 진화까지 */
    var nextNote = '';
    if (evo.idx < evo.len - 1) {
      var th = [];
      for (var ti = 1; ti <= evo.len; ti++) th.push(pkPerLevel() * ti);
      var goal = th[evo.idx + 1] || pkPerLevel();
      var have = isCur ? Math.floor(Number(p.fed) || 0) : 0;
      nextNote = '<div class="pkd-next"><span>다음 진화까지</span><b>' + Math.max(0, goal - have) + '개 ⭐</b>' +
        '<i class="pkd-nextbar"><b style="width:' + Math.max(0, Math.min(100, Math.round(have / goal * 100))) + '%"></b></i></div>';
    } else {
      nextNote = '<div class="pkd-next done"><span>이 라인의 마지막 모습이에요</span><b>🏅 완성</b></div>';
    }
    var chain = evo.path.map(function (pid, i) {
      var ps = PK.species[pid];
      if (!ps) return '';
      return (i ? '<span class="pkd-arrow">→</span>' : '') +
        '<span class="pkd-evos' + (pid === Number(id) ? ' now' : '') + '">' +
        '<img src="' + pkIcon(pid) + '" alt="' + esc(ps.ko) + '" onerror="this.onerror=null;this.src=\'' + pkArt(pid) + '\'">' +
        '<em>' + esc(ps.ko) + '</em></span>';
    }).join('');
    var moves = (sp.mv || []).slice(0, 4);
    var moveRows = moves.length ? moves.map(function (m, i) {
      var mv = PK.moves[m[0]] || { ko: m[0], t: '', cls: '', pow: 0, acc: 0, pp: 0, desc: '' };
      var mlv = Number(m[1]) || 0;
      var locked = isCur && mlv > lvl;
      var meta = [mv.t || '—', mv.cls || '—',
        '위력 ' + (mv.pow ? mv.pow : '—'),
        '명중 ' + (mv.acc ? mv.acc : '—'),
        'PP ' + (mv.pp ? mv.pp : '—')].join(' · ');
      return '<button type="button" class="pkd-mv' + (locked ? ' lock' : '') + '" data-mv="' + i + '">' +
          '<i class="tp" style="--tp:' + pkTypeColor(mv.t) + ';color:' + pkTypeInk(mv.t) + '">' + (mv.t ? esc(mv.t.slice(0, 1)) : '·') + '</i>' +
          '<b>' + esc(mv.ko) + '</b>' +
          '<span class="pkd-mvlv">' + (mlv ? (locked ? 'Lv.' + mlv + '에 배워요' : 'Lv.' + mlv) : '기본') + '</span>' +
        '</button>' +
        '<div class="pkd-mvbox" hidden>' +
          '<p class="pkd-mvmeta">' + esc(meta) + '</p>' +
          '<p class="pkd-mvdesc">' + esc(mv.desc || '설명이 아직 없어요') + '</p>' +
        '</div>';
    }).join('') : '<p class="help">기술 정보가 없어요</p>';
    var stats = [['HP', sp.st[0]], ['공격', sp.st[1]], ['방어', sp.st[2]], ['속도', sp.st[5]]];
    var statHTML = stats.map(function (s) {
      var v = Math.max(0, Math.min(255, Number(s[1]) || 0));
      return '<div class="pkd-stat"><span>' + s[0] + '</span><i><b style="width:' + Math.round(Math.min(1, v / 160) * 100) + '%"></b></i><em>' + v + '</em></div>';
    }).join('');
    var body =
      '<div class="pkd" style="--pkd-accent:' + accent + ';--pkd-ink:' + ink + '">' +
        '<div class="pkd-head">' +
          '<span class="pkd-no">No.' + pkNo(id) + '</span>' +
          '<b class="pkd-name">' + esc(sp.ko) + '</b>' +
          '<span class="pkd-lv">' + esc(badge) + '</span>' +
        '</div>' +
        '<div class="pkd-grid">' +
          '<div class="pkd-info">' +
            '<div class="pkd-row"><span>분류</span><b>' + esc(sp.genus || '—') + '</b></div>' +
            '<div class="pkd-row"><span>타입</span><span class="pkd-types">' + (pkTypeBadges(types) || '<b>—</b>') + '</span></div>' +
            '<div class="pkd-row"><span>키</span><b>' + (sp.h ? sp.h.toFixed(1) + 'm' : '—') + '</b></div>' +
            '<div class="pkd-row"><span>몸무게</span><b>' + (sp.w ? sp.w.toFixed(1) + 'kg' : '—') + '</b></div>' +
            '<div class="pkd-row"><span>진화</span><b><span class="pkd-dots">' + dots + '</span> ' + (evo.idx + 1) + '/' + evo.len + '단계</b></div>' +
            '<p class="pkd-dex">' + esc(sp.dex || '도감 설명이 아직 없어요') + '</p>' +
          '</div>' +
          '<div class="pkd-mid">' +
            '<div class="pkd-art"><img src="' + pkIcon(id) + '" alt="' + esc(sp.ko) + '" onerror="this.onerror=null;this.src=\'' + pkArt(id) + '\'"></div>' +
            '<div class="pkd-chain">' + chain + '</div>' +
            nextNote +
          '</div>' +
          '<div class="pkd-side">' +
            '<div class="pkd-moves"><h4>기술 <small>누르면 설명이 나와요</small></h4>' + moveRows + '</div>' +
            '<div class="pkd-stats"><h4>능력치</h4>' + statHTML + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    var actions = [
      { label: '← 도감', kind: 'soft' },
      isPartner
        ? { label: '⭐ 지금 파트너예요', kind: 'ghost' }
        : { label: '⭐ 파트너로 지정', kind: 'primary', onClick: function () { pkSetPartner(childId, id); } },
      { label: '닫기', kind: 'ghost' }
    ];
    UI.modal({
      size: 'pkdex',
      bodyHTML: body,
      actions: actions,
      onOpen: function (wrap) {
        wrap.addEventListener('click', function (e) {
          var row = e.target.closest('.pkd-mv');
          if (!row) return;
          var box = row.nextElementSibling;
          if (!box || !box.classList || !box.classList.contains('pkd-mvbox')) return;
          box.hidden = !box.hidden;
          row.classList.toggle('open', !box.hidden);
        });
      }
    });
  }
  function pkSetPartner(childId, id) {
    var p = pkOf(childId);
    var sp = PK.species[id];
    if (!sp) return;
    p.partner = Number(id) || 0;
    pkVillePick[childId] = null;
    saveNow();
    render({ keepScroll: true });
    UI.toast(childById(childId).name + '의 파트너는 ' + sp.ko + '! ⭐', { emoji: '⭐', kind: 'good', duration: 2600 });
  }

  function renderPokemon() {
    var c = childById(routineChild);
    return (S.mode === 'parent'
        ? '<div class="card soft-sun pk-rules is-parent">' +
            '<p>할 일 체크 · 등교 준비로 <b>내 별(⭐)</b>을 모아서 포켓몬에게 먹여요. ' +
            '<b>별 100개마다 알 부화 & 한 단계 진화!</b> — 알 → 100개 → 1단계 → 200개 → 2단계 → 300개 → 3단계(최종 진화·도감 등록). 진화가 없는 포켓몬은 100개에서 부화하면 바로 완성이에요.<br>' +
            '먹인 별은 포켓몬 안에서만 쌓여요(내 별과는 따로 보여요). 알 속 포켓몬은 <b>부화하는 순간까지 비밀</b>!</p>' +
            '<div class="btn-row pk-rules-btns">' +
              '<button type="button" class="btn btn-soft btn-sm" data-act="pk-settings">⚙️ 포켓몬 관리</button>' +
            '</div>' +
          '</div>'
        : '') +
      /* 좁은 화면: 한 아이씩 골라 보는 칩 (넓은 화면에서는 두 아이가 나란히 다 보여서 숨겨요) */
      '<div class="chip-row pk-pick" role="group" aria-label="누구 포켓몬을 볼까요">' +
        D.children.map(function (k) {
          var kc = (pkOf(k.id).dex || []).length;
          return '<button type="button" class="chip ' + k.color + (k.id === c.id ? ' active' : '') + '" data-act="pick-pk-child" data-id="' + k.id + '" aria-pressed="' + (k.id === c.id ? 'true' : 'false') + '">' +
            k.emoji + ' ' + esc(k.name) + '의 포켓몬 <small>🏡 ' + kc + '/1025</small></button>';
        }).join('') +
      '</div>' +
      /* 알·키우기 카드: 좁은 화면은 고른 아이 하나, 넓은 화면(패드·데스크톱)은 두 아이 2분할 */
      '<div class="pk-duo" data-active="' + c.id + '">' +
        D.children.map(function (k) {
          return '<div class="pk-duo-col' + (k.id === c.id ? ' active' : '') + '" data-child="' + k.id + '">' +
            pkCardHTML(k) +
          '</div>';
        }).join('') +
      '</div>' +
      /* 카드 아래 🏡 포켓몬 마을 — 도감에 모은 포켓몬이 초원에서 놀아요 (아이마다 따로) */
      '<div class="card pk-village">' +
        cardHead('🏡', '포켓몬 마을', '도감에 모은 포켓몬이 놀러 와요 · 최대 ' + PK_VILLE_MAX + '마리') +
        '<div class="ville-duo">' + D.children.map(pkVillePaneHTML).join('') + '</div>' +
      '</div>' +
      /* 📦 도감 상자 — 모은 포켓몬을 30마리씩 상자에 담아 둡니다 */
      '<div class="card pk-box-card">' +
        cardHead('📦', '도감 상자', '전국도감 1~1025 · 한 상자에 30마리') +
        '<div class="pk-box-duo" data-active="' + c.id + '">' +
          D.children.map(function (k) {
            return '<div class="pk-box-pane' + (k.id === c.id ? ' active' : '') + '" data-child="' + k.id + '">' +
              '<div class="bx-who">' + k.emoji + ' <b>' + esc(k.name) + '</b>의 도감</div>' +
              pkBoxHTML(k.id) + '</div>';
          }).join('') +
        '</div>' +
      '</div>';
  }

  /* 화면을 다시 그린 뒤 해야 하는 일 (손글씨 캔버스 붙이기) */
  function afterRender() {
    if (view === 'mailbox') { hwMount(); bindMailText(); }
    if (view === 'routine') bindRoutineEdit();
  }

  /* ✏️ 할 일 카드의 고치기 버튼 — 카드를 눌렀을 때의 '완료'와 이벤트가 겹치지 않도록
     단추에 직접 걸고 stopPropagation 으로 올라가는 길을 끊습니다. */
  function bindRoutineEdit() {
    $$('.r-edit').forEach(function (btn) {
      if (btn.__bound) return;
      btn.__bound = true;
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        editRoutineModal(btn.getAttribute('data-child'), btn.getAttribute('data-item'));
      });
    });
  }

  /* 글 칸에 적는 대로 하단 안내(짧은 글 담김)를 갱신 */
  function bindMailText() {
    var t = document.getElementById('mailText');
    if (!t || t.__bound) return;
    t.__bound = true;
    t.addEventListener('input', function () {
      mailDraft = t.value;
      refreshMailCounter();
    });
  }

  /* 홈 · 할 일 위쪽의 🧹 정리시간 버튼
     · ☀️ 등교 시작은 08:00~08:30 자동 실행이라 평소 화면에는 두지 않습니다
       (부모님은 설정 → 🎛️ 새 기능 관리 → 등교 시작 설정에서 미리 볼 수 있어요). */
  function modeStripHTML(variant) {
    var tidy = '<div class="ms-tidy">' +
        '<span class="ms-tidy-label">🧹 정리시간</span>' +
        ((S.tidyCfg && S.tidyCfg.mins && S.tidyCfg.mins.length) ? S.tidyCfg.mins : [5, 10, 15]).map(function (m) {
          return '<button type="button" class="ms-min" data-act="tidy-start" data-min="' + m + '">' + m + '분</button>';
        }).join('') +
      '</div>';
    if (variant === 'inline') return tidy;
    return '<div class="mode-strip">' + tidy + '</div>';
  }

  /* =========================================================
     🎛️ 부모님 모드 · 새 기능 관리
     ---------------------------------------------------------
     · 등교 시각·등교 준비 4개, 정리시간 버튼·보상·노래,
       포켓몬 레벨업 별·파트너·별 조정을 폰에서 톡톡 고칩니다.
     · 저장은 바로 클라우드(saveNow)로 올려 아이 태블릿에도 바로 보입니다.
     ========================================================= */
  function editRowHTML(item) {
    return '<div class="ed-row" data-id="' + esc(item.id || '') + '">' +
      '<input class="input ed-emoji" value="' + esc(item.emoji || '⭐') + '" maxlength="4" aria-label="그림">' +
      '<input class="input ed-label" value="' + esc(item.label || '') + '" maxlength="24" placeholder="할 일" aria-label="할 일">' +
      '<button type="button" class="ed-btn" data-mv="-1" aria-label="위로">▲</button>' +
      '<button type="button" class="ed-btn" data-mv="1" aria-label="아래로">▼</button>' +
      '<button type="button" class="ed-btn del" data-del="1" aria-label="지우기">✕</button>' +
    '</div>';
  }
  function bindEditList(wrap) {
    if (wrap.__edBound) return;
    wrap.__edBound = true;
    wrap.addEventListener('click', function (e) {
      var mv = e.target.closest('[data-mv]');
      if (mv) {
        var row = mv.closest('.ed-row');
        if (!row) return;
        var dir = Number(mv.getAttribute('data-mv'));
        if (dir < 0 && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
        if (dir > 0 && row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row);
        return;
      }
      var del = e.target.closest('[data-del]');
      if (del) { var r = del.closest('.ed-row'); if (r) r.remove(); return; }
      var add = e.target.closest('[data-add-row]');
      if (add) {
        var block = add.closest('.ed-block');
        var list = block && block.querySelector('.ed-list');
        if (!list) return;
        var tmp = document.createElement('div');
        tmp.innerHTML = editRowHTML({ emoji: '⭐', label: '' });
        list.appendChild(tmp.firstChild);
        var inp = list.lastElementChild.querySelector('.ed-label');
        if (inp) inp.focus();
      }
    });
  }

  /* ☀️ 등교 시작 설정 */
  function schoolSettingsModal() {
    if (!needParent('등교 시작 설정은 부모님 모드에서 바꿀 수 있어요')) return;
    var m = UI.modal({
      size: 'wide',
      title: '☀️ 등교 시작 설정',
      bodyHTML:
        '<p class="help" style="margin-bottom:8px">등교 시간 30분 전(기본 08:00)이 되면 아이 모드에서 <b>할 일 탭이 등교 준비 화면으로 저절로 바뀌고</b>, ' +
          '모든 탭 위에 남은 시간 바가 떠요. 등교 시간(기본 08:30)이 되거나 둘 다 준비를 다 챙기면 저절로 일반 목록으로 돌아갑니다. ' +
          '그날 이미 마쳤거나 [일반 목록으로]로 나가면 그날은 다시 켜지지 않아요.</p>' +
        '<button type="button" class="btn btn-soft btn-sm" id="schoolPeek" style="margin-bottom:12px">👀 등교 화면 미리 보기</button>' +
        '<div class="field-row">' +
          '<div class="field"><label>등교 시간</label><input class="input" id="edSchoolTime" type="time" value="' + esc(S.schoolTime) + '"></div>' +
          '<div class="field"><label>남은 시간 막대 시작</label><input class="input" id="edSchoolStart" type="time" value="' + esc(S.schoolStart) + '"></div>' +
        '</div>' +
        '<div class="field"><label>한 아이가 등교 준비를 다 했을 때 보너스 별</label><input class="input" id="edSchoolReward" type="number" min="0" max="20" value="' + S.schoolReward + '"></div>' +
        '<p class="help" style="margin:2px 0 10px">⭐ 민국·이준 <b>둘 다</b> 준비를 마치면 두 아이 모두에게 <b>' + SCHOOL_BOTH_BONUS + '개씩</b>을 한 번 더 줘요(v105).</p>' +
        '<div class="mlock-set">' +
          '<div class="mlock-set-head"><b>⏰ 아침 할 일 자동 잠금</b><small>아이 모드에서 매일 ' + esc(morningDeadlineText()) + '부터 아침 할 일 체크가 잠겨요(주말 포함)</small></div>' +
          '<label class="sw-row"><input type="checkbox" id="edMorningLock"' + (S.morningLockEnabled !== false ? ' checked' : '') + '>' +
            '<span class="sw-box" aria-hidden="true"></span><span class="sw-txt">매일 ' + esc(morningDeadlineText()) + ' 아침 할 일 자동 잠금</span></label>' +
          '<label class="sw-row"><input type="checkbox" id="edMorningWeekend"' + (S.morningUnlockWeekend === true ? ' checked' : '') + '>' +
            '<span class="sw-box" aria-hidden="true"></span><span class="sw-txt">주말(토·일)은 잠금 안 하기</span></label>' +
          '<label class="sw-row"><input type="checkbox" id="edMorningToday"' + (S.morningUnlockDate === todayKey() ? ' checked' : '') + '>' +
            '<span class="sw-box" aria-hidden="true"></span><span class="sw-txt">오늘 하루 아이 모드 잠금 풀기</span></label>' +
        '</div>' +
        '<p class="help" style="margin:2px 0 10px">☀️ 등교 화면과 이 설정에는 <b>스스로 일어나기</b>를 빼고 나머지 아침 준비만 보여요(보통 4개). 스스로 일어나기 항목은 여기서 빠져도 그대로 보존되고, ✅ 할 일 목록에서 고치고 체크해요.</p>' +
        D.children.map(function (c) {
          var items = schoolPrepItems(c.id);
          return '<div class="ed-block">' +
            '<div class="ed-block-head"><b>' + c.emoji + ' ' + esc(c.name) + ' 등교 준비</b><span>' + items.length + '개</span></div>' +
            '<div class="ed-list" data-child="' + c.id + '">' + items.map(editRowHTML).join('') + '</div>' +
            '<button type="button" class="btn btn-soft btn-sm" data-add-row="' + c.id + '">＋ 항목 추가</button>' +
          '</div>';
        }).join(''),
      actions: [
        { label: '저장', kind: 'primary', onClick: function () {
            var t = (document.getElementById('edSchoolTime') || {}).value || '';
            var st = (document.getElementById('edSchoolStart') || {}).value || '';
            var rw = (document.getElementById('edSchoolReward') || {}).value || '';
            if (!hhmmOk(t)) { UI.toast('등교 시간을 다시 골라 주세요', { kind: 'warn' }); return false; }
            S.schoolTime = t;
            S.schoolStart = hhmmOk(st) && hhmmMin(st, 0) < hhmmMin(t, 0) ? st : minHHMM(hhmmMin(t, 510) - 90);
            S.schoolReward = clampNum(rw, 0, 20, 1);
            var lockEl = document.getElementById('edMorningLock');
            var wkEl = document.getElementById('edMorningWeekend');
            var todayEl = document.getElementById('edMorningToday');
            var prevWeekend = S.morningUnlockWeekend === true;
            S.morningLockEnabled = lockEl ? !!lockEl.checked : (S.morningLockEnabled !== false);
            S.morningUnlockWeekend = wkEl ? !!wkEl.checked : prevWeekend;
            if (S.morningUnlockWeekend !== prevWeekend) S.morningWeekendExplicit = true;  /* 부모님이 직접 고른 값만 저장 */
            S.morningUnlockDate = (todayEl && todayEl.checked) ? todayKey() : '';
            var changed = 0;
            D.children.forEach(function (c) {
              var list = document.querySelector('.ed-list[data-child="' + c.id + '"]');
              if (!list) return;
              var rows = Array.prototype.slice.call(list.querySelectorAll('.ed-row'));
              var edited = [];
              rows.forEach(function (r) {
                var lb = (r.querySelector('.ed-label').value || '').trim();
                if (!lb) return;
                var em = (r.querySelector('.ed-emoji').value || '').trim() || '⭐';
                var rid = r.getAttribute('data-id') || UI.uid('rt');
                var keepNoStar = (c.id && routineItemById(c.id, rid) && routineItemById(c.id, rid).noStar) ? 1 : 0;
                edited.push({ id: rid, label: lb.slice(0, 24), emoji: em.slice(0, 4), noStar: !!keepNoStar });
              });
              if (!edited.length) return;   /* 실수로 다 지운 경우엔 저장하지 않아 목록을 지켜요 */
              var cur = ensureRoutineCustom(c.id);
              var prev = (cur.morning || []).slice();
              /* ⏰ 스스로 일어나기는 이 창에 안 보이므로, 저장할 때 원래 자리 그대로 되살립니다 */
              var out = [];
              var ei = 0;
              prev.forEach(function (it) {
                if (isWakeItem(it)) { out.push(it); return; }
                if (ei < edited.length) out.push(edited[ei++]);
              });
              while (ei < edited.length) out.push(edited[ei++]);
              cur.morning = out;
              changed++;
            });
            saveNow();
            render({ keepScroll: true });
            paintSchoolBar();
            UI.confetti(14);
            UI.toast('등교 시작 설정을 저장했어요 · 아이 태블릿에도 바로 보여요', { emoji: '☀️', kind: 'good', duration: 3400 });
          } },
        { label: '닫기', kind: 'ghost' }
      ],
      onOpen: function (wrap, close) {
        bindEditList(wrap);
        var peek = wrap.querySelector('#schoolPeek');
        if (peek) peek.addEventListener('click', function () {
          close();
          startSchoolMode({ toast: false });
        });
      }
    });
    return m;
  }

  /* 🧹 정리시간 설정 */
  function tidySettingsModal() {
    if (!needParent('정리시간 설정은 부모님 모드에서 바꿀 수 있어요')) return;
    var mins = (S.tidyCfg && S.tidyCfg.mins && S.tidyCfg.mins.length) ? S.tidyCfg.mins : [5, 10, 15];
    UI.modal({
      title: '🧹 정리시간 설정',
      bodyHTML:
        '<p class="help" style="margin-bottom:10px">홈·할 일 화면에 있는 5·10·15분 버튼을 원하는 대로 바꿔요. (1~60분)</p>' +
        '<div class="field-row">' + [0, 1, 2].map(function (i) {
          return '<div class="field"><label>' + (i + 1) + '번째 버튼 (분)</label>' +
            '<input class="input ed-min" data-i="' + i + '" type="number" min="1" max="60" value="' + (mins[i] || [5, 10, 15][i]) + '"></div>';
        }).join('') + '</div>' +
        '<p class="help" style="margin:6px 0 10px">정리를 끝내면 반짝이·소리·응원 메시지만 보여 주고, 별은 주지 않아요.</p>' +
        '<label class="sw-row"><input type="checkbox" id="edTidyMusic"' + (S.tidyCfg.music !== false ? ' checked' : '') + '>' + +
          '<span class="sw-box" aria-hidden="true"></span><span class="sw-txt">정리 노래를 기본으로 틀기</span></label>',
      actions: [
        { label: '저장', kind: 'primary', onClick: function () {
            var vals = Array.prototype.slice.call(document.querySelectorAll('.ed-min')).map(function (inp) {
              return clampNum(inp.value, 1, 60, 10);
            });
            var uniq = [];
            vals.forEach(function (v) { if (uniq.indexOf(v) < 0) uniq.push(v); });
            S.tidyCfg = {
              mins: uniq.length ? uniq : [5, 10, 15],
              /* 보상 별은 더 이상 쓰지 않지만, 예전 값은 그대로 두고 저장합니다 */
              reward: clampNum((S.tidyCfg || {}).reward, 0, 20, 3),
              rewardLate: clampNum((S.tidyCfg || {}).rewardLate, 0, 20, 1),
              music: !!(document.getElementById('edTidyMusic') || {}).checked
            };
            saveNow();
            if (tidyActive) {
              TM.muted = !(S.tidyCfg.music !== false);
              if (TM.master) TM.master.gain.value = TM.muted ? 0 : 0.5;
            }
            tidyRepaint();
            UI.toast('정리시간 설정을 저장했어요', { emoji: '🧹', kind: 'good' });
          } },
        { label: '닫기', kind: 'ghost' }
      ]
    });
  }

  /* ⚡ 포켓몬 관리 — 별 ＋1 / －1 을 연달아 눌러도 알림이 화면을 덮지 않게
     바로 전의 '별 N개' 알림은 지우고 하나만 남깁니다(1개씩 누르는 버튼이라 자주 누르게 돼요) */
  function pkStarToast(msg) {
    var root = document.getElementById('toastRoot');
    if (root) {
      var old = root.querySelector('.toast.pk-star');
      if (old) old.remove();
    }
    UI.toast(msg, { emoji: '⭐', kind: 'good', duration: 1400 });
    if (root && root.lastElementChild) root.lastElementChild.classList.add('pk-star');
  }

  /* ⚡ 포켓몬 관리 */
  function pkSettingsModal() {
    if (!needParent('포켓몬 관리는 부모님 모드에서 바꿀 수 있어요')) return;
    UI.modal({
      size: 'wide',
      title: '⚡ 포켓몬 관리',
      bodyHTML:
        '<div class="field"><label>진화에 필요한 별 개수 (기본 100개)</label>' +
          '<input class="input" id="edPerLevel" type="number" min="10" max="1000" step="10" value="' + pkPerLevel() + '">' +
          '<p class="help">별 ' + pkPerLevel() + '개를 모을 때마다 알 → 1단계 → 2단계 → 3단계로 진화해요(진화가 없는 포켓몬은 알 → 부화 100개). 작게 넣으면 빨리 자라요(시험해 볼 때 좋아요).<br>' +
          '아이 화면에서는 알 단계·아직 진화 전 단계의 정체가 <b>???</b> 로 가려지고, 여기서만 실제 알을 볼 수 있어요.<br>' +
          '<b>🥚 파트너 바꾸기</b>는 아직 <b>부화 전 알일 때만</b> 할 수 있어요. 지금까지 먹인 별은 <b>그대로 둔 채</b> 알 속 포켓몬만 다른 친구로 바뀌어요.</p></div>' +
        D.children.map(function (c) {
          var p = pkOf(c.id);
          var sp = pkSpecies(p);
          var hatched = pkStage(p) >= 1;   /* 부화한 뒤에는 파트너를 바꿀 수 없어요 */
          return '<div class="ed-block">' +
            '<div class="ed-block-head"><b>' + c.emoji + ' ' + esc(c.name) + '</b>' +
              '<span id="pkSetState-' + c.id + '">' + pkStateText(c.id, true) + '</span></div>' +
            '<div class="pk-set-row">' +
              '<button type="button" class="btn btn-ghost btn-sm" data-pk="stars" data-child="' + c.id + '" data-n="1">별 ＋1</button>' +
              '<button type="button" class="btn btn-ghost btn-sm" data-pk="stars" data-child="' + c.id + '" data-n="-1">별 －1</button>' +
              (hatched
                ? '<button type="button" class="btn btn-ghost btn-sm" disabled title="부화 전 알일 때만 파트너를 바꿀 수 있어요">🔒 파트너 바꾸기</button>'
                : '<button type="button" class="btn btn-soft btn-sm" data-pk="choose" data-child="' + c.id + '" title="먹인 별은 그대로 두고 알 속 포켓몬만 바뀝니다">🥚 파트너 바꾸기</button>') +
              '<button type="button" class="btn btn-danger btn-sm" data-pk="reset" data-child="' + c.id + '">↺ 처음부터</button>' +
            '</div>' +
            (hatched ? '<p class="help" style="margin:5px 0 0">🔒 ' + esc(c.name) +
              ' 포켓몬은 부화했어요 · 파트너 바꾸기는 알일 때만 할 수 있어요</p>' : '') +
            '</div>';
        }).join(''),
      actions: [
        { label: '저장', kind: 'primary', onClick: function () {
            var v = clampNum((document.getElementById('edPerLevel') || {}).value, 10, 1000, 100);
            S.pkCfg = { perLevel: v };
            saveNow();
            render({ keepScroll: true });
            UI.toast('진화에 필요한 별 ' + v + '개로 저장했어요 · 아이 태블릿에도 바로 보여요', { emoji: '⚡', kind: 'good', duration: 3200 });
          } },
        { label: '닫기', kind: 'ghost' }
      ],
      onOpen: function (wrap, close) {
        function refreshState(cid) {
          var el = document.getElementById('pkSetState-' + cid);
          if (el) el.textContent = pkStateText(cid, true);
        }
        wrap.addEventListener('click', function (e) {
          var b = e.target.closest('[data-pk]');
          if (!b) return;
          var act = b.getAttribute('data-pk');
          var cid = b.getAttribute('data-child');
          if (act === 'stars') {
            var n = Number(b.getAttribute('data-n')) || 0;
            if (n < 0) {
              takeStarsNote(cid, -n);   /* 빼는 별 — 모자라면 포켓몬에게 먹인 별에서 이어서 */
            } else {
              S.stars[cid] = Math.max(0, (S.stars[cid] || 0) + n);
            }
            saveNow();
            render({ keepScroll: true });
            refreshState(cid);
            pkStarToast(childById(cid).name + ' 별 ' + (S.stars[cid]) + '개');
          } else if (act === 'choose') {
            close();
            setTimeout(function () { pkSwapPartner(cid); }, 220);
          } else if (act === 'reset') {
            var px = pkOf(cid);
            var stars0 = S.stars[cid] || 0;
            UI.confirm('포켓몬을 알 받기 전으로 돌릴까요?',
              childById(cid).name + '의 포켓몬이 알 받기 전으로 돌아가요. ' +
              '보유 별(⭐' + stars0 + ')·도감은 그대로 남고, 포켓몬에게 먹인 별만 0이 돼요. ' +
              '아이 화면에서 🥚 신비한 알 받기를 누르면 새 알이 와요.',
              '알 받기 전으로', 'danger')
              .then(function (ok) {
                if (!ok) return;
                var p2 = pkOf(cid);
                p2.line = ''; p2.cur = 0; p2.fed = 0;
                saveNow();
                render({ keepScroll: true });
                refreshState(cid);
                UI.toast(childById(cid).name + '의 포켓몬을 알 받기 전으로 돌렸어요 · 이제 🥚 알을 누르면 시작해요', { emoji: '⚡', kind: 'good', duration: 3200 });
              });
          }
        });
      }
    });
  }

  /* ================= 이벤트 ================= */
  function onViewClick(e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');

    switch (act) {
      case 'goto': setView(el.getAttribute('data-view')); break;

      /* 🎅 산타 비밀 편지 — 부모님 설정에서 1편·2편 띄우기 / 숨기기
         공유 상태(santaLetterWhich·santaLetterVer)를 저장해 패드(아이 기기)에도 몇 초 안에 뜨게 해요.
         이 기기(부모님 폰)에서 닫아도 패드의 봉투는 그대로 남습니다. */
      case 'santa-letter-send': {
        var sw = parseInt(el.getAttribute('data-which'), 10);
        sw = (sw === 1) ? 1 : 2;
        S.santaLetterWhich = sw;
        S.santaLetterVer = Date.now();
        save();
        render({ keepScroll: true });
        UI.toast('패드(아이 기기)에도 ' + sw + '편 산타 편지를 띄웠어요!', { emoji: '🎅', kind: 'good', duration: 2800 });
        santaOpen('env');      /* 이 기기에서도 바로 미리 보기 */
        break;
      }

      case 'santa-letter-hide': {
        S.santaLetterWhich = 0;             /* 0 = 어느 기기에도 안 띄움 */
        S.santaLetterVer = Date.now();
        save();
        santaMarkRead(true);
        if (santaEl && !santaEl.hidden) santaClose(false);
        render({ keepScroll: true });
        UI.toast('산타 편지를 숨겼어요 · 패드에서도 안 떠요', { emoji: '🙈', kind: 'good', duration: 2400 });
        break;
      }

      case 'pick-kid': {
        var kid = childById(el.getAttribute('data-id'));
        selectChild(kid.id);
        setView('routine');
        UI.toast(kid.name + '의 할 일을 볼게요', { emoji: kid.emoji, kind: 'good', duration: 1600 });
        break;
      }

      case 'mini-day': {
        var mk = el.getAttribute('data-date');
        calSelected = mk;
        calCursor = UI.parseKey(mk);
        setView('calendar');
        break;
      }

      case 'pick-routine-slot': routineSlot = el.getAttribute('data-slot'); render({ keepScroll: true }); break;
      case 'pick-growth-child': selectChild(el.getAttribute('data-id')); render({ keepScroll: true }); break;
      case 'pick-pk-child': selectChild(el.getAttribute('data-id')); render({ keepScroll: true }); break;
      case 'mail-mic': mailMicToggle(); break;
      case 'pick-mail-sender':
        mailDraft = ((document.getElementById('mailText') || {}).value || '');
        if (S.mode === 'parent') mailParentPick = el.getAttribute('data-id');   /* 엄마/아빠 중에 */
        else selectChild(el.getAttribute('data-id'));                          /* 아이 모드는 그 아이가 */
        render({ keepScroll: true }); break;
      case 'pick-mail-recipient':
        mailDraft = ((document.getElementById('mailText') || {}).value || '');
        if (S.mode === 'parent') mailKidRecipient = el.getAttribute('data-id'); /* 부모님 → 아이 */
        else mailRecipient = el.getAttribute('data-id');                        /* 아이 → 부모님 */
        render({ keepScroll: true }); break;
      case 'mail-filter': mailFilter = el.getAttribute('data-id') || 'all'; render({ keepScroll: true }); break;

      case 'routine-check': {
        completeRoutine(el.getAttribute('data-child'), el.getAttribute('data-item'));
        break;
      }
      case 'morning-locked': morningLockToast(); break;
      case 'routine-undo': undoRoutine(el.getAttribute('data-child'), el.getAttribute('data-item')); break;
      case 'add-routine': addRoutineModal(el.getAttribute('data-child')); break;
      case 'routine-edit': editRoutineModal(el.getAttribute('data-child'), el.getAttribute('data-item')); break;
      case 'routine-del': removeRoutineItem(el.getAttribute('data-child'), el.getAttribute('data-item')); break;

      case 'praise': addPraise(el.getAttribute('data-child'), el.getAttribute('data-item')); break;
      case 'praise-minus': addPraiseMinus(el.getAttribute('data-child'), el.getAttribute('data-item')); break;
      case 'praise-item-add': praiseItemModal(el.getAttribute('data-kind') || 'plus', null); break;
      case 'praise-item-edit': praiseItemModal(el.getAttribute('data-kind') || 'plus', el.getAttribute('data-item')); break;
      case 'praise-item-del': removePraiseItem(el.getAttribute('data-kind') || 'plus', el.getAttribute('data-item')); break;
      case 'praise-edit-toggle': togglePraiseEdit(el.getAttribute('data-kind') || 'plus'); break;
      case 'cancel-praise': cancelPraise(el.getAttribute('data-id')); break;

      case 'cal-prev': calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() - 1, 1); render({ keepScroll: true }); break;
      case 'cal-next': calCursor = new Date(calCursor.getFullYear(), calCursor.getMonth() + 1, 1); render({ keepScroll: true }); break;
      case 'cal-today': calCursor = new Date(); calSelected = todayKey(); render({ keepScroll: true }); break;
      case 'pick-day': calSelected = el.getAttribute('data-date'); render({ keepScroll: true }); break;
      case 'add-event': addEventModal(calSelected); break;
      case 'del-event': deleteEvent(el.getAttribute('data-id')); break;
      case 'prep-check': togglePrep(el.getAttribute('data-ev'), el.getAttribute('data-id')); break;

      case 'pick-picto': {
        var pid = el.getAttribute('data-id');
        window.__pictos = window.__pictos || [];
        var i = window.__pictos.indexOf(pid);
        if (i >= 0) window.__pictos.splice(i, 1);
        else window.__pictos.push(pid);
        el.classList.toggle('active');
        refreshMailCounter();
        break;
      }
      case 'send-mail': sendLetter(); break;
      case 'read-letter': readLetter(el.getAttribute('data-id')); break;
      case 'quick-reply': sendReply(el.getAttribute('data-id'), el.getAttribute('data-text'), el.getAttribute('data-emoji')); break;
      case 'send-reply': sendReply(el.getAttribute('data-id')); break;

      /* ✍️ 손글씨 편지 */
      case 'hw-color': HW.color = el.getAttribute('data-color') || '#4A3F35'; HW.eraser = false; hwPaintTools(); break;
      case 'hw-size': HW.size = Number(el.getAttribute('data-size')) || 7; HW.eraser = false; hwPaintTools(); break;
      case 'hw-eraser': HW.eraser = !HW.eraser; hwPaintTools(); break;
      case 'hw-clear': hwReset(); UI.toast('종이를 새로 폈어요', { emoji: '📄', duration: 1500 }); break;
      case 'view-hw': viewHandwriting(el.getAttribute('data-id')); break;

      /* ☀️ 등교 시작 · 🧹 정리시간 */
      case 'school-open': startSchoolMode(); break;
      case 'school-step': schoolStep(el.getAttribute('data-child'), el.getAttribute('data-item')); break;
      case 'school-close': endSchoolMode('일반 할 일 목록으로 돌아왔어요'); break;
      case 'school-list': schoolDismiss(false); break;
      case 'school-play': schoolGoHome(); break;
      case 'tidy-start': startTidy(el.getAttribute('data-min'), el.getAttribute('data-id')); break;
      case 'tidy-finish': finishTidy(); break;
      case 'tidy-music': tmToggleMute(); break;
      case 'tidy-pause': tidyPauseToggle(); break;
      case 'tidy-stop': tidyStop(); break;
      case 'tidy-who': tidyWhoPick(el.getAttribute('data-id')); break;
      case 'school-settings': schoolSettingsModal(); break;
      case 'morning-unlock-toggle': toggleMorningUnlockToday(); break;
      case 'tidy-settings': tidySettingsModal(); break;
      case 'pk-settings': pkSettingsModal(); break;
      case 'edit-routines': setView('routine'); UI.toast(S.mode === 'parent' ? '할 일 탭에서 ＋ 할 일 추가 · 🗑️ 로 고쳐요' : '아침·저녁 할 일은 부모님 모드에서 고칠 수 있어요', { emoji: '✅', duration: 2800 }); break;

      /* ⚡ 포켓몬 */
      case 'pk-pick': pkPick(el.getAttribute('data-child'), el.getAttribute('data-id')); break;
      case 'pk-feed': pkFeed(el.getAttribute('data-child'), Number(el.getAttribute('data-n'))); break;
      case 'pk-poke': pkPoke(el.getAttribute('data-child')); break;
      case 'pk-box-prev': pkBoxNav(el.getAttribute('data-child'), -1); break;
      case 'pk-box-next': pkBoxNav(el.getAttribute('data-child'), 1); break;
      case 'pk-box-sort': pkBoxSortToggle(el.getAttribute('data-child')); break;
      case 'pk-detail': pkDetailModal(el.getAttribute('data-child'), Number(el.getAttribute('data-id'))); break;
      case 'pk-chooser': pkChooserModal(el.getAttribute('data-child')); break;

      case 'pick-dish': pickDishModal(el.getAttribute('data-slot')); break;
      case 'quick-add': addQuickMenuModal(el.getAttribute('data-slot')); break;
      case 'dish-once': addOneOffDishModal(el.getAttribute('data-slot')); break;
      case 'quick-use': useQuickMenu(el.getAttribute('data-id')); break;
      case 'quick-del': deleteQuickMenu(el.getAttribute('data-id')); break;
      case 'set-level': setMealLevel(el.getAttribute('data-child'), el.getAttribute('data-slot'), el.getAttribute('data-level')); break;

      case 'med-check': {
        if (!needParent('약 체크는 부모님 모드에서 할 수 있어요')) return;
        var td = todayKey();
        S.medLog[td] = S.medLog[td] || {};
        S.medLog[td][el.getAttribute('data-id')] = Date.now();
        save(); render({ keepScroll: true });
        UI.toast('약을 챙겼어요', { emoji: '💊', kind: 'good' });
        break;
      }
      case 'med-undo': {
        if (!needParent()) return;
        var td2 = todayKey();
        if (S.medLog[td2]) delete S.medLog[td2][el.getAttribute('data-id')];
        save(); render({ keepScroll: true });
        break;
      }
      case 'add-med': addMedModal(); break;
      case 'del-med': {
        if (!needParent()) return;
        var mid = el.getAttribute('data-id');
        var med = S.meds.filter(function (m) { return m.id === mid; })[0];
        if (!med) return;
        UI.confirm('약을 지울까요?', '“' + med.name + '”(' + med.memberName + ')을 목록에서 지웁니다.', '지우기', 'danger').then(function (ok) {
          if (!ok) return;
          S.meds = S.meds.filter(function (m) { return m.id !== mid; });
          save(); render({ keepScroll: true });
        });
        break;
      }
      case 'add-growth': addGrowthModal(); break;
      case 'del-growth': {
        if (!needParent()) return;
        var gc = el.getAttribute('data-child');
        var gd = el.getAttribute('data-date');
        UI.confirm('기록을 지울까요?', gd + ' 기록을 삭제합니다.', '지우기', 'danger').then(function (ok) {
          if (!ok) return;
          S.growth[gc] = (S.growth[gc] || []).filter(function (r) { return r.date !== gd; });
          save(); render({ keepScroll: true });
        });
        break;
      }
      case 'growth-metric': growthMetric = el.getAttribute('data-metric'); render({ keepScroll: true }); break;

      case 'edit-notice': editNoticeModal(); break;
      case 'notice-check': toggleNoticeItem(el.getAttribute('data-id')); break;

      case 'pick-status': pickStatusModal(el.getAttribute('data-id')); break;
      case 'shop-add': addShoppingFromInput(); break;
      case 'shop-toggle': toggleShopping(el.getAttribute('data-id')); break;
      case 'shop-del': removeShopping(el.getAttribute('data-id')); break;
      case 'banner-send': sendBannerFromCompose(); break;
      case 'banner-clear': clearBanner(); break;
      case 'banner-quick': fillBannerInput(el.getAttribute('data-text')); break;
      case 'alert-toggle': toggleAlert(el.getAttribute('data-key')); break;
      case 'alert-test': chime(); UI.toast('이렇게 알려드릴게요', { emoji: '🔔' }); break;
      case 'ntfy-toggle': toggleNtfyPush(); break;
      case 'copy-ntfy-topic': copyNtfyTopic(); break;
      case 'ntfy-test': sendTestPush(); break;

      case 'change-code': changeGateCode(); break;
      case 'copy-key': copyFamilyId(); break;
      case 'lock-device': lockDevice(); break;
      case 'fb-retry': retryCloud(); break;

      case 'fb-connect': connectFirebaseUI(); break;
      case 'fb-disconnect': {
        UI.confirm('연결을 해제할까요?', '이 기기 저장 방식으로 돌아갑니다. Firestore에 있던 데이터는 그대로 남아요.', '해제', 'danger')
          .then(function (ok) {
            if (!ok) return;
            Storage.disableFirebase().then(function () {
              render({ keepScroll: true });
              UI.toast('이 기기 저장으로 돌아왔어요');
            });
          });
        break;
      }
      case 'export': exportData(); break;
      case 'import': {
        var inp = document.getElementById('importFile');
        if (inp) inp.click();
        break;
      }
      case 'reset': {
        UI.confirm('전체 초기화', '칭찬·일정·편지·식판·성장 기록이 모두 지워집니다. 되돌릴 수 없어요. 계속할까요?', '초기화', 'danger')
          .then(function (ok) {
            if (!ok) return;
            applyState(defaultState(), { keepMode: true });
            S.introSeen = false;
            save();
            render();
            showIntro();
          });
        break;
      }
    }
  }

  function connectFirebaseUI() {
    var apiKey = (document.getElementById('fbApiKey') || {}).value || '';
    var authDomain = (document.getElementById('fbAuthDomain') || {}).value || '';
    var projectId = (document.getElementById('fbProjectId') || {}).value || '';
    var appId = (document.getElementById('fbAppId') || {}).value || '';

    if (!apiKey.trim() || !projectId.trim()) {
      UI.toast('apiKey와 projectId는 꼭 필요해요', { kind: 'warn' });
      return;
    }
    UI.toast('Firebase에 연결하는 중...', { emoji: '🔄', duration: 1800 });
    Storage.enableFirebase({
      apiKey: apiKey.trim(), authDomain: authDomain.trim(), projectId: projectId.trim(),
      appId: appId.trim()
    }).then(function (res) {
      if (res.remote) {
        UI.modal({
          title: '이미 저장된 가족 데이터가 있어요',
          bodyHTML: '<p class="modal-text">Firestore에 이전에 저장한 데이터가 있습니다. 어떻게 할까요?</p>',
          actions: [
            {
              label: '저장된 데이터 가져오기', kind: 'primary', onClick: function (close) {
                applyState(res.remote, { keepMode: true });
                save();
                close();
                render();
                UI.toast('Firestore 데이터를 가져왔어요', { emoji: '🔄', kind: 'good' });
              }
            },
            {
              label: '이 기기 데이터로 덮어쓰기', kind: 'ghost', onClick: function (close) {
                Storage.save(stateForSave(S), { immediate: true });
                close();
                render();
                UI.toast('이 기기 데이터를 올렸어요', { emoji: '☁️', kind: 'good' });
              }
            }
          ]
        });
      } else {
        Storage.save(stateForSave(S), { immediate: true });
        render({ keepScroll: true });
        UI.confetti(18);
        UI.toast('Firebase 실시간 동기화가 연결됐어요', { emoji: '☁️', kind: 'good', duration: 3400 });
      }
      setSyncBanner(null);
    }).catch(function (err) {
      UI.toast('연결 실패: ' + shortErr(err), { kind: 'warn', duration: 5000 });
    });
  }

  function exportData() {
    var blob = new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'urijip-damoa-' + todayKey() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    UI.toast('파일로 내려받았어요', { emoji: '📥', kind: 'good' });
  }

  function onImportFile(e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        applyState(data.state || data, { keepMode: true });
        save();
        render();
        UI.toast('데이터를 가져왔어요', { emoji: '📤', kind: 'good' });
      } catch (err) {
        UI.toast('파일을 읽지 못했어요', { kind: 'warn' });
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  }

  /* ================= 시작 ================= */
  function bindChrome() {
    syncStickyTop();
    window.addEventListener('resize', syncStickyTop);
    window.addEventListener('orientationchange', function () { setTimeout(syncStickyTop, 120); });
    if (window.ResizeObserver) {
      try {
        var ro = new ResizeObserver(syncStickyTop);
        ro.observe(document.getElementById('topStack') || document.querySelector('.topstack'));
        /* 히어로(홈 큰 시계·날씨)가 켜졌다 꺼지면 헤더 높이가 달라져요 */
        var heroEl = document.getElementById('hero');
        if (heroEl) ro.observe(heroEl);
      } catch (e) {}
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(syncStickyTop);
    /* 주소창이 접히거나 화면이 살짝 달라져도 다시 맞춥니다 */
    (function () {
      var t = null;
      var again = function () { clearTimeout(t); t = setTimeout(syncStickyTop, 90); };
      if (window.visualViewport) window.visualViewport.addEventListener('resize', again);
    })();
    document.getElementById('tabs').addEventListener('click', function (e) {
      var b = e.target.closest('.tab');
      if (b) setView(b.getAttribute('data-view'));
    });
    document.getElementById('modeChild').addEventListener('click', function () { setMode('child'); });
    document.getElementById('modeParent').addEventListener('click', function () { setMode('parent'); });
    document.getElementById('view').addEventListener('click', onViewClick);
    /* ☀️ 모든 탭 위 남은 시간 바 — 누르면 '할 일'(등교 화면)으로 이동 */
    var sbBtn = document.getElementById('schoolBarBtn');
    if (sbBtn) sbBtn.addEventListener('click', function () {
      if (view === 'routine') window.scrollTo({ top: 0, behavior: 'smooth' });
      else setView('routine');
    });
    /* 🧹 정리시간 남은 시간 바 — 누르면 '할 일'(정리 화면)으로 이동 */
    var tbBtn = document.getElementById('tidyBarBtn');
    if (tbBtn) tbBtn.addEventListener('click', function () {
      if (view === 'routine') window.scrollTo({ top: 0, behavior: 'smooth' });
      else setView('routine');
    });
    /* ✏️ 편지 · 🧹 정리 바로가기 (상단 시계 옆) */
    var qm = document.getElementById('quickMail');
    if (qm) qm.addEventListener('click', function () { setView('mailbox'); });
    var qt = document.getElementById('quickTidy');
    if (qt) qt.addEventListener('click', quickTidyTap);
    document.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'importFile') onImportFile(e);
      if (e.target && e.target.id === 'deviceName') {
        setDeviceName(e.target.value);
        UI.toast('이 기기 이름을 저장했어요', { emoji: '📱', kind: 'good' });
      }
    });
    document.getElementById('view').addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (!e.target) return;
      /* 알·캐릭터는 버튼처럼 — 엔터·스페이스로도 톡톡 */
      if (e.target.closest && e.target.closest('.pk-art[data-act="pk-poke"]')) {
        e.preventDefault();
        pkPoke(e.target.closest('.pk-art').getAttribute('data-child'));
        return;
      }
      if (e.key !== 'Enter') return;
      if (e.target.id === 'shopInput') { e.preventDefault(); addShoppingFromInput(); }
      else if (e.target.id === 'bannerInput') { e.preventDefault(); sendBannerFromCompose(); }
    });

    var gateForm = document.getElementById('gateForm');
    if (gateForm) gateForm.addEventListener('submit', onGateSubmit);
    var eye = document.getElementById('gateEye');
    if (eye) eye.addEventListener('click', function () {
      var i = document.getElementById('gateInput');
      if (!i) return;
      i.type = i.type === 'password' ? 'text' : 'password';
      eye.classList.toggle('on', i.type === 'text');
      i.focus();
    });
    var retry = document.getElementById('syncBannerRetry');
    if (retry) retry.addEventListener('click', retryCloud);
    var bannerBtn = document.getElementById('bannerBtn');
    if (bannerBtn) bannerBtn.addEventListener('click', bannerComposeModal);
    bindPopupRoot();
  }

  var VIEWS = {
    home: renderHome,
    routine: renderRoutine,
    pokemon: renderPokemon,
    praise: renderPraise,
    calendar: renderCalendar,
    mailbox: renderMailbox,
    health: renderHealth,
    settings: renderSettings
  };
  window.__VIEWS = VIEWS;

  /* 다른 기기에서 바뀐 가족 데이터가 도착했을 때 — 지금 화면의 모드는 그대로 둡니다 */
  function onRemoteState(state, err) {
    if (err) { setSyncBanner(err); return; }
    if (!state) return;
    applyState(state, { keepMode: true });
    render({ keepScroll: true });
    maybeShowBanner();
    checkNewMessages();
    santaCheckShared();      /* 다른 기기에서 산타 편지를 다시 띄웠는지 */
  }

  /* 잠금을 풀었거나 열쇠가 있는 기기에서 대시보드를 엽니다 */
  async function startApp() {
    var res = await Storage.init(onRemoteState);
    /* 🧒 새로 열기 · 새로고침 · 버전 업데이트 리로드 · 입장 코드 입력 후 진입 —
       이 기기나 가족 클라우드에 부모님 모드가 저장돼 있어도 언제나 아이 모드로 시작합니다.
       단, ?role=parent (폰·부모 전용 주소)는 입장 코드를 통과하면 바로 부모님 모드로 열립니다. */
    applyState(res.state);
    santaSeenVer = santaVer();      /* 이 실행의 기준 버전 */
    if (parentOnly()) {
      /* 폰·부모 전용 주소: 곱셈 문제 없이 바로 부모님 모드.
         누구인지(엄마/아빠)는 저장된 값으로 건너뛰지 않고 열 때마다 팝업으로 묻습니다. */
      S.mode = 'parent';
      S.actor = null;
    } else {
      S.mode = 'child';
      S.actor = null;
    }
    var bootEv = newestMessageEvent();
    lastMsgAt = bootEv ? bootEv.ts : Date.now();
    if (res.error) {
      setSyncBanner(res.error);
      UI.toast('가족 클라우드 연결에 실패해 이 기기에만 저장해요', { kind: 'warn', duration: 5000 });
    } else {
      setSyncBanner(null);
    }
    Storage.watchLocal(function (state) {
      /* 같은 브라우저의 다른 탭이 저장한 내용 — 지금 화면의 모드는 그대로 둡니다 */
      applyState(state, { keepMode: true });
      render({ keepScroll: true });
      santaCheckShared();
    });
    /* ?view=health 처럼 탭으로 바로 열기 */
    try {
      var wanted = new URLSearchParams(location.search).get('view');
      if (wanted && VIEWS[wanted]) view = wanted;
    } catch (e) {}
    render();
    if (!S.introSeen) {
      /* 전용 주소(?role=)로 여는 기기는 이미 앱을 아는 기기라 소개 창은 건너뜁니다 */
      if (ROLE) S.introSeen = true;
      else showIntro();
    }
    /* ?role=parent 기기는 열 때마다 누구인지(엄마/아빠) 묻는 팝업을 띄웁니다 */
    if (parentOnly()) setTimeout(function () { askActor({ boot: true }); }, 350);
    save();
    tidyBooted = true;
    maybeShowBanner();
    startSchoolAutoWatch();
    maybeAutoOpenSchool();
    /* 🎅 아직 안 읽었으면 화면 가득 산타 편지 봉투가 짠! (다른 팝업이 있으면 그 뒤에) */
    maybeShowSantaLetter(900);
  }

  /* ---------- 가족 입장(잠금) 화면 ---------- */
  function showGate() {
    var gate = document.getElementById('gate');
    var shell = document.getElementById('appShell');
    if (shell) shell.hidden = true;
    if (gate) gate.hidden = false;
    document.body.classList.add('gated');
    if (!Storage.status.secure) {
      var w = document.getElementById('gateWarn');
      if (w) {
        w.hidden = false;
        w.textContent = '⚠️ 지금 주소에서는 암호화 기능이 제한돼요. 기기끼리 열쇠를 맞추려면 https 주소(byul1x4-cyber.github.io)로 열어 주세요.';
      }
    }
    setTimeout(function () {
      var i = document.getElementById('gateInput');
      if (i && window.innerWidth > 720) i.focus();
    }, 120);
  }

  async function onGateSubmit(e) {
    if (e && e.preventDefault) e.preventDefault();
    var input = document.getElementById('gateInput');
    var errEl = document.getElementById('gateErr');
    var btn = document.getElementById('gateSubmit');
    var warnEl = document.getElementById('gateWarn');
    var code = ((input && input.value) || '').trim();

    if (warnEl && !warnEl.textContent) warnEl.hidden = true;
    if (errEl) errEl.hidden = true;

    if (code.replace(/\s+/g, '').length < Storage.MIN_CODE_LEN) {
      if (errEl) {
        errEl.textContent = '가족 입장 코드는 ' + Storage.MIN_CODE_LEN + '자 이상으로 정해 주세요.';
        errEl.hidden = false;
      }
      if (input) input.focus();
      return;
    }

    if (btn) { btn.disabled = true; btn.textContent = '들어가는 중...'; }
    try {
      await Storage.enter(code);
      var gate = document.getElementById('gate');
      var shell = document.getElementById('appShell');
      if (gate) gate.hidden = true;
      document.body.classList.remove('gated');
      if (shell) shell.hidden = false;
      if (input) input.value = '';
      await startApp();
    } catch (err) {
      if (errEl) {
        errEl.textContent = '들어가지 못했어요: ' + shortErr(err);
        errEl.hidden = false;
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = '들어가기'; }
    }
  }

  /* ---------------- 자동 버전 업데이트(캐시 우회) ----------------
     index.html 의 에셋 쿼리(?v=)와 아래 APP_ASSET_VERSION 은 항상 함께 올립니다.
     앱을 켜거나 다시 앞으로 가져오면 서버의 index.html 을 캐시 없이 한 번 받아 보고,
     최신 버전 번호가 지금 도는 버전보다 높으면 스스로 새로고침해 새 코드를 불러옵니다. */
  var APP_ASSET_VERSION = 114;            /* index.html 의 ?v=114 와 같아야 합니다 */
  var UPDATE_CHECK_GAP = 60 * 1000;       /* 확인은 60초에 한 번만 */
  var UPDATE_GUARD_KEY = 'damoa:auto-reload';  /* 무한 새로고침 방지(세션당 1회) */

  var lastUpdateCheck = 0;
  var updateChecking = false;

  function checkAppUpdate(force) {
    var now = Date.now();
    if (updateChecking) return;
    if (!force && now - lastUpdateCheck < UPDATE_CHECK_GAP) return;
    if (navigator.onLine === false) return;      /* 오프라인이면 조용히 넘어갑니다 */
    if (!window.fetch) return;                   /* fetch 없는 옛 브라우저는 그냥 넘어갑니다 */
    updateChecking = true;
    lastUpdateCheck = now;

    var req;
    try {
      req = fetch('./index.html?t=' + now, { cache: 'no-store' });
    } catch (e) {
      updateChecking = false;
      return;
    }
    req.then(function (res) { return res.ok ? res.text() : ''; })
      .then(function (html) {
        var m = html && html.match(/app\.js\?v=(\d+)/);
        var latest = m ? parseInt(m[1], 10) : 0;
        if (!latest || latest <= APP_ASSET_VERSION) return;
        var guard = null;
        try { guard = sessionStorage.getItem(UPDATE_GUARD_KEY); } catch (e) {}
        if (guard === String(latest)) return;    /* 이미 이 버전으로 새로고침함 */
        try { sessionStorage.setItem(UPDATE_GUARD_KEY, String(latest)); } catch (e) {}
        /* 🔗 ?role=child · ?role=parent 같은 주소의 파라미터는 새로고침 뒤에도 그대로 남깁니다 */
        try {
          var next = new URL(window.location.href);
          next.searchParams.set('v', String(latest));
          if (ROLE) next.searchParams.set('role', ROLE);
          window.location.replace(next.pathname + next.search + next.hash);
        } catch (e) {
          window.location.replace(window.location.pathname + '?v=' + latest +
            (ROLE ? '&role=' + encodeURIComponent(ROLE) : '') + window.location.hash);
        }
      })
      .catch(function () { /* 네트워크·캐시 오류는 조용히 무시 */ })
      .then(function () { updateChecking = false; });
  }

  function initAutoUpdate() {
    checkAppUpdate(true);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') checkAppUpdate(false);
    });
    window.addEventListener('online', function () { checkAppUpdate(false); });
  }

  async function init() {
    if (ROLE) document.body.classList.add('role-' + ROLE);
    bindChrome();
    startClock();
    initStopTimer();
    initAutoUpdate();
    if (Storage.hasGate()) await startApp();
    else showGate();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
