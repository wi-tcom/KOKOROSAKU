// AI動作の調整 → ②キャラクター編集 (SAKU β.13 L12; Owner 結果 364, D-1〜D-11; 統括 2026-10-22 案 Y).
//
// 「この内容でキャラクター編集を開く」 writes nothing. The Character the tuning made is checked against the adopted Schema
// first (D-10): an error the tuning added stops it there, with the field. Otherwise the row's own Character is handed to ②
// as the opened Character (so ② sees the tuning as an unsaved change, I-1), and the tuned Character travels beside it under
// its own key. ② takes the tuned Character into its form. A field ② shows no input for still travels in the form (its
// `unified` part, unified-authoring.mjs fromUnifiedCharacter), so ②'s own save keeps it and leaving without saving drops
// it (案 Y, 統括 2026-10-22); ② only names those fields in its notice (T-4). Nothing here touches the list or the
// Workspace: the save is ②'s, through its own path (D-1).

export const TUNING_HANDOFF_KEY = "saku.desktop.pendingTuning";
export const TUNING_SCHEMA_REFUSED = "TUNING_SCHEMA_REFUSED";

const errorKey = error => `${error?.path ?? ""}|${error?.keyword ?? ""}|${error?.message ?? ""}`;
/**
 * D-10: the Schema errors the tuning added, or null. An error the row already had is not the tuning's (② refuses the save
 * for it as it always did); only what the tuning made wrong stops the tuning.
 */
export function tuningSchemaRefusal(originalErrors, tunedErrors) {
  const before = new Set((originalErrors || []).map(errorKey));
  const added = (tunedErrors || []).filter(error => !before.has(errorKey(error)));
  return added.length ? { code: TUNING_SCHEMA_REFUSED, errors: added } : null;
}

const identityOf = character => ({ id: String(character?.identity?.character_id ?? ""), revision: String(character?.identity?.character_revision ?? "") });

/** Put the tuned Character beside the hand-off of the row's own Character (① and ⑤ → ②). */
// 結果 420 (統括 2026-10-24): openOnly — a field ⑤ cannot take a text for; ② opens on the row's own Character at that field.
export function storeTuningHandoff(storage, { original, tuned, itemId, fields, openOnly = false }) {
  const { id, revision } = identityOf(original);
  storage.setItem(TUNING_HANDOFF_KEY, JSON.stringify({ character_id: id, character_revision: revision, item_id: String(itemId || ""), fields: [...fields], tuned, open_only: openOnly === true }));
}

/**
 * ② takes the tuning once (the key is removed whatever it holds). It is taken only for the Character ② opened: the same
 * Character ID and revision, and a tuned Character of the same Character ID. Anything else is dropped, not guessed at.
 */
export function takeTuningHandoff(storage, opened) {
  let raw = null;
  try { raw = storage.getItem(TUNING_HANDOFF_KEY); storage.removeItem(TUNING_HANDOFF_KEY); } catch { return null; }
  if (!raw) return null;
  let held;
  try { held = JSON.parse(raw); } catch { return null; }
  const { id, revision } = identityOf(opened);
  if (!held || !id || held.character_id !== id || held.character_revision !== revision) return null;
  if (identityOf(held.tuned).id !== id || !Array.isArray(held.fields) || held.fields.some(field => typeof field !== "string" || !field)) return null;
  return { tuned: held.tuned, itemId: String(held.item_id || ""), fields: held.fields, openOnly: held.open_only === true };
}

/** The tuned fields ② shows no input for (named in its notice, T-4), in the order they were tuned. */
// β.14 C-4・C-8 B-1 (結果 1357): ② edits these lists in its own row editors (「必ず守ること」「人に任せる条件」), outside the
// field map; a tuning that adds a row to them has an input in ②.
export const ROW_EDITOR_PATHS = Object.freeze(["character_core.hard_invariants", "character_core.human_handoff_conditions"]);
// β.14 C-5 (統括② の照らし 2026-12-04): ② shows these two lists in chapter 5 (frozen-ia-ui listControl), outside the field
// map; a tuning of them has an input in ②, so the notice does not say it has none.
export const LIST_EDITOR_PATHS = Object.freeze(["character_core.expressive_range.allowed_variation", "character_core.expressive_range.prohibited_drift"]);

export function fieldsWithoutInput(fields, formPaths) {
  const onForm = new Set(formPaths || []);
  return (fields || []).filter(field => !onForm.has(field));
}

/** β.14 C-5 (Owner 結果 1357, 案 C): what the tuning changed, field by field, for ②'s list under the notice and the marks.
 *  A text gives { field, kind: "TEXT", before, after }. A list gives { field, kind: "ADDED", added }: only the values the
 *  tuning added. A row list (ROW_EDITOR_PATHS) gives the added rows' text and their ids. A field that did not change is
 *  left out; a list that changed without a new value is shown as a text. */
export function tunedChanges(opened, tuned, fields) {
  const at = (object, path) => String(path).split(".").reduce((node, key) => node == null ? undefined : node[key], object);
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  const text = value => value == null ? "" : typeof value === "string" ? value : Array.isArray(value) ? value.map(text).join(" / ") : JSON.stringify(value);
  const changes = [];
  for (const field of [...new Set(fields || [])]) {
    const before = at(opened, field), after = at(tuned, field);
    if (same(before, after)) continue;
    if (Array.isArray(after)) {
      const prior = Array.isArray(before) ? before : [];
      if (ROW_EDITOR_PATHS.includes(field)) {
        const ids = new Set(prior.map(row => row?.id));
        const rows = after.filter(row => row && typeof row === "object" && !ids.has(row.id));
        if (rows.length) { changes.push({ field, kind: "ADDED", added: rows.map(row => text(row.statement ?? row.trigger)), ids: rows.map(row => String(row.id)) }); continue; }
      } else {
        const seen = new Set(prior.map(value => JSON.stringify(value)));
        const added = after.filter(value => !seen.has(JSON.stringify(value)));
        if (added.length) { changes.push({ field, kind: "ADDED", added: added.map(text) }); continue; }
      }
    }
    changes.push({ field, kind: "TEXT", before: text(before), after: text(after) });
  }
  return changes;
}
