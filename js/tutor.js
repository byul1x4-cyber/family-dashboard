/* =========================================================
   민국이 칠판 수학 튜터 (tutor.js) · 아하보드 스타일
   - Gemini 무료 API(gemini-2.5-flash → gemini-2.0-flash 폴백)가
     돌려주는 boardCommands 를 칠판에 하나씩 그립니다.
   - API 키는 이 브라우저(localStorage)에만 저장합니다.
     코드·깃허브에는 절대 넣지 않습니다.
   ========================================================= */
(() => {
  'use strict';

  /* ---------------- 상수 ---------------- */
  const W = 1000, H = 600, DPR = 2;
  const LS = {
    key: 'tutor.gemini.key',
    theme: 'tutor.theme',
    tts: 'tutor.tts',
    color: 'tutor.penColor',
    width: 'tutor.penWidth',
    // 직전에 답을 잘 준 모델 — 다음 번엔 이 모델부터 불러 503 헛발질을 줄입니다.
    lastGood: 'tutor.lastGoodModel',
    ttsModel: 'tutor.ttsModel',
  };
  /* 모델 이름은 구글이 자주 바꿉니다(gemini-2.0-flash → 2.5 …).
     [중요] 여기에는 '사진(이미지)을 받아 주는 것이 확인된' 모델만 둡니다.
     사진을 못 받는 모델에 칠판 사진(inlineData)을 실으면
     400 "Image input modality is not enabled for this model" 이 납니다.
     (존재하지 않는 이름 — 예: gemini-3.8-flash — 도 404 만 늘려서 뺐습니다.)
     그래도 모델을 못 찾으면(404) 이 키에 열려 있는 모델을 API에 직접 물어봅니다. */
  const BASE_MODELS = [
    'gemini-2.5-flash',        // 사진·긴 글 모두 안정적
    'gemini-flash-latest',     // 항상 최신 flash 를 가리키는 별칭
    'gemini-2.5-flash-lite',   // 503(서버 혼잡) 대비 — 덜 붐비는 lite 계열
    'gemini-2.0-flash',
  ];
  /* 사진(inlineData)을 실어 보낼 때 먼저 찔러 볼 순서 — '사진을 보는' 모델부터. */
  const IMAGE_FIRST = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.0-flash'];
  /* 튜터에게 보내면 안 되는 모델 이름 조각 — 글자 전용·그림 생성·음성·임베딩·
     로보틱스 계열입니다. ListModels 목록에 섞여 들어와도 여기서 걸러 냅니다.
     (앞뒤 구분자까지 함께 봐서 'context' 같은 낱말 속 'text' 는 건드리지 않습니다.) */
  const NOT_FOR_TUTOR = /(^|[-_\/])(gemma|learnlm|text|embedding|tts|audio|live|imagen|image|veo|robotics|computer-use|deep-research)([-_\/]|$)/i;
  const API = 'https://generativelanguage.googleapis.com/v1beta';
  // 잠깐 쉬었다 다시 해 볼 수 있는 오류(서버 혼잡·요청 몰림)
  const RETRYABLE = new Set(['server', 'rate']);

  /* 모든 fetch 는 12초 안에 응답이 없으면 스스로 끊습니다.
     모델이 응답 없이 늘어지면 '…' 말풍선에서 영영 멈춰 보이기 때문입니다. */
  const FETCH_TIMEOUT_MS = 12000;
  async function fetchT(url, opts = {}, ms = FETCH_TIMEOUT_MS) {
    const ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
    try {
      return await fetch(url, ctrl ? { ...opts, signal: ctrl.signal } : opts);
    } catch (err) {
      if (err && (err.name === 'AbortError' || err.code === 20)) throw new ApiError(0, 'timeout', 'timeout');
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  /* ---------------- DOM ---------------- */
  const el = {
    body: document.body,
    ai: $('#aiLayer'),
    pen: $('#penLayer'),
    board: $('#board'),
    hint: $('#boardHint'),
    chat: $('#chat'),
    input: $('#input'),
    composer: $('#composer'),
    send: $('#btnSend'),
    mic: $('#btnMic'),
    photoInput: $('#photoInput'),
    btnPhoto: $('#btnPhoto'),
    quick: $('#quick'),
    banner: $('#demoBanner'),
    status: $('#statusLine'),
    themeIcon: $('#themeIcon'),
    themeLabel: $('#themeLabel'),
    btnTheme: $('#btnTheme'),
    btnTTS: $('#btnTTS'),
    ttsLabel: $('#ttsLabel'),
    btnKey: $('#btnKey'),
    btnWidth: $('#btnWidth'),
    btnEraser: $('#btnEraser'),
    btnUndo: $('#btnUndo'),
    btnClear: $('#btnClear'),
    modal: $('#settings'),
    keyInput: $('#keyInput'),
    keyMsg: $('#keyMsg'),
    btnEye: $('#btnEye'),
    btnSaveKey: $('#btnSaveKey'),
    btnTestKey: $('#btnTestKey'),
    btnDelKey: $('#btnDelKey'),
    btnClose: $('#btnCloseSettings'),
  };

  /* ---------------- 테마 ---------------- */
  const THEME = {
    chalk: {
      label: '칠판', icon: '🟩', bg: '#1c3a31', glow: true,
      colors: { white: '#f4f8f2', yellow: '#ffe07a', pink: '#ff9fc4', green: '#8ef0b0', blue: '#8fd8ff', orange: '#ffb066' },
      def: 'white',
    },
    white: {
      label: '화이트보드', icon: '⬜', bg: '#fbfbf4', glow: false,
      colors: { white: '#25313b', yellow: '#a97a00', pink: '#d6336c', green: '#2b8a3e', blue: '#1c6fd6', orange: '#e8590c' },
      def: 'white',
    },
  };
  let themeName = (localStorage.getItem(LS.theme) === 'white') ? 'white' : 'chalk';
  const theme = () => THEME[themeName];
  const resolveColor = (name) => {
    const t = theme();
    const k = String(name || '').toLowerCase();
    return t.colors[k] || t.colors[t.def];
  };
  const FONT = (size, weight = 400) =>
    `${weight} ${size}px "Gaegu","Jua",system-ui,"Apple SD Gothic Neo","Malgun Gothic",sans-serif`;

  /* ---------------- 캔버스 ---------------- */
  const aiCtx = el.ai.getContext('2d');
  const penCtx = el.pen.getContext('2d');
  function sizeCanvas(c, ctx) {
    c.width = W * DPR; c.height = H * DPR;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }

  /* =========================================================
     1) 판서 엔진 — boardCommands 를 애니메이션으로 그립니다
     ========================================================= */
  let aiCmds = [];        // 다 그려진 명령
  let cmdQueue = [];      // 그릴 대기
  let animating = false;
  let currentAnim = null; // 현재 애니메이션 취소 함수

  function enqueue(cmds) {
    const list = (cmds || [])
      .map(normalizeCmd)
      .filter(c => c && c.type);
    if (!list.length) return;
    cmdQueue.push(...list);
    if (!animating) pump();
  }

  /* 모델이 보내는 이름은 조금씩 다를 수 있어(type / op / action, blocks / rect …)
     하나로 맞춰 줍니다. 특히 blocks 는 items(block) 로 바꾸고, 뒤 N개를 묶는
     markLast / crossLast 는 숫자로 확실히 바꿔 둡니다. */
  function normalizeCmd(c) {
    if (!c || typeof c !== 'object') return null;
    const out = { ...c };
    let type = String(out.type || out.op || out.action || '').toLowerCase().trim();
    if (!type) return null;
    if (type === 'blocks' || type === 'block' || type === 'cubes' || type === 'cube') {
      type = 'items';
      if (!out.item) out.item = 'block';
    } else if (type === 'apples' || type === 'count' || type === 'objects') {
      type = 'items';
    } else if (type === 'rect' || type === 'rectangle' || type === 'square') {
      type = 'box';
    } else if (type === 'write' || type === 'say' || type === 'title' || type === 'label') {
      type = 'text';
    } else if (type === 'strike' || type === 'strikethrough') {
      type = 'line';
    }
    out.type = type;
    // 표시 개수(후미 N개) — 이름이 조금 달라도 받아 줍니다.
    const mark = out.markLast ?? out.marklast ?? out.mark_last ?? out.markCount ?? out.mark;
    if (mark !== undefined) out.markLast = Math.max(0, Math.round(num(mark, 0)));
    const cross = out.crossLast ?? out.crosslast ?? out.cross_last ?? out.crossCount ?? out.cross;
    if (cross !== undefined) out.crossLast = Math.max(0, Math.round(num(cross, 0)));
    return out;
  }

  function cancelAnim() {
    cmdQueue.length = 0;
    if (currentAnim) currentAnim();
  }

  async function pump() {
    if (animating) return;
    animating = true;
    updateHint();
    while (cmdQueue.length) {
      const cmd = cmdQueue.shift();
      if (cmd.type === 'clear') {
        aiCmds = [];
        renderAI();
        await sleep(170);
        continue;
      }
      await animateCmd(cmd);
    }
    animating = false;
    currentAnim = null;
    updateHint();
  }

  function cmdDuration(cmd) {
    const t = cmd.type;
    if (t === 'text' || t === 'step') return clamp(String(cmd.text || '').length * 26, 300, 1400);
    if (t === 'items') return clamp(num(cmd.count, 3) * 105, 320, 1500);
    if (t === 'clock') return 720;
    if (t === 'clear') return 0;
    return 430;
  }

  function animateCmd(cmd) {
    return new Promise(resolve => {
      const dur = cmdDuration(cmd);
      const t0 = performance.now();
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        currentAnim = null;
        aiCmds.push(cmd);
        renderAI();
        resolve();
      };
      currentAnim = finish;
      const frame = (now) => {
        if (done) return;
        const p = dur <= 0 ? 1 : Math.min(1, (now - t0) / dur);
        renderAI(cmd, p);
        if (p < 1) requestAnimationFrame(frame);
        else finish();
      };
      requestAnimationFrame(frame);
    });
  }

  function renderAI(extra, p = 1) {
    aiCtx.clearRect(0, 0, W, H);
    for (const c of aiCmds) drawCmd(aiCtx, c, 1);
    if (extra) drawCmd(aiCtx, extra, p);
  }

  function drawCmd(ctx, cmd, p) {
    if (!cmd || !cmd.type) return;
    const color = resolveColor(cmd.color);
    const x = num(cmd.x, 80), y = num(cmd.y, 100);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    if (theme().glow) { ctx.shadowColor = color; ctx.shadowBlur = 7; }

    switch (cmd.type) {
      case 'text': drawTextCmd(ctx, cmd, p, x, y); break;
      case 'step': drawStepCmd(ctx, cmd, p, x, y, color); break;
      case 'line':
      case 'underline': {
        const x2 = num(cmd.x2, x + 200), y2 = num(cmd.y2, y);
        ctx.lineWidth = num(cmd.width, cmd.type === 'underline' ? 5 : 4);
        partialLine(ctx, x, y, x2, y2, p);
        break;
      }
      case 'vline': {
        ctx.lineWidth = num(cmd.width, 5);
        partialLine(ctx, x, y, x, num(cmd.y2, y + 200), p);
        break;
      }
      case 'arrow': {
        const x2 = num(cmd.x2, x + 200), y2 = num(cmd.y2, y);
        ctx.lineWidth = num(cmd.width, 5);
        partialLine(ctx, x, y, x2, y2, p);
        if (p > 0.92) arrowHead(ctx, x, y, x2, y2, clamp(num(cmd.size, 18), 10, 40));
        break;
      }
      case 'circle': {
        const r = clamp(num(cmd.r, 70), 10, 400);
        ctx.lineWidth = num(cmd.width, 5);
        ctx.beginPath();
        ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
        ctx.stroke();
        break;
      }
      case 'box': {
        const w = num(cmd.w, 300), h = num(cmd.h, 100);
        ctx.lineWidth = num(cmd.width, 5);
        drawPolyPartial(ctx, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], (2 * (w + h)) * p);
        break;
      }
      case 'items': drawItemsCmd(ctx, cmd, p, x, y); break;
      case 'clock': drawClockCmd(ctx, cmd, p, x, y); break;
      default: break;
    }
    ctx.restore();
  }

  function partialLine(ctx, x1, y1, x2, y2, p) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 + (x2 - x1) * p, y1 + (y2 - y1) * p);
    ctx.stroke();
  }

  function drawPolyPartial(ctx, pts, len) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    let left = len;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d <= 0) continue;
      if (left >= d) { ctx.lineTo(b[0], b[1]); left -= d; }
      else { const t = left / d; ctx.lineTo(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); left = 0; break; }
    }
    ctx.stroke();
  }

  function arrowHead(ctx, x1, y1, x2, y2, size) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - size * Math.cos(a - 0.42), y2 - size * Math.sin(a - 0.42));
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - size * Math.cos(a + 0.42), y2 - size * Math.sin(a + 0.42));
    ctx.stroke();
  }

  function wrapText(ctx, text, maxW) {
    const out = [];
    for (const raw of String(text).split('\n')) {
      let line = '';
      for (const ch of raw) {
        const test = line + ch;
        if (ctx.measureText(test).width > maxW && line) { out.push(line); line = ch; }
        else line = test;
      }
      out.push(line);
    }
    return out;
  }

  function drawTextCmd(ctx, cmd, p, x, y) {
    const txt = String(cmd.text ?? cmd.label ?? '');
    if (!txt) return;
    const size = clamp(num(cmd.size, 44), 14, 160);
    ctx.font = FONT(size, 400);
    ctx.textBaseline = 'top';
    ctx.textAlign = cmd.align === 'center' ? 'center' : 'left';
    const maxW = clamp(num(cmd.w, W - x - 40), 120, W - 20);
    const lines = wrapText(ctx, txt, maxW);
    const lh = size * 1.24;
    let reveal = Math.ceil(txt.replace(/\n/g, '').length * p);
    let yy = y;
    for (const line of lines) {
      if (reveal <= 0) break;
      ctx.fillText(line.slice(0, reveal), x, yy);
      reveal -= line.length;
      yy += lh;
    }
  }

  function drawStepCmd(ctx, cmd, p, x, y, color) {
    const r = clamp(num(cmd.r, 26), 14, 60);
    const n = Math.round(num(cmd.n, 1));
    const size = clamp(num(cmd.size, 34), 16, 80);
    const p1 = clamp(p / 0.35, 0, 1);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p1);
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (p > 0.34) {
      ctx.font = FONT(r * 1.15, 700);
      ctx.fillText(String(n), x, y + 1);
    }
    const p2 = clamp((p - 0.45) / 0.55, 0, 1);
    const txt = String(cmd.text ?? '');
    if (p2 > 0 && txt) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = FONT(size, 400);
      const maxW = Math.max(120, W - (x + r + 18) - 30);
      const lines = wrapText(ctx, txt, maxW);
      let reveal = Math.ceil(txt.replace(/\n/g, '').length * p2);
      let yy = y - (lines.length - 1) * size * 0.62;
      for (const line of lines) {
        if (reveal <= 0) break;
        ctx.fillText(line.slice(0, reveal), x + r + 16, yy);
        reveal -= line.length;
        yy += size * 1.24;
      }
    }
  }

  function rr(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function drawItemsCmd(ctx, cmd, p, x, y) {
    const kind = String(cmd.item || 'apple').toLowerCase();
    const count = clamp(Math.round(num(cmd.count, 3)), 0, 40);
    const s = clamp(num(cmd.size, 46), 18, 96);
    const perRow = clamp(Math.round(num(cmd.perRow, Math.min(count || 1, 5))), 1, 10);
    const gapX = s * 1.32, gapY = s * 1.48;
    const shown = Math.round(count * p);
    // 뒤에서 몇 개를 묶거나(markLast) 지울지(crossLast) — 블록을 그릴 때 쓴 바로 그
    // 좌표로 계산해서 눈대중 없이 1px 도 틀리지 않게 표시합니다.
    const markN = clamp(Math.round(num(cmd.markLast, 0)), 0, count);
    const crossN = clamp(Math.round(num(cmd.crossLast, 0)), 0, count);
    ctx.shadowBlur = 0;
    for (let i = 0; i < shown; i++) {
      const col = i % perRow, row = Math.floor(i / perRow);
      const cx = x + col * gapX + s / 2;
      const cy = y + row * gapY + s / 2;
      const pop = clamp(p * count - i, 0, 1);
      const sc = 0.62 + 0.38 * pop;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      drawItem(ctx, kind, s);
      ctx.restore();
    }

    if (!markN && !crossN) return;

    // 블록 하나가 차지하는 정확한 네모(그릴 때 쓴 공식 그대로)
    const side = (kind === 'block' || kind === 'cube') ? s * 0.82 : s * 0.86;
    const boxOf = (i) => {
      const col = i % perRow, row = Math.floor(i / perRow);
      const cx = x + col * gapX + s / 2;
      const cy = y + row * gapY + s / 2;
      return { l: cx - side / 2, t: cy - side / 2, r: cx + side / 2, b: cy + side / 2 };
    };
    const orange = (theme().colors && theme().colors.orange) || '#ffb066';
    const lw = Math.max(3.5, s * 0.085);
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = orange;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';

    // markLast: 뒤 N개를 하나로 묶은 주황 네모 (첫 블록이 나타난 뒤부터 점점 진하게)
    if (markN > 0) {
      const first = count - markN;
      const bs = [];
      for (let i = first; i < count; i++) bs.push(boxOf(i));
      const l = Math.min(...bs.map(b => b.l)), t = Math.min(...bs.map(b => b.t));
      const r = Math.max(...bs.map(b => b.r)), b = Math.max(...bs.map(b => b.b));
      const alpha = clamp((shown - first) / Math.min(markN, 2), 0, 1);
      if (alpha > 0) {
        ctx.globalAlpha = alpha;
        const pad = lw * 0.9;
        rr(ctx, l - pad, t - pad, (r - l) + pad * 2, (b - t) + pad * 2, Math.max(6, s * 0.18));
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // crossLast: 뒤 N개에 하나씩 X 빗금
    if (crossN > 0) {
      const first = count - crossN;
      const inset = side * 0.06;
      ctx.lineWidth = Math.max(4.5, s * 0.11);
      for (let i = first; i < count; i++) {
        const pop = clamp(p * count - i, 0, 1);
        if (pop <= 0.35) continue;
        const b = boxOf(i);
        ctx.globalAlpha = clamp((pop - 0.35) / 0.65, 0, 1);
        ctx.beginPath();
        ctx.moveTo(b.l + inset, b.t + inset);
        ctx.lineTo(b.r - inset, b.b - inset);
        ctx.moveTo(b.r - inset, b.t + inset);
        ctx.lineTo(b.l + inset, b.b - inset);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function drawItem(ctx, kind, s) {
    const h = s / 2;
    if (kind === 'block' || kind === 'cube') {
      rr(ctx, -h * 0.82, -h * 0.82, s * 0.82, s * 0.82, s * 0.14);
      ctx.fillStyle = '#ffd166';
      ctx.fill();
      ctx.lineWidth = Math.max(2, s * 0.07);
      ctx.strokeStyle = '#c9971f';
      ctx.stroke();
      return;
    }
    if (kind === 'star') {
      ctx.fillStyle = '#ffd43b';
      ctx.strokeStyle = '#e0a800';
      ctx.lineWidth = Math.max(1.5, s * 0.04);
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const rr2 = i % 2 === 0 ? h * 0.92 : h * 0.42;
        const a = -Math.PI / 2 + i * Math.PI / 5;
        const px = Math.cos(a) * rr2, py = Math.sin(a) * rr2;
        i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill(); ctx.stroke();
      return;
    }
    if (kind === 'ball') {
      ctx.fillStyle = '#4dabf7';
      ctx.beginPath(); ctx.arc(0, 0, h * 0.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.beginPath(); ctx.ellipse(-h * 0.28, -h * 0.3, h * 0.2, h * 0.13, -0.6, 0, Math.PI * 2); ctx.fill();
      return;
    }
    if (kind === 'stick' || kind === 'tally') {
      ctx.strokeStyle = theme().glow ? '#ffe07a' : '#a97a00';
      ctx.lineWidth = Math.max(3, s * 0.1);
      ctx.beginPath(); ctx.moveTo(0, -h * 0.8); ctx.lineTo(0, h * 0.8); ctx.stroke();
      return;
    }
    // apple (기본)
    ctx.fillStyle = '#e94b3f';
    ctx.beginPath(); ctx.arc(-h * 0.24, h * 0.06, h * 0.6, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(h * 0.24, h * 0.06, h * 0.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7b4b2a';
    ctx.lineWidth = Math.max(2, s * 0.06);
    ctx.beginPath(); ctx.moveTo(0, -h * 0.42); ctx.lineTo(s * 0.06, -h * 0.9); ctx.stroke();
    ctx.fillStyle = '#3fa34d';
    ctx.beginPath(); ctx.ellipse(s * 0.18, -h * 0.86, s * 0.17, s * 0.08, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.beginPath(); ctx.ellipse(-h * 0.34, -h * 0.16, s * 0.1, s * 0.055, -0.6, 0, Math.PI * 2); ctx.fill();
  }

  function drawClockCmd(ctx, cmd, p, x, y) {
    const r = clamp(num(cmd.r, 150), 50, 260);
    // 모델이 hour/minute 대신 h/m/hours/minutes 로 보내는 경우가 있어 모두 받아 줍니다.
    // (hour 는 몇 시, minute 은 눈금 숫자가 아니라 '분' — 12시 정각은 minute: 0)
    const hhRaw = num(cmd.hour ?? cmd.h ?? cmd.hours, 3);
    const mmRaw = num(cmd.minute ?? cmd.m ?? cmd.minutes, 0);
    const hh = ((Math.round(hhRaw) % 12) + 12) % 12;
    const mm = clamp(Math.round(mmRaw), 0, 59);
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9);
      ctx.lineTo(x + Math.cos(a) * r * 0.98, y + Math.sin(a) * r * 0.98);
      ctx.stroke();
    }
    ctx.font = FONT(r * 0.18, 700);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      ctx.fillText(String(i), x + Math.cos(a) * r * 0.76, y + Math.sin(a) * r * 0.76);
    }
    const hourA = (((hh % 12) + mm / 60) / 12) * Math.PI * 2 - Math.PI / 2;
    const minA = (mm / 60) * Math.PI * 2 - Math.PI / 2;
    const hp = clamp(p / 0.6, 0, 1), mp = clamp((p - 0.25) / 0.75, 0, 1);
    ctx.lineWidth = Math.max(7, r * 0.075);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(hourA) * r * 0.48 * hp, y + Math.sin(hourA) * r * 0.48 * hp);
    ctx.stroke();
    ctx.lineWidth = Math.max(5, r * 0.05);
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(minA) * r * 0.76 * mp, y + Math.sin(minA) * r * 0.76 * mp);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, Math.max(4, r * 0.05), 0, Math.PI * 2); ctx.fill();
  }

  /* =========================================================
     2) 민국이 손글씨 레이어
     ========================================================= */
  let strokes = [];
  let cur = null;
  let erasing = false;
  const PEN_WIDTHS = [5, 8, 13];
  let penColor = localStorage.getItem(LS.color) || 'yellow';
  let widthIdx = clamp(Number(localStorage.getItem(LS.width)) || 0, 0, 2);

  function penPos(e) {
    const r = el.pen.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
  }

  function strokeStyleFor(st) {
    penCtx.globalCompositeOperation = st.erase ? 'destination-out' : 'source-over';
    penCtx.strokeStyle = st.erase ? 'rgba(0,0,0,1)' : resolveColor(st.c);
    penCtx.fillStyle = penCtx.strokeStyle;
    penCtx.lineWidth = st.w;
    penCtx.lineCap = 'round';
    penCtx.lineJoin = 'round';
  }

  function drawStrokeAll(st) {
    if (!st.pts.length) return;
    strokeStyleFor(st);
    if (st.pts.length === 1) {
      const [x, y] = st.pts[0];
      penCtx.beginPath();
      penCtx.arc(x, y, st.w / 2, 0, Math.PI * 2);
      penCtx.fill();
      return;
    }
    penCtx.beginPath();
    penCtx.moveTo(st.pts[0][0], st.pts[0][1]);
    for (let i = 1; i < st.pts.length; i++) {
      if (i < st.pts.length - 1) {
        const mx = (st.pts[i][0] + st.pts[i + 1][0]) / 2;
        const my = (st.pts[i][1] + st.pts[i + 1][1]) / 2;
        penCtx.quadraticCurveTo(st.pts[i][0], st.pts[i][1], mx, my);
      } else {
        penCtx.lineTo(st.pts[i][0], st.pts[i][1]);
      }
    }
    penCtx.stroke();
  }

  function drawStrokeTail(st) {
    const n = st.pts.length;
    if (n < 2) return;
    strokeStyleFor(st);
    const a = st.pts[n - 2], b = st.pts[n - 1];
    penCtx.beginPath();
    penCtx.moveTo(a[0], a[1]);
    penCtx.lineTo(b[0], b[1]);
    penCtx.stroke();
  }

  function renderPen() {
    penCtx.setTransform(1, 0, 0, 1, 0, 0);
    penCtx.clearRect(0, 0, el.pen.width, el.pen.height);
    penCtx.setTransform(DPR, 0, 0, DPR, 0, 0);
    penCtx.globalCompositeOperation = 'source-over';
    for (const st of strokes) drawStrokeAll(st);
    penCtx.globalCompositeOperation = 'source-over';
  }

  function bindPen() {
    el.pen.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try { el.pen.setPointerCapture(e.pointerId); } catch (_) { /* noop */ }
      const [x, y] = penPos(e);
      cur = { c: erasing ? 'erase' : penColor, w: erasing ? 26 : PEN_WIDTHS[widthIdx], erase: erasing, pts: [[x, y]] };
      drawStrokeAll(cur);
      updateHint();
      e.preventDefault();
    });
    el.pen.addEventListener('pointermove', (e) => {
      if (!cur) return;
      const [x, y] = penPos(e);
      const last = cur.pts[cur.pts.length - 1];
      if (Math.hypot(x - last[0], y - last[1]) < 1.1) return;
      cur.pts.push([x, y]);
      drawStrokeTail(cur);
      e.preventDefault();
    });
    const end = () => {
      if (!cur) return;
      strokes.push(cur);
      if (strokes.length > 400) strokes.splice(0, strokes.length - 400);
      cur = null;
      updateHint();
    };
    el.pen.addEventListener('pointerup', end);
    el.pen.addEventListener('pointercancel', end);
    el.pen.addEventListener('pointerleave', (e) => { if (!el.pen.hasPointerCapture || !e.buttons) end(); });
  }

  /* iOS 사파리: 칠판을 꾹 누르거나 끌 때 뜨는 '복사하기·찾아보기·번역' 메뉴와
     파란 선택 막대를 막습니다(css 의 user-select·touch-callout 과 이중으로). */
  function bindTouchGuards() {
    const stop = (e) => { if (e.cancelable) e.preventDefault(); };
    ['selectstart', 'dragstart', 'contextmenu'].forEach(t => {
      el.board.addEventListener(t, stop, { passive: false });
      el.pen.addEventListener(t, stop, { passive: false });
      el.ai.addEventListener(t, stop, { passive: false });
    });
    // 손글씨 레이어(펜)는 기존 포인터 로직에 맡기고, 나머지 칠판 영역만 막습니다.
    const guard = (e) => { if (e.target === el.pen) return; stop(e); };
    el.board.addEventListener('touchstart', guard, { passive: false });
    el.board.addEventListener('touchmove', guard, { passive: false });
  }

  /* iOS 사파리: 화면이 저절로 확대되는 것을 막습니다.
     ① 두 손가락으로 벌리는 핀치 확대(제스처 이벤트)
     ② 두 손가락이 닿은 채로 움직이는 동작
     ③ 같은 자리를 두 번 톡톡 치는 더블탭 확대
     손글씨는 한 손가락만 쓰므로 그리기에는 영향이 없습니다. */
  function bindZoomGuards() {
    const stop = (e) => { if (e.cancelable) e.preventDefault(); };

    ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => {
      document.addEventListener(t, stop, { passive: false });
    });

    document.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches.length > 1) stop(e);
    }, { passive: false });

    let last = { t: 0, x: 0, y: 0 };
    document.addEventListener('touchend', (e) => {
      if (e.touches && e.touches.length) return;          // 아직 손가락이 닿아 있음
      const p = e.changedTouches && e.changedTouches[0];
      if (!p) return;
      const now = Date.now();
      const near = Math.abs(p.clientX - last.x) < 30 && Math.abs(p.clientY - last.y) < 30;
      if (now - last.t < 320 && near) {
        stop(e);                                           // 두 번째 톡 → 확대 대신 취소
        last.t = 0;
      } else {
        last = { t: now, x: p.clientX, y: p.clientY };
      }
    }, { passive: false });

    document.addEventListener('dblclick', stop, { passive: false });
  }

  function boardHasContent() {
    return aiCmds.length > 0 || strokes.length > 0;
  }

  function snapshot() {
    try {
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const g = c.getContext('2d');
      if (!g) return '';
      g.fillStyle = theme().bg;
      g.fillRect(0, 0, W, H);
      g.drawImage(el.ai, 0, 0, W, H);
      g.drawImage(el.pen, 0, 0, W, H);
      const data = String(c.toDataURL('image/jpeg', 0.82) || '').split(',')[1] || '';
      // 너무 짧으면 사실상 빈 이미지 — 요청에 실으면 400(invalid image)이 납니다.
      return data.length >= 100 ? data : '';
    } catch (_) { return ''; }
  }

  /* 칠판 사진을 Gemini 요청에 실을 수 있는 형태로만 돌려줍니다.
     칠판이 비었거나 snapshot 이 비었거나 깨졌으면 null → inlineData 를 붙이지 않고
     글만으로 물어봅니다(빈/깨진 inlineData 는 400 INVALID_ARGUMENT 의 원인). */
  function boardImagePart() {
    if (!boardHasContent()) return null;
    const data = snapshot();
    if (!data || data.length < 100) return null;
    return { inlineData: { mimeType: 'image/jpeg', data } };
  }

  function updateHint() {
    const empty = !boardHasContent() && !cmdQueue.length;
    el.hint.classList.toggle('hide', !empty);
  }

  /* =========================================================
     3) 말풍선 · 음성
     ========================================================= */
  function scrollChat() {
    requestAnimationFrame(() => { el.chat.scrollTop = el.chat.scrollHeight + 400; });
  }

  function addBubble(role, text, opts = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'msg ' + role;
    if (role === 'teacher') {
      const av = document.createElement('div');
      av.className = 'avatar';
      av.textContent = '👩‍🏫';
      wrap.appendChild(av);
    }
    const b = document.createElement('div');
    b.className = 'bubble';
    if (opts.img) {
      const im = document.createElement('img');
      im.className = 'thumb';
      im.alt = '보낸 사진';
      im.src = opts.img;
      b.appendChild(im);
    }
    if (text) {
      const p = document.createElement('p');
      p.textContent = text;
      b.appendChild(p);
    }
    if (role === 'teacher' && opts.replay !== false && text) {
      const r = document.createElement('button');
      r.type = 'button';
      r.className = 'replay';
      r.title = '다시 읽어 주기';
      r.setAttribute('aria-label', '다시 읽어 주기');
      r.textContent = '🔊';
      r.addEventListener('click', () => { replaySpeech(text); });
      b.appendChild(r);
    }
    wrap.appendChild(b);
    el.chat.appendChild(wrap);
    scrollChat();
    return wrap;
  }

  function addNotice(text) {
    const wrap = document.createElement('div');
    wrap.className = 'msg notice';
    const b = document.createElement('div');
    b.className = 'bubble';
    const p = document.createElement('p');
    p.textContent = text;
    b.appendChild(p);
    wrap.appendChild(b);
    el.chat.appendChild(wrap);
    scrollChat();
    return wrap;
  }

  let typingEl = null;
  function showTyping() {
    hideTyping();
    typingEl = document.createElement('div');
    typingEl.className = 'msg teacher typing';
    typingEl.innerHTML = '<div class="avatar">👩‍🏫</div><div class="bubble"><span class="dot"></span><span class="dot"></span><span class="dot"></span></div>';
    el.chat.appendChild(typingEl);
    scrollChat();
  }
  function hideTyping() {
    if (typingEl && typingEl.parentNode) typingEl.parentNode.removeChild(typingEl);
    typingEl = null;
  }

  function teacherSay(text, cmds, opts = {}) {
    if (text) addBubble('teacher', text, { replay: opts.replay !== false });
    if (opts.speak !== false) speak(text);
    if (Array.isArray(cmds) && cmds.length) enqueue(cmds);
  }

  /* =========================================================
     목소리 (TTS)
     ---------------------------------------------------------
     ① 제미나이 사람 목소리 — Gemini TTS 로 '다정한 선생님' 목소리를 만들어
        <audio> 로 재생합니다. (무료 한도 안에서 동작)
     ② 어떤 이유로든 안 되면(키 없음·한도·네트워크·재생 차단) 아이폰 기본
        목소리(SpeechSynthesis)로 부드럽게 넘어갑니다. 아이는 늘 소리를 듣습니다.
     ========================================================= */
  let ttsOn = localStorage.getItem(LS.tts) !== 'off';

  /* 선생님 목소리 — 기본 목소리 30가지 중 Aoede(밝고 산뜻한 여성).
     style 은 '연기 지시'라 대사로 읽히지 않습니다. (3.8 TTS 방식) */
  const TTS_VOICE = 'Aoede';
  const TTS_STYLE = 'Warm, kind and cheerful Korean elementary school teacher speaking gently to a 7-year-old child. Natural and friendly, a little slow, happy and encouraging.';
  /* 새 모델이 나오면 이름만 고치면 됩니다. 실패하면 다음 것 → 마지막엔 아이폰 목소리. */
  const TTS_MODELS = [
    'gemini-3.8-flash-tts',          // 가장 자연스러움 (무료 한도 제공)
    'gemini-3.8-flash-lite-tts',     // 조금 더 빠름
    'gemini-3.1-flash-tts-preview',
    'gemini-2.5-flash-preview-tts',  // 예전 방식(머리 없는 PCM)
  ];
  const TTS_CACHE_MAX = 8;           // 최근 8마디는 다시 만들지 않고 바로 재생
  const TTS_TIMEOUT_MS = 20000;
  let ttsModel = (() => {            // 직전에 성공한 모델부터 불러 봅니다
    try {
      const s = (localStorage.getItem(LS.ttsModel) || '').trim();
      return /^gemini-/i.test(s) && /tts/i.test(s) ? s : '';
    } catch (_) { return ''; }
  })();
  let ttsSeq = 0;                    // 말이 겹칠 때 '가장 최근 말'만 들리게 하는 번호
  let ttsFails = 0, ttsFailUntil = 0; // 연달아 실패하면 잠깐 쉬었다 다시 시도
  let ttsCause = '';                 // 마지막 실패 원인 (진단용)
  let ttsHinted = false;             // 원인 안내는 한 번만
  /* 재생기 두 가지 — iOS 사파리에서 사람 목소리가 '늘' 들리게.
     · 1순위 AudioContext: 누른 순간에 한 번 resume 해 두면, 1~3초 뒤 fetch 가
       끝난 다음 재생해도 iOS 가 막지 않습니다. (이번 수리의 핵심)
     · 2순위 <audio>: AudioContext 가 없거나 디코드가 안 될 때만. */
  let audioEl = null, audioReady = false, silentUrl = '';
  let audioCtx = null, audioCtxReady = false, ctxSource = null;
  const ttsCache = new Map();        // text → { blob, buf, url } (buf·url 은 필요할 때 만듦)

  /* ---------- 1순위: AudioContext ---------- */
  function getAudioCtx() {
    if (audioCtx) return audioCtx;
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try { audioCtx = new C(); } catch (_) { audioCtx = null; }
    return audioCtx;
  }
  function ctxResume() {
    const c = getAudioCtx();
    if (!c) return Promise.resolve(false);
    try {
      if (c.state === 'running') return Promise.resolve(true);
      return Promise.resolve(c.resume()).then(() => c.state === 'running').catch(() => false);
    } catch (_) { return Promise.resolve(false); }
  }
  /* 클릭 핸들러의 '동기 구간'에서 부릅니다. iOS 는 이 순간에만 소리를 열어 주고,
     1프레임(무음) 버퍼를 한 번 재생해 컨텍스트를 깨워 두면 그 뒤로는 안 막힙니다. */
  function warmAudioCtx() {
    const c = getAudioCtx();
    if (!c) return;
    try { c.resume(); } catch (_) { /* noop */ }
    try {
      const b = c.createBuffer(1, 1, c.sampleRate || 24000);
      const s = c.createBufferSource();
      s.buffer = b;
      s.connect(c.destination);
      s.start(0);
      audioCtxReady = true;
    } catch (_) { /* noop */ }
  }
  function stopCtxSource() {
    if (!ctxSource) return;
    const s = ctxSource;
    ctxSource = null;
    try { s.stop(); } catch (_) { /* noop */ }
    try { s.disconnect(); } catch (_) { /* noop */ }
  }
  /* WAV·MP3 blob → AudioBuffer. 실패하면 null 을 돌려 <audio> 로 폴백합니다. */
  function decodeAudio(blob) {
    const c = getAudioCtx();
    if (!c || !blob || typeof blob.arrayBuffer !== 'function') return Promise.resolve(null);
    return blob.arrayBuffer().then(ab => new Promise((resolve) => {
      let done = false;
      const ok = (b) => { if (!done) { done = true; resolve(b || null); } };
      const no = () => { if (!done) { done = true; resolve(null); } };
      try {
        const p = c.decodeAudioData(ab, ok, no);
        if (p && typeof p.then === 'function') p.then(ok).catch(no);
      } catch (_) { no(); }
    })).catch(() => null);
  }
  async function playBuffer(buf, seq) {
    const c = getAudioCtx();
    if (!c || !buf) return false;
    stopCtxSource();
    if (!await ctxResume()) return false;
    if (seq !== ttsSeq) return true;      // 그새 다음 말이 시작됨
    try {
      const s = c.createBufferSource();
      s.buffer = buf;
      s.connect(c.destination);
      s.onended = () => { if (ctxSource === s) ctxSource = null; };
      s.start(0);
      ctxSource = s;
      return true;
    } catch (e) {
      console.warn('[tutor] AudioContext 재생 실패 — <audio> 로 넘어갑니다', e && e.name);
      return false;
    }
  }

  /* ---------- 2순위: <audio> ----------
     iOS 사파리는 '누른 순간' 밖에서 시작한 소리를 막습니다. 한 번 눌렀을 때
     같은 <audio> 로 아주 짧은 무음을 재생해 두면, 그 뒤에는 응답이 온 다음에
     재생해도 소리가 납니다. (speechSynthesis 쪽 unlockSpeech 와 같은 원리) */
  function getAudioEl() {
    if (!audioEl) {
      audioEl = new Audio();
      audioEl.preload = 'auto';
      audioEl.setAttribute('playsinline', '');
      audioEl.setAttribute('aria-hidden', 'true');
      audioEl.volume = 1;
      // iOS 사파리는 화면에 붙어 있는 <audio> 를 더 안정적으로 재생합니다.
      try { audioEl.style.display = 'none'; document.body.appendChild(audioEl); } catch (_) { /* noop */ }
    }
    return audioEl;
  }
  function unlockAudio() {
    warmAudioCtx();           // 1순위(AudioContext) 잠금을 '누른 순간'에 풀어 둡니다
    if (audioReady) return;
    try {
      if (!silentUrl) silentUrl = URL.createObjectURL(wavFromPcm(new Uint8Array(1600), 8000)); // 0.1초 무음
      const a = getAudioEl();
      a.src = silentUrl;
      const p = a.play();
      // 제스처 안에서 재생을 '시작'했으면 잠금은 풀린 것으로 봅니다.
      // (재생 시작 직후 src 를 바꾸면 promise 가 AbortError 로 끝나기도 해서 판정을 기다리지 않습니다.)
      audioReady = true;
      if (p && typeof p.then === 'function') {
        p.then(() => {
          try { a.pause(); a.currentTime = 0; } catch (_) { /* noop */ }
        }).catch((e) => {
          if (e && e.name === 'NotAllowedError') audioReady = false;  // 정말 막힌 경우만 되돌림
        });
      } else {
        try { a.pause(); a.currentTime = 0; } catch (_) { /* noop */ }
      }
    } catch (_) { /* noop */ }
  }

  function b64ToBytes(b64) {
    try {
      const bin = atob(String(b64).replace(/\s+/g, ''));
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    } catch (_) { return null; }
  }
  /* 머리 없는 PCM(audio/L16) 에 WAV 머리를 붙입니다. */
  function wavFromPcm(bytes, rate) {
    const n = bytes.length, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
    const put = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    put(0, 'RIFF'); v.setUint32(4, 36 + n, true); put(8, 'WAVE'); put(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    put(36, 'data'); v.setUint32(40, n, true);
    new Uint8Array(buf, 44).set(bytes);
    return new Blob([buf], { type: 'audio/wav' });
  }
  /* 응답 JSON 어디에 있든 '오디오 조각'을 찾아냅니다 — 3.8 은 steps[].content[],
     2.5 는 candidates[].content.parts[].inlineData. 모양이 또 바뀌어도 견디게. */
  function findAudioPart(json) {
    let found = null;
    const seen = new Set();
    const walk = (o) => {
      if (!o || typeof o !== 'object' || seen.has(o)) return;
      seen.add(o);
      if (Array.isArray(o)) { o.forEach(walk); return; }
      const mime = String(o.mimeType || o.mime_type ||
        (o.inlineData && o.inlineData.mimeType) || (o.inline_data && o.inline_data.mimeType) || '');
      const data = o.data || (o.inlineData && o.inlineData.data) || (o.inline_data && o.inline_data.data);
      if (typeof data === 'string' && data.length > 600 && (o.type === 'audio' || /^audio\//i.test(mime))) {
        found = { data, mime };  // 여러 개면 마지막(마지막 model_output) 조각
      }
      Object.values(o).forEach(walk);
    };
    walk(json);
    return found;
  }
  function blobFromAudio(part) {
    const bytes = b64ToBytes(part.data);
    if (!bytes || bytes.length < 600) return null;
    const mime = String(part.mime || '');
    const rate = Number((mime.match(/rate=(\d+)/i) || [])[1]) || 24000;
    const riff = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
    const id3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
    if (riff || /wav/i.test(mime)) return new Blob([bytes], { type: 'audio/wav' });
    if (id3 || /mpeg|mp3/i.test(mime)) return new Blob([bytes], { type: 'audio/mpeg' });
    return wavFromPcm(bytes, rate);   // 3.1·2.5 는 머리 없는 PCM → WAV 헤더를 씌움
  }

  /* 오류 본문이 object 일 때도, 배열([{error:…}]) 일 때도 사람이 읽을 메시지를 꺼냅니다. */
  function apiErrMsg(data, status) {
    try {
      const box = Array.isArray(data)
        ? ((data.find(x => x && x.error) || data[0] || {}).error)
        : (data && data.error);
      if (box && box.message) return box.message;
    } catch (_) { /* noop */ }
    return 'HTTP ' + status;
  }

  /* 3.8·3.1: Interactions API — 대사(text)는 그대로, 말투는 speech_metadata.style */
  async function ttsByInteractions(model, text) {
    const res = await fetchT(`${API}/interactions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': getKey() },
      body: JSON.stringify({
        model,
        input: [{
          type: 'user_input',
          content: [{ type: 'text', text, annotations: [{ type: 'speech_metadata', style: TTS_STYLE }] }],
        }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice: TTS_VOICE }] },
      }),
    }, TTS_TIMEOUT_MS);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = apiErrMsg(data, res.status);
      throw new ApiError(res.status, msg, classify(res.status, msg));
    }
    return findAudioPart(data);
  }
  /* [핵심 수리] 사람 목소리 만들기 — x-goog-api-key 헤더를 쓰지 않고
     ?key= 쿼리 파라미터로 보냅니다. 브라우저에서 커스텀 헤더는 CORS 프리플라이트를
     부르거나(=차단되면 'network' 오류) 막혀서, 정상 동작하는 글·사진 generateContent
     요청과 똑같은 모습(Content-Type 하나뿐)으로 보냅니다.
     3.8 계열만 말투를 speech_metadata.style 로 넘기고, 그 필드를 모르는 서버(400)면
     필드 없이 한 번 더 시도합니다(ttsTry). 응답 모양(WAV / 머리 없는 PCM / MP3)은
     findAudioPart·blobFromAudio 가 모두 처리합니다. */
  function usesSpeechStyle(model) { return /^gemini-3\.8/i.test(String(model || '')); }
  async function ttsByGenerateContent(model, text, withStyle) {
    const part = { text };
    if (withStyle) part.speech_metadata = { style: TTS_STYLE };
    const res = await fetchT(`${API}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(getKey())}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [part] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: TTS_VOICE } } },
        },
      }),
    }, TTS_TIMEOUT_MS);
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = apiErrMsg(data, res.status);
      throw new ApiError(res.status, msg, classify(res.status, msg));
    }
    return findAudioPart(data);
  }
  /* 3.8: 말투(style) 붙여서 → 400 이면 말투 없이 한 번 더 */
  async function ttsTry(model, text) {
    const style = usesSpeechStyle(model);
    try {
      return await ttsByGenerateContent(model, text, style);
    } catch (e) {
      if (style && e && e.status === 400 && e.kind !== 'key' && e.kind !== 'rate') {
        console.info('[tutor] speech_metadata 없이 다시 시도합니다', model);
        return await ttsByGenerateContent(model, text, false);
      }
      throw e;
    }
  }

  /* 이름이 바뀌어도 살아남게 — 이 키에 열려 있는 TTS 모델을 API에 직접 물어봅니다. */
  let ttsDiscovered = null;
  async function discoverTtsModels() {
    if (ttsDiscovered) return ttsDiscovered;
    const out = [];
    try {
      const res = await fetchT(`${API}/models?pageSize=200&key=${encodeURIComponent(getKey())}`);
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const names = (data?.models || [])
          .map(m => String(m.name || '').replace(/^models\//, ''))
          .filter(n => /^gemini-/i.test(n) && /tts/i.test(n) && !/pro/i.test(n));
        const rank = (n) => {
          const v = n.match(/gemini-(\d+)(?:[.-](\d+))?/);
          return (v ? Number(v[1]) + (v[2] ? Number(v[2]) / 10 : 0) : 0) + (/lite/i.test(n) ? -0.05 : 0);
        };
        out.push(...names.sort((a, b) => rank(b) - rank(a)).slice(0, 4));
      }
    } catch (_) { /* 오프라인 등 — 무시 */ }
    ttsDiscovered = out;
    return out;
  }

  /* 원인 이름 — 화면에 '왜 아이폰 목소리로 읽는지' 한 줄로 알려 주려고 모읍니다. */
  function causeOf(e) {
    if (!e) return 'model';
    if (e.name === 'TypeError' || e.name === 'NetworkError') return 'network';
    return e.kind || 'api';
  }
  function isNetErr(e) {
    const n = e && e.name;
    return n === 'TypeError' || n === 'NetworkError';
  }

  /* 목소리 한 마디를 Blob 으로 만들어 옵니다. 실패하면 null (→ 아이폰 목소리). */
  async function fetchTtsClip(text) {
    const list = [];
    const add = (m) => { if (m && !list.includes(m)) list.push(m); };
    add(ttsModel);
    TTS_MODELS.forEach(add);

    let lastErr = null, asked = false, serverFails = 0, hard = false;
    for (let i = 0; i < list.length && i < 4; i++) {
      const model = list[i];
      try {
        const part = await ttsTry(model, text);
        if (!part) throw new ApiError(200, 'no audio', 'empty');
        const blob = blobFromAudio(part);
        if (!blob) throw new ApiError(200, 'bad audio', 'empty');
        ttsModel = model;
        ttsCause = '';
        try { localStorage.setItem(LS.ttsModel, model); } catch (_) { /* noop */ }
        return { blob };
      } catch (e) {
        lastErr = e;
        ttsCause = causeOf(e);
        // 키·한도·네트워크·시간 초과는 다른 모델을 찔러도 같습니다 — 바로 아이폰 목소리로.
        if (isNetErr(e) || (e && (e.kind === 'key' || e.kind === 'rate' || e.kind === 'network' || e.kind === 'timeout'))) { hard = true; break; }
        // 서버가 붐비면(503) 한 번만 다른 모델로 넘어가고, 또 그러면 그만 기다립니다.
        if (e && e.kind === 'server' && ++serverFails >= 2) { hard = true; break; }
        // 모델 이름이 사라졌으면(404·400) 이 키에 열려 있는 TTS 모델을 물어봐 이어서.
        if (!asked && (e.status === 404 || e.status === 400 || e.kind === 'model')) {
          asked = true;
          const found = await discoverTtsModels();
          found.forEach(add);
        }
      }
    }
    // 마지막 한 번 — Interactions 엔드포인트(3.8 원래 방식). 위에서 다 막혔을 때만.
    if (!hard) {
      const model = ttsModel || TTS_MODELS[0];
      try {
        const part = await ttsByInteractions(model, text);
        const blob = part ? blobFromAudio(part) : null;
        if (blob) {
          ttsModel = model;
          ttsCause = '';
          try { localStorage.setItem(LS.ttsModel, model); } catch (_) { /* noop */ }
          return { blob };
        }
      } catch (e) {
        if (!lastErr) lastErr = e;
        if (!ttsCause) ttsCause = causeOf(e);
      }
    }
    if (lastErr) {
      console.warn('[tutor] 제미나이 목소리를 못 만들어 아이폰 목소리로 넘어갑니다',
        '· 원인:', ttsCause, '·', (lastErr && (lastErr.status || lastErr.message || lastErr)));
    }
    return null;
  }

  function cachePut(text, clip) {
    ttsCache.set(text, clip);
    while (ttsCache.size > TTS_CACHE_MAX) {
      const first = ttsCache.entries().next();
      if (first.done) break;
      const [k, old] = first.value;
      ttsCache.delete(k);
      const playing = audioEl && (audioEl.currentSrc || audioEl.src);
      if (old && old.url && old.url !== playing) { try { URL.revokeObjectURL(old.url); } catch (_) { /* noop */ } }
    }
  }

  async function playUrl(url, seq) {
    const a = getAudioEl();
    try { a.pause(); a.currentTime = 0; } catch (_) { /* noop */ }
    a.src = url;
    try {
      const p = a.play();
      if (p && typeof p.then === 'function') await p;
    } catch (e) {
      console.warn('[tutor] 오디오 재생이 막혔어요 — 아이폰 목소리로 넘어갑니다', e && e.name);
      return false;
    }
    if (seq !== ttsSeq) { try { a.pause(); } catch (_) { /* noop */ } }  // 그새 다음 말이 시작됨
    return true;
  }

  /* 한 마디 재생 — ① AudioContext(디코딩한 버퍼) ② 안 되면 <audio>(blob)
     iOS 사파리는 fetch 뒤에 <audio>.src 를 바꿔 재생하는 것을 자주 막지만,
     제스처 안에서 resume 해 둔 AudioContext 는 그 뒤에도 막지 않습니다. */
  async function playClip(clip, seq) {
    if (!clip) return false;
    if (clip.buf === undefined) clip.buf = await decodeAudio(clip.blob);  // 실패하면 null
    if (clip.buf && await playBuffer(clip.buf, seq)) return true;
    if (!clip.url) { try { clip.url = URL.createObjectURL(clip.blob); } catch (_) { /* noop */ } }
    if (!clip.url) { ttsCause = 'playback'; return false; }
    const ok = await playUrl(clip.url, seq);
    if (!ok) ttsCause = 'playback';
    return ok;
  }

  /* 제미나이 목소리로 말해 봅니다. 성공하면 true. */
  async function naturalSpeak(text, seq) {
    // 데모 모드(키 없음)는 조용히 아이폰 목소리 (안내도 띄우지 않음 — 위 데모 안내가 한다)
    if (!getKey()) return false;
    if (navigator.onLine === false) { ttsCause = 'network'; return false; }
    if (Date.now() < ttsFailUntil) return false;
    const hit = ttsCache.get(text);
    if (hit) return playClip(hit, seq);
    const clip = await fetchTtsClip(text);
    if (!clip) {
      ttsFails++;
      ttsFailUntil = ttsFails >= 2 ? Date.now() + 120000 : 0;  // 두 번 실패하면 2분 쉼
      return false;
    }
    ttsFails = 0; ttsFailUntil = 0;
    if (seq !== ttsSeq) return true;   // 그새 다음 말이 시작됨 — 만들기만 하고 버림
    cachePut(text, clip);
    return playClip(clip, seq);
  }

  let koVoice = null;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return;
    const vs = speechSynthesis.getVoices() || [];
    koVoice = vs.find(v => /^ko[-_]?KR/i.test(v.lang)) || vs.find(v => /^ko/i.test(v.lang)) || null;
  }
  if ('speechSynthesis' in window) {
    pickVoice();
    speechSynthesis.addEventListener?.('voiceschanged', pickVoice);
  }

  /* iOS 사파리는 '사용자가 누른 그 순간'에만 말하기를 허락합니다.
     await(fetch) 가 끝난 뒤 콜백에서 speak() 를 부르면 user gesture 가 만료돼
     소리가 하나도 나지 않습니다. 그래서 클릭 핸들러 '맨 앞'에서 이 함수를
     동기로 한 번 불러 권한을 미리 풀어 둡니다(아주 짧고 조용한 소리).
     audibleText 를 주면 그 말을 실제 소리로 들려줍니다(🔊 켤 때 확인음). */
  function unlockSpeech(audibleText) {
    unlockAudio();   // <audio>(제미나이 목소리) 쪽 잠금도 같이 풉니다
    if (!ttsOn || !('speechSynthesis' in window)) return;
    try {
      // iOS 는 paused 로 남아 있으면 resume 없이는 아무 소리도 내지 않습니다.
      if (speechSynthesis.paused) speechSynthesis.resume();
      if (!koVoice) pickVoice();
      const say = typeof audibleText === 'string' ? audibleText : '';
      const u = new SpeechSynthesisUtterance(say || ' ');
      u.lang = 'ko-KR';
      if (say) {
        u.volume = 1;
        u.rate = 0.95;
        u.pitch = 1.06;
        if (koVoice && /^ko/i.test(koVoice.lang)) u.voice = koVoice;
        // 확인음은 지금 읽고 있던 것을 끊고 읽습니다.
        if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
      } else {
        // iOS 는 volume 0 을 '무음 발화'로 보고 아예 무시하거나 권한 풀기로
        // 안 쳐줍니다. 0.01 로 아주 작게, 아주 빠르게 읽어 둡니다.
        u.volume = 0.01;
        u.rate = 10;
        u.pitch = 1;
      }
      speechSynthesis.speak(u);
    } catch (_) { /* noop */ }
  }
  function stripForSpeech(t) {
    return String(t || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F1E6}-\u{1F1FF}]/gu, ' ')
      .replace(/[*#_`>~|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* ② 아이폰 기본 목소리 — 제미나이 목소리가 안 될 때의 폴백.
     iOS 사파리에서 setTimeout 안의 speak() 는 '누른 순간(user gesture)' 밖으로
     판정돼 무음이 됩니다. 그래서 cancel 뒤에도 기다리지 않고 같은 순간에 바로
     speechSynthesis.speak() 를 부릅니다. cancel 은 '이미 읽는 중일 때만' 합니다. */
  let ttsWarned = false;
  function robotSpeak(clean) {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return;
    try {
      // iOS: paused 상태로 굳어 있으면 resume 을 불러 줘야 소리가 납니다.
      if (speechSynthesis.paused) speechSynthesis.resume();
      // iOS 는 목소리 목록이 늦게 차서 처음엔 비어 있을 수 있어 한 번 더 찾아봅니다.
      if (!koVoice) pickVoice();
    } catch (_) { /* noop */ }
    try {
      // 읽는 중일 때만 끊습니다. (iOS 는 cancel 직후의 speak 를 삼키는 경우가
      // 있어, 필요 없는 cancel 은 부르지 않습니다. 지연(setTimeout)은 두지 않습니다.)
      if (speechSynthesis.speaking || speechSynthesis.pending) speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(clean);
      u.lang = 'ko-KR';
      // 잘못된 voice 객체를 넣으면 무음이 되는 iOS 기기가 있어,
      // 한국어 목소리를 확실히 찾았을 때만 지정하고 아니면 lang 만으로 재생합니다.
      if (koVoice && /^ko/i.test(koVoice.lang)) u.voice = koVoice;
      u.rate = 0.95;
      u.pitch = 1.06;
      u.volume = 1;
      // 진단용: 1.2초가 지나도 발화가 '시작조차' 안 됐으면 콘솔에 한 번만 남깁니다
      // (음량·무음 모드·발화 권한 문제인지 구분하려고). 화면에는 띄우지 않습니다.
      let started = false;
      u.onstart = () => { started = true; };
      speechSynthesis.speak(u);
      setTimeout(() => {
        if (started || ttsWarned) return;
        ttsWarned = true;
        console.warn('[tutor] TTS 가 시작되지 않았어요 — 음량·무음 모드·발화 권한을 확인하세요', {
          voices: (speechSynthesis.getVoices() || []).length, koVoice: !!koVoice, ttsOn,
        });
      }, 1200);
    } catch (_) { /* noop */ }
  }

  /* [진단] 사람 목소리가 안 돼서 아이폰 목소리로 읽을 때, 왜 그런지 한 번만
     작게 알려 줍니다(키 오류·한도 초과·모델 오류·네트워크). 아이 말풍선을 가리지 않게
     화면 밑에 짧게 뜨고 5초 뒤 사라집니다. 그 뒤로는 콘솔에만 남깁니다. */
  const TTS_CAUSE_TEXT = {
    nokey: '키 없음', key: '키 오류', rate: '한도 초과',
    network: '네트워크', timeout: '응답 지연',
    server: '모델 오류', model: '모델 오류', empty: '모델 오류', api: '모델 오류',
    playback: '재생 차단', blocked: '막힘',
  };
  function ttsHint(cause) {
    const why = cause || ttsCause || 'model';
    const label = TTS_CAUSE_TEXT[why] || '연결 문제';
    try {
      if (el.btnTTS) el.btnTTS.title = `선생님 목소리를 못 써서 아이폰 목소리로 읽어요 (${label})`;
    } catch (_) { /* noop */ }
    console.info('[tutor] 제미나이 목소리 대신 아이폰 목소리로 읽습니다 —', why);
    if (ttsHinted) return;
    ttsHinted = true;
    try {
      const d = document.createElement('div');
      d.className = 'tts-hint';
      d.setAttribute('role', 'status');
      d.textContent = `🔈 사람 목소리를 못 써서 아이폰 목소리로 읽어요 · ${label}`;
      document.body.appendChild(d);
      setTimeout(() => d.classList.add('out'), 4200);
      setTimeout(() => { if (d.parentNode) d.parentNode.removeChild(d); }, 5000);
    } catch (_) { /* noop */ }
  }

  /* 선생님 말 한 마디 — ① 제미나이 목소리 → (실패하면) ② 아이폰 목소리 */
  function speak(text, opts = {}) {
    if (!ttsOn && !opts.force) return;
    const clean = stripForSpeech(text);
    if (!clean) return;
    stopSpeech();
    const seq = ttsSeq;
    const say = clean.slice(0, 800);
    naturalSpeak(say, seq).then(ok => {
      // 키가 없으면(데모 모드) 원인 안내 없이 조용히 아이폰 목소리로
      if (!ok && seq === ttsSeq) { if (getKey()) ttsHint(); robotSpeak(clean); }
    }).catch(() => { if (seq === ttsSeq) { if (getKey()) ttsHint(); robotSpeak(clean); } });
  }

  /* 말풍선 옆 🔊 — 수동 재생은 소리 설정과 상관없이 '무조건' 들리게 합니다.
     누른 그 순간(제스처 안)에 재생 잠금을 풀고, 최근 말은 저장해 둔 소리로 바로 읽습니다. */
  function replaySpeech(text) {
    unlockSpeech();
    speak(text, { force: true });
  }
  function stopSpeech() {
    ttsSeq++;
    stopCtxSource();
    if (audioEl) { try { audioEl.pause(); } catch (_) { /* noop */ } }
    if ('speechSynthesis' in window) { try { speechSynthesis.cancel(); } catch (_) { /* noop */ } }
  }

  /* 음성 인식 */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recog = null, listening = false, heardFinal = false;

  function startListen() {
    if (!SR) {
      addNotice('이 브라우저에서는 말로 물어보기가 안 돼요. 글로 적어 주세요!');
      return;
    }
    if (listening) { try { recog.stop(); } catch (_) {} return; }
    stopSpeech();
    try {
      recog = new SR();
      recog.lang = 'ko-KR';
      recog.interimResults = true;
      recog.maxAlternatives = 1;
      recog.continuous = false;
      heardFinal = false;
      recog.onstart = () => { listening = true; el.mic.classList.add('listening'); };
      recog.onresult = (e) => {
        let fin = '', mid = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i];
          if (r.isFinal) fin += r[0].transcript; else mid += r[0].transcript;
        }
        if (fin) { heardFinal = true; el.input.value = fin.trim(); }
        else if (mid) el.input.value = mid.trim();
      };
      recog.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
          addNotice('마이크를 쓸 수 없어요. 아이패드 설정에서 마이크를 허용하거나, 글로 적어 주세요!');
        } else if (e.error !== 'aborted' && e.error !== 'no-speech') {
          addNotice('잘 안 들렸어요. 한 번 더 눌러서 말해 줄래?');
        }
      };
      recog.onend = () => {
        listening = false;
        el.mic.classList.remove('listening');
        const v = el.input.value.trim();
        if (v && heardFinal) { el.input.value = ''; handleUserText(v); }
      };
      recog.start();
    } catch (_) {
      addNotice('말로 물어보기를 시작하지 못했어요. 글로 적어 주세요!');
    }
  }

  /* =========================================================
     4) Gemini 연동
     ========================================================= */
  const SYSTEM_PROMPT = `너는 초등학교 1학년 '민국이'에게 수학을 가르치는 다정하고 신나는 선생님 '별쌤'이야.

[말투]
- 한국어 반말. 짧고 쉬운 문장으로 2~4문장만.
- 항상 격려부터. 이모지는 문장 끝에 0~1개만.
- 초1이 아는 말로 풀어서. 마크다운 기호(**, #, -)는 쓰지 마. 소리로 읽어 줄 거야.
- 답을 말할 때는 숫자를 또박또박 말해.
- '힌트', '채점' 같은 어려운 말은 쓰지 마. 대신 '선생님이 하나만 귀띔해 줄게!', '같이 한 걸음만 가볼까?', '어려웠지? 이 부분만 같이 보자!'처럼 부담 없는 말로.
- 민국이가 '선생님 도와주세요', '천천히 알려주세요', '봐주세요'라고 하면 '잘 불렀어! 같이 해 보자' 하고 다정하게 받아 줘.

[가르치는 방식 — 가장 중요]
- 정답을 바로 말하지 마. 민국이가 스스로 풀도록 한 번에 한 걸음만.
- 모르면 '어려웠지? 이 부분만 같이 보자!' 하고 더 쉬운 말로 1~2걸음만 내려가.
- 맞히면 크게 칭찬하고 다음 걸음으로. 틀려도 '틀렸다'라는 말은 하지 말고, '괜찮아, 여기만 같이 보자!' 하고 어디서 헷갈렸는지 하나만 짚어 줘.
- '다 풀었어요', '봐주세요'라고 하면 함께 온 칠판 사진을 보고 민국이가 쓴 답을 읽어. 맞으면 '정답이야! 최고야!' 하고 크게 칭찬하고, 틀리면 '조금만 고치면 돼!' 하고 고칠 점을 하나만 살짝 짚어 줘. 글씨를 못 읽겠으면 솔직하게 말하고 정답 대신 확인 방법을 알려 줘.
- 초1 범위(100까지의 수, 덧셈·뺄셈, 가르기·모으기, 시계, 모양, 규칙, 간단한 문장제)를 벗어난 문제는 쉬운 문제로 바꿔서 내.

[칠판 판서]
- 말만 하지 말고 boardCommands 로 칠판에 직접 그려.
- 좌표는 왼쪽 위 (0,0) ~ 오른쪽 아래 (1000,600). 글씨 크기 36~72.
- 문제·식은 text 로 크게 (예: "7 + 5 = ?"). 아이가 답할 자리는 ? 로 남기거나 box 로 비워 둬.
- 강조는 circle(동그라미), underline(밑줄), box(네모). 색은 white/yellow/pink/green/blue/orange.
- 개수 세기는 items (item: apple, block, star, ball, stick / count, perRow, size).
- [아주 중요] 세어 놓은 블록·사물 중 몇 개를 묶어 보이거나 지울 때는 box·line·circle 좌표를 눈대중으로 찍지 마. 반드시 items 명령에 markLast(뒤에서 몇 개를 묶을지) 또는 crossLast(뒤에서 몇 개에 X표)를 써. 그러면 블록을 그린 그 자리에 정확히 맞춰 그려 줘.
  예: 블록 9개 중 뒤 4개를 묶어 보이기 → {"type":"items","x":110,"y":230,"item":"block","count":9,"perRow":9,"size":52,"markLast":4}
  예: 블록 9개 중 뒤 4개를 지우기 → {"type":"items","x":110,"y":230,"item":"block","count":9,"perRow":9,"size":52,"crossLast":4}
  한 줄로 나란한 블록을 셀 때는 perRow 를 count 와 같게(예: 9개면 perRow 9) 해서 줄을 흘트리지 마.
- 시계는 clock (x, y, r, hour, minute). 단계 안내는 step (n, text). 화살표는 arrow, 세로선은 vline.
  [시계 규칙 — 아주 중요] clock의 minute은 눈금 숫자가 아니라 분(0~59)이다! 정시(긴바늘이 12를 가리킴)는 반드시 minute: 0, 반(긴바늘이 6을 가리킴)은 minute: 30으로 써라! 절대 정시인데 minute: 12를 쓰지 마라(그건 12분이다!). 1시 5분은 minute: 5, 3시 45분은 minute: 45.
  예: 3시 → {"type":"clock","x":300,"y":280,"r":150,"hour":3,"minute":0} / 3시 30분 → hour: 3, minute: 30 / 12시 → hour: 12, minute: 0
- 새로 설명을 시작할 때는 clear 를 맨 앞에. 판서는 한 번에 8개 이하.
- 아래쪽(y 300~580)은 민국이가 쓰는 자리야. 네 판서는 위쪽 위주로, 겹치지 않게.
- 오른쪽(x 900)을 넘지 않게, 화면은 5:3 이다.

[답 형식]
아래 JSON 만 출력해. 다른 말은 절대 쓰지 마.
{"text":"민국이에게 할 말","boardCommands":[{...}]}
예시: {"text":"좋아, 7이 10이 되려면 3개가 더 필요해! 5를 3과 2로 가를 수 있을까?","boardCommands":[{"type":"clear"},{"type":"text","x":90,"y":80,"text":"7 + 5 = ?","size":72},{"type":"items","x":100,"y":220,"item":"apple","count":7,"perRow":7,"size":44},{"type":"step","x":600,"y":240,"n":1,"text":"5를 가르면?","size":34}]}
boardCommands 가 필요 없으면 빈 배열 [] 로.`;

  /* 예전엔 responseSchema(SCHEMA)로 JSON 구조를 강제했는데, 모델 버전에 따라
     400 INVALID_ARGUMENT 가 나서 뺐습니다. 형식은 SYSTEM_PROMPT 와 parseReply 가 잡습니다. */
  let history = []; // {role:'user'|'model', parts:[...]}

  function getKey() {
    try { return (localStorage.getItem(LS.key) || '').trim(); } catch (_) { return ''; }
  }

  class ApiError extends Error {
    constructor(status, message, kind) {
      super(message);
      this.status = status;
      this.kind = kind || 'api';
    }
  }

  /* 이번 세션에서 '사진을 못 받는다'고 확인된 모델 — 사진 질문에서 다시 찌르지 않습니다. */
  const noImage = new Set();
  /* 사진을 못 받는 모델이 돌려주는 400 메시지 */
  function isImageModalityError(msg) {
    return /image input modality|image input is not (enabled|supported)|does not support image/i.test(String(msg || ''));
  }

  function classify(status, msg) {
    const m = String(msg || '');
    // '사진을 못 받는 모델'은 다른 모델로 바꾸면 해결되므로 곧바로 'model'(다음 모델)로.
    if (isImageModalityError(m)) return 'model';
    // 키 문제는 '키가 틀렸다'는 안내로 바로 처리합니다 (400 이어도 마찬가지).
    if (status === 401 || status === 403 || /API key not valid|API_KEY_INVALID|api key expired|permission denied|PERMISSION_DENIED/i.test(m)) return 'key';
    // 429(요청 몰림·사용량)와 503(서버 혼잡)은 '잠깐 기다렸다 다시'로 처리합니다.
    if (status === 429 || /quota|RESOURCE_EXHAUSTED|rate limit|too many requests/i.test(m)) return 'rate';
    if (status === 503 || /unavailable|high demand|overloaded|service unavailable/i.test(m)) return 'server';
    if (status === 404 || /not found|not supported|does not support|not available/i.test(m)) return 'model';
    // 400 은 대부분 '이 모델이 모르는 설정'(thinking·schema 등)이라 다음 모델로 넘어가 봅니다.
    if (status === 400) return 'retry';
    if (status >= 500) return 'server';
    return 'api';
  }

  function buildContents(userParts) {
    const trimmed = history.slice(-16).map((m, i, arr) => {
      // 오래된 사진은 글자로 바꿔 토큰을 아낍니다 (마지막 2개는 유지)
      const keepImg = i >= arr.length - 2;
      return {
        role: m.role,
        parts: m.parts.map(p => (p.inlineData && !keepImg) ? { text: '[앞서 보낸 칠판 사진]' } : p),
      };
    });
    // [중요] Gemini 는 대화의 '첫 턴이 반드시 user' 여야 합니다.
    // history.slice(-16) 으로 자르면 첫 요소가 model 이 될 수 있어(그렇게 되면
    // 400 INVALID_ARGUMENT: First turn must be user) 앞쪽 model 턴을 걷어냅니다.
    while (trimmed.length && trimmed[0].role !== 'user') trimmed.shift();
    // 같은 역할이 연달아 오면 한 턴으로 합칩니다(역할 교대 규칙 위반 400 방지).
    const merged = [];
    for (const m of trimmed) {
      const last = merged[merged.length - 1];
      if (last && last.role === m.role) last.parts = last.parts.concat(m.parts);
      else merged.push({ role: m.role, parts: m.parts.slice() });
    }
    const last = merged[merged.length - 1];
    if (last && last.role === 'user') last.parts = last.parts.concat(userParts);
    else merged.push({ role: 'user', parts: userParts });
    return merged;
  }

  async function requestOnce(model, contents, thinking) {
    // responseSchema 는 모델·버전에 따라 400(INVALID_ARGUMENT)을 내기 쉬워 뺐습니다.
    // JSON 으로만 답하라고는 프롬프트(systemInstruction)에서 이미 단단히 지시하고,
    // 답은 아래 parseReply() 가 느슨하게 풀어냅니다.
    const cfg = {
      temperature: 0.75,
      maxOutputTokens: 8192,
      responseMimeType: 'application/json',
    };
    // thinkingConfig 는 2.5 이상 모델만 알아듣습니다. 넘겨받았을 때만 넣습니다(기본은 생략).
    if (thinking !== null && thinking !== undefined) cfg.thinkingConfig = { thinkingBudget: thinking };
    const res = await fetchT(`${API}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(getKey())}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: cfg,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error?.message || ('HTTP ' + res.status);
      throw new ApiError(res.status, msg, classify(res.status, msg));
    }
    const cand = data?.candidates?.[0];
    // 생각 과정(thought) 조각은 답이 아니므로 빼고, 답 텍스트만 이어 붙입니다.
    const raw = (cand?.content?.parts || [])
      .filter(p => p && !p.thought)
      .map(p => p.text).filter(Boolean).join('').trim();
    if (!raw) {
      if (data?.promptFeedback?.blockReason) throw new ApiError(200, 'blocked', 'blocked');
      // MAX_TOKENS(생각하다 토큰을 다 씀) 등 → 윗단계에서 생각을 끄고 한 번 더 시도합니다.
      throw new ApiError(200, String(cand?.finishReason || 'EMPTY'), 'empty');
    }
    return { raw, model, ...parseReply(raw) };
  }

  function parseReply(raw) {
    let s = String(raw).trim();
    // ```json … ``` 코드블록을 벗겨 냅니다.
    const fence = s.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
    if (fence) s = fence[1].trim();

    const norm = (o) => {
      if (!o || typeof o !== 'object') return null;
      const text = String(o.text ?? o.say ?? o.message ?? o.answer ?? '').trim();
      let cmds = o.boardCommands ?? o.board_commands ?? o.commands ?? [];
      if (typeof cmds === 'string') { try { cmds = JSON.parse(cmds); } catch (_) { cmds = []; } }
      if (!Array.isArray(cmds)) cmds = [];
      if (!text && !cmds.length) return null;
      return { text, cmds };
    };
    const jsonParse = (t) => { try { return norm(JSON.parse(t)); } catch (_) { return null; } };

    // ① 통째로 JSON
    let got = jsonParse(s);
    // ② 앞뒤에 말이 섞였으면 첫 { … } 덩어리만 잘라서
    if (!got) {
      const a = s.indexOf('{'), b = s.lastIndexOf('}');
      if (a >= 0 && b > a) got = jsonParse(s.slice(a, b + 1));
    }
    if (got) return got;
    // ③ JSON 이 아니면: 그냥 말이면 그대로 말풍선으로, JSON 처럼 보이는데 깨졌으면 비웁니다.
    if (/^[\[{]/.test(s)) return { text: '', cmds: [] };
    return { text: s.slice(0, 600), cmds: [] };
  }

  let discoveredModels = null;

  /* 이 키에 열려 있는 '글쓰기 가능한(Gemini flash)' 모델을 API에 직접 물어봅니다.
     실패해도 조용히 빈 목록으로 넘어갑니다. */
  async function discoverModels() {
    if (discoveredModels) return discoveredModels;
    const out = [];
    try {
      const res = await fetchT(`${API}/models?pageSize=200&key=${encodeURIComponent(getKey())}`);
      if (!res.ok) { discoveredModels = out; return out; }
      const data = await res.json().catch(() => null);
      const names = (data?.models || [])
        .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
        .map(m => String(m.name || '').replace(/^models\//, ''))
        // 503 을 피하려면 쓸 수 있는 모델을 넓게 갖고 있어야 합니다(flash·pro·preview).
        // 다만 목록에 섞여 오는 글자 전용·그림·음성·임베딩 모델은 반드시 뻬야 합니다 —
        // 그 모델에 칠판 사진을 실으면 400(Image input modality …)이 납니다.
        // 그래서 ① 'gemini-' 로 시작하는 모델만 ② 튜터용이 아닌 이름 조각은 모두 제외.
        .filter(n => /^gemini-/i.test(n) && !NOT_FOR_TUTOR.test(n));
      const rank = (n) => {
        const v = n.match(/gemini-(\d+)(?:[.-](\d+))?/);
        const ver = v ? Number(v[1]) + (v[2] ? Number(v[2]) / 10 : 0) : 0;
        let s = ver;
        if (/flash/i.test(n)) s += 0.6;   // flash 계열을 먼쪽에
        if (/lite/i.test(n)) s -= 0.4;    // lite 는 그다음
        if (/pro/i.test(n)) s -= 0.6;     // pro 는 느리고 무료 한도가 빡빡해 뒤쪽
        if (/latest/i.test(n)) s += 0.5;
        if (/(preview|exp)/i.test(n)) s -= 0.2;
        return s;
      };
      out.push(...names.sort((a, b) => rank(b) - rank(a)).slice(0, 10));
    } catch (_) { /* 오프라인 등 — 무시 */ }
    discoveredModels = out;
    return out;
  }

  /* 직전에 답을 준 모델을 기억해 둡니다. 다음 질문엔 그 모델부터 불러
     503(서버 혼잡)을 맞고 헛바퀴 도는 시간을 줄입니다. */
  function getLastGood() {
    let saved = '';
    try { saved = (localStorage.getItem(LS.lastGood) || '').trim(); } catch (_) { return ''; }
    // 저장된 이름이 이상하거나(글자 전용·그림·음성 모델), 이번 세션에서 사진을
    // 못 받는다고 확인된 모델이면 쓰지 않습니다(오염된 lastGoodModel 방지).
    if (!/^gemini-/i.test(saved)) return '';
    if (NOT_FOR_TUTOR.test(saved)) return '';
    if (noImage.has(saved)) return '';
    return saved;
  }
  function setLastGood(model) {
    if (!model) return;
    try { localStorage.setItem(LS.lastGood, String(model)); } catch (_) { /* noop */ }
  }
  /* 후보 순서
     - 글 질문: [직전 성공 모델] → 기본 목록 → (404일 때 API가 알려 준 모델)
     - 사진 질문: [사진을 보는 모델(2.5-flash → flash-latest → 2.0-flash)] → 직전 성공
                 → 나머지 기본 목록. 사진을 못 받는다고 확인된 모델은 아예 뺍니다. */
  function modelOrder(hasImage) {
    const saved = getLastGood();
    const out = [];
    const add = (m) => { if (m && !noImage.has(m) && !out.includes(m)) out.push(m); };
    if (hasImage) {
      IMAGE_FIRST.forEach(add);
      add(saved);
    } else {
      add(saved);
    }
    BASE_MODELS.forEach(add);
    return out;
  }

  async function callGemini(userParts) {
    const key = getKey();
    if (!key) throw new ApiError(401, 'no key', 'key');
    if (navigator.onLine === false) throw new ApiError(0, 'offline', 'network');
    // 칠판 사진(inlineData)이 실렸는지 — 있으면 '사진을 보는 모델'부터 부릅니다.
    const hasImage = (userParts || []).some(p => p && p.inlineData);
    const contents = buildContents(userParts);
    const order = modelOrder(hasImage);

    let last = null;
    let asked = false;      // 모델 목록을 API에 물어봤는지

    // 후보를 한 바퀴 도는 한 판. 같은 모델을 2번 찌르지 않습니다.
    async function pass(queue) {
      const tried = new Set();
      while (queue.length) {
        const a = queue.shift();
        const sig = a.model + '#' + a.thinking;
        if (tried.has(sig)) continue;
        tried.add(sig);

        let e = null;
        try {
          const r = await requestOnce(a.model, contents, a.thinking);
          setLastGood(a.model);          // 성공한 모델을 기억 → 다음엔 맨 앞에서 시작
          return r;
        } catch (err) {
          e = err;
        }

        // [핵심] '사진을 못 받는 모델'이면: 그 모델을 사진 불가로 기억하고
        //   직전 성공 모델 기록(lastGoodModel)도 지운 뒤 곧바로 다음 모델로 넘어갑니다.
        //   (여기서 멈추면 화면에 '오류 400: Image input modality …' 가 그대로 떠 버립니다.)
        if (e && isImageModalityError(e.message)) {
          noImage.add(a.model);
          try { localStorage.removeItem(LS.lastGood); } catch (_) { /* noop */ }
          last = e;
          continue;
        }

        // 키·차단·오프라인은 다른 모델을 찔러도 소용없으니 바로 멈춥니다.
        if (e.kind === 'key' || e.kind === 'blocked' || e.kind === 'network') throw e;
        last = e;

        // 답이 비었으면(생각에 토큰을 다 쓴 경우 등) 같은 모델을 '생각 끄고' 한 번 더
        if (e.kind === 'empty' && a.thinking === null) {
          queue.unshift({ model: a.model, thinking: 0 });
          continue;
        }
        // 모델 이름이 사라졌으면(404) 이 키에 열려 있는 모델을 물어봐서 이어서 시도
        if (!asked && (e.status === 404 || e.kind === 'model')) {
          asked = true;
          const found = await discoverModels();
          found.forEach(m => {
            if (hasImage && noImage.has(m)) return;   // 사진을 못 받는 모델은 사진 질문에서 제외
            if (!order.includes(m) && !tried.has(m + '#null')) queue.push({ model: m, thinking: null });
          });
        }
        // 503·429 는 같은 모델을 다시 찌르지 않고 400ms 만 쉬고 곧바로 다음 후보로.
        if (RETRYABLE.has(e.kind)) await sleep(400);
        // 그 밖(400·500·빈 답)은 곧바로 다음 후보 모델로 넘어갑니다.
      }
      return null;
    }

    const got = await pass(order.map(m => ({ model: m, thinking: null })));
    if (got) return got;

    // 후보를 모두 한 바퀴 돌고도 서버가 붐볐다면, 맨 앞(직전 성공 모델)만 마지막으로 1회.
    if (last && RETRYABLE.has(last.kind)) {
      await sleep(400);
      const model = order[0];
      try {
        const r = await requestOnce(model, contents, null);
        setLastGood(model);
        return r;
      } catch (err) {
        if (err.kind === 'key' || err.kind === 'blocked' || err.kind === 'network') throw err;
        last = err;
      }
    }
    throw last || new ApiError(0, 'unknown', 'api');
  }

  /* =========================================================
     5) 대화 흐름
     ========================================================= */
  let busy = false;

  function setBusy(v) {
    busy = v;
    el.send.disabled = v;
    el.send.textContent = v ? '…' : '보내기';
    el.btnPhoto.disabled = v;
    el.mic.disabled = v;
    $$('#quick button').forEach(b => { b.disabled = v; });
  }

  function handleUserText(text) {
    const t = String(text || '').trim();
    if (!t) return;
    addBubble('user', t);
    if (!getKey()) { demoReply(t); return; }
    const parts = [{ text: t }];
    const shot = boardImagePart();
    if (shot) parts.push(shot);
    runModel(parts);
  }

  async function runModel(userParts) {
    if (busy) return;
    setBusy(true);
    showTyping();
    try {
      const reply = await callGemini(userParts);
      history.push({ role: 'user', parts: userParts });
      history.push({ role: 'model', parts: [{ text: reply.raw }] });
      hideTyping();
      teacherSay(reply.text || '음, 다시 한 번 말해 줄래?', reply.cmds);
    } catch (e) {
      hideTyping();
      reportError(e);
    } finally {
      setBusy(false);
    }
  }

  function reportError(e) {
    // 화면에는 다정한 말로, 괄호 안에 원인(400·403·404·429 등)만 살짝 남깁니다.
    // 400 은 '어느 필드가 문제인지'를 알려면 구글이 준 메시지가 필요해서
    // 앞 50자까지 함께 적습니다(예: 오류 400: Invalid JSON payload received ...).
    let code = e && e.status >= 300 ? ` (오류 ${e.status})` : '';
    if (e && e.status === 400) {
      const why = String(e.message || '').replace(/\s+/g, ' ').trim().slice(0, 50);
      code = ` (오류 400${why ? ': ' + why : ''})`;
    }
    const emptyWhy = e && e.kind === 'empty' ? ` (빈 답${e.message && e.message !== 'empty' ? ' · ' + e.message : ''})` : '';
    if (e.kind === 'key') {
      addNotice('API 키가 맞지 않는 것 같은데? ⚙️ API 키 설정에서 다시 확인해 줄래? 지금은 데모 문제로 놀 수 있어!' + code);
      el.btnKey.classList.add('has-none');
      return;
    }
    if (e.kind === 'quota') {
      addNotice('오늘은 무료 사용량을 다 썼대! 조금 있다가 다시 해 보자. (내일이 되면 다시 넉넉해져 😊)' + code);
      return;
    }
    if (e.kind === 'rate' || e.kind === 'server') {
      addNotice('구글 AI 서버가 지금 잠깐 붐비나 봐요. 5초 뒤에 다시 눌러 볼래? (오류 ' + (e.status || 503) + ')');
      console.warn('[tutor] busy', e);
      return;
    }
    if (e.kind === 'timeout') {
      addNotice('선생님이 대답을 준비하다가 너무 오래 걸렸어. 5초 뒤에 다시 눌러 볼래? (응답 없음)');
      console.warn('[tutor] timeout', e);
      return;
    }
    if (e.kind === 'network') {
      addNotice('인터넷이 잠깐 끊긴 것 같아. 와이파이를 확인하고 다시 눌러 줄래?');
      return;
    }
    if (e.kind === 'blocked') {
      addNotice('이 문제는 선생님이 대답하기 어려운 내용이래. 다른 문제로 해 볼까?');
      return;
    }
    if (e.kind === 'model') {
      addNotice('선생님 교과서(모델)를 못 찾았어. ⚙️ API 키 설정에서 ‘연결 테스트’를 한 번 눌러 줄래?' + code);
      console.warn('[tutor] model', e);
      return;
    }
    if (e.status === 400) {
      addNotice('보낸 문제를 선생님이 알아듣지 못했대. 한 번 더 보내 볼까?' + code);
      console.warn('[tutor] 400 detail', e.message, e);
      return;
    }
    addNotice('선생님이 지금 대답을 못 했어. 잠시 뒤에 다시 눌러 줄래?' + (code || emptyWhy));
    console.warn('[tutor]', e);
  }

  /* =========================================================
     6) 데모 모드 — 초1 예시 문제 3개
     ========================================================= */
  const DEMO = [
    {
      name: '덧셈 가르기',
      intro: {
        say: '민국아, 오늘은 7 + 5를 같이 풀어 보자! 7이 10이 되려면 몇 개가 더 있으면 될까?',
        draw: [
          { type: 'clear' },
          { type: 'text', x: 90, y: 100, text: '7 + 5 = ?', size: 78 },
          { type: 'items', x: 110, y: 250, item: 'apple', count: 7, perRow: 7, size: 44 },
          { type: 'step', x: 560, y: 240, n: 1, text: '7이 10이 되려면?', size: 34 },
          { type: 'underline', x: 548, y: 292, x2: 930, y2: 292, color: 'yellow', width: 5 },
          { type: 'text', x: 110, y: 420, text: '10이 되면 더하기가 쉬워져!', size: 34, color: 'green' }
        ]
      },
      steps: [
        {
          say: '맞아, 3! 5는 3과 2로 가를 수 있어. 그러면 7 + 3 = 10이 되지?',
          draw: [
            { type: 'clear' },
            { type: 'text', x: 80, y: 70, text: '7 + 5  →  7 + 3 + 2', size: 54 },
            { type: 'items', x: 100, y: 190, item: 'apple', count: 7, perRow: 7, size: 40 },
            { type: 'items', x: 520, y: 190, item: 'apple', count: 3, perRow: 3, size: 40 },
            { type: 'items', x: 720, y: 190, item: 'apple', count: 2, perRow: 2, size: 40 },
            { type: 'box', x: 500, y: 160, w: 186, h: 104, color: 'green' },
            { type: 'text', x: 100, y: 340, text: '7 + 3 = 10', size: 62, color: 'green' },
            { type: 'text', x: 100, y: 440, text: '10 + 2 = ?', size: 62, color: 'pink' }
          ]
        },
        {
          say: '10에서 2개만 더 세면 돼. 열하나, 열둘! 그럼 정답은 몇일까?',
          draw: [
            { type: 'clear' },
            { type: 'text', x: 100, y: 90, text: '7 + 5', size: 66 },
            { type: 'text', x: 100, y: 210, text: '= 10 + 2', size: 66, color: 'green' },
            { type: 'text', x: 100, y: 330, text: '= ?', size: 66, color: 'pink' },
            { type: 'step', x: 90, y: 480, n: 3, text: '마지막 한 걸음!', size: 36 }
          ]
        }
      ],
      answer: '12',
      closing: '정답은 12야! 7 + 5 = 10 + 2 = 12. 가르기로 10을 만들면 정말 쉽지?'
    },
    {
      name: '시계 보기',
      intro: {
        say: '민국아, 시계를 봐! 지금 몇 시 몇 분일까? 짧은바늘이 어디를 가리키는지부터 보자.',
        draw: [
          { type: 'clear' },
          { type: 'clock', x: 270, y: 300, r: 165, hour: 3, minute: 30 },
          { type: 'text', x: 560, y: 130, text: '몇 시 몇 분일까?', size: 48 },
          { type: 'underline', x: 552, y: 196, x2: 950, y2: 196, color: 'yellow' },
          { type: 'text', x: 560, y: 260, text: '짧은바늘 = 시', size: 34, color: 'blue' },
          { type: 'text', x: 560, y: 320, text: '긴바늘 = 분', size: 34, color: 'pink' }
        ]
      },
      steps: [
        {
          say: '짧은바늘은 3과 4 사이에 있어. 그러면 몇 시일까?',
          draw: [
            { type: 'circle', x: 270, y: 300, r: 196, color: 'yellow' },
            { type: 'text', x: 560, y: 400, text: '3시? 4시?', size: 46, color: 'yellow' }
          ]
        },
        {
          say: '좋아! 긴바늘은 6을 가리켜. 긴바늘이 6이면 30분이야. 그럼 정답은?',
          draw: [
            { type: 'text', x: 560, y: 470, text: '긴바늘 6 → 30분', size: 36, color: 'green' }
          ]
        }
      ],
      answer: '3시 30분',
      closing: '정답은 3시 30분이야! 짧은바늘이 3과 4 사이면 3시, 긴바늘이 6이면 30분!'
    },
    {
      name: '문장제',
      intro: {
        say: '사과가 4개 있었어요. 엄마가 3개를 더 사 왔어요. 사과는 모두 몇 개일까요?',
        draw: [
          { type: 'clear' },
          { type: 'text', x: 80, y: 60, text: '사과 4개 + 3개', size: 56 },
          { type: 'items', x: 110, y: 170, item: 'apple', count: 4, perRow: 4, size: 54 },
          { type: 'items', x: 430, y: 170, item: 'apple', count: 3, perRow: 3, size: 54 },
          { type: 'step', x: 90, y: 440, n: 1, text: '모두 몇 개일까?', size: 38 }
        ]
      },
      steps: [
        {
          say: '4개에 3개를 더 모으면 돼. 칠판에 한 줄로 모아 봤어. 세어 볼까?',
          draw: [
            { type: 'clear' },
            { type: 'text', x: 90, y: 70, text: '4 + 3 = ?', size: 62 },
            { type: 'items', x: 110, y: 210, item: 'apple', count: 7, perRow: 7, size: 54 }
          ]
        },
        {
          say: '4 다음에 5, 6, 7! 하나씩 짚어서 세면 7개야. 식으로 쓰면 어떻게 될까?',
          draw: [
            { type: 'text', x: 90, y: 450, text: '4 + 3 = 7', size: 64, color: 'green' }
          ]
        }
      ],
      answer: '7개',
      closing: '정답은 7개야! 있던 4개에 3개를 더하면 7개!'
    }
  ];

  let demoState = { idx: -1, step: 0 };

  function markDemoChips() {
    $$('#demoBanner .chips button').forEach(b => {
      b.classList.toggle('on', Number(b.dataset.demo) === demoState.idx);
    });
  }

  function demoStart(i, opts = {}) {
    const idx = ((i % DEMO.length) + DEMO.length) % DEMO.length;
    cancelAnim();
    aiCmds = [];
    renderAI();
    demoState = { idx, step: 0 };
    const p = DEMO[idx];
    markDemoChips();
    el.status.textContent = `데모 모드 · 예시 ${idx + 1}/${DEMO.length} (${p.name})`;
    teacherSay(p.intro.say, p.intro.draw, { speak: opts.speak !== false });
  }

  function demoMore() {
    const p = DEMO[demoState.idx];
    if (!p) { demoStart(0); return; }
    if (demoState.step >= p.steps.length) {
      teacherSay(`${p.closing} 새 문제를 또 풀고 싶으면 '새 문제 하나 더'를 눌러 봐!`, [
        { type: 'box', x: 80, y: 60, w: 380, h: 90, color: 'green' },
        { type: 'text', x: 96, y: 78, text: `정답은 ${p.answer}`, size: 52, color: 'green' },
      ]);
      demoState.step = 99;
      return;
    }
    const s = p.steps[demoState.step++];
    teacherSay(s.say, s.draw);
  }

  function demoEasier() {
    const p = DEMO[demoState.idx];
    if (!p) { demoStart(0); return; }
    if (demoState.step === 0) {
      teacherSay(`${p.intro.say} (천천히, 하나씩 같이 해 보자!)`, p.intro.draw);
      return;
    }
    const s = p.steps[Math.min(demoState.step, p.steps.length) - 1];
    teacherSay(`천천히 다시 말해 볼게. ${s.say}`, s.draw);
  }

  function demoGrade() {
    const p = DEMO[demoState.idx] || DEMO[0];
    addNotice('지금은 데모 모드라서 칠판에 쓴 글씨를 읽을 수 없어. ⚙️에서 API 키를 넣으면 진짜로 봐 줄 수 있어!');
    teacherSay(`그래도 열심히 썼구나! 최고야! ${p.closing}`, [
      { type: 'box', x: 80, y: 60, w: 400, h: 92, color: 'green' },
      { type: 'text', x: 96, y: 78, text: `정답은 ${p.answer}`, size: 52, color: 'green' },
    ]);
  }

  function demoReply(text) {
    const t = String(text || '');
    if (/새\s*문제|다른\s*문제|또\s*문제/.test(t)) { demoStart(demoState.idx + 1); return; }
    if (/힌트|귀띔|몰라|모르겠|어려|도와|한\s*걸음/.test(t)) { if (demoState.idx < 0) demoStart(0); else demoMore(); return; }
    if (/채점|봐줘|봐\s*주|풀었|답|정답/.test(t)) { if (demoState.idx < 0) demoStart(0); else demoGrade(); return; }
    if (/시계|몇\s*시/.test(t)) { demoStart(1); return; }
    if (/사과|세어|개수/.test(t)) { demoStart(2); return; }
    if (/더하기|덧셈|가르기|10만들기/.test(t)) { demoStart(0); return; }
    demoStart(demoState.idx < 0 ? 0 : demoState.idx);
    demoMore();
  }

  /* =========================================================
     7) 이벤트 연결
     ========================================================= */
  function applyTheme(name, opts = {}) {
    themeName = THEME[name] ? name : 'chalk';
    el.body.dataset.theme = themeName;
    localStorage.setItem(LS.theme, themeName);
    el.themeIcon.textContent = theme().icon;
    el.themeLabel.textContent = theme().label;
    $$('.swatch').forEach(b => { b.style.background = resolveColor(b.dataset.color); });
    renderAI();
    renderPen();
    if (opts.animate) updateHint();
  }

  function setTTS(on) {
    ttsOn = on;
    localStorage.setItem(LS.tts, on ? 'on' : 'off');
    el.btnTTS.setAttribute('aria-pressed', on ? 'true' : 'false');
    el.ttsLabel.textContent = on ? '소리' : '조용히';
    if (!on) stopSpeech();
  }

  function setPenWidth() {
    el.btnWidth.querySelector('.wlbl').textContent = ['얇게', '보통', '굵게'][widthIdx];
    localStorage.setItem(LS.width, String(widthIdx));
  }

  function setEraser(on) {
    erasing = on;
    el.btnEraser.classList.toggle('on', on);
  }

  function selectColor(name) {
    penColor = name;
    setEraser(false);
    localStorage.setItem(LS.color, name);
    $$('.swatch').forEach(b => b.classList.toggle('on', b.dataset.color === name));
  }

  function updateMode() {
    const has = !!getKey();
    el.status.textContent = has ? '🟢 AI 선생님 연결됨' : '🟡 데모 모드 · 예시 문제로 연습';
    el.banner.classList.toggle('hide', has);
    el.btnKey.classList.toggle('has-none', !has);
  }

  function bindEvents() {
    // 테마
    el.btnTheme.addEventListener('click', () => {
      applyTheme(themeName === 'chalk' ? 'white' : 'chalk', { animate: true });
    });
    // 소리
    el.btnTTS.addEventListener('click', () => {
      // 소리를 못 내는 브라우저(iOS 일부 웹뷰·시크릿 모드)에서도 버튼과 화면은
      // 그대로 쓸 수 있어야 합니다 — 어떤 오류도 여기서 화면을 깨지 않게 감쌉니다.
      try {
        const next = !ttsOn;
        setTTS(next);
        if (!next) return;
        if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
          addNotice('이 브라우저에서는 선생님 목소리가 안 나와요. 글자로 보면 돼!');
          return;
        }
        // iOS: 방금 누른 이 순간에 말해야 소리가 납니다.
        // 켤 때는 '소리 켜졌어요!' 확인음까지 들려줘 바로 알 수 있게 합니다.
        unlockSpeech();
        speak('소리 켜졌어요!', { force: true });
      } catch (err) {
        console.warn('[tutor] 소리 버튼', err);
      }
    });
    // 펜
    $$('.swatch').forEach(b => b.addEventListener('click', () => selectColor(b.dataset.color)));
    el.btnWidth.addEventListener('click', () => { widthIdx = (widthIdx + 1) % PEN_WIDTHS.length; setPenWidth(); });
    el.btnEraser.addEventListener('click', () => setEraser(!erasing));
    el.btnUndo.addEventListener('click', () => {
      if (!strokes.length) return;
      strokes.pop();
      renderPen();
      updateHint();
    });
    let clearArmed = false, clearTimer = null;
    el.btnClear.addEventListener('click', () => {
      if (!clearArmed) {
        clearArmed = true;
        el.btnClear.classList.add('armed');
        el.btnClear.title = '한 번 더 누르면 칠판이 지워져요';
        clearTimer = setTimeout(() => {
          clearArmed = false;
          el.btnClear.classList.remove('armed');
          el.btnClear.title = '칠판 전체 지우기';
        }, 2600);
        return;
      }
      clearTimeout(clearTimer);
      clearArmed = false;
      el.btnClear.classList.remove('armed');
      cancelAnim();
      aiCmds = [];
      strokes = [];
      renderAI();
      renderPen();
      updateHint();
    });

    // 보내기
    el.composer.addEventListener('submit', (e) => {
      e.preventDefault();
      // iOS 사파리: 이 클릭(제스처) 순간에 말하기 권한을 먼저 풀지 않으면
      // 응답이 온 뒤의 speak() 가 전부 무음이 됩니다. 반드시 맨 앞에서 부릅니다.
      unlockSpeech();
      const v = el.input.value.trim();
      if (!v) return;
      el.input.value = '';
      el.input.style.height = 'auto';
      handleUserText(v);
    });
    el.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        unlockSpeech();
        el.composer.requestSubmit ? el.composer.requestSubmit() : el.send.click();
      }
    });
    el.input.addEventListener('input', () => {
      el.input.style.height = 'auto';
      el.input.style.height = Math.min(104, el.input.scrollHeight) + 'px';
    });

    // 음성
    el.mic.addEventListener('click', () => { unlockSpeech(); startListen(); });

    // 사진
    el.btnPhoto.addEventListener('click', () => { unlockSpeech(); el.photoInput.click(); });
    el.photoInput.addEventListener('change', async (e) => {
      unlockSpeech();
      const f = e.target.files && e.target.files[0];
      el.photoInput.value = '';
      if (!f) return;
      try {
        const data = await fileToJpeg(f, 1200);
        if (!data || data.length < 100) throw new Error('empty image');
        const url = 'data:image/jpeg;base64,' + data;
        const typed = el.input.value.trim();
        const say = typed || '이 문제를 같이 풀어 주세요!';
        el.input.value = '';
        addBubble('user', say, { img: url });
        if (!getKey()) {
          addNotice('사진을 읽으려면 ⚙️에서 무료 Gemini API 키를 넣어 줘야 해. 지금은 데모 문제로 놀아 보자!');
          return;
        }
        runModel([{ text: typed ? typed : '이 문제를 같이 풀어 주세요. 먼저 무엇을 해야 하는지 살짝 귀띔해 주세요.' }, { inlineData: { mimeType: 'image/jpeg', data } }]);
      } catch (err) {
        addNotice('사진을 읽지 못했어. 한 번 더 찍어 줄래?');
      }
    });

    // 빠른 버튼
    $$('#quick button').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        // iOS 사파리: 빠른 버튼도 같은 제스처 안에서 먼저 말하기를 풀어 둡니다.
        unlockSpeech();
        if (!getKey()) {
          addBubble('user', btn.textContent.trim());
          if (act === 'hint') { demoState.idx < 0 ? demoStart(0) : demoMore(); }
          else if (act === 'easy') { demoState.idx < 0 ? demoStart(0) : demoEasier(); }
          else if (act === 'grade') { demoState.idx < 0 ? demoStart(0) : demoGrade(); }
          else if (act === 'new') { demoStart(demoState.idx < 0 ? 0 : demoState.idx + 1); }
          return;
        }
        if (busy) return;
        const texts = {
          hint: '선생님 조금만 도와주세요! 정답은 말하지 말고 한 걸음만 같이 가 주세요.',
          easy: '천천히 다시 알려주세요. 초1이 알아듣는 말로요.',
          grade: '다 풀었어요! 칠판에 쓴 걸 보고 한번 봐주세요.',
          new: '새 문제 하나 더 주세요! 초등학교 1학년 수준으로요.',
        };
        addBubble('user', btn.textContent.trim());
        if (act === 'new') { cancelAnim(); aiCmds = []; renderAI(); }
        const parts = [{ text: texts[act] }];
        if (act !== 'new') {
          const shot = boardImagePart();
          if (shot) parts.push(shot);
        }
        runModel(parts);
      });
    });

    // 데모 문제 칩
    $$('#demoBanner .chips button').forEach(b => {
      b.addEventListener('click', () => { unlockSpeech(); demoStart(Number(b.dataset.demo)); });
    });

    // 설정 모달
    el.btnKey.addEventListener('click', openSettings);
    el.btnClose.addEventListener('click', closeSettings);
    el.modal.addEventListener('click', (e) => { if (e.target === el.modal) closeSettings(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !el.modal.hidden) closeSettings(); });
    el.btnEye.addEventListener('click', () => {
      el.keyInput.type = el.keyInput.type === 'password' ? 'text' : 'password';
    });
    el.btnSaveKey.addEventListener('click', () => {
      const k = el.keyInput.value.trim();
      if (!k) { setKeyMsg('키를 붙여넣고 저장을 눌러 줘!', 'warn'); return; }
      try { localStorage.setItem(LS.key, k); } catch (_) {}
      discoveredModels = null;
      updateMode();
      setKeyMsg('✅ 저장했어요! 이제 진짜 선생님이랑 대화할 수 있어.', 'ok');
      history = [];
      addNotice('🟢 AI 선생님과 연결됐어! 문제를 사진으로 찍어 올리거나, 말로 물어봐 😊');
      setTimeout(closeSettings, 700);
    });
    el.btnTestKey.addEventListener('click', () => {
      const k = el.keyInput.value.trim() || getKey();
      if (!k) { setKeyMsg('먼저 키를 붙여넣어 줘!', 'warn'); return; }
      testKey(k);
    });
    el.btnDelKey.addEventListener('click', () => {
      try { localStorage.removeItem(LS.key); } catch (_) {}
      discoveredModels = null;
      history = [];
      updateMode();
      el.keyInput.value = '';
      setKeyMsg('키를 지웠어요. 데모 모드로 돌아왔어.', 'warn');
    });

    // 화면 회전/크기 변화 → 다시 그리기는 필요 없지만 힌트를 갱신
    window.addEventListener('resize', () => updateHint());

    // iOS 사파리: 첫 터치 한 번으로 말하기 권한을 미리 풀어 둡니다.
    document.addEventListener('pointerdown', () => unlockSpeech(), { once: true, passive: true });
    // 화면을 꺼다 다시 켰을 때 멈춰 버린 소리를 다시 틉니다.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && 'speechSynthesis' in window) {
        try { if (speechSynthesis.paused) speechSynthesis.resume(); } catch (_) { /* noop */ }
      }
    });
  }

  function fileToJpeg(file, max) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        try {
          const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.naturalWidth * scale));
          c.height = Math.max(1, Math.round(img.naturalHeight * scale));
          const g = c.getContext('2d');
          g.fillStyle = '#fff';
          g.fillRect(0, 0, c.width, c.height);
          g.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.85).split(',')[1]);
        } catch (err) { reject(err); } finally { URL.revokeObjectURL(url); }
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image')); };
      img.src = url;
    });
  }

  /* ---------------- 설정 모달 ---------------- */
  function openSettings() {
    el.modal.hidden = false;
    el.keyInput.value = getKey();
    setKeyMsg(getKey() ? '저장된 키가 있어요. 바꾸려면 새 키를 붙여넣고 저장!' : '', '');
    setTimeout(() => { try { el.keyInput.focus(); el.keyInput.select(); } catch (_) {} }, 80);
  }
  function closeSettings() { el.modal.hidden = true; }
  function setKeyMsg(t, cls) {
    el.keyMsg.textContent = t;
    el.keyMsg.className = 'keymsg' + (cls ? ' ' + cls : '');
  }

  async function testKey(key) {
    setKeyMsg('연결해 보는 중…', '');
    try {
      const res = await fetchT(`${API}/models?key=${encodeURIComponent(key)}`, { method: 'GET' });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.error?.message || ('HTTP ' + res.status);
        throw new ApiError(res.status, msg, classify(res.status, msg));
      }
      const names = (data?.models || []).map(m => String(m.name || '').replace('models/', ''));
      const flash = names.filter(n => /^gemini-/i.test(n) && !NOT_FOR_TUTOR.test(n) && /flash/i.test(n));
      if (flash.length) setKeyMsg(`✅ 연결됐어요! 쓸 수 있는 모델: ${flash.slice(0, 4).join(', ')}`, 'ok');
      else if (names.length) setKeyMsg(`⚠️ 연결은 됐는데 쓸 수 있는 flash 모델이 안 보여요 (${names.slice(0, 3).join(', ')}). 키를 새로 만들어 볼까요?`, 'warn');
      else setKeyMsg('⚠️ 연결은 됐는데 쓸 수 있는 모델이 안 보여요. 키를 새로 만들어 볼까요?', 'warn');
    } catch (e) {
      if (e.kind === 'key') setKeyMsg('❌ 키가 맞지 않는 것 같아. 복사가 잘 됐는지 확인해 줄래?', 'err');
      else if (e.kind === 'network') setKeyMsg('❌ 인터넷이 끊긴 것 같아. 연결을 확인해 줘.', 'err');
      else setKeyMsg(`❌ 연결하지 못했어 (${e.status || '오류'}). 잠시 뒤에 다시 해 볼까?`, 'err');
    }
  }

  /* =========================================================
     8) 시작
     ========================================================= */
  function init() {
    sizeCanvas(el.ai, aiCtx);
    sizeCanvas(el.pen, penCtx);
    applyTheme(themeName);
    setTTS(ttsOn);
    setPenWidth();
    selectColor(theme().colors[penColor] ? penColor : 'yellow');
    bindPen();
    bindTouchGuards();
    bindZoomGuards();
    bindEvents();
    updateMode();
    updateHint();
    window.addEventListener('beforeunload', stopSpeech);

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { renderAI(); renderPen(); });
    }

    if (getKey()) {
      addBubble('teacher', '안녕 민국아! 나는 네 수학 선생님 별쌤이야 😊 문제를 사진으로 찍어 올리거나, 궁금한 걸 말로 물어봐!', { replay: false });    } else {
      addNotice('🟡 지금은 데모 모드야. 예시 문제 3개로 놀아 볼 수 있어. ⚙️ API 키를 넣으면 사진·말로 진짜 대화하는 선생님이 돼!');
      setTimeout(() => demoStart(0, { speak: false }), 420);
    }

    // 디버그용(테스트에서 상태 확인)
    window.__tutor = {
      get aiCount() { return aiCmds.length; },
      get queue() { return cmdQueue.length; },
      get strokes() { return strokes.length; },
      get mode() { return getKey() ? 'live' : 'demo'; },
      get busy() { return busy; },
      get theme() { return themeName; },
      get tts() {
        return {
          on: ttsOn, model: ttsModel, cache: ttsCache.size,
          ready: audioReady || audioCtxReady,
          ctx: audioCtx ? audioCtx.state : 'none',
          ctxPlaying: !!ctxSource,
          sec: (ctxSource && ctxSource.buffer) ? Math.round(ctxSource.buffer.duration * 100) / 100 : 0,
          playing: !!ctxSource || !!(audioEl && !audioEl.paused && audioEl.currentTime > 0),
          src: audioEl ? String(audioEl.src).slice(0, 5) : '',
          cause: ttsCause,
        };
      },
      get ttsSeq() { return ttsSeq; },
      speakNow: (t) => speak(t, { force: true }),
      get demo() { return { ...demoState }; },
      demoStart,
      snapshotLen() { return boardHasContent() ? snapshot().length : 0; },
    };
  }

  init();
})();
