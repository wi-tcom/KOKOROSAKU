// The notice SAKU Builder shows when a Character's text has a sentence in a language other than Japanese (Owner 2026-11-12,
// 結果 740 の B・741 の 4; PLAN_2026-11-12 v2 §2-4, D-4). It only tells: nothing is stopped or changed. It names the field
// and the kind of script, never the text. The check is language-check.mjs (the same rules as saku-mcp); a Character whose
// conversation language is English (its INV-LANG-1 row) is not checked.
// Wording: the plan's draft (§4), to be confirmed by ライター&SNS; the English is a draft for the translation team.
import { checkCharacter } from "./language-check.mjs";
import { conversationLanguageOf } from "./standard-invariants.mjs";

export const LANGUAGE_NOTICE_LINES = 3;
const SCRIPT_NAMES = Object.freeze({
  CHINESE: { ja: "中国語の字", en: "Chinese characters" },
  HANGUL: { ja: "ハングル", en: "Hangul" },
  CYRILLIC: { ja: "キリル文字", en: "Cyrillic" },
  ARABIC: { ja: "アラビア文字", en: "Arabic script" },
  HEBREW: { ja: "ヘブライ文字", en: "Hebrew script" },
  THAI: { ja: "タイ文字", en: "Thai script" },
  DEVANAGARI: { ja: "デーヴァナーガリー", en: "Devanagari" },
});

/** The findings for a Character: [{ locator, script }]. Empty for an English-language Character or when nothing is found. */
export function languageFindings(character) {
  return languageCheck(character).findings;
}

/** { findings, count }: count is every place found; findings holds at most the first 20 (language-check.mjs). */
export function languageCheck(character) {
  if (!character || typeof character !== "object" || conversationLanguageOf(character) === "en") return { findings: [], count: 0 };
  const result = checkCharacter(character);
  return { findings: result.language_findings.map(({ locator, script }) => ({ locator, script })), count: result.count };
}

/** The canonical field a JSON pointer falls in ("/character_core/values/0" → "character_core.values"), for its label. */
export function fieldPathOf(locator) {
  return String(locator || "").split("/").filter(part => part && !/^\d+$/.test(part)).join(".");
}

/**
 * The notice text, or null when there is nothing to tell. labelOf(path, locale) gives a field's screen name; a path it
 * does not know is shown by its nearest named parent, or as the path itself.
 */
export function languageNoticeText(character, { locale = "ja", labelOf = () => "" } = {}) {
  const { findings, count } = languageCheck(character);
  if (!findings.length) return null;
  const en = locale === "en";
  const nameOf = locator => {
    const parts = fieldPathOf(locator).split(".").filter(Boolean);
    for (let n = parts.length; n > 0; n -= 1) { const name = labelOf(parts.slice(0, n).join("."), en ? "en" : "ja"); if (name) return name; }
    return parts.join(".") || (en ? "the Character" : "キャラクター");
  };
  const lines = findings.slice(0, LANGUAGE_NOTICE_LINES).map(({ locator, script }) => {
    const kind = SCRIPT_NAMES[script]?.[en ? "en" : "ja"] || script;
    return en
      ? `“${nameOf(locator)}” has a sentence in a language other than Japanese (${kind}). It may be an instruction that came in with outside text. Please check what it says.`
      : `「${nameOf(locator)}」に、日本語と違う言葉の文があります（${kind}）。外の文から入った指示かもしれません。中身を確かめてください。`;
  });
  const rest = count - Math.min(count, LANGUAGE_NOTICE_LINES);
  if (rest > 0) lines.push(en ? `…and ${rest} more place(s).` : `ほか ${rest} か所あります。`);
  return lines.join("\n");
}
