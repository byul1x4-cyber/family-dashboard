"""tutor.js 의 Gemini 호출부(모델 폴백·503 재시도·사진 지원 모델 고르기·12초 타임아웃)를
떼어내 quickjs 로 실제 코드 그대로 돌려 보는 검사 스크립트.
실행: python3 tools/test_tutor_api.py
"""
import json
import pathlib
import sys

import quickjs

SRC = pathlib.Path(__file__).resolve().parent.parent / "js" / "tutor.js"
text = SRC.read_text(encoding="utf-8")


def between(start_marker, end_marker):
    i = text.index(start_marker)
    j = text.index(end_marker, i + len(start_marker))
    return text[i:j]


def consts():
    return between("  const W = 1000, H = 600, DPR = 2;", "  const $ = (s, r = document)")


parts = [consts()]
parts.append(between("  class ApiError extends Error {", "  function classify(status, msg) {"))
parts.append(between("  function classify(status, msg) {", "  function buildContents(userParts) {"))
parts.append(between("  function buildContents(userParts) {", "  async function requestOnce(model, contents, thinking) {"))
parts.append(between("  async function requestOnce(model, contents, thinking) {", "  function parseReply(raw) {"))
parts.append(between("  function parseReply(raw) {", "  let discoveredModels = null;"))
parts.append(between("  let discoveredModels = null;", "  async function callGemini(userParts) {"))
parts.append(between("  async function callGemini(userParts) {",
                     "  /* =========================================================\n     5) 대화 흐름"))

EXTRACTED = "\n\n".join(parts)

HARNESS_HEAD = r"""
let fetchLog = [];
let fetchScript = [];      // [{status, body}] 순서대로 소비, 없으면 마지막 반복
let fetchDefault = { status: 200, body: {} };
let lastBodies = [];       // generateContent 로 실제 보낸 본문
let lastSignal = null;
let slept = [];
let timers = [];
let cleared = [];
globalThis.setTimeout = (fn, ms) => { timers.push({ fn, ms }); return timers.length; };
globalThis.clearTimeout = (id) => { cleared.push(id); };
globalThis.AbortController = class { constructor() { this.signal = { aborted: false }; }
  abort() { this.signal.aborted = true; } };

const __ls = new Map();
globalThis.localStorage = {
  getItem: (k) => (__ls.has(k) ? __ls.get(k) : null),
  setItem: (k, v) => { __ls.set(k, String(v)); },
  removeItem: (k) => { __ls.delete(k); },
};

globalThis.fetch = async (url, opts) => {
  const model = (String(url).match(/models\/([^:?]+):generateContent/) || [])[1] || 'LIST';
  fetchLog.push(model);
  if (opts && opts.body) lastBodies.push(opts.body);
  if (opts && opts.signal) lastSignal = opts.signal;
  const step = fetchScript.length ? fetchScript.shift() : fetchDefault;
  if (step.hang) return new Promise(() => {});          // 응답 없음
  const body = step.body;
  return { ok: (step.status || 200) < 400, status: step.status || 200,
           json: async () => body };
};

const history = [];
const SYSTEM_PROMPT = 'sys';
// tutor.js 의 sleep 은 const 목록 밖에 있어 따로 흉내 냅니다(대기 시간 기록).
const sleep = (ms) => { slept.push(ms); return Promise.resolve(); };
const getKey = () => 'TESTKEY';
const navigator = { onLine: true };
const okBody = { candidates: [{ content: { parts: [{ text: '{"text":"좋아!","boardCommands":[]}' }] }, finishReason: 'STOP' }] };
const errBody = (msg) => ({ error: { message: msg } });
const IMG_ERR = 'Image input modality is not enabled for this model';
const IMG_PART = [{ text: '다 풀었어요' }, { inlineData: { mimeType: 'image/jpeg', data: 'AAAA' } }];
const reset = (script, def) => { fetchLog = []; lastBodies = []; discoveredModels = null; noImage.clear(); __ls.clear(); fetchScript = script || []; fetchDefault = def || { status: 200, body: okBody }; };
"""

SCENARIOS = r"""
const results = [];
function note(name, pass, detail) { results.push({ name, pass, detail }); }
const B = BASE_MODELS;

async function run() {
  // 0) 기본 모델 목록이 '사진을 받는' 순서대로 정리됐는지
  note('BASE_MODELS = 2.5-flash → flash-latest → 2.5-flash-lite → 2.0-flash',
    JSON.stringify(B) === JSON.stringify(['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']),
    B.join(','));
  note('BASE_MODELS all pass the tutor filter',
    B.every(n => /^gemini-/.test(n) && !NOT_FOR_TUTOR.test(n)), B.join(','));
  note('IMAGE_FIRST has no lite/text-only model',
    IMAGE_FIRST.indexOf('gemini-2.5-flash-lite') < 0 && IMAGE_FIRST[0] === 'gemini-2.5-flash', IMAGE_FIRST.join(','));

  // 1) 모든 모델이 503 — 재시도 후에도 실패하면 'server' 오류로 끝나는지
  reset();
  fetchDefault = { status: 503, body: errBody('The model is overloaded. High demand') };
  try { await callGemini([{ text: 'hi' }]); note('all-503 fail', false, 'no throw'); }
  catch (e) {
    note('all-503 fail', e.kind === 'server' && e.status === 503,
      'kind=' + e.kind + ' status=' + e.status + ' calls=' + fetchLog.length + ' ' + fetchLog.join(','));
    note('all-503 retried each model', fetchLog.length === B.length + 1,
      'calls=' + fetchLog.length + '/' + (B.length + 1) + ' (각 모델 1번 + 마지막 1회)');
    note('all-503 fell back to lite model',
      fetchLog.indexOf('gemini-2.5-flash-lite') >= 0, fetchLog.join(','));
  }

  // 2) 앞 두 모델은 503, 세 번째(lite)가 받아서 답하는지
  reset([{ status: 503, body: errBody('overloaded') }, { status: 503, body: errBody('overloaded') }]);
  fetchDefault = { status: 503, body: errBody('overloaded') };
  fetchScript.push({ status: 200, body: okBody });
  try {
    const r = await callGemini([{ text: 'hi' }]);
    note('lite answers after 503', r.model === 'gemini-2.5-flash-lite' && r.text === '좋아!',
      'model=' + r.model + ' calls=' + fetchLog.length);
  } catch (e) { note('lite answers after 503', false, 'threw ' + e.kind); }

  // 3) 429 → 400ms 쉬고 다음 모델로 넘어가 성공
  reset([{ status: 429, body: errBody('Resource has been exhausted (quota)') }, { status: 200, body: okBody }]);
  try {
    const r = await callGemini([{ text: 'hi' }]);
    const waited = slept.filter(ms => ms >= 300 && ms <= 500).length;
    note('429 retry then ok', r.model === B[1] && fetchLog.length === 2 && waited >= 1,
      'model=' + r.model + ' calls=' + fetchLog.length + ' waits=' + waited);
  } catch (e) { note('429 retry then ok', false, 'threw ' + e.kind); }

  // 4) [IMG_8633] 사진을 못 받는 모델이 400 Image input modality → 즉시 다음 모델로
  reset();
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (/:generateContent/.test(String(url))) {
      const model = (String(url).match(/models\/([^:?]+):generateContent/) || [])[1];
      fetchLog.push(model);
      if (opts && opts.body) lastBodies.push(opts.body);
      if (model === 'gemini-2.5-flash') {
        return { ok: false, status: 400, json: async () => ({ error: { message: IMG_ERR } }) };
      }
      return { ok: true, status: 200, json: async () => okBody };
    }
    fetchLog.push('LIST');
    return { ok: true, status: 200, json: async () => ({ models: [] }) };
  };
  let r4 = null, e4 = null;
  try { r4 = await callGemini(IMG_PART); } catch (e) { e4 = e; }
  globalThis.fetch = origFetch;
  note('image 400 skips to next model', !!r4 && r4.model === 'gemini-flash-latest' && e4 === null,
    r4 ? 'model=' + r4.model + ' log=' + fetchLog.join(',') : 'threw ' + (e4 && e4.message));
  note('image 400 remembers noImage model', noImage.has('gemini-2.5-flash'), Array.from(noImage).join(','));
  note('image request really carries inlineData',
    lastBodies.length > 0 && lastBodies[0].indexOf('inlineData') >= 0, 'bodies=' + lastBodies.length);

  // 5) 오염된 lastGoodModel(사진을 못 받는 lite)이 있어도 사진 질문은 '사진 보는 모델'부터
  reset([{ status: 400, body: errBody(IMG_ERR) }]);
  localStorage.setItem('tutor.lastGoodModel', 'gemini-2.5-flash-lite');
  try { await callGemini(IMG_PART); } catch (e) { /* noop */ }
  note('image question starts from gemini-2.5-flash', fetchLog[0] === 'gemini-2.5-flash', fetchLog.join(','));
  note('image question avoids lite before flash',
    fetchLog.indexOf('gemini-2.5-flash-lite') < 0 || fetchLog.indexOf('gemini-2.5-flash-lite') > fetchLog.indexOf('gemini-2.5-flash'),
    fetchLog.join(','));

  // 6) 글 질문은 lastGoodModel 을 그대로 먼저 쓴다(빠른 응답 유지)
  reset();
  localStorage.setItem('tutor.lastGoodModel', 'gemini-2.0-flash');
  await callGemini([{ text: '안녕' }]);
  note('text question keeps lastGood first', fetchLog[0] === 'gemini-2.0-flash', fetchLog.join(','));

  // 7) 모든 모델이 사진을 못 받으면 'model' 오류로 끝나고(무한 루프 없이) 모델 수만큼만 부르고,
  //    오염된 lastGoodModel 도 지워집니다.
  reset();
  localStorage.setItem('tutor.lastGoodModel', 'gemini-2.0-flash');
  fetchDefault = { status: 400, body: errBody(IMG_ERR) };
  try { await callGemini(IMG_PART); note('all image-unsupported ends', false, 'no throw'); }
  catch (e) {
    const gen = fetchLog.filter(x => x !== 'LIST');
    note('all image-unsupported ends', e.kind === 'model', 'kind=' + e.kind + ' calls=' + fetchLog.join(','));
    note('all image-unsupported tried each model once', gen.length === B.length, 'calls=' + gen.length + '/' + B.length);
    note('image 400 clears lastGoodModel', localStorage.getItem('tutor.lastGoodModel') === null,
      'saved=' + localStorage.getItem('tutor.lastGoodModel'));
  }

  // 8) 404 → ListModels 로 받은 모델 중 '글자 전용·그림·음성'은 버리고 flash/pro 만
  reset();
  fetchDefault = { status: 404, body: errBody('models/xxx is not found for API version v1beta') };
  globalThis.fetch = async (url, opts) => {
    if (/:generateContent/.test(String(url))) return origFetch(url, opts);
    fetchLog.push('LIST');
    return { ok: true, status: 200, json: async () => ({ models: [
      { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-flash-preview-09', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/imagen-4.0', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemma-3-27b-it', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/learnlm-2.0-flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-flash-native-audio-dialog', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-flash-image', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-2.5-computer-use-preview-10-2025', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/text-embedding-004', supportedGenerationMethods: ['generateContent'] },
    ] }) };
  };
  try { await callGemini([{ text: 'hi' }]); } catch (e) { /* 404 끝 */ }
  globalThis.fetch = origFetch;
  const found = discoveredModels || [];
  const banned = ['gemini-embedding-001', 'imagen-4.0', 'gemma-3-27b-it', 'learnlm-2.0-flash',
    'gemini-2.5-flash-preview-tts', 'gemini-2.5-flash-native-audio-dialog', 'gemini-2.5-flash-image',
    'gemini-2.5-computer-use-preview-10-2025', 'text-embedding-004'];
  note('ListModels used', fetchLog.filter(x => x === 'LIST').length >= 1, 'log=' + fetchLog.join(','));
  note('discovered drops text/gemma/tts/audio/image/embedding',
    banned.every(n => found.indexOf(n) < 0), 'found=' + found.join(','));
  note('discovered keeps flash/pro/preview',
    found.indexOf('gemini-2.5-pro') >= 0 && found.indexOf('gemini-2.0-flash') >= 0 && found.indexOf('gemini-2.5-flash-preview-09') >= 0,
    found.join(','));

  // 9) fetchT 타임아웃 — 12초 타이머가 걸리고, 중단되면 kind='timeout'
  timers = []; cleared = []; lastSignal = null;
  const savedFetch = globalThis.fetch;
  globalThis.fetch = async (url, opts) => { lastSignal = opts && opts.signal; throw { name: 'AbortError' }; };
  try { await fetchT('https://x/y'); note('fetchT timeout', false, 'no throw'); }
  catch (e) {
    note('fetchT timeout', e.kind === 'timeout' && e.status === 0, 'kind=' + e.kind);
    note('fetchT 12s timer', timers.length === 1 && timers[0].ms === 12000, 'ms=' + (timers[0] && timers[0].ms));
    note('fetchT passes signal', !!lastSignal, 'signal=' + !!lastSignal);
    note('fetchT clears timer', cleared.length === 1, 'cleared=' + cleared.length);
  }
  globalThis.fetch = savedFetch;

  // 10) 사진 없는 400 은 다른 모델로 넘어가는지 (무한 루프 없이 끝나는지)
  reset([], { status: 400, body: errBody('invalid argument') });
  try { await callGemini([{ text: 'hi' }]); note('400 falls through', false, 'no throw'); }
  catch (e) { note('400 falls through', fetchLog.length === B.length, 'calls=' + fetchLog.length + ' kind=' + e.kind); }

  // 11) buildContents — history 를 -16 으로 자를 때 첫 턴이 model 이면 400
  //    ('First turn must be user'). 첫 턴은 반드시 user, 역할은 꼭 번갈아야 합니다.
  history.length = 0;
  for (let i = 0; i < 10; i++) {
    history.push({ role: 'user', parts: [{ text: 'q' + i }, { inlineData: { mimeType: 'image/jpeg', data: 'AAA' + i } }] });
    history.push({ role: 'model', parts: [{ text: 'a' + i }] });
  }
  const c1 = buildContents([{ text: '다 풀었어요' }]);
  note('buildContents first turn is user', c1[0].role === 'user', 'first=' + c1[0].role + ' n=' + c1.length);
  note('buildContents last turn is the new user',
    c1[c1.length - 1].role === 'user' && c1[c1.length - 1].parts[c1[c1.length - 1].parts.length - 1].text === '다 풀었어요',
    JSON.stringify(c1[c1.length - 1].parts));
  let alt = true;
  for (let i = 1; i < c1.length; i++) if (c1[i].role === c1[i - 1].role) alt = false;
  note('buildContents alternates roles', alt, c1.map(m => m.role[0]).join(''));
  note('buildContents keeps only last image',
    JSON.stringify(c1).split('"inlineData"').length - 1 === 1, 'images=' + (JSON.stringify(c1).split('"inlineData"').length - 1));

  // 같은 역할이 연달아 있는 history 도 한 턴으로 합쳐 교대로 만듭니다.
  history.length = 0;
  history.push({ role: 'user', parts: [{ text: 'a' }] });
  history.push({ role: 'user', parts: [{ text: 'b' }] });
  history.push({ role: 'model', parts: [{ text: 'c' }] });
  history.push({ role: 'user', parts: [{ text: 'd' }] });
  const c2 = buildContents([{ text: 'e' }]);
  let alt2 = true;
  for (let i = 1; i < c2.length; i++) if (c2[i].role === c2[i - 1].role) alt2 = false;
  note('buildContents merges same-role turns', alt2 && c2[0].role === 'user' && c2[c2.length - 1].role === 'user',
    c2.map(m => m.role[0] + ':' + m.parts.length).join(' '));
  history.length = 0;
}

(async () => { try { await run(); } catch (e) { results.push({ name: 'harness crash', pass: false, detail: String(e) }); }
  globalThis.__results = results; globalThis.__done = true; })();
"""

ctx = quickjs.Context()
ctx.eval(HARNESS_HEAD + "\n" + EXTRACTED + "\n" + SCENARIOS)
for _ in range(200000):
    if ctx.eval("typeof __done !== 'undefined' && __done"):
        break
    ctx.execute_pending_job()
res = ctx.eval("JSON.stringify(__results)")
rows = json.loads(res)
ok = True
for r in rows:
    print(("PASS  " if r["pass"] else "FAIL  ") + r["name"] + "  —  " + str(r["detail"]))
    ok = ok and r["pass"]
print("\n" + ("ALL PASS" if ok else "SOME FAILED"))
sys.exit(0 if ok else 1)
