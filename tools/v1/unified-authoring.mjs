// Unified V1 authoring for the V1-baseline Builder.
//
// The Builder's screen model and the adopted Character model are different
// shapes. This module is the only place where they meet, and it is a declared
// contract rather than a scattering of assignments: every entry names the
// Builder field, the Canonical field, and why that pairing is legitimate.
//
// Two rules govern what may appear here.
//
//  1. A pairing is allowed only when the Canonical schema itself already names
//     the concept — `expression_semantics.first_person` for the Builder's
//     一人称, `identity.display_name` for キャラクター名. Nothing is paired to
//     preserve an old field for its own sake.
//  2. Everything else the Builder collects is listed in NON_CANONICAL_FORM_PATHS
//     and never reaches the Character. AMU runtime configuration, MACHI
//     assignment and occupation source data are authoring aids on this screen,
//     not Character content.
//
// Editing merges onto the Character that was handed in, so Canonical content
// this screen does not author — seat responsibilities, deliberation contract,
// anything a future revision adds — survives an import → edit → export round
// trip instead of being silently dropped.

import {
  UNIFIED_SCHEMA_V1,
  SEAT_FUNCTIONS,
  SEAT8_FUNCTION,
  FRONT_POST_RESOLUTION,
  INPUT_INTEGRITY_STATEMENT,
  SEAT_RESPONSIBILITIES,
  blankUnifiedCharacter,
  validateUnifiedV1,
  isUnifiedV1,
} from "../unified-v1/unified-schema-v1.mjs";
import { DECISION_IDS, orderHardInvariants } from "../unified-v1/standard-invariants.mjs";

export { UNIFIED_SCHEMA_V1, validateUnifiedV1, isUnifiedV1 };

// ── the declared contract ────────────────────────────────────────────────────
// `form` is the Builder's own path, `canonical` the Unified V1 path, `basis`
// the reason the pairing is permitted. `kind` is "text" or "list".

export const AUTHORITATIVE_FIELD_MAP = Object.freeze([
  { form: "meta.name", canonical: "identity.display_name", kind: "text", basis: "Canonical names this field display_name; the Builder calls it キャラクター名." },
  { form: "meta.slug", canonical: "identity.character_id", kind: "text", basis: "Canonical character_id; the Builder's slug is the same identifier." },
  { form: "meta.version", canonical: "identity.character_revision", kind: "text", basis: "Canonical character_revision." },
  { form: "meta.field", canonical: "character_core.character_role", kind: "text", basis: "Canonical character_role; the Builder's 主な活動分野 is the role this Character holds." },
  { form: "identity.value", canonical: "purpose.primary_value", kind: "text", basis: "Canonical primary_value; the Builder's 提供価値." },
  { form: "persona_rationale.core_thesis", canonical: "purpose.summary", kind: "text", basis: "Canonical purpose.summary; the Builder's 設計の芯 is the statement of what this Character is for." },
  { form: "identity.target_users", canonical: "purpose.target_users", kind: "list", basis: "Canonical target_users, same name." },
  { form: "identity.out_of_scope", canonical: "purpose.non_goals", kind: "list", basis: "Canonical non_goals; the Builder's 対応しない領域 is the same exclusion list." },
  { form: "persona_rules.values", canonical: "character_core.values", kind: "list", basis: "Canonical character_core.values, same name." },
  { form: "identity.first_person", canonical: "expression_semantics.first_person", kind: "text", basis: "Canonical expression_semantics.first_person, same name." },
  { form: "identity.address_style", canonical: "expression_semantics.address_style", kind: "text", basis: "Canonical address_style, same name." },
  { form: "identity.age_expression", canonical: "expression_semantics.age_expression", kind: "text", basis: "Canonical age_expression, same name." },
  { form: "identity.voice", canonical: "expression_semantics.voice", kind: "text", basis: "Canonical voice, same name." },
  { form: "persona_rules.preferred_questions", canonical: "expression_semantics.preferred_questions", kind: "list", basis: "Canonical preferred_questions, same name." },
  { form: "persona_rules.uncertainty_expression", canonical: "expression_semantics.uncertainty_expression", kind: "text", basis: "Canonical uncertainty_expression, same name." },
  { form: "persona_rules.error_apology", canonical: "expression_semantics.error_correction_rule", kind: "text", basis: "Canonical error_correction_rule; the Builder's エラー時の謝罪 is that rule." },
  { form: "persona_rules.close_style", canonical: "expression_semantics.closing_rule", kind: "text", basis: "Canonical closing_rule; the Builder's 会話の閉じ方." },
  { form: "unified.interaction_tendencies.encouragement", canonical: "expression_semantics.interaction_tendencies.encouragement", kind: "text", basis: "The adopted Schema defines this optional interaction tendency." },
  { form: "unified.interaction_tendencies.rapport", canonical: "expression_semantics.interaction_tendencies.rapport", kind: "text", basis: "The adopted Schema defines this optional interaction tendency." },
  { form: "unified.interaction_tendencies.metaphor", canonical: "expression_semantics.interaction_tendencies.metaphor", kind: "text", basis: "The adopted Schema defines this optional interaction tendency." },
  { form: "unified.interaction_tendencies.scaffolding", canonical: "expression_semantics.interaction_tendencies.scaffolding", kind: "text", basis: "The adopted Schema defines this optional interaction tendency." },
  { form: "unified.appearance", canonical: "expression_semantics.presentation_intent.appearance", kind: "text", basis: "The adopted Schema defines appearance as optional presentation intent." },
]);

// Collected by the Builder, never written into the Character. AMU runtime
// configuration, MACHI assignment, occupation source data and authoring aids.
export const NON_CANONICAL_FORM_PATHS = Object.freeze([
  "meta.operation_class", "meta.operator_company", "meta.responsible_human",
  "identity.appearance",
  "persona_rules.forbidden_words", "persona_rules.memory_policy",
  "layer0", "role_source", "mission", "activity", "charback",
  "organization_participation", "saku", "_test",
]);

export const AXIS_KEYS = Object.freeze([
  "a_motif", "b_companion_domain", "c_intelligence_vector", "d_socratic_angle",
  "e_vocabulary_tone", "f_acknowledgement", "g_pulse", "h_tactile",
  "i_thinking_pause_ms", "j_theme_color", "k_whitespace_percent",
  "l_weathering_presentation", "m_error_narrative", "n_crystallization", "o_closing",
]);

// Areas the Builder screen authors directly in Canonical shape, because the V1
// form had no equivalent to translate from.
export function blankUnifiedExtras() {
  return {
    work_modes: [],
    interaction_tendencies: { encouragement: "", rapport: "", metaphor: "", scaffolding: "" },
    appearance: "",
    allowed_variation: [],
    prohibited_drift: [],
    hard_invariants: [],
    human_handoff_conditions: [],
    axes: Object.fromEntries(AXIS_KEYS.map(key => [key, ""])),
    seat8_expected_human_contribution: [],
    seat8_handoff_question_requirements: [],
    seat8_handoff_material_requirements: [],
    must_preserve_refs: [],
    prohibited_drift_refs: [],
    continuity_refs: [],
  };
}

const clone = value => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));

function getPath(source, path) {
  return path.split(".").reduce((node, key) => (node == null ? undefined : node[key]), source);
}

function setPath(target, path, value) {
  const parts = path.split(".");
  let node = target;
  for (const key of parts.slice(0, -1)) {
    if (node[key] == null || typeof node[key] !== "object") node[key] = {};
    node = node[key];
  }
  node[parts[parts.length - 1]] = value;
}

// Holds nothing a person would see as content: absent, whitespace, or an empty list.
const isEmptyValue = value => value === undefined || value === null
  || (Array.isArray(value) ? value.every(isEmptyValue) : typeof value === "string" && value.trim() === "");

// The optional objects a mapped field sits in. The adopted schema refuses them empty, so one goes with its last field.
const OPTIONAL_CONTAINERS = new Set([
  "expression_semantics",
  "expression_semantics.interaction_tendencies",
  "expression_semantics.presentation_intent",
]);

/** Take out a field the author emptied, then the optional objects it leaves empty. A required field is left missing, for the check to name. */
function clearPath(target, path) {
  const parts = path.split(".");
  const key = parts.pop();
  const parent = parts.length ? getPath(target, parts.join(".")) : target;
  if (!parent || typeof parent !== "object" || isEmptyValue(parent[key])) return;
  delete parent[key];
  while (parts.length && OPTIONAL_CONTAINERS.has(parts.join("."))) {
    const containerPath = parts.join(".");
    if (Object.keys(getPath(target, containerPath)).length) break;
    const name = parts.pop();
    delete (parts.length ? getPath(target, parts.join(".")) : target)[name];
  }
}

const asList = value => {
  if (Array.isArray(value)) return value.map(item => String(item).trim()).filter(Boolean);
  const text = String(value == null ? "" : value).trim();
  if (!text) return [];
  return text.split(/[\n,、]/).map(item => item.trim()).filter(Boolean);
};

/** One list the screen shows whole: absent stays as the base had it, entries are written, and a list with nothing left is taken out (結果 1844). */
function applyList(target, path, raw, list = asList(raw)) {
  if (raw === undefined || raw === null) return;
  if (list.length) setPath(target, path, list);
  else clearPath(target, path);
}

// A revision the Owner can tell apart from the one they opened. Editing never
// writes over the source Character; it produces the next revision of it.
export function nextRevision(current) {
  const text = String(current || "").trim();
  const match = /^(\d+)\.(\d+)\.(\d+)(.*)$/.exec(text);
  if (!match) return text ? `${text}+1` : "0.1.0-draft";
  return `${match[1]}.${Number(match[2]) + 1}.0`;
}

/**
 * The revision a save of ② gives when the same Character already has revisions (β.14, 2026-12-23): the next one
 * above the highest of them and of the one opened, so a save never takes a revision in use. Opening 1.0.0 while
 * 1.1.0 exists gave 1.1.0 again: a second row of 1.1.0 in ①, and revisions/1.1.0.json written over.
 * With nothing above the opened one it is nextRevision(current), as before. Revisions not in the x.y.z form are
 * only compared for being equal.
 */
export function nextFreeRevision(current, taken = []) {
  const parse = text => { const match = /^(\d+)\.(\d+)\.(\d+)/.exec(String(text || "").trim()); return match ? match.slice(1, 4).map(Number) : null; };
  const above = (a, b) => (a[0] - b[0] || a[1] - b[1] || a[2] - b[2]) > 0;
  const used = new Set((Array.isArray(taken) ? taken : []).map(item => String(item || "").trim()).filter(Boolean));
  let top = String(current || "").trim();
  for (const revision of used) { const a = parse(revision), b = parse(top); if (a && b && above(a, b)) top = revision; }
  let next = nextRevision(top);
  while (used.has(next)) next = nextRevision(next);
  return next;
}

/**
 * Assemble the Unified V1 Character.
 *
 * `base` is the Character this edit started from, so Canonical content the
 * Builder does not author is carried through rather than lost. For a new
 * Character it is the blank Unified V1 skeleton.
 */
export function toUnifiedCharacter(form, base = null, options = {}) {
  const character = base && isUnifiedV1(base) ? clone(base) : blankUnifiedCharacter();
  character.schema = { schema_id: UNIFIED_SCHEMA_V1.schema_id, schema_version: UNIFIED_SCHEMA_V1.schema_version };

  for (const entry of AUTHORITATIVE_FIELD_MAP) {
    const raw = getPath(form, entry.form);
    // A field the form does not carry (an older draft, a caller that hands in some fields only) stays as the base had
    // it. A field the form carries empty was emptied by the author: it is taken out, so the old text does not come back
    // (結果 1838 S1). Nothing is written as an empty value the schema would reject.
    if (raw === undefined || raw === null) continue;
    if (entry.kind === "list") {
      const list = asList(raw);
      if (list.length) setPath(character, entry.canonical, list);
      else clearPath(character, entry.canonical);
      continue;
    }
    // The fields the form could not show until 結果 1838 S2 were carried through as they were; unchanged, they still are.
    if (entry.form.startsWith("unified.") && raw === getPath(character, entry.canonical)) continue;
    const text = String(raw).trim();
    if (text) setPath(character, entry.canonical, text);
    else clearPath(character, entry.canonical);
  }

  const extras = (form && form.unified) || {};
  const core = character.character_core;
  core.role_kind = "CHARACTER_ROLE";

  // The ten lists ② shows whole follow the mapped fields' rule (結果 1844): emptied, the old list does not come back. All
  // ten are required, so the check names the one that is empty and the save stops.
  applyList(character, "purpose.work_modes", extras.work_modes);
  applyList(character, "character_core.expressive_range.allowed_variation", extras.allowed_variation);
  applyList(character, "character_core.expressive_range.prohibited_drift", extras.prohibited_drift);

  // Input Integrity is a Character-level invariant, not a preference. It is
  // always present and is never sourced from the form.
  //
  // Order matters: conformance_expectations and Seat 8 reference these rows by
  // index (`/character_core/hard_invariants/N`). Until 2026-09-22 this list was
  // rebuilt with Input Integrity first, which silently moved every other row
  // and left the locators pointing at the wrong invariant; the locator check
  // (PR #30) then refused an unchanged save. The base order is now kept: rows
  // the author edited are updated in place, rows the base had stay where they
  // were, new rows go after them (and in front of INV-DEC-1〜3, see below), and
  // Input Integrity is inserted first only for a Character that never had it.
  const authored = (Array.isArray(extras.hard_invariants) ? extras.hard_invariants : [])
    .map(item => (typeof item === "string"
      ? { id: `INV-${item.slice(0, 24).replace(/[^A-Za-z0-9._:-]/g, "-") || "AUTHORED"}`, statement: item }
      : { id: String(item?.id || "INV-AUTHORED"), statement: String(item?.statement || "") }))
    .filter(item => item.statement.trim());
  const authoredById = new Map(authored.map(item => [item.id, item]));
  const invariants = [];
  for (const item of base ? (base.character_core?.hard_invariants || []) : []) {
    if (item.id === "INV-INPUT-INTEGRITY") invariants.push({ id: "INV-INPUT-INTEGRITY", statement: INPUT_INTEGRITY_STATEMENT });
    else if (authoredById.has(item.id)) { invariants.push(authoredById.get(item.id)); authoredById.delete(item.id); }
    else invariants.push({ id: item.id, statement: item.statement });
  }
  if (!invariants.some(item => item.id === "INV-INPUT-INTEGRITY")) invariants.unshift({ id: "INV-INPUT-INTEGRITY", statement: INPUT_INTEGRITY_STATEMENT });
  for (const item of authored) if (authoredById.has(item.id)) { invariants.push(item); authoredById.delete(item.id); }
  // A row the form took out is taken out (結果 1321 C-1, β.13's 「削除」 put it back on save; before that, from 結果 741 の 4,
  // only the standard rows INV-EXT-1 and INV-LANG-1 were). Input Integrity and INV-DEC-1〜3 are kept whatever the form
  // says: every Character has them (結果 97), and the screen shows them fixed. A form that still carries a row as plain
  // text (an older draft) names no ids, so nothing is taken out for it. A row whose text was emptied is not taken out:
  // its id is still on the form. INV-DEC-1〜3 are kept as the last three rows, which saku-mcp's verifyDecisionPolicy
  // reads: a row added after them (β.13 put new rows at the end) moves in front of them. The locators follow below,
  // by id (relocateRequirementRefs); a reference to a row taken out goes with it.
  const formRows = Array.isArray(extras.hard_invariants) ? extras.hard_invariants : null;
  const formRowIds = formRows && formRows.every(item => item && typeof item === "object")
    ? new Set(formRows.map(item => String(item.id || "INV-AUTHORED")))
    : null;
  const fixedRow = id => id === "INV-INPUT-INTEGRITY" || DECISION_IDS.includes(id);
  const kept = formRowIds ? invariants.filter(item => fixedRow(item.id) || formRowIds.has(item.id)) : invariants;
  const removedRowIds = new Set(invariants.filter(item => !kept.includes(item)).map(item => item.id));
  core.hard_invariants = orderHardInvariants(kept);

  // A hand-off row whose trigger was emptied stays, with the trigger empty, so the check names 「人に任せる条件」 and what
  // is left of the row is not lost. A row added and never written (nothing in it, not in the base) is left out, as before.
  const baseHandoffIds = (base?.character_core?.human_handoff_conditions || []).map(item => item?.id);
  const handoffRows = Array.isArray(extras.human_handoff_conditions) ? extras.human_handoff_conditions.map((item, index) => {
    const source = item && typeof item === "object" ? item : { reason_class: "JUDGMENT_REQUIRED", trigger: item, boundary_statement: item };
    const trigger = isEmptyValue(source.trigger) ? "" : String(source.trigger);
    const row = {
      id: String(source.id || `HANDOFF-${index + 1}`),
      reason_class: String(source.reason_class || "JUDGMENT_REQUIRED"),
      trigger,
      boundary_statement: String(source.boundary_statement || trigger),
      action: "HANDOFF_TO_HUMAN",
    };
    return { row, seat8: Boolean(source.seat8_required), written: Boolean(trigger) || baseHandoffIds.includes(row.id) || !isEmptyValue(row.boundary_statement) };
  }) : null;
  const keptHandoffs = handoffRows?.filter(item => item.written);
  applyList(character, "character_core.human_handoff_conditions", handoffRows, keptHandoffs?.map(item => item.row));
  // The references to a row that went go with it, as for the invariants above.
  if (handoffRows) {
    const keptIds = new Set(keptHandoffs.map(item => item.row.id));
    for (const id of [...baseHandoffIds, ...handoffRows.map(item => item.row.id)]) if (!keptIds.has(id)) removedRowIds.add(id);
  }

  const composition = character.assistant_composition;
  composition.profile_version = composition.profile_version || "v1";
  composition.front_post_resolution = FRONT_POST_RESOLUTION;
  for (const [seat, fn] of Object.entries(SEAT_FUNCTIONS)) {
    // Closed seat bodies: seats 2-6 take the function alone, seats 1 and 7 take
    // their fixed responsibility lists. Anything else is not a valid Character.
    const body = { ...(composition[seat] || {}), function: fn };
    if (SEAT_RESPONSIBILITIES[seat]) body.responsibilities = [...SEAT_RESPONSIBILITIES[seat]];
    else delete body.responsibilities;
    composition[seat] = body;
  }
  const seat8 = { ...(composition.seat8 || {}), function: SEAT8_FUNCTION };
  if (seat8.expected_human_contribution === "") seat8.expected_human_contribution = []; // the blank skeleton holds it as text
  applyList(seat8, "expected_human_contribution", extras.seat8_expected_human_contribution);
  applyList(seat8, "handoff_question_requirements", extras.seat8_handoff_question_requirements);
  applyList(seat8, "handoff_material_requirements", extras.seat8_handoff_material_requirements);
  // A Seat 8 reference is created only when the author explicitly marks that
  // handoff row as related.  It is never inferred from similar prose. A
  // reference the base already carried keeps its locator (recomputed below).
  // A form that does not carry the rows says nothing about them: the references stay with the rows.
  const baseSeat8Refs = base?.assistant_composition?.seat8?.human_required_condition_refs || [];
  if (keptHandoffs) seat8.human_required_condition_refs = [...new Set(keptHandoffs.filter(item => item.seat8).map(item => item.row.id))].map(requirement_id => {
    const previous = baseSeat8Refs.find(ref => ref && ref.requirement_id === requirement_id);
    return previous && typeof previous === "object" && "locator" in previous ? { requirement_id, locator: previous.locator } : { requirement_id };
  });
  composition.seat8 = seat8;

  const axes = { ...(character.personality_axes || {}) };
  for (const key of AXIS_KEYS) {
    const value = extras.axes ? extras.axes[key] : undefined;
    if (value === undefined || value === null) continue;
    // Put back to 「未選択」: the axis is missing and the check says so; the old choice does not pass for it (結果 1838 S3).
    if (String(value).trim() === "") { if (!isEmptyValue(axes[key])) delete axes[key]; continue; }
    axes[key] = (key === "i_thinking_pause_ms" || key === "k_whitespace_percent") ? Number(value) : String(value);
  }
  character.personality_axes = axes;

  const conformance = character.conformance_expectations || {};
  for (const [key, source] of [["must_preserve_refs", extras.must_preserve_refs], ["prohibited_drift_refs", extras.prohibited_drift_refs], ["continuity_refs", extras.continuity_refs]]) {
    // A ref the base already carried is kept exactly as it was (with or
    // without a locator) so an unchanged save stays byte-identical. A ref the
    // author added on this screen (U3: by ticking a row) has no locator yet and
    // is marked for generation below — nobody types a locator.
    const baseRefs = Array.isArray(base?.conformance_expectations?.[key]) ? base.conformance_expectations[key] : [];
    const list = (Array.isArray(source) ? source : asList(source)).map(item => {
      if (item && typeof item === "object") return { requirement_id: String(item.requirement_id || "").trim(), ...(String(item.locator || "").trim() ? { locator: String(item.locator).trim() } : {}) };
      return { requirement_id: String(item || "").trim() };
    }).filter(item => item.requirement_id).map(item => {
      if ("locator" in item) return item;
      const previous = baseRefs.find(ref => ref && ref.requirement_id === item.requirement_id);
      if (previous) return "locator" in previous ? { requirement_id: item.requirement_id, locator: previous.locator } : item;
      return { requirement_id: item.requirement_id, locator: LOCATOR_PENDING };
    });
    applyList(conformance, key, source, list);
  }
  // A reference to a row taken out above goes with the row (the screen unticks it too).
  if (removedRowIds.size) for (const key of Object.keys(conformance)) if (Array.isArray(conformance[key])) conformance[key] = conformance[key].filter(ref => !(ref && removedRowIds.has(ref.requirement_id)));
  character.conformance_expectations = conformance;

  // Locators are index-based and the arrays above may have moved: every ref
  // that carries a locator is re-pointed by id (ids are stable), so the saved
  // Character satisfies "locator resolves to requirement_id" by construction.
  // New refs (LOCATOR_PENDING) receive their locator here; one whose id is on
  // no row is left without a locator and the validator says so.
  relocateRequirementRefs(character);
  for (const list of Object.values(character.conformance_expectations)) for (const ref of Array.isArray(list) ? list : []) if (ref && ref.locator === LOCATOR_PENDING) delete ref.locator;

  if (options.bumpRevision) {
    const from = base?.identity?.character_revision || character.identity.character_revision;
    // takenRevisions: the revisions ① already holds for this character_id (β.14, 2026-12-23); absent, as before.
    character.identity.character_revision = Array.isArray(options.takenRevisions) ? nextFreeRevision(from, options.takenRevisions) : nextRevision(from);
  }
  return character;
}

/**
 * Re-point every `{ requirement_id, locator }` under conformance_expectations
 * and Seat 8 at the array element that carries that id (hard_invariants, then
 * human_handoff_conditions). Refs without a locator are left alone; refs whose
 * id is not found keep their locator (a pending "" marker is removed by the
 * caller). Returns the number of locators rewritten.
 */
/** Marker for a reference added on the edit screen whose locator is generated at save. */
export const LOCATOR_PENDING = "";

export function relocateRequirementRefs(character) {
  const core = character?.character_core || {};
  const indexOf = (list, id) => (Array.isArray(list) ? list.findIndex(item => item && item.id === id) : -1);
  let rewritten = 0;
  const relocate = refs => {
    if (!Array.isArray(refs)) return;
    for (const ref of refs) {
      if (!ref || typeof ref !== "object" || !("locator" in ref)) continue;
      let locator = null;
      const invariant = indexOf(core.hard_invariants, ref.requirement_id);
      if (invariant >= 0) locator = `/character_core/hard_invariants/${invariant}`;
      else { const handoff = indexOf(core.human_handoff_conditions, ref.requirement_id); if (handoff >= 0) locator = `/character_core/human_handoff_conditions/${handoff}`; }
      if (locator !== null && ref.locator !== locator) { ref.locator = locator; rewritten += 1; }
    }
  };
  for (const list of Object.values(character?.conformance_expectations || {})) relocate(list);
  relocate(character?.assistant_composition?.seat8?.human_required_condition_refs);
  return rewritten;
}

/**
 * The reverse direction: fill the Builder's fields from a Unified V1 Character.
 * Editing an existing Character must show that Character, not an empty form.
 */
export function fromUnifiedCharacter(character) {
  const form = {};
  for (const entry of AUTHORITATIVE_FIELD_MAP) {
    const value = getPath(character, entry.canonical);
    if (value === undefined || value === null) continue;
    setPath(form, entry.form, entry.kind === "list" ? (Array.isArray(value) ? value.slice() : asList(value)) : String(value));
  }
  const core = character?.character_core || {};
  const composition = character?.assistant_composition || {};
  const seat8 = composition.seat8 || {};
  const conformance = character?.conformance_expectations || {};
  form.unified = {
    // interaction_tendencies and appearance, filled by the map above (結果 1838 S2: this object used to replace them, so
    // they opened empty).
    ...form.unified,
    work_modes: (character?.purpose?.work_modes || []).slice(),
    allowed_variation: (core.expressive_range?.allowed_variation || []).slice(),
    prohibited_drift: (core.expressive_range?.prohibited_drift || []).slice(),
    // The Input Integrity invariant is shown as held, not as an editable row.
    hard_invariants: (core.hard_invariants || []).filter(item => item.id !== "INV-INPUT-INTEGRITY").map(item => ({ id: item.id, statement: item.statement })),
    human_handoff_conditions: (core.human_handoff_conditions || []).map(item => ({ id: item.id, reason_class: item.reason_class, trigger: item.trigger, boundary_statement: item.boundary_statement, seat8_required: (seat8.human_required_condition_refs || []).some(ref => ref.requirement_id === item.id) })),
    axes: Object.fromEntries(AXIS_KEYS.map(key => [key, character?.personality_axes?.[key] ?? ""])),
    seat8_expected_human_contribution: asList(seat8.expected_human_contribution),
    seat8_handoff_question_requirements: asList(seat8.handoff_question_requirements),
    seat8_handoff_material_requirements: asList(seat8.handoff_material_requirements),
    must_preserve_refs: clone(conformance.must_preserve_refs || []),
    prohibited_drift_refs: clone(conformance.prohibited_drift_refs || []),
    continuity_refs: clone(conformance.continuity_refs || []),
  };
  return form;
}

/**
 * The Character a working draft of ② was opened from (結果 1846). Saving without it would keep the revision and drop what
 * the screen does not show, extensions first. The draft carries it; a draft written by β.13 after it was resumed once does
 * not, and is traced by the Active SAKU (a draft belongs to it: choosing another one drops the draft), then by the form it was
 * opened with, whose record has its keys sorted.
 *
 * In the desktop app 新規作成 lets the selection go, so a draft beside a selection is an edit of it. The public web tool
 * keeps the old selection when a blank form is started, so there the id has to match as well.
 *
 * `lost`: the draft names no source and there is no selection left to trace it by; ② does not save it.
 */
export function traceDraftSource(draft, { opened = null, active = null, desktop = false } = {}) {
  if (isUnifiedV1(draft?._unified_source)) return { source: clone(draft._unified_source), lost: false };
  const chosen = active?.character || null;
  const source = [chosen, chosen?._unified_source, opened?._unified_source].find(isUnifiedV1) || null;
  if (source && (desktop || String(draft?.meta?.slug || "").trim() === source.identity?.character_id)) return { source: clone(source), lost: false };
  return { source: null, lost: !chosen };
}

/**
 * A draft laid over the form of its source. Until 結果 1838 S2 the four interaction fields and the appearance opened empty,
 * so an older draft holds them empty without anyone having emptied them: where the form opened with them empty and the
 * source has a text, the draft says nothing about the field and the source's text is shown. Emptied by the author (they
 * opened with their text), they stay emptied. The source itself is not laid over: it is already the form's, as it was saved.
 */
export function draftOverSource(draft, source, opened = null) {
  const form = clone(draft);
  delete form._unified_source;
  const shown = fromUnifiedCharacter(source);
  for (const entry of AUTHORITATIVE_FIELD_MAP) {
    if (!entry.form.startsWith("unified.") || isEmptyValue(getPath(shown, entry.form))) continue;
    if (isEmptyValue(getPath(form, entry.form)) && isEmptyValue(getPath(opened, entry.form))) setPath(form, entry.form, undefined);
  }
  return form;
}

/** The generic prompt, derived from the Character rather than from the screen. */
export function unifiedPrompt(character) {
  const identity = character?.identity || {};
  const purpose = character?.purpose || {};
  const core = character?.character_core || {};
  const expression = character?.expression_semantics || {};
  const axes = character?.personality_axes || {};
  const seat8 = character?.assistant_composition?.seat8 || {};
  const lines = [];
  const push = (label, value) => { if (value !== undefined && value !== null && String(value).trim()) lines.push(`${label}: ${value}`); };
  const pushList = (label, list) => { if (Array.isArray(list) && list.length) lines.push(`${label}: ${list.join(" / ")}`); };

  lines.push("# SAKU Character");
  push("name", identity.display_name);
  push("id", identity.character_id);
  push("revision", identity.character_revision);
  lines.push("");
  lines.push("## purpose");
  push("summary", purpose.summary);
  push("primary value", purpose.primary_value);
  pushList("work modes", purpose.work_modes);
  pushList("target users", purpose.target_users);
  pushList("non-goals", purpose.non_goals);
  lines.push("");
  lines.push("## core");
  push("role", core.character_role);
  pushList("values", core.values);
  for (const invariant of core.hard_invariants || []) lines.push(`hard invariant (${invariant.id}): ${invariant.statement}`);
  pushList("allowed variation", core.expressive_range?.allowed_variation);
  pushList("prohibited drift", core.expressive_range?.prohibited_drift);
  lines.push("");
  lines.push("## expression");
  for (const [key, label] of [["first_person", "first person"], ["address_style", "address style"], ["age_expression", "age expression"], ["voice", "voice"], ["uncertainty_expression", "uncertainty"], ["error_correction_rule", "error correction"], ["closing_rule", "closing"]]) {
    push(label, expression[key]);
  }
  pushList("preferred questions", expression.preferred_questions);
  lines.push("");
  lines.push("## human handoff");
  lines.push("Seat 8 is a human. An assistant seat never fills it.");
  pushList("expected human contribution", seat8.expected_human_contribution);
  for (const condition of core.human_handoff_conditions || []) lines.push(`handoff (${condition.id}): ${condition.trigger} -> ${condition.boundary_statement}`);
  lines.push("");
  lines.push("## personality axes");
  for (const key of AXIS_KEYS) push(key, axes[key]);
  lines.push("");
  lines.push("## boundaries");
  lines.push("This prompt is authoring output. It is not Canonical, not an Authority, and not an approval.");
  return lines.join("\n");
}
