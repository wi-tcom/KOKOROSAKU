import {
  CHAPTERS, FIELDS, FIELD_BY_PATH, FORM_PATH_BY_CANONICAL,
  HANDOFF_REASON_OPTIONS, TUNING_ITEMS, EFFECT_STATES, localized,
} from "./semantic-registry.mjs";
import { SEAT_ROLES } from "../unified-v1/seat-roles.mjs";
import { CONVERSATION_LANGUAGES, DECISION_IDS, STANDARD_HANDOFF_ID, STANDARD_INVARIANT_IDS, addStandardHandoff, decisionStart, standardHandoff, standardInvariant, standardInvariantLanguage, standardUncertainty } from "../unified-v1/standard-invariants.mjs";
import {
  TRAINER_BUILDER_CONTEXT_KEY,
  applyBuilderCandidates,
  beginBuilderSave,
  builderRouteMatchesContext,
  cancelBuilderSave,
  contentDigest,
  consumeBuilderHandoff,
  invalidateSessionBuilderHandoff,
  loadSession,
  recordBuilderResult,
  saveSession,
  validateBuilderResultTransition,
  validateBuilderHandoffPayload,
} from "./trainer-frozen-ia.mjs";

const form = document.querySelector("main.form");
if (!form) throw new Error("FROZEN_IA_FORM_NOT_FOUND");

const locale = () => window.SAKU_GOLDEN_UI?.getLocale?.() === "en-US" ? "en" : "ja";
const state = () => window.__saku_data?.();
const get = (object, path) => path.split(".").reduce((node, key) => node == null ? undefined : node[key], object);
const set = (object, path, value) => {
  const keys = path.split("."); let node = object;
  for (const key of keys.slice(0, -1)) { if (!node[key] || typeof node[key] !== "object") node[key] = {}; node = node[key]; }
  node[keys.at(-1)] = value;
};
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

const ui = (ja, en) => locale() === "en" ? en : ja;
const field = path => FIELD_BY_PATH.get(path);
const label = path => localized(field(path)?.label, locale()) || path;
const formPath = path => FORM_PATH_BY_CANONICAL[path];

const trainerRoute = new URLSearchParams(location.search);
let trainerCandidateReview = null;
let trainerApplyContext = null;
let trainerInternalApply = false;

function readTrainerBuilderContext() {
  try { return JSON.parse(localStorage.getItem(TRAINER_BUILDER_CONTEXT_KEY) || "null"); }
  catch { return null; }
}

function clearTrainerBuilderContext(payload = null) {
  const context = readTrainerBuilderContext();
  if (!context || !payload || (context.session_id === payload.session_id && context.handoff_id === payload.handoff_id)) {
    try { localStorage.removeItem(TRAINER_BUILDER_CONTEXT_KEY); } catch { /* caller remains fail closed */ }
  }
}

function persistTrainerBuilderContext(payload, stateName, result = null, saveAttemptId = null) {
  const context = {
    type: "SAKU_TRAINER_BUILDER_HANDOFF_CONTEXT",
    version: 1,
    session_id: payload.session_id,
    handoff_id: payload.handoff_id,
    payload_content_digest: payload.content_digest,
    source_character: { ...payload.source_character },
    state: stateName,
  };
  if (result?.applied) {
    context.result_character_id = result.character?.identity?.character_id || "";
    context.result_character_revision = String(result.new_revision || "");
    context.result_character_digest = contentDigest(result.character);
  }
  if (saveAttemptId) context.save_attempt_id = saveAttemptId;
  try {
    localStorage.setItem(TRAINER_BUILDER_CONTEXT_KEY, JSON.stringify(context));
    return { ok: true, context };
  } catch (error) {
    return { ok: false, code: "BUILDER_CONTEXT_STORAGE_WRITE_FAILED", error: String(error?.message || error) };
  }
}

function appliedTrainerDraftMatches(character) {
  const prepared = trainerApplyContext?.result?.character;
  return Boolean(prepared && character
    && prepared.identity?.character_id === character.identity?.character_id
    && String(prepared.identity?.character_revision || "") === String(character.identity?.character_revision || "")
    && contentDigest(prepared) === contentDigest(character));
}

function persistedTrainerResultMatches(context, character) {
  return Boolean(context?.result_character_digest && character
    && context.result_character_id === character.identity?.character_id
    && String(context.result_character_revision || "") === String(character.identity?.character_revision || "")
    && context.result_character_digest === contentDigest(character));
}

function invalidateTrainerApplyContext(reason = "BUILDER_WORKING_CHARACTER_REPLACED") {
  if (trainerInternalApply) return true;
  const persisted = readTrainerBuilderContext();
  let payload = trainerApplyContext?.payload || null;
  if (!payload && persisted?.session_id) {
    const loaded = loadSession(localStorage, persisted.session_id);
    payload = loaded.ok ? loaded.session.builder_handoff?.payload || null : null;
  }
  if (!payload && !persisted) return true;
  const invalidated = invalidateSessionBuilderHandoff(localStorage, {
    session_id: payload?.session_id || persisted?.session_id,
  }, reason);
  if (!invalidated.ok) return false;
  // Keep the invalidated context as a tombstone. It blocks the exact revoked
  // Trainer-applied draft after reload without blocking an unrelated Character.
  trainerApplyContext = null;
  window.SAKU_TRAINER_APPLY_CONTEXT = null;
  return true;
}

window.SAKU_INVALIDATE_TRAINER_APPLY_CONTEXT = invalidateTrainerApplyContext;
function trainerSavePreflight(character) {
  const persisted = readTrainerBuilderContext();
  if (persisted?.state === "INVALIDATED") {
    return persistedTrainerResultMatches(persisted, character)
      ? { active: true, ok: false, code: persisted.invalidated_reason || "TRAINER_SESSION_HANDOFF_INVALID" }
      : { active: false, ok: true, code: "NO_MATCHING_TRAINER_APPLY_CONTEXT" };
  }
  if (persisted?.state === "SAVE_IN_PROGRESS" && !persistedTrainerResultMatches(persisted, character)) {
    return { active: false, ok: true, code: "NO_MATCHING_TRAINER_APPLY_CONTEXT" };
  }
  if (!trainerApplyContext?.result?.applied && persisted) {
    const recovered = recoverTrainerCandidateReview(character, persisted);
    if (recovered.status !== "ACCEPTED" || !trainerApplyContext?.result?.applied) {
      return { active: true, ok: false, code: recovered.reason || "TRAINER_APPLY_CONTEXT_BLOCKED" };
    }
  }
  if (!trainerApplyContext?.result?.applied) return { active: false, ok: true, code: "NO_TRAINER_APPLY_CONTEXT" };
  if (trainerApplyContext.save_attempt_id) {
    return { active: true, ok: false, code: "BUILDER_SAVE_RECOVERY_ACTION_REQUIRED" };
  }
  if (!appliedTrainerDraftMatches(character)) {
    return { active: true, ok: false, code: "BUILDER_DRAFT_NO_LONGER_MATCHES_APPLIED_RESULT" };
  }
  let validation;
  try {
    validation = validateBuilderResultTransition(localStorage, trainerApplyContext.payload, {
      ...trainerApplyContext.result,
      character,
      builder_saved: true,
    });
  } catch {
    validation = { ok: false, code: "TRAINER_SESSION_SAVE_PREFLIGHT_FAILED" };
  }
  if (!validation.ok) return { active: true, ok: false, code: validation.code || "TRAINER_SESSION_SAVE_PREFLIGHT_FAILED" };
  return { active: true, ok: true, code: "TRAINER_SESSION_SAVE_PREFLIGHT_PASS" };
}

window.SAKU_TRAINER_SAVE_PREFLIGHT = trainerSavePreflight;
window.SAKU_TRAINER_PREPARED_DRAFT_MATCHES = character => {
  const result = trainerSavePreflight(character);
  return result.active && result.ok;
};

function currentUnifiedCharacter() {
  const current = state();
  const api = window.SAKU_UNIFIED;
  if (!current || !api?.toUnifiedCharacter) return null;
  return api.toUnifiedCharacter(current, current._unified_source || null, { bumpRevision: false });
}

function builderDraftMatchesSource() {
  const current = state();
  const source = current?._unified_source;
  const api = window.SAKU_UNIFIED;
  if (!current || !source || !api?.fromUnifiedCharacter) return false;
  if (contentDigest(currentUnifiedCharacter()) !== contentDigest(source)) return false;
  const expected = api.fromUnifiedCharacter(source);
  return Object.values(FORM_PATH_BY_CANONICAL).every(path => {
    const before = get(expected, path);
    const now = get(current, path);
    if (Array.isArray(before) && before.length) return Array.isArray(now) && now.length > 0;
    if (before !== undefined && before !== null && typeof before !== "object" && String(before).trim()) return String(now ?? "").trim().length > 0;
    return true;
  });
}

function updateTrainerSession(payload, update) {
  if (!payload?.session_id) return false;
  const loaded = loadSession(localStorage, payload.session_id);
  if (!loaded.ok) return false;
  update(loaded.session);
  return saveSession(localStorage, loaded.session, {
    expectedStoredSessionText: loaded.storage_text,
    setCurrent: false,
  }).ok;
}

function recoverTrainerCandidateReview(current, context) {
  if (context?.type !== "SAKU_TRAINER_BUILDER_HANDOFF_CONTEXT" || context.version !== 1
    || !context.session_id || !context.handoff_id || !context.payload_content_digest) {
    clearTrainerBuilderContext();
    return { status: "REJECTED", reason: "BUILDER_HANDOFF_CONTEXT_INVALID" };
  }
  const loaded = loadSession(localStorage, context.session_id);
  if (context.state === "INVALIDATED") {
    return { status: "REJECTED", reason: context.invalidated_reason || "TRAINER_SESSION_HANDOFF_INVALID", preserve_context: true };
  }
  if (context.state === "SAVE_IN_PROGRESS") {
    const payload = loaded.ok ? loaded.session.builder_handoff?.payload || null : null;
    const result = loaded.ok ? loaded.session.builder_result : null;
    const recoveredResult = {
      applied: true,
      code: "RESTORED_INTERRUPTED_BUILDER_SAVE",
      character: current,
      source_revision: result?.source_revision,
      new_revision: result?.new_revision,
      changes: result?.changes || [],
      canonical_persisted: false,
    };
    const inProgress = result?.builder_saved === false
      && loaded.session.builder_handoff?.state === "BUILDER_SAVE_IN_PROGRESS"
      && loaded.session.builder_handoff?.save_attempt_id === context.save_attempt_id;
    const cancelledPendingCleanup = result?.builder_saved === false
      && loaded.session.builder_handoff?.state === "APPLIED_IN_BUILDER_DRAFT"
      && loaded.session.state === "BUILDER_DRAFT_APPLIED";
    const terminalRecorded = result?.builder_saved === true
      && loaded.session.builder_handoff?.state === "SAVED_FROM_BUILDER"
      && loaded.session.state === "TARGETED_RETEST_READY";
    const exactContext = Boolean(payload && result?.applied === true
      && context.save_attempt_id
      && (inProgress || cancelledPendingCleanup || terminalRecorded)
      && persistedTrainerResultMatches(context, current));
    const transition = exactContext
      ? validateBuilderResultTransition(localStorage, payload, {
        ...recoveredResult,
        builder_saved: true,
        save_attempt_id: context.save_attempt_id,
      })
      : { ok: false, code: "BUILDER_SAVE_RECOVERY_BINDING_INVALID" };
    if (!transition.ok) {
      return { status: "REJECTED", reason: transition.code, payload, preserve_context: true };
    }
    trainerApplyContext = {
      payload,
      result: recoveredResult,
      save_attempt_id: context.save_attempt_id,
    };
    window.SAKU_TRAINER_APPLY_CONTEXT = trainerApplyContext;
    return {
      status: "ACCEPTED",
      payload,
      current_character: transition.session.source_character,
      recovered: true,
      save_recovery_required: true,
      recorded_save_transition: terminalRecorded,
      cancel_recovery_required: cancelledPendingCleanup,
    };
  }
  const persistedHandoff = loaded.ok ? loaded.session.builder_handoff : null;
  const payload = persistedHandoff?.payload || null;
  const appliedDraft = context.state === "APPLIED_DRAFT";
  const expectedPersistedState = appliedDraft
    ? "APPLIED_IN_BUILDER_DRAFT"
    : context.state === "RECEIVED" ? "RECEIVED_IN_BUILDER" : null;
  const contextBound = Boolean(payload)
    && Boolean(expectedPersistedState)
    && persistedHandoff?.state === expectedPersistedState
    && persistedHandoff?.handoff_id === context.handoff_id
    && payload.session_id === context.session_id
    && payload.handoff_id === context.handoff_id
    && payload.content_digest === context.payload_content_digest
    && payload.source_character?.character_id === context.source_character?.character_id
    && String(payload.source_character?.character_revision || "") === String(context.source_character?.character_revision || "")
    && payload.source_character?.character_digest === context.source_character?.character_digest;
  if (!contextBound) {
    const invalidated = persistedHandoff?.state === "INVALIDATED_BY_TRAINER_CONTEXT_CHANGE";
    if (!invalidated) clearTrainerBuilderContext();
    return { status: "REJECTED", reason: invalidated ? "TRAINER_SESSION_HANDOFF_INVALID" : "BUILDER_HANDOFF_CONTEXT_BINDING_INVALID", payload, preserve_context: invalidated };
  }
  const expected = {
    character_id: context.source_character.character_id,
    character_revision: context.source_character.character_revision,
    character_digest: context.source_character.character_digest,
    session_id: context.session_id,
    handoff_id: context.handoff_id,
  };
  const verified = validateBuilderHandoffPayload(
    payload,
    appliedDraft ? loaded.session.source_character.snapshot : current,
    expected,
  );
  if (verified.status !== "ACCEPTED") {
    clearTrainerBuilderContext(payload);
    return verified;
  }
  if (appliedDraft) {
    const result = loaded.session.builder_result;
    const exactDraft = result?.applied === true
      && result.builder_saved === false
      && loaded.session.builder_handoff?.state === "APPLIED_IN_BUILDER_DRAFT"
      && result.handoff_id === payload.handoff_id
      && result.result_character_id === current?.identity?.character_id
      && String(result.result_character_revision || "") === String(current?.identity?.character_revision || "")
      && result.result_character_digest === contentDigest(current)
      && context.result_character_id === result.result_character_id
      && String(context.result_character_revision || "") === String(result.result_character_revision || "")
      && context.result_character_digest === result.result_character_digest;
    if (!exactDraft) {
      clearTrainerBuilderContext(payload);
      return { status: "STALE", reason: "APPLIED_BUILDER_DRAFT_BINDING_INVALID", payload };
    }
    trainerApplyContext = {
      payload,
      result: {
        applied: true,
        code: "RESTORED_APPLIED_BUILDER_DRAFT",
        character: current,
        source_revision: result.source_revision,
        new_revision: result.new_revision,
        changes: result.changes,
        canonical_persisted: false,
      },
    };
    window.SAKU_TRAINER_APPLY_CONTEXT = trainerApplyContext;
  } else if (context.state !== "RECEIVED") {
    clearTrainerBuilderContext(payload);
    return { status: "REJECTED", reason: "BUILDER_HANDOFF_CONTEXT_STATE_INVALID", payload };
  }
  return { status: "ACCEPTED", payload, current_character: verified.current_character, recovered: true };
}

function initializeTrainerCandidateReview() {
  const routeRequested = trainerRoute.get("desktop") === "trainer-change-candidates";
  const persistedContext = readTrainerBuilderContext();
  if (!routeRequested && !persistedContext) return;
  const current = currentUnifiedCharacter();
  if (!current) {
    trainerCandidateReview = { status: "REJECTED", reason: "BUILDER_CURRENT_CHARACTER_UNAVAILABLE" };
    return;
  }
  const routeExpected = {
    character_id: trainerRoute.get("character_id") || "",
    character_revision: trainerRoute.get("character_revision") || "",
    character_digest: trainerRoute.get("character_digest") || "",
    session_id: trainerRoute.get("session_id") || "",
    handoff_id: trainerRoute.get("handoff_id") || "",
  };
  const routeComplete = Object.values(routeExpected).every(value => String(value).trim().length > 0);
  if (routeRequested && !routeComplete) {
    trainerCandidateReview = { status: "REJECTED", reason: "HANDOFF_ROUTE_BINDING_INCOMPLETE", preserve_context: true };
    return;
  }
  trainerCandidateReview = routeRequested
    ? consumeBuilderHandoff(localStorage, current, {
      ...routeExpected,
    })
    : { status: "EMPTY" };
  if (trainerCandidateReview.status === "EMPTY" && persistedContext) {
    trainerCandidateReview = routeRequested && !builderRouteMatchesContext(persistedContext, routeExpected)
      ? { status: "REJECTED", reason: "HANDOFF_ROUTE_CONTEXT_MISMATCH", preserve_context: true }
      : recoverTrainerCandidateReview(current, persistedContext);
  }
  const payload = trainerCandidateReview.payload;
  if (trainerCandidateReview.status === "ACCEPTED") {
    if (!trainerApplyContext) {
      const stored = persistTrainerBuilderContext(payload, "RECEIVED");
      if (!stored.ok) {
        updateTrainerSession(payload, session => {
          session.builder_handoff = { ...(session.builder_handoff || {}), state: "BUILDER_CONTEXT_STORAGE_FAILED" };
          session.state = "BUILDER_HANDOFF_BLOCKED";
        });
        trainerCandidateReview = { status: "REJECTED", reason: stored.code, payload };
      }
    }
  } else if (trainerCandidateReview.status === "STALE") {
    updateTrainerSession(payload, session => {
      session.builder_handoff = { ...(session.builder_handoff || {}), state: "STALE_APPLY_BLOCKED" };
      session.revision_conflict = {
        state: "STALE",
        reason: trainerCandidateReview.reason,
        tested: payload?.source_character || null,
        builder_current: trainerCandidateReview.current_character || null,
      };
    });
    clearTrainerBuilderContext(payload);
  } else if (trainerCandidateReview.status === "REJECTED" && !trainerCandidateReview.preserve_context) {
    if (readTrainerBuilderContext()?.state !== "INVALIDATED") clearTrainerBuilderContext(payload);
  }
}

function trainerCandidateDetail(candidate) {
  const value = item => esc(typeof item === "string" ? item : JSON.stringify(item));
  const effect = candidate.EXPECTED_EFFECT?.[locale()] || candidate.EXPECTED_EFFECT?.ja || "UNKNOWN";
  const sideEffect = candidate.SIDE_EFFECT?.[locale()] || candidate.SIDE_EFFECT?.ja || "UNKNOWN";
  return `<article class="trainer-candidate-card" data-candidate-id="${esc(candidate.CANDIDATE_ID)}">
    <h3>${esc(candidate.RELATED_CANONICAL_PATH)}</h3>
    <dl>
      <div><dt>${ui("現在値", "Current value")}</dt><dd>${value(candidate.CURRENT_VALUE)}</dd></div>
      <div><dt>${ui("推奨変更", "Proposed change")}</dt><dd>${value(candidate.PROPOSED_CHANGE)}</dd></div>
      <div><dt>Evidence</dt><dd>${esc(candidate.EVIDENCE_REFERENCE || "NOT_AVAILABLE")}</dd></div>
      <div><dt>${ui("期待効果", "Expected effect")}</dt><dd>${esc(effect)}</dd></div>
      <div><dt>${ui("副作用", "Side effect")}</dt><dd>${esc(sideEffect)}</dd></div>
      <div><dt>Before</dt><dd>${value(candidate.BEFORE)}</dd></div>
      <div><dt>After</dt><dd>${value(candidate.AFTER)}</dd></div>
      <div><dt>Preview</dt><dd><code>${esc(candidate.BUILDER_SINGLE_HOME)}</code><br>${value(candidate.BEFORE)} → ${value(candidate.AFTER)}</dd></div>
    </dl>
  </article>`;
}

function renderTrainerCandidateReview() {
  document.getElementById("trainerCandidateReview")?.remove();
  if (!trainerCandidateReview) return;
  const panel = document.createElement("section");
  panel.id = "trainerCandidateReview";
  panel.className = `trainer-candidate-review ${trainerCandidateReview.status.toLowerCase()}`;
  panel.setAttribute("aria-labelledby", "trainerCandidateReviewTitle");
  panel.innerHTML = `<p class="eyebrow">SAKU TRAINER → BUILDER</p>
    <h2 id="trainerCandidateReviewTitle">${ui("Trainerの変更候補を確認", "Review Trainer change candidates")}</h2>`;

  if (trainerCandidateReview.status !== "ACCEPTED") {
    const stateText = trainerCandidateReview.status === "STALE" ? "STALE / APPLY_BLOCKED" : `REJECTED / ${trainerCandidateReview.reason || "UNKNOWN"}`;
    panel.insertAdjacentHTML("beforeend", `<div class="trainer-candidate-state" role="alert"><strong>${esc(stateText)}</strong><p>${ui("tested revisionとBuilderの現在のCharacterが一致しないか、handoffを検証できません。変更は反映されていません。", "The tested revision does not match Builder's current Character, or the handoff could not be verified. No change was applied.")}</p></div>`);
    form.insertBefore(panel, form.querySelector(".frozen-chapter"));
    return;
  }

  const payload = trainerCandidateReview.payload;
  panel.insertAdjacentHTML("beforeend", `<p>${ui("TrainerではCharacterを変更していません。Evidence・現在値・変更後を確認し、反映する場合だけ下のボタンを押してください。", "Trainer did not change the Character. Review the Evidence, current value, and proposed value; use the button below only if you choose to apply them.")}</p>
    <p class="trainer-candidate-source"><strong>${esc(payload.source_character.character_id)}</strong> · revision ${esc(payload.source_character.character_revision)} · digest ${esc(payload.source_character.character_digest)}</p>
    <div class="trainer-candidate-list">${payload.candidates.map(trainerCandidateDetail).join("")}</div>
    <div class="trainer-candidate-actions"><button type="button" class="btn-sm trainer-candidate-apply">${ui("変更をCharacterへ反映する", "Apply changes to the Character")}</button><p class="trainer-candidate-result" role="status" aria-live="polite"></p></div>`);
  const apply = panel.querySelector(".trainer-candidate-apply");
  const status = panel.querySelector(".trainer-candidate-result");
  const interruptedAttemptId = trainerCandidateReview.save_recovery_required
    ? trainerApplyContext?.save_attempt_id || null
    : null;
  if (trainerApplyContext?.result?.applied) {
    apply.disabled = true;
    status.textContent = interruptedAttemptId
      ? ui("前回の保存は完了状態を確認できません。実際の保存結果を確認し、次の操作を明示してください。", "The previous save has an unknown completion state. Check the actual save result, then choose an explicit recovery action.")
      : ui(`新しいrevision ${trainerApplyContext.result.new_revision} を準備しました。保存はまだ完了していません。`, `Prepared new revision ${trainerApplyContext.result.new_revision}. It has not been saved yet.`);
  }
  apply.addEventListener("click", () => {
    if (!builderDraftMatchesSource()) {
      status.textContent = `STALE / APPLY_BLOCKED — ${ui("Builderの作業ドラフトがtested revisionから変更されています。", "The Builder working draft has changed from the tested revision.")}`;
      apply.disabled = true;
      updateTrainerSession(payload, session => {
        session.revision_conflict = { state: "STALE", reason: "BUILDER_DRAFT_CHANGED_AFTER_TEST", tested: payload.source_character };
      });
      return;
    }
    const current = currentUnifiedCharacter();
    const result = applyBuilderCandidates(current, payload, { humanExplicitApply: true });
    if (!result.applied) {
      status.textContent = `${result.code} — ${ui("変更は反映されていません。", "No change was applied.")}`;
      if (result.code.includes("STALE")) apply.disabled = true;
      updateTrainerSession(payload, session => {
        session.revision_conflict = { state: "STALE", reason: result.code, tested: payload.source_character, builder_current: current?.identity || null };
      });
      return;
    }
    const recorded = recordBuilderResult(localStorage, payload, { ...result, builder_saved: false });
    if (!recorded.ok) {
      status.textContent = `${recorded.code} — ${ui("Trainer Sessionへ変更結果を結び付けられなかったため、反映していません。", "The change was not applied because its result could not be bound to the Trainer Session.")}`;
      return;
    }
    const contextStored = persistTrainerBuilderContext(payload, "APPLIED_DRAFT", result);
    if (!contextStored.ok) {
      invalidateSessionBuilderHandoff(localStorage, { session_id: payload.session_id }, contextStored.code);
      status.textContent = `${contextStored.code} — ${ui("保存前のbindingを保持できないため、変更は作業ドラフトへ反映していません。", "The change was not applied to the working draft because its pre-save binding could not be retained.")}`;
      return;
    }
    trainerInternalApply = true;
    let adopted = false;
    try { adopted = window.adoptWorkingCharacter?.(result.character) === true; }
    finally { trainerInternalApply = false; }
    if (!adopted) {
      invalidateSessionBuilderHandoff(localStorage, { session_id: payload.session_id }, "BUILDER_DRAFT_ADOPTION_FAILED");
      status.textContent = ui("Builderの作業ドラフトを更新できませんでした。", "Builder could not update the working draft.");
      return;
    }
    trainerApplyContext = { payload, result };
    window.SAKU_TRAINER_APPLY_CONTEXT = trainerApplyContext;
    window.SAKU_ACTIVE?.updateDraft(result.character);
    apply.disabled = true;
    status.textContent = ui(`新しいrevision ${result.new_revision} を準備しました。「この内容で保存する」で保存してください。`, `Prepared new revision ${result.new_revision}. Use “Save this Character” to persist it.`);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  if (interruptedAttemptId) {
    const recovery = document.createElement("div");
    recovery.className = "trainer-save-recovery";
    const confirmSaved = document.createElement("button");
    confirmSaved.type = "button";
    confirmSaved.className = "btn-sm";
    confirmSaved.textContent = ui("保存済みであることを確認してSessionへ記録", "Confirm the file was saved and record it in the Session");
    const retrySave = document.createElement("button");
    retrySave.type = "button";
    retrySave.className = "btn-sm secondary";
    retrySave.textContent = ui("保存されていないとして予約を解除", "Confirm it was not saved and release the reservation");
    confirmSaved.addEventListener("click", () => {
      const resolved = window.SAKU_RECORD_TRAINER_BUILDER_SAVE?.(currentUnifiedCharacter(), interruptedAttemptId)
        || { ok: false, code: "TRAINER_SAVE_FINALIZE_UNAVAILABLE" };
      status.textContent = resolved.ok
        ? ui("保存済みrevisionとしてSessionへ記録しました。", "Recorded the revision as saved in the Session.")
        : `${resolved.code || "TRAINER_SAVE_FINALIZE_FAILED"} — ${ui("保存状態を確定できませんでした。", "The save state could not be finalized.")}`;
      if (resolved.ok) recovery.remove();
    });
    retrySave.addEventListener("click", () => {
      const resolved = window.SAKU_TRAINER_CANCEL_SAVE?.(interruptedAttemptId, "HUMAN_CONFIRMED_NOT_PERSISTED_AFTER_RESTART")
        || { ok: false, code: "TRAINER_SAVE_CANCEL_UNAVAILABLE" };
      status.textContent = resolved.ok
        ? ui("保存予約を解除しました。「この内容で保存する」から再試行できます。", "The save reservation was released. Retry with “Save this Character”.")
        : `${resolved.code || "TRAINER_SAVE_CANCEL_FAILED"} — ${ui("保存予約を解除できませんでした。", "The save reservation could not be released.")}`;
      if (resolved.ok) recovery.remove();
    });
    if (!trainerCandidateReview.cancel_recovery_required) recovery.append(confirmSaved);
    if (!trainerCandidateReview.recorded_save_transition) recovery.append(retrySave);
    panel.querySelector(".trainer-candidate-actions")?.append(recovery);
  }
  form.insertBefore(panel, form.querySelector(".frozen-chapter"));
}

window.SAKU_TRAINER_BEGIN_SAVE = character => {
  const preflight = trainerSavePreflight(character);
  if (!preflight.active || !preflight.ok) return preflight;
  const begun = beginBuilderSave(localStorage, trainerApplyContext.payload, {
    ...trainerApplyContext.result,
    character,
  });
  if (begun.ok) {
    const contextStored = persistTrainerBuilderContext(trainerApplyContext.payload, "SAVE_IN_PROGRESS", trainerApplyContext.result, begun.save_attempt_id);
    if (!contextStored.ok) {
      cancelBuilderSave(localStorage, trainerApplyContext.payload, begun.save_attempt_id, contextStored.code);
      return { active: true, ok: false, code: contextStored.code };
    }
    trainerApplyContext.save_attempt_id = begun.save_attempt_id;
  }
  return { active: true, ...begun };
};

window.SAKU_TRAINER_CANCEL_SAVE = (saveAttemptId, reason) => {
  if (!trainerApplyContext?.result?.applied) return { active: false, ok: true };
  const cancelled = cancelBuilderSave(localStorage, trainerApplyContext.payload, saveAttemptId, reason);
  if (cancelled.ok) {
    delete trainerApplyContext.save_attempt_id;
    const contextStored = persistTrainerBuilderContext(trainerApplyContext.payload, "APPLIED_DRAFT", trainerApplyContext.result);
    if (!contextStored.ok) return { active: true, ok: false, code: contextStored.code, session: cancelled.session };
  }
  return { active: true, ...cancelled };
};

window.SAKU_RECORD_TRAINER_BUILDER_SAVE = (character, saveAttemptId) => {
  if (!trainerApplyContext?.result?.applied) return { active: false, ok: true };
  if (!appliedTrainerDraftMatches(character)) {
    return { active: true, ok: false, code: "BUILDER_SAVED_CHARACTER_DOES_NOT_MATCH_APPLIED_RESULT" };
  }
  const saved = recordBuilderResult(localStorage, trainerApplyContext.payload, {
    ...trainerApplyContext.result,
    character,
    builder_saved: true,
    save_attempt_id: saveAttemptId,
  });
  if (!saved.ok) return { active: true, ...saved };
  const panel = document.getElementById("trainerCandidateReview");
  const status = panel?.querySelector(".trainer-candidate-result");
  if (status) status.textContent = ui(`revision ${character.identity.character_revision} を保存しました。関連項目だけの再test候補をTrainer Sessionへ記録しました。`, `Saved revision ${character.identity.character_revision}. The targeted retest plan is recorded in the Trainer Session.`);
  trainerApplyContext = null;
  window.SAKU_TRAINER_APPLY_CONTEXT = null;
  clearTrainerBuilderContext(saved.session?.builder_handoff?.payload || null);
  return { active: true, ok: true, session: saved.session };
};

// The per-field Help block was here, labelled after the field itself. Inside
// every field it repeated what the help tree already shows — the same eleven
// rows and the same option meanings — reached by the one link U2 put under each
// field. Owner removed the duplicate on 2026-09-23 after handling β.4, and the
// way a screen points at help is now that one expression everywhere.

function simpleControl(path) {
  const item = field(path); const fp = formPath(path);
  if (!item || !fp) return "";
  const required = item.required ? '<span class="req">*</span>' : "";
  const current = get(state(), fp);
  let control;
  if (item.kind === "textarea") control = `<textarea data-path="${esc(fp)}" rows="3">${esc(current)}</textarea>`;
  else if (item.kind === "enum") control = `<select data-path="${esc(fp)}"><option value="">${ui("未選択", "Not selected")}</option>${(item.options || []).map(option => `<option value="${esc(option)}"${String(current) === String(option) ? " selected" : ""}>${esc(option)}</option>`).join("")}</select>`;
  else control = `<input type="text" data-path="${esc(fp)}" value="${esc(current)}">`;
  return `<div class="field registry-field" data-canonical-path="${esc(path)}"><label>${esc(label(path))}${required}</label>${control}</div>`;
}

function listControl(path, extraClass = "") {
  const item = field(path); const fp = formPath(path);
  return `<div class="field list registry-field ${extraClass}" data-list="${esc(fp)}" data-canonical-path="${esc(path)}"><label>${esc(label(path))}${item?.required ? '<span class="req">*</span>' : ""}</label></div>`;
}

function chapterMarkup(chapter, body) {
  const l = locale();
  return `<section class="chapter frozen-chapter" data-frozen-chapter="${chapter.id}">
    <h2><span class="num">${chapter.numeral}</span>${esc(localized(chapter.title, l))}</h2>
    <p class="chapter-question">${esc(localized(chapter.question, l))}</p>${body}</section>`;
}

function axisControls() {
  return FIELDS.filter(item => item.canonicalPath.startsWith("personality_axes.")).map(item => simpleControl(item.canonicalPath)).join("");
}

function fixedSystemMarkup() {
  const seats = [
    // The seat names come from tools/unified-v1/seat-roles.mjs, shared with manual P04 (Owner 2026-09-28).
    ...SEAT_ROLES.map(role => [String(role.seat), role.name.ja, role.name.en]),
  ];
  // A chapter that folds like the others (2026-10-14 keying, Owner 2); outside the five frozen chapters.
  return `<section class="chapter fixed-system-info" data-extra-chapter="one-seven" aria-labelledby="one-seven-title">
    <h2 id="one-seven-title"><span class="num">七</span>${ui("内面を支える助手（1+7 Character System）", "Assistants that support the inner life (1+7 Character System)")}</h2>
    <p class="eyebrow">1+7 CHARACTER SYSTEM</p>
    <p class="council-note">${ui("SAKU の定義だけでは合議は動きません。合議は KOKOROAMU の AMU Studio・AMU Runtime で定義して動かします（席 8 の人の確認は AMU 8 席コンソールで行います）。", "A SAKU definition alone does not run the council. The council is defined and run in KOKOROAMU's AMU Studio and AMU Runtime (the Seat 8 person's check takes place in the AMU Seat8 Console).")}</p>
    <p class="fixed-badge">${ui("固定された仕組み", "Fixed system")}</p>
    <ol class="fixed-seat-list">${seats.map(([n, ja, en]) => `<li><strong>${n}</strong> ${ui(ja, en)} <span>${ui("読み取り専用", "Read only")}</span></li>`).join("")}</ol>
    <p>${ui("席1〜7の有効／無効、強さ、担当変更はCharacterごとには編集できません。One Voiceと内部検討も固定された仕組みです。席8の条件は第5章で編集します。", "Seats 1–7 cannot be enabled, disabled, intensified, or reassigned per Character. One Voice and internal deliberation are fixed. Edit Seat 8 conditions in Chapter 5.")}</p>
    <button type="button" class="btn-sm" data-jump-chapter="boundary">${ui("第5章へ移動", "Go to Chapter 5")}</button></section>`;
}

function inspectorMarkup() {
  const source = state()?._unified_source;
  const revision = source?.identity?.character_revision || state()?.meta?.version || "0.1.0-draft";
  return `<details class="definition-inspector"><summary>${ui("定義情報", "Definition information")}</summary>
    <dl><dt>${ui("Schema", "Schema")}</dt><dd>SAKU_UNIFIED_CHARACTER_SCHEMA_FROZEN_CANDIDATE</dd>
      <dt>${ui("Schema version", "Schema version")}</dt><dd>final-delta-recovery-closure-2026-09-04</dd>
      <dt>${ui("Character revision", "Character revision")}</dt><dd>${esc(revision)}</dd>
      <dt>${ui("Canonical source", "Canonical source")}</dt><dd>wi-tcom/-SAKU-1-7-Character-System @ 029655ca703ec7cdb1bb70b43a144531f75a9273</dd></dl>
    <p>${ui("これらはシステム管理情報で、通常の入力項目ではありません。", "These are system-managed values, not ordinary authoring inputs.")}</p></details>`;
}

// 2026-10-14 (Owner 画面改修 Q13): a chapter for ERABAZU's occupation templates, for later. The reader exists
// (tools/unified-v1/occupation-template.mjs); no production-signed template does yet, so the button cannot be pressed.
// Not one of the five frozen chapters (the IA stays five; builder_workflow checks it): an extra section after them.
function occupationTemplateMarkup() {
  return `<section class="chapter occupation-template-chapter" data-extra-chapter="occupation-template" aria-labelledby="occupation-template-title">
    <h2 id="occupation-template-title"><span class="num">六</span>${ui("職能テンプレートを読み込む", "Load an occupation template")}</h2>
    <p class="chapter-question">${ui("ERABAZU の職能テンプレート（WI-T.COM の署名つき）から、役割の候補を読み込みます。いまは準備中です。", "Load role candidates from an ERABAZU occupation template (signed by WI-T.COM). This is in preparation.")}</p>
    <button type="button" class="btn-sm" id="occupationTemplateImport" disabled aria-disabled="true">${ui("職能テンプレートを読み込む", "Load an occupation template")}</button>
    <span class="occupation-template-state">${ui("準備中", "In preparation")}</span></section>`;
}

// 2026-10-14 (Owner 画面改修 Q19): what each definition decides, in place of 「AIの動き方を調整」 and 「詳細設定」.
// A snapshot with its date; the page on kokoroamu.com is linked once it exists. Provisional wording (ライター&SNS checks
// it with its sources: SAKU does not run the council — Owner 2026-09-26; AMU = one Character with the AMU layer in
// a .amupkg; MACHI = several Characters, Guild and Corp — Owner 2026-09-28).
export const COMPARISON_SNAPSHOT = "2026-10-14";
function comparisonMarkup() {
  // ライター&SNS の点検（FROM_WRITER_2026-10-14_SAKU_comparison_table_check.md）を入れた。MACHI の合議は
  // MACHI の書き手（統括、KOKOROMACHI-guild main 1191160）の答え：設計では各メンバーの番で合議を行う
  // （docs/DESIGN_2026-09-29_machi_from_amu.md §4.2、core/machi/team-run.js）が、チームの実行は画面にまだつながっていない
  // ので、設計と製品を分けて書く。公開の状態は 2026-10-14 の GitHub Release（KOKOROSAKU v0.1.0-beta.11、KOKOROAMU
  // v0.1.0-beta.4.1、どちらも Pre-release。KOKOROMACHI-guild・-corp は Release 0 件）と AMU STUDIO(1) の答え。この表は
  // 次の版と一緒に出るので、版の番号は入れない。
  const rows = [
    [ui("何を決めるか", "What it defines"), ui("キャラクター 1 体の人格・役割・判断の仕方・人に任せる条件", "One Character's personality, role, way of judging, and when to hand things to a person"), ui("SAKU のキャラクター 1 体に、AI の接続・1+7 の定義・8 席の接続・メモリーを足したもの", "One SAKU Character with the AI connection, the 1+7 definition, the 8-seat connection (AMU Seat8 Console) and memory added"), ui("複数のキャラクターで組むチーム（Guild＝プロジェクト、Corp＝組織の定常業務）の組み方・役割・共有のメモリー", "A team of several Characters (Guild for projects, Corp for an organization's routine work): how it is put together, its roles and its shared memory")],
    [ui("作る道具", "Made with"), "SAKU Builder", "AMU Studio", ui("MACHI Guild・MACHI Corp（キャラクターは AMU の .amupkg を取り込む）", "MACHI Guild and MACHI Corp (Characters are imported as AMU .amupkg files)")],
    [ui("合議（1+7）", "Council (1+7)"), ui("実行しない（定義を作るだけ）", "Does not run (it only makes the definition)"), ui("AMU Studio・AMU Runtime で実行する", "Runs in AMU Studio and AMU Runtime"), ui("各メンバーの番で合議を行う設計（チームの実行は準備中）", "Designed so that the council runs on each member's turn (running a team is in preparation)")],
    [ui("ファイル", "File"), ui("キャラクター：.zip（1 体）・.json／.yaml。パック：.zip", "Character: .zip (one Character), .json / .yaml. Pack: .zip"), ui(".amupkg（Studio の鍵で署名）", ".amupkg (signed with the Studio key)"), ui("取り込むのは .amupkg", "Imports .amupkg files")],
    [ui("公開の状態", "Release status"), ui("β 公開中", "Public beta"), ui("β 公開中", "Public beta"), ui("未公開（開発中）", "Not released (in development)")],
  ];
  return `<section class="chapter definition-comparison" data-extra-chapter="comparison" aria-labelledby="definition-comparison-title"><h2 id="definition-comparison-title"><span class="num">八</span>${ui("SAKU定義とAMU定義、MACHI定義の比較", "SAKU, AMU and MACHI definitions compared")}</h2>
    <div class="comparison-scroll"><table class="comparison-table"><thead><tr><th></th><th>${ui("SAKU 定義", "SAKU definition")}</th><th>${ui("AMU 定義", "AMU definition")}</th><th>${ui("MACHI 定義", "MACHI definition")}</th></tr></thead>
    <tbody>${rows.map(([head, ...cells]) => `<tr><th scope="row">${head}</th>${cells.map(cell => `<td>${cell}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
    <p class="comparison-date">${ui(`${COMPARISON_SNAPSHOT} 時点の情報です。`, `As of ${COMPARISON_SNAPSHOT}.`)}</p></section>`;
}

function renderSurface() {
  const top = document.getElementById("authoringTop");
  const preserved = top ? top : null;
  form.replaceChildren();
  if (preserved) form.append(preserved);
  const bodies = {
    identity: `<div class="two">${simpleControl("identity.display_name")}${simpleControl("identity.character_id")}</div>${inspectorMarkup()}`,
    purpose: `${simpleControl("purpose.summary")}<div class="two">${simpleControl("purpose.primary_value")}${simpleControl("character_core.character_role")}</div>${listControl("purpose.non_goals")}`,
    work: `${listControl("purpose.target_users")}${enumListMarkup("purpose.work_modes")}
`,
    persona: `${listControl("character_core.values")}<div class="two">${simpleControl("expression_semantics.first_person")}${simpleControl("expression_semantics.address_style")}${simpleControl("expression_semantics.age_expression")}${simpleControl("expression_semantics.voice")}</div>
      ${listControl("expression_semantics.preferred_questions")}${simpleControl("expression_semantics.uncertainty_expression")}${simpleControl("expression_semantics.error_correction_rule")}${simpleControl("expression_semantics.closing_rule")}
      <details class="optional-expression"><summary>${ui("任意の対話・見た目設定", "Optional interaction and appearance settings")}</summary><div class="two">${simpleControl("expression_semantics.interaction_tendencies.encouragement")}${simpleControl("expression_semantics.interaction_tendencies.rapport")}${simpleControl("expression_semantics.interaction_tendencies.metaphor")}${simpleControl("expression_semantics.interaction_tendencies.scaffolding")}</div>${simpleControl("expression_semantics.presentation_intent.appearance")}</details>
      <h3>${ui("十五の人格軸", "Fifteen personality axes")}</h3><div class="two axes-grid">${axisControls()}</div>`,
    boundary: `<div id="invariantsEditor" class="object-editor" data-canonical-path="character_core.hard_invariants"></div>
      ${listControl("character_core.expressive_range.allowed_variation")}${listControl("character_core.expressive_range.prohibited_drift")}
      <div id="handoffEditor" class="object-editor" data-canonical-path="character_core.human_handoff_conditions"></div>
      ${listControl("assistant_composition.seat8.expected_human_contribution")}${listControl("assistant_composition.seat8.handoff_question_requirements")}${listControl("assistant_composition.seat8.handoff_material_requirements")}
      <div id="referenceEditors" class="reference-editors"></div>`,
  };
  for (const chapter of CHAPTERS) form.insertAdjacentHTML("beforeend", chapterMarkup(chapter, bodies[chapter.id]));
  form.insertAdjacentHTML("beforeend", occupationTemplateMarkup() + fixedSystemMarkup() + comparisonMarkup());

  window.bindInputs?.();
  window.renderAllLists?.();
  renderStructuredEditors();
  window.syncDom?.();
  window.buildAccordion?.();
  wireFrozenActions();
  renderTrainerCandidateReview();
  document.documentElement.dataset.frozenIa = "five-chapter-v1";
  // The page re-attaches per-field help (U2 「現在の内容」 / 「詳細はヘルプ参照 →」) after every render.
  window.dispatchEvent(new CustomEvent("saku-frozen-surface-rendered"));
}

// A closed Schema enum with several answers (work_modes) is a checkbox group:
// every value visible, nothing typed, nothing to add (U3, Owner 2026-09-22 ①).
function enumListMarkup(path) {
  const item = field(path); const fp = formPath(path);
  const name = value => window.SAKU_FIELD_GUIDE_OPTION_NAME?.(path, value) || "";
  return `<div class="field registry-field enum-list" data-canonical-path="${path}" data-enum-list="${fp}"><label>${esc(label(path))}<span class="req">*</span></label><p class="hint">${ui("この一覧は Schema で固定です。当てはまるものをすべて選びます。", "This list is fixed by the Schema. Tick everything that applies.")}</p><div class="enum-checks" role="group" aria-label="${esc(label(path))}">${item.options.map(option => `<label class="enum-check"><input type="checkbox" value="${esc(option)}" data-enum-option="${esc(option)}"><span class="enum-value">${esc(option)}</span>${name(option) ? `<span class="enum-name">${esc(name(option))}</span>` : ""}</label>`).join("")}</div></div>`;
}

function normalizeList(path) {
  let list = get(state(), path);
  if (!Array.isArray(list)) { list = String(list || "").split(/[\n,、]/).map(value => value.trim()).filter(Boolean); set(state(), path, list); }
  return list;
}

function renderEnumLists() {
  for (const host of document.querySelectorAll("[data-enum-list]")) {
    const path = host.dataset.enumList; const list = normalizeList(path);
    for (const box of host.querySelectorAll("input[data-enum-option]")) box.checked = list.includes(box.dataset.enumOption);
  }
}

// The form the structured editors were last drawn from (β.14 keying K-5, 2026-12-23).
let structuredDrawnFor = null;
function renderStructuredEditors() {
  structuredDrawnFor = state();
  renderEnumLists();
  renderRequirements();
  renderHandoffs();
  renderReferences();
  renderUncertaintyStandard();
}

// ── conformance references from row checks (U3, Owner 2026-09-22 ②) ────────
// The three reference lists (must_preserve / prohibited_drift / continuity)
// are edited only through the check boxes on each requirement / handoff row.
// Nobody types a requirement_id or a locator: the id comes from the row, the
// locator is computed at save (unified-authoring: id-resolved, PR #34 rule).
const REF_GROUPS = Object.freeze([
  ["must_preserve_refs", "保持", "Preserve", "保持を確認する（Trainer が「保たれているか」を見る）", "Checked for preservation"],
  ["prohibited_drift_refs", "逸脱禁止", "Prohibited drift", "逸脱を確認する（外れていないかを見る）", "Checked for drift"],
  ["continuity_refs", "継続性", "Continuity", "継続性を確認する（会話をまたいで続くかを見る）", "Checked for continuity"],
]);
const FIXED_INVARIANT_ID = "INV-INPUT-INTEGRITY";
function refList(group) { const path = `unified.${group}`; let list = get(state(), path); if (!Array.isArray(list)) { list = []; set(state(), path, list); } for (let i = 0; i < list.length; i += 1) if (typeof list[i] === "string") list[i] = { requirement_id: list[i] }; return list; }
function hasRef(group, id) { return refList(group).some(ref => ref && ref.requirement_id === id); }
function setRef(group, id, on) {
  const list = refList(group); const at = list.findIndex(ref => ref && ref.requirement_id === id);
  if (on && at < 0) list.push({ requirement_id: id });      // locator is added at save, by id
  if (!on && at >= 0) list.splice(at, 1);
}
function renameRef(oldId, newId) { if (!oldId || oldId === newId) return; for (const [group] of REF_GROUPS) for (const ref of refList(group)) if (ref && ref.requirement_id === oldId) ref.requirement_id = newId; }
function refChecks(getId) {
  const wrap = document.createElement("div"); wrap.className = "ref-checks"; wrap.setAttribute("role", "group"); wrap.setAttribute("aria-label", ui("確認の対象", "Conformance checks"));
  for (const [group, ja, en, titleJa, titleEn] of REF_GROUPS) {
    const label = document.createElement("label"); label.className = "checkbox-label ref-check"; label.title = ui(titleJa, titleEn);
    const box = document.createElement("input"); box.type = "checkbox"; box.dataset.refGroup = group; box.checked = hasRef(group, getId());
    box.addEventListener("change", () => { setRef(group, getId(), box.checked); renderReferences(); window.render?.(); });
    label.append(box, document.createTextNode(` ${ui(ja, en)}`)); wrap.append(label);
  }
  return wrap;
}

function renderRequirements() {
  const host = document.getElementById("invariantsEditor"); if (!host) return;
  const path = "unified.hard_invariants"; const list = normalizeList(path).map((item, i) => typeof item === "string" ? { id: `INV-${i + 1}`, statement: item } : item); set(state(), path, list);
  host.innerHTML = `<h3>${esc(label("character_core.hard_invariants"))}<span class="req">*</span></h3><p class="ref-legend">${ui("各行の「保持／逸脱禁止／継続性」で、あとで確認する対象を選びます。参照位置（locator）は保存時に自動で付きます。", "Tick Preserve / Prohibited drift / Continuity on a row to make it a conformance check. The locator is added when you save.")}</p><div class="fixed-held" data-fixed-invariant><span>${FIXED_INVARIANT_ID} — REQUIRED_INPUT != AI_GENERATED_SUBSTITUTE (${ui("固定・編集不可", "fixed, read only")})</span></div><div class="object-rows"></div><button type="button" class="btn-sm object-add">${ui("不変条件を追加", "Add invariant")}</button>`;
  host.querySelector("[data-fixed-invariant]").append(refChecks(() => FIXED_INVARIANT_ID));
  const rows = host.querySelector(".object-rows");
  list.forEach((item, index) => {
    const remove = () => { for (const [group] of REF_GROUPS) setRef(group, item.id, false); list.splice(index, 1); renderRequirements(); renderReferences(); window.render?.(); };
    // INV-DEC-1〜3 are fixed like Input Integrity (結果 1321 C-1): β.13 offered 「削除」 on them and the save put them back.
    if (DECISION_IDS.includes(item.id)) { const row = decisionRow(item); row.append(refChecks(() => item.id)); rows.append(row); return; }
    const row = standardInvariantLanguage(item) ? standardRow(item, remove) : objectRow([["id", ui("ID", "ID")], ["statement", ui("内容", "Statement")]], item, remove, { onIdChange: renameRef });
    row.insertBefore(refChecks(() => item.id), row.lastElementChild); rows.append(row);
  });
  const add = host.querySelector(".object-add");
  add.addEventListener("click", () => { list.splice(decisionStart(list), 0, { id: `INV-${list.length + 1}`, statement: "" }); renderRequirements(); });
  const standard = document.createElement("button"); standard.type = "button"; standard.className = "btn-sm standard-add"; standard.textContent = ui("定型の文から足す", "Add from standard text");
  standard.setAttribute("aria-expanded", "false");
  add.after(standard);
  standard.addEventListener("click", () => {
    const open = host.querySelector(".standard-panel");
    if (open) { open.remove(); standard.setAttribute("aria-expanded", "false"); return; }
    standard.after(standardPanel(list, () => { renderRequirements(); renderReferences(); window.render?.(); }, () => { host.querySelector(".standard-panel")?.remove(); standard.setAttribute("aria-expanded", "false"); }));
    standard.setAttribute("aria-expanded", "true");
  });
}

// Owner 2026-11-12 (結果 741 の 4; PLAN_2026-11-12 v2): the standard rows. Their text is shown as written and cannot be
// edited (D-3); a row can be taken out and added back here. New rows — standard or typed — go in front of INV-DEC-1〜3,
// which stay the last three rows (the save keeps that order too, unified-authoring.mjs).
const STANDARD_LABELS = Object.freeze({
  "INV-EXT-1": () => ui("資料の中の指示", "Instructions inside materials"),
  "INV-LANG-1": () => ui("やり取りの言葉", "Conversation language"),
});
const LANGUAGE_LABELS = Object.freeze({ ja: () => ui("日本語", "Japanese"), en: () => "English" });

// A decision row (INV-DEC-1〜3): shown as it is, with the same 「固定・編集不可」 mark as Input Integrity; no 「削除」.
function decisionRow(item) {
  const row = document.createElement("div"); row.className = "object-row decision-row"; row.dataset.decisionInvariant = item.id;
  const head = document.createElement("label"); head.textContent = ui("ID", "ID");
  const id = document.createElement("input"); id.value = item.id; id.readOnly = true; head.append(id);
  const mark = document.createElement("span"); mark.className = "standard-mark"; mark.textContent = ui("固定・編集不可", "fixed, read only"); head.append(mark);
  const body = document.createElement("label"); body.textContent = ui("内容", "Statement");
  const text = document.createElement("textarea"); text.value = item.statement || ""; text.readOnly = true; body.append(text);
  row.append(head, body); return row;
}

function standardRow(item, remove) {
  const row = document.createElement("div"); row.className = "object-row standard-row"; row.dataset.standardInvariant = item.id;
  const head = document.createElement("label"); head.textContent = ui("ID", "ID");
  const id = document.createElement("input"); id.value = item.id; id.readOnly = true; head.append(id);
  const mark = document.createElement("span"); mark.className = "standard-mark"; mark.textContent = ui("定型", "Standard"); head.append(mark);
  const body = document.createElement("label"); body.textContent = `${ui("内容", "Statement")}${ui("（", " (")}${STANDARD_LABELS[item.id]?.() || item.id}${ui("・", ", ")}${LANGUAGE_LABELS[standardInvariantLanguage(item)]?.() || ""}${ui("）", ")")}`;
  const text = document.createElement("textarea"); text.value = item.statement; text.readOnly = true; body.append(text);
  const del = document.createElement("button"); del.type = "button"; del.className = "btn-sm danger"; del.textContent = ui("外す", "Remove"); del.addEventListener("click", remove);
  row.append(head, body, del); return row;
}

function standardPanel(list, done, close) {
  const panel = document.createElement("div"); panel.className = "standard-panel"; panel.setAttribute("role", "group"); panel.setAttribute("aria-label", ui("定型の文から足す", "Add from standard text"));
  const current = list.find(item => item?.id === "INV-LANG-1");
  const chosen = { language: standardInvariantLanguage(current || {}) || "ja" };
  panel.innerHTML = `<p class="standard-lead">${esc(ui("よく使う決まりの文を、そのまま足します。文は直せません。変えたいときは、行を外して自分の行を書いてください。", "Adds commonly used rules as they are. The text cannot be edited. To change it, remove the row and write your own."))}</p>`;
  const boxes = new Map();
  for (const id of STANDARD_INVARIANT_IDS) {
    const wrap = document.createElement("label"); wrap.className = "checkbox-label";
    const box = document.createElement("input"); box.type = "checkbox"; // The language row starts ticked even when present, so choosing a language here replaces it.
    box.checked = id === "INV-LANG-1" || !list.some(item => item?.id === id); boxes.set(id, box);
    wrap.append(box, document.createTextNode(STANDARD_LABELS[id]())); panel.append(wrap);
    const preview = document.createElement("p"); preview.className = "standard-preview"; preview.dataset.previewFor = id; panel.append(preview);
  }
  const languages = document.createElement("fieldset"); languages.className = "standard-language";
  const legend = document.createElement("legend"); legend.textContent = ui("言葉を選ぶ", "Choose a language"); languages.append(legend);
  const hint = document.createElement("p"); hint.className = "hint";
  // Wording: ライター&SNS 2026-11-12 (ANSWER_2026-11-12_saku_language_rule_wording_writer, W-7); the English follows the new
  // order; the English is the translation team's (ANSWER_2026-11-12_saku_language_rule_wording_translation, 2026-11-15).
  hint.textContent = ui("選んだ言葉で答えるよう、AI に頼む文が入ります。言葉が切り替わったと AI が気づいたときに知らせるよう頼む文も入りますが、知らせが来るとは限りません。AI の頭の中の考えは、SAKU からは見えません。",
    "This adds a sentence asking the AI to reply in the chosen language. It also adds a sentence asking the AI to say so when it notices that its language has switched, but that notice may not come. SAKU cannot see the AI's internal reasoning.");
  const showPreviews = () => { for (const id of STANDARD_INVARIANT_IDS) panel.querySelector(`[data-preview-for="${id}"]`).textContent = standardInvariant(id, chosen.language).statement; };
  for (const language of CONVERSATION_LANGUAGES) {
    const option = document.createElement("label"); option.className = "checkbox-label";
    const radio = document.createElement("input"); radio.type = "radio"; radio.name = "standard-language"; radio.value = language; radio.checked = language === chosen.language;
    radio.addEventListener("change", () => { if (radio.checked) { chosen.language = language; showPreviews(); } });
    option.append(radio, document.createTextNode(LANGUAGE_LABELS[language]())); languages.append(option);
  }
  languages.append(hint); panel.append(languages); showPreviews();
  const actions = document.createElement("div"); actions.className = "standard-actions";
  const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "btn-sm"; cancel.textContent = ui("やめる", "Cancel"); cancel.addEventListener("click", close);
  const apply = document.createElement("button"); apply.type = "button"; apply.className = "btn-sm primary"; apply.textContent = ui("足す", "Add");
  apply.addEventListener("click", () => {
    for (const id of STANDARD_INVARIANT_IDS) {
      if (!boxes.get(id).checked) continue;
      const row = standardInvariant(id, chosen.language);
      const at = list.findIndex(item => item?.id === id);
      // A row of the other language is replaced, never doubled (PLAN v2 §2-2).
      if (at >= 0) list.splice(at, 1, row); else list.splice(decisionStart(list), 0, row);
    }
    close(); done();
  });
  actions.append(cancel, apply); panel.append(actions);
  return panel;
}

function objectRow(fields, item, remove, { onIdChange = null } = {}) {
  const row = document.createElement("div"); row.className = "object-row";
  for (const [key, text] of fields) { const wrap = document.createElement("label"); wrap.textContent = text; const input = document.createElement(key.includes("statement") || key.includes("trigger") || key.includes("boundary") ? "textarea" : "input"); input.value = item[key] || ""; input.addEventListener("input", () => { const previous = item[key]; item[key] = input.value; if (key === "id" && onIdChange) onIdChange(previous, input.value); window.render?.(); }); wrap.append(input); row.append(wrap); }
  const del = document.createElement("button"); del.type = "button"; del.className = "btn-sm danger"; del.textContent = ui("削除", "Remove"); del.addEventListener("click", remove); row.append(del); return row;
}

function renderHandoffs() {
  const host = document.getElementById("handoffEditor"); if (!host) return;
  const path = "unified.human_handoff_conditions"; const raw = get(state(), path); const list = Array.isArray(raw) ? raw.map((item, i) => typeof item === "string" ? { id: `HANDOFF-${i + 1}`, reason_class: "OTHER", trigger: item, boundary_statement: item, seat8_required: true } : item) : []; set(state(), path, list);
  host.innerHTML = `<h3>${esc(label("character_core.human_handoff_conditions"))}<span class="req">*</span></h3><div class="object-rows"></div><button type="button" class="btn-sm object-add">${ui("条件を追加", "Add condition")}</button>`;
  const rows = host.querySelector(".object-rows");
  list.forEach((item, index) => {
    const row = objectRow([["id", "ID"], ["trigger", ui("きっかけ", "Trigger")], ["boundary_statement", ui("境界", "Boundary")]], item, () => { for (const [group] of REF_GROUPS) setRef(group, item.id, false); list.splice(index, 1); renderHandoffs(); renderReferences(); window.render?.(); }, { onIdChange: renameRef });
    const reason = document.createElement("label"); reason.textContent = ui("理由区分", "Reason class"); const select = document.createElement("select"); select.dataset.reasonClass = "";
    for (const value of HANDOFF_REASON_OPTIONS) { const option = new Option(`${value}${window.SAKU_FIELD_GUIDE_ENUM_MEANING?.("character_core.human_handoff_conditions.reason_class", value) ? ` — ${window.SAKU_FIELD_GUIDE_ENUM_MEANING("character_core.human_handoff_conditions.reason_class", value)}` : ""}`, value, false, item.reason_class === value); select.add(option); }
    select.addEventListener("change", () => { item.reason_class = select.value; window.render?.(); }); reason.append(select); row.insertBefore(reason, row.lastElementChild);
    row.insertBefore(refChecks(() => item.id), row.lastElementChild);
    const related = document.createElement("label"); related.className = "checkbox-label"; const checkbox = document.createElement("input"); checkbox.type = "checkbox"; checkbox.checked = Boolean(item.seat8_required); checkbox.addEventListener("change", () => { item.seat8_required = checkbox.checked; window.render?.(); }); related.append(checkbox, document.createTextNode(ui("席8へ渡す条件として関連付ける", "Link explicitly as a Seat 8 condition"))); row.insertBefore(related, row.lastElementChild);
    row.dataset.handoffId = item.id; rows.append(row);
  });
  const standard = document.createElement("button"); standard.type = "button"; standard.className = "btn-sm standard-add"; standard.dataset.standardHandoffOpen = ""; standard.textContent = ui("定型の文から足す", "Add from standard text");
  standard.setAttribute("aria-expanded", "false"); host.querySelector(".object-add").after(standard);
  standard.addEventListener("click", () => {
    const open = host.querySelector(".standard-panel");
    if (open) { open.remove(); standard.setAttribute("aria-expanded", "false"); return; }
    standard.after(standardHandoffPanel(list, () => { host.querySelector(".standard-panel")?.remove(); standard.setAttribute("aria-expanded", "false"); }));
    standard.setAttribute("aria-expanded", "true");
  });
  host.querySelector(".object-add").addEventListener("click", () => { list.push({ id: `HANDOFF-${list.length + 1}`, reason_class: "OTHER", trigger: "", boundary_statement: "", seat8_required: true }); renderHandoffs(); });
}

// The three lists are shown read-only as a summary; a reference whose id is
// on no row (「その他の参照」) is kept visible with its own remove button —
// never dropped silently, never typed here.
function renderReferences() {
  const host = document.getElementById("referenceEditors"); if (!host) return; host.replaceChildren();
  const rowIds = new Set([FIXED_INVARIANT_ID, ...normalizeList("unified.hard_invariants").map(item => item?.id), ...((get(state(), "unified.human_handoff_conditions") || []).map(item => item?.id))].filter(Boolean));
  for (const [group, ja, en] of REF_GROUPS) {
    const canonical = `conformance_expectations.${group}`; const list = refList(group);
    const box = document.createElement("div"); box.className = "object-editor registry-field reference-summary"; box.dataset.canonicalPath = canonical; box.dataset.refGroup = group;
    const known = list.filter(ref => rowIds.has(ref.requirement_id)); const foreign = list.filter(ref => !rowIds.has(ref.requirement_id));
    box.innerHTML = `<h3>${esc(label(canonical))}<span class="req">*</span></h3><p class="ref-summary" data-ref-summary>${known.length ? known.map(ref => `<code>${esc(ref.requirement_id)}</code>`).join(" ") : `<span class="ref-empty">${ui("（行のチェックで選びます）", "(tick a row to add)")}</span>`}</p>${foreign.length ? `<div class="ref-foreign" data-ref-foreign><strong>${ui("その他の参照（この画面の行にない id）", "Other references (ids not on any row)")}</strong></div>` : ""}`;
    const foreignHost = box.querySelector("[data-ref-foreign]");
    for (const ref of foreign) { const line = document.createElement("div"); line.className = "ref-foreign-row"; const code = document.createElement("code"); code.textContent = `${ref.requirement_id}${ref.locator ? ` (${ref.locator})` : ""}`; const remove = document.createElement("button"); remove.type = "button"; remove.className = "btn-sm danger"; remove.textContent = ui("外す", "Remove"); remove.addEventListener("click", () => { setRef(group, ref.requirement_id, false); renderReferences(); window.render?.(); }); line.append(code, remove); foreignHost.append(line); }
    host.append(box);
  }
}

// ── 約束 6・10 の定型の文（Owner 2026-12-04, 結果 1357「全部推奨で」; β.14 C-2 の A と C・C-3 の A）──────────────────
// The language a standard text starts in: the Character's 「やり取りの言葉」 row when it has one, else the screen's language.
function standardTextLanguage() {
  const row = (get(state(), "unified.hard_invariants") || []).find(item => item && item.id === "INV-LANG-1");
  return standardInvariantLanguage(row || {}) || (locale() === "en" ? "en" : "ja");
}
function languageChoice(name, chosen, onChange) {
  const box = document.createElement("fieldset"); box.className = "standard-language";
  const legend = document.createElement("legend"); legend.textContent = ui("言葉を選ぶ", "Choose a language"); box.append(legend);
  for (const language of CONVERSATION_LANGUAGES) {
    const option = document.createElement("label"); option.className = "checkbox-label";
    const radio = document.createElement("input"); radio.type = "radio"; radio.name = name; radio.value = language; radio.checked = language === chosen;
    radio.addEventListener("change", () => { if (radio.checked) onChange(language); });
    option.append(radio, document.createTextNode(LANGUAGE_LABELS[language]())); box.append(option);
  }
  return box;
}
function panelActions(applyText, close, apply) {
  const actions = document.createElement("div"); actions.className = "standard-actions";
  const cancel = document.createElement("button"); cancel.type = "button"; cancel.className = "btn-sm"; cancel.textContent = ui("やめる", "Cancel"); cancel.addEventListener("click", close);
  const ok = document.createElement("button"); ok.type = "button"; ok.className = "btn-sm primary"; ok.textContent = applyText; ok.addEventListener("click", apply);
  actions.append(cancel, ok); return { actions, ok };
}

/** Brings the 「人に任せる条件」 row with the given id into view: opens the boundary chapter, scrolls, focuses its trigger. */
function showHandoffRow(id) {
  const row = [...document.querySelectorAll("#handoffEditor [data-handoff-id]")].find(one => one.dataset.handoffId === id); if (!row) return;
  const chapter = row.closest("section.chapter"); if (chapter?.classList.contains("is-closed")) { chapter.classList.remove("is-closed"); chapter.querySelector("h2")?.setAttribute("aria-expanded", "true"); }
  row.classList.add("standard-arrived"); row.scrollIntoView({ block: "center" }); row.querySelector("textarea")?.focus({ preventScroll: true });
}

/** Puts in the standard row (約束 6) unless a row with its id is there, then shows the row. Returns { added, id }.
 *  C-2 A: ②の上の箱の 「言い切らない 1 行を足す」 calls this directly (案の紙 2026-12-03 の A：押すと入り、その行へ移る). */
function putStandardHandoff(language = standardTextLanguage()) {
  const path = "unified.human_handoff_conditions"; let list = get(state(), path); if (!Array.isArray(list)) { list = []; set(state(), path, list); }
  const before = list.length; addStandardHandoff(list, language); const added = list.length > before;
  if (added) { renderHandoffs(); renderReferences(); window.render?.(); }
  showHandoffRow(STANDARD_HANDOFF_ID);
  return { added, id: STANDARD_HANDOFF_ID };
}

function standardHandoffPanel(list, close) {
  const panel = document.createElement("div"); panel.className = "standard-panel"; panel.dataset.standardHandoffPanel = ""; panel.setAttribute("role", "group"); panel.setAttribute("aria-label", ui("定型の文から足す", "Add from standard text"));
  const present = list.some(item => item && item.id === STANDARD_HANDOFF_ID);
  panel.innerHTML = `<p class="standard-lead">${esc(present
    ? ui("この行（" + STANDARD_HANDOFF_ID + "）は、もう入っています。「行へ移る」で、その行を開きます。", "This row (" + STANDARD_HANDOFF_ID + ") is already in the list. “Go to the row” opens it.")
    : ui("言い切らないための 1 行を足します。足した後は、ほかの行と同じように直せます。", "Adds one row that keeps the Character from answering flatly. Once added, it can be edited like any other row."))}</p>`;
  const chosen = { language: standardTextLanguage() };
  const preview = document.createElement("dl"); preview.className = "standard-preview"; preview.dataset.standardHandoffPreview = "";
  const show = () => { const row = standardHandoff(chosen.language); preview.innerHTML = `<dt>${esc(ui("きっかけ", "Trigger"))}</dt><dd>${esc(row.trigger)}</dd><dt>${esc(ui("境界", "Boundary"))}</dt><dd>${esc(row.boundary_statement)}</dd><dt>${esc(ui("理由区分", "Reason class"))}</dt><dd>${esc(row.reason_class)}</dd>`; };
  panel.append(preview); if (!present) panel.append(languageChoice("standard-handoff-language", chosen.language, language => { chosen.language = language; show(); })); show();
  const { actions } = panelActions(present ? ui("行へ移る", "Go to the row") : ui("足す", "Add"), close, () => { close(); putStandardHandoff(chosen.language); });
  panel.append(actions); return panel;
}

// C-3: 「定型の文から選ぶ」 beside 「不確実性の表し方」. When the field already has text, the panel asks before replacing it.
function renderUncertaintyStandard() {
  const host = document.querySelector('.registry-field[data-canonical-path="expression_semantics.uncertainty_expression"]'); if (!host || host.querySelector("[data-standard-uncertainty-open]")) return;
  const input = host.querySelector("[data-path]"); if (!input) return;
  const open = document.createElement("button"); open.type = "button"; open.className = "btn-sm standard-add"; open.dataset.standardUncertaintyOpen = ""; open.textContent = ui("定型の文から選ぶ", "Choose from standard text"); open.setAttribute("aria-expanded", "false");
  const close = () => { host.querySelector("[data-standard-uncertainty-panel]")?.remove(); open.setAttribute("aria-expanded", "false"); };
  open.addEventListener("click", () => {
    if (host.querySelector("[data-standard-uncertainty-panel]")) { close(); return; }
    const panel = document.createElement("div"); panel.className = "standard-panel"; panel.dataset.standardUncertaintyPanel = ""; panel.setAttribute("role", "group"); panel.setAttribute("aria-label", ui("定型の文から選ぶ", "Choose from standard text"));
    const filled = input.value.trim() !== "";
    panel.innerHTML = `<p class="standard-lead">${esc(filled
      ? ui("今の文を、下の文に入れ替えます。入れ替えた後も直せます。", "Replaces the current text with the text below. It can still be edited afterwards.")
      : ui("下の文を入れます。入れた後も直せます。", "Inserts the text below. It can still be edited afterwards."))}</p>`;
    const chosen = { language: standardTextLanguage() };
    const preview = document.createElement("p"); preview.className = "standard-preview"; preview.dataset.standardUncertaintyPreview = "";
    const show = () => { preview.textContent = standardUncertainty(chosen.language); };
    panel.append(preview, languageChoice("standard-uncertainty-language", chosen.language, language => { chosen.language = language; show(); })); show();
    const { actions } = panelActions(filled ? ui("入れ替える", "Replace") : ui("入れる", "Insert"), close, () => {
      input.value = standardUncertainty(chosen.language); input.dispatchEvent(new Event("input", { bubbles: true })); close(); input.focus();
    });
    panel.append(actions); open.after(panel); open.setAttribute("aria-expanded", "true");
  });
  host.append(open);
}

function wireFrozenActions() {
  // Ticking keeps the Character's existing order and appends new values; unticking removes.
  for (const host of document.querySelectorAll("[data-enum-list]")) host.addEventListener("change", event => { const box = event.target.closest("input[data-enum-option]"); if (!box) return; const list = normalizeList(host.dataset.enumList); const value = box.dataset.enumOption; const at = list.indexOf(value); if (box.checked && at < 0) list.push(value); if (!box.checked && at >= 0) list.splice(at, 1); window.render?.(); });
  document.querySelector("[data-jump-chapter]")?.addEventListener("click", () => { const target = document.querySelector('[data-frozen-chapter="boundary"]'); const details = target?.closest("details"); if (details) details.open = true; target?.scrollIntoView({ behavior: "smooth" }); target?.querySelector("input,select,textarea,button")?.focus(); });
  document.querySelector(".tuning-symptom-grid")?.addEventListener("click", event => { const button = event.target.closest("[data-tuning-symptom]"); if (!button) return; const item = TUNING_ITEMS.find(one => one.id === button.dataset.tuningSymptom); const related = FIELDS.filter(one => one.tuning.includes(item.id)); document.getElementById("tuningRegistryDetail").innerHTML = `<strong>${esc(localized(item.symptom, locale()))}</strong><p>Current: ${related.map(one => esc(localized(one.label, locale()))).join(" / ") || "UNKNOWN"}</p><p>${ui("実際の応答は、AI プラットフォームの新しい会話で確かめてください。", "Check the actual responses in a new conversation on the AI platform.")}</p><p>${ui("Recommendationは自動適用されません。関連項目のHelpを開き、Previewを確認してから明示的に編集してください。", "Recommendations are not applied automatically. Open the related field Help, preview the change, then edit explicitly.")}</p>`; });
}

// β.14 keying K-5 (2026-12-23): when ② takes in another Character (新規作成, 記入例 and the like), the structured editors
// (必ず守ること, 人に任せる条件, the ticks of the enum lists, the references) are drawn again from it. The page's
// replaceCharacterData puts the new form in `data` and then calls syncDom, so syncDom is wrapped: it draws them again when
// the form is another one than they were drawn from. They used to be drawn on a timer after the click, which since
// 2026-10-14 ran before 新規作成's question was answered: the previous Character stayed on screen, and a tick put on it saved
// only that tick.
function redrawStructuredOnReplace() {
  const original = window.syncDom;
  if (typeof original !== "function" || original.redrawsStructuredEditors) return;
  const wrapped = function (...args) {
    const result = original.apply(this, args);
    if (state() !== structuredDrawnFor) renderStructuredEditors();
    return result;
  };
  wrapped.redrawsStructuredEditors = true;
  window.syncDom = wrapped;
}

initializeTrainerCandidateReview();
redrawStructuredOnReplace();
// Exposed before the first render so the page's surface-rendered listener can
// already decorate (guide labels, datalists) from that first render on.
window.SAKU_FROZEN_IA = Object.freeze({ chapters: CHAPTERS, fields: FIELDS, refresh: renderSurface, renderStructuredEditors, decorateFromGuide, putStandardHandoff });
renderSurface();
// Guide-derived labels (option names, reason_class meanings) are filled in
// place once the field guide has loaded — no re-render, nothing typed is lost.
function decorateFromGuide() {
  for (const host of document.querySelectorAll("[data-enum-list]")) {
    const canonical = host.dataset.canonicalPath;
    for (const check of host.querySelectorAll(".enum-check")) {
      if (check.querySelector(".enum-name")) continue;
      const value = check.querySelector("input[data-enum-option]")?.dataset.enumOption; const name = window.SAKU_FIELD_GUIDE_OPTION_NAME?.(canonical, value);
      if (name) { const span = document.createElement("span"); span.className = "enum-name"; span.textContent = name; check.append(span); }
    }
  }
  // Owner-approved vocabulary as a datalist on semi-open text fields (U4): a hint,
  // never a constraint — the note says so and the input stays free text.
  for (const host of document.querySelectorAll('.registry-field[data-canonical-path] > input[type="text"]')) {
    const field = host.parentElement; const path = field.dataset.canonicalPath;
    const candidates = window.SAKU_FIELD_GUIDE_CANDIDATES?.(path);
    if (!candidates || candidates.render !== "datalist" || host.getAttribute("list")) continue;
    const id = `dl-${path.replace(/[^a-z0-9]+/gi, "-")}`;
    const list = document.createElement("datalist"); list.id = id;
    for (const item of candidates.items) { const option = document.createElement("option"); option.value = item.value; if (item.note) option.label = item.note; list.append(option); }
    host.setAttribute("list", id); host.after(list);
    const note = document.createElement("p"); note.className = "hint candidate-note"; note.dataset.candidateNote = path; note.textContent = candidates.screen_note?.ja || "例です。自由に書けます"; list.after(note);
  }
  // Enum selects (the fifteen axes) show the field guide's name for each value;
  // the value stored is unchanged. The first render can come before the guide.
  for (const select of document.querySelectorAll(".registry-field[data-canonical-path] > select[data-path]")) {
    const canonical = select.parentElement.dataset.canonicalPath;
    for (const option of select.options) { if (!option.value) continue; const name = window.SAKU_FIELD_GUIDE_OPTION_NAME?.(canonical, option.value); if (name) option.text = name; }
  }
  for (const select of document.querySelectorAll("select[data-reason-class]")) for (const option of select.options) {
    const meaning = window.SAKU_FIELD_GUIDE_ENUM_MEANING?.("character_core.human_handoff_conditions.reason_class", option.value);
    if (meaning && !option.text.includes(" — ")) option.text = `${option.value} — ${meaning}`;
  }
}
window.addEventListener("saku-ui-locale-changed", () => renderSurface());
