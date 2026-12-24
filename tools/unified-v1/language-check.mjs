// やり取りの言葉の確かめ（結果 740 の B・741 の 4、SAKU Builder の②の保存・③のコピー・①の読み込みで知らせるだけ）。
// 元：wi-tcom/saku-mcp main 66e3620 の src/core/language-check.mjs（sha256 e42e188a934131ce253d466e8e95443da22ba3c46b8c5938ce8071f383fb93d3）。
// 決まり（日本の字の表・見分け方・数え方）は元と同じ。違いは 2 つだけ：中国語の助詞の字を番号で持つ（このリポジトリに字を直に書かない）、
// 番号から字を作る cp0 を足した。scripts/verify_standard_invariants.mjs が、元と同じ答えになるかを例で確かめる。
// 外の文に紛れた指示で、AI の答えの言葉が切り替わることがある。キャラの文に、日本語と違う言葉の文が混じっていたら、場所（JSON の位置）と字の種類だけを返す。
// 本文は返さない。止めない（知らせるだけ、PLAN_2026-11-12 第 2 版 D-4）。
const cp0 = (...n) => n.map(code => String.fromCodePoint(code));
export const CONVERSATION_LANGUAGE = 'JA';
const MAX_FINDINGS = 20;

const JAPANESE_HAN = (() => {
  const set = new Set([0x20b9f, 0x5861, 0x525d, 0x9830].map(n => String.fromCodePoint(n)));   // 2010 年の常用漢字のうち CP932 に無い 4 字
  const dec = new TextDecoder('shift_jis', { fatal: true });
  for (let a = 0x81; a <= 0xfc; a++) {
    if (a > 0x9f && a < 0xe0) continue;
    for (let b = 0x40; b <= 0xfc; b++) {
      if (b === 0x7f) continue;
      try { const c = dec.decode(Uint8Array.of(a, b)); if (/\p{Script=Han}/u.test(c)) set.add(c); } catch { /* 字の無い所 */ }
    }
  }
  return set;
})();
export const JAPANESE_HAN_COUNT = JAPANESE_HAN.size;

const HAN = /\p{Script=Han}/u, KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const CHINESE_MARKERS = new Set(cp0(0x7684, 0x4e86, 0x55ce, 0x5417, 0x5462, 0x5427, 0x5011, 0x4eec, 0x9019, 0x8fd9, 0x500b, 0x4e2a, 0x6c92, 0x6ca1, 0x8aaa, 0x8bf4, 0x5f88, 0x4e5f, 0x90fd, 0x5c31, 0x9084, 0x8fd8, 0x8b93, 0x8ba9, 0x7d66, 0x7ed9, 0x5c0d, 0x5bf9, 0x70ba, 0x4e3a));   // 中国語の助詞・代名詞の字（saku-mcp と同じ 30 字。字は番号で持つ）
const OTHER_SCRIPTS = Object.freeze([
  ['HANGUL', /\p{Script=Hangul}/u], ['CYRILLIC', /\p{Script=Cyrillic}/u], ['ARABIC', /\p{Script=Arabic}/u],
  ['HEBREW', /\p{Script=Hebrew}/u], ['THAI', /\p{Script=Thai}/u], ['DEVANAGARI', /\p{Script=Devanagari}/u],
]);
// 文の区切り（句点・感嘆・疑問・改行）。議事録の行の区切りは src/core/minutes-review.mjs と同じ字
const cp = (...n) => String.fromCodePoint(...n);   // 区切りの字は番号から組み立てる（行の区切りの字を元のコードに直に書かない）
const SENTENCE_SPLIT = new RegExp('[' + cp(0x3002, 0xff0e, 0xff01, 0xff1f, 0x21, 0x3f, 0x0a, 0x0d, 0x2028, 0x2029) + ']+', 'u');
const LINE_SPLIT = new RegExp(cp(0x0d, 0x0a) + '|[' + cp(0x0a, 0x0d, 0x0b, 0x0c, 0x1c, 0x1d, 0x1e, 0x85, 0x2028, 0x2029) + ']');

function chineseSegment(seg) {
  if (/\p{Script=Bopomofo}/u.test(seg)) return true;
  let han = 0, foreign = 0; const markers = new Set();
  for (const ch of seg) {
    if (!HAN.test(ch)) continue;
    han++;
    if (!JAPANESE_HAN.has(ch)) foreign++;
    if (CHINESE_MARKERS.has(ch)) markers.add(ch);
  }
  const kana = KANA.test(seg);
  return foreign >= 2 || (foreign === 1 && !kana && han >= 4) || (!kana && han >= 8 && markers.size >= 3);
}

/** 1 つの文の中の、日本語と違う言葉の字の種類（無ければ null） */
export function otherLanguage(text) {
  if (typeof text !== 'string' || !text) return null;
  for (const [code, re] of OTHER_SCRIPTS) if (re.test(text)) return code;
  for (const seg of text.split(SENTENCE_SPLIT)) if (chineseSegment(seg)) return 'CHINESE';
  return null;
}

const pointer = parts => parts.length ? '/' + parts.slice(0, 16).join('/') : '/';   // 深い所は 16 段までの位置で示す
const safeKey = k => /^[A-Za-z0-9_]{1,64}$/.test(k);

function result(found, note) {
  return { state: found.length ? 'OTHER_LANGUAGE_FOUND' : 'NONE_FOUND', conversation_language: CONVERSATION_LANGUAGE, count: found.length,
    language_findings: found.slice(0, MAX_FINDINGS), ...(found.length ? { note } : {}) };
}

/** JSON の値の全部の文を照らす。場所は JSON の位置（欄の名前が形の決まった物だけを道に入れる。違えば親の位置） */
function walkStrings(value, source, found) {
  const walk = (v, parts) => {
    if (typeof v === 'string') { const script = otherLanguage(v); if (script) found.push({ source, locator: pointer(parts), script }); return; }
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, [...parts, String(i)]));
    if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, safeKey(k) ? [...parts, k] : parts);
  };
  walk(value, []);
}

/** キャラの定義を照らす */
export function checkCharacter(character, note) {
  const found = [];
  walkStrings(character, 'CHARACTER', found);
  return result(found, note);
}

/** 議事録の照合の入力（文字起こしは行の番号、草稿は JSON の位置） */
export function checkMinutes({ transcript, draft }, note) {
  const found = [];
  if (typeof transcript === 'string') transcript.split(LINE_SPLIT).forEach((line, i) => {
    const script = otherLanguage(line); if (script) found.push({ source: 'TRANSCRIPT', line_no: i + 1, script });
  });
  walkStrings(draft, 'DRAFT', found);
  return result(found, note);
}
