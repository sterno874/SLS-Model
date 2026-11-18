import {
  analyzeAtEventIndex, analyzeLR, eventsAt, timingEventsAt, T80, T1, T2, T3, T5,
  E1, E2, E3, E4, ZFINAL, armStatus, sBAT, sGPS, EVENT80_CONFIRMED
} from "../math/survival.js";
import { paramsFromPreset, withElnRuntime } from "./state.js";
import { REGAL_PRESETS, ELN_PRESETS, DEFAULT_ELN } from "../data/model-config.js";
import {
  FAILURE_SCENARIOS, FAILURE_TEST, FAILURE_STATUS_VOCAB
} from "../data/failure-scenarios.js";
import { citeById, formatCiteLink } from "../data/citations.js";

const EFFICACY_TOL = Object.freeze([
  { month: T1, target: E1, tol: 4, label: "60 @ m46" },
  { month: T2, target: E2, tol: 3, label: "72 @ m58" },
  { month: T3, target: E3, tol: 3, label: "78 @ m63" },
  { month: T5, target: E4, tol: 3, label: "80 @ m68 (announced)" }
]);

export function bestAvailableGuessParams() {
  return paramsFromPreset("best", REGAL_PRESETS.best, "forward");
}

export function scenarioParams(scenario, bag = bestAvailableGuessParams()) {
  const eln = { ...DEFAULT_ELN, ...ELN_PRESETS.best };
  const applied = scenario.apply(bag, eln);
  if (applied && applied.params) {
    return withElnRuntime({ ...applied.params, fh: false }, applied.eln);
  }
  return { ...applied, fh: false };
}

export function efficacyAnchorFit(p, bins = 80) {
  const rows = EFFICACY_TOL.map((a) => {
    const expected = eventsAt(a.month, p, bins);
    return {
      ...a,
      expected,
      err: expected - a.target,
      pass: Number.isFinite(expected) && Math.abs(expected - a.target) <= a.tol
    };
  });
  return { pass: rows.every((r) => r.pass), rows };
}

export function evaluateFailureScenario(scenario, bag = bestAvailableGuessParams()) {
  const p = scenarioParams(scenario, bag);
  const t80 = T80(p);
  const score = analyzeAtEventIndex(t80, p, 80);
  const unweighted = analyzeLR(t80, { ...p, fh: false });
  const fit = efficacyAnchorFit(p);
  const timing = {
    m46: timingEventsAt(T1, p),
    m58: timingEventsAt(T2, p),
    m63: timingEventsAt(T3, p),
    m68: timingEventsAt(T5, p)
  };
  const significant = Number.isFinite(score.z) && score.z > ZFINAL;
  const batStatus = armStatus(t80, p, sBAT, 80);
  const gpsStatus = armStatus(t80, p, sGPS, 80);
  let contrast = null;
  if (scenario.contrast) {
    contrast = Object.fromEntries(
      Object.entries(scenario.contrast).map(([name, cens]) => {
        const q = { ...p, cens, timingCens: cens };
        const s = analyzeAtEventIndex(T80(q), q, 80);
        return [name, { cens, hr: s.hr, z: s.z, events: s.events, fit: efficacyAnchorFit(q).pass }];
      })
    );
  }
  return {
    id: scenario.id,
    name: scenario.name,
    letter: scenario.letter,
    mechanism: scenario.mechanism,
    knobs: scenario.knobs,
    plausibility: scenario.plausibility,
    rationale: scenario.rationale,
    vsBag: scenario.vsBag,
    citeIds: scenario.citeIds || [],
    test: FAILURE_TEST,
    fh: false,
    t80,
    event80Confirmed: EVENT80_CONFIRMED,
    hr: score.hr,
    z: score.z,
    exact80Deaths: score.events,
    calendarLrHr: unweighted.hr,
    calendarLrZ: unweighted.z,
    significant,
    fails: !significant,
    fit,
    timing,
    batStatus,
    gpsStatus,
    contrast
  };
}

export function evaluateAllFailureScenarios(bag = bestAvailableGuessParams()) {
  const bagScore = analyzeAtEventIndex(T80(bag), { ...bag, fh: false }, 80);
  const bagFit = efficacyAnchorFit(bag);
  return {
    bag: {
      name: "Best Available Guess",
      hr: bagScore.hr,
      z: bagScore.z,
      exact80Deaths: bagScore.events,
      t80: T80(bag),
      fit: bagFit,
      significant: bagScore.z > ZFINAL
    },
    scenarios: FAILURE_SCENARIOS.map((s) => evaluateFailureScenario(s, bag))
  };
}

function fmt(x, d = 3) {
  return Number.isFinite(x) ? x.toFixed(d) : "—";
}
function pct(x) {
  return Number.isFinite(x) ? (100 * x).toFixed(1) + "%" : "—";
}

export function failureScenarioHtml(result, bag) {
  const fitClass = result.fit.pass ? "fail-fit-pass" : "fail-fit-fail";
  const zClass = result.significant ? "fail-z-pass" : "fail-z-fail";
  const rows = result.fit.rows
    .map((r) => `<li>${r.label}: model ${fmt(r.expected, 1)} (${r.pass ? "pass" : "miss"})</li>`)
    .join("");
  const contrast = result.contrast
    ? `<div class="fail-contrast"><b>LTFU contrast (same engine)</b>
        <ul>${Object.entries(result.contrast).map(([name, c]) =>
          `<li>${name}: ${(100 * c.cens).toFixed(0)}% WCLFU · HR ${fmt(c.hr)} · Z ${fmt(c.z, 2)} · efficacy-curve fit ${c.fit ? "pass" : "fail"}</li>`
        ).join("")}</ul></div>`
    : "";
  const citeIds = [...(FAILURE_TEST.citeIds || []), ...(result.citeIds || [])];
  const cites = [...new Set(citeIds)].map(citeById).filter(Boolean);
  const citeBlock = cites.length
    ? `<details class="fail-cites"><summary>Sources &amp; assumption labels</summary>
        <ul>${cites.map((c) => `<li>${formatCiteLink(c)}${c.kind === "assumption" ? ' <span class="tag a">assumption</span>' : c.kind === "method" ? ' <span class="tag m">method</span>' : ' <span class="tag f">fact</span>'} — ${c.supports}</li>`).join("")}</ul>
        <p class="field-note">Live Z/HR above are <span class="tag m">model</span> outputs from the unstratified exact-80 score, not disclosed topline.</p>
      </details>`
    : "";
  return `
    <p class="fail-mechanism">${result.mechanism}</p>
    <dl class="fail-knobs"><dt>Key knobs</dt><dd>${result.knobs.map((k) => `<code>${k}</code>`).join(" · ")}</dd></dl>
    <div class="fail-metrics" aria-live="polite">
      <div><span>Exact-80 HR</span><b>${fmt(result.hr)}</b></div>
      <div class="${zClass}"><span>Exact-80 Z</span><b>${fmt(result.z, 2)}</b><small>boundary ${ZFINAL}</small></div>
      <div><span>Exact-80 deaths</span><b>${fmt(result.exact80Deaths, 0)}</b></div>
      <div><span>T80</span><b>m${fmt(result.t80, 1)}</b><small>announced Oct 28, 2026</small></div>
      <div class="${fitClass}"><span>Event-trajectory fit</span><b>${result.fit.pass ? "pass" : "fail"}</b><small>efficacy-curve vs 60/72/78/80</small></div>
      <div><span>vs BAG</span><b>HR ${fmt(bag.hr)} · Z ${fmt(bag.z, 2)}</b></div>
    </div>
    <p class="fail-verdict">${result.fails
      ? `Fails the unweighted exact-80 test (Z ${fmt(result.z, 2)} &lt; ${ZFINAL}).`
      : `Clears the unweighted exact-80 test (Z ${fmt(result.z, 2)} &gt; ${ZFINAL}) — included to show a near-boundary or contrast world, not as a promised win.`}</p>
    <details class="fail-anchors"><summary>Anchor-by-anchor efficacy-curve check</summary><ul>${rows}</ul>
      <p class="field-note">This is the honest pooled-death check from the efficacy curves, not the separate timing-nuisance model. Timing is invariant to GPS/BAT contrast by construction.</p></details>
    ${contrast}
    <p><b>Plausibility — ${result.plausibility}.</b> ${result.rationale}</p>
    <p><b>How it differs from Best Available Guess.</b> ${result.vsBag}</p>
    ${citeBlock}
    <p class="field-note"><span class="tag m">unweighted Cox</span> Calendar-time Pike score at T80: HR ${fmt(result.calendarLrHr)} · Z ${fmt(result.calendarLrZ, 2)}. The official card uses the exact-80 interval-normalized score. ELN is a mixture constructor only. REGAL does not stratify by ELN.</p>
  `;
}

function statusLine(label, bat, gps) {
  return `${label}: BAT ${fmt(bat, 1)} / GPS ${fmt(gps, 1)}`;
}

export function renderFailureCase(document, state = {}) {
  const root = document.getElementById("failureCaseApp");
  if (!root) return null;
  const bagEval = evaluateAllFailureScenarios();
  const ids = FAILURE_SCENARIOS.map((s) => s.id);
  let index = Math.max(0, ids.indexOf(state.scenarioId || ids[0]));
  const live = root.querySelector("#failureLive");
  const stepLabel = root.querySelector("#failureStepLabel");
  const chips = root.querySelector("#failureChips");
  const status = root.querySelector("#failureStatusVocab");

  function paint() {
    const scenario = FAILURE_SCENARIOS[index];
    const result = bagEval.scenarios[index];
    if (stepLabel) stepLabel.textContent = `${index + 1} / ${FAILURE_SCENARIOS.length} · ${scenario.name}`;
    if (live) live.innerHTML = failureScenarioHtml(result, bagEval.bag);
    chips?.querySelectorAll("[data-fail-id]").forEach((btn) => {
      const on = btn.dataset.failId === scenario.id;
      btn.classList.toggle("active", on);
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    if (status) {
      const r = result;
      status.innerHTML = `
        <p>${statusLine("Biologically alive @ T80", r.batStatus.alive, r.gpsStatus.alive)} — ${FAILURE_STATUS_VOCAB.biologicallyAlive}</p>
        <p>${statusLine("Without observed death @ T80", r.batStatus.withoutObservedDeath, r.gpsStatus.withoutObservedDeath)} — ${FAILURE_STATUS_VOCAB.withoutObservedDeath}</p>
        <p>${statusLine("Administratively censored @ T80", r.batStatus.administrativelyCensored, r.gpsStatus.administrativelyCensored)} — ${FAILURE_STATUS_VOCAB.administrativelyCensored}</p>
        <p>${statusLine("Independent LTFU @ T80", r.batStatus.ltfuCensored, r.gpsStatus.ltfuCensored)} — ${FAILURE_STATUS_VOCAB.independentLtfu}</p>
      `;
    }
    if (typeof state.onChange === "function") state.onChange(scenario.id, result);
  }

  if (chips && !chips.dataset.wired) {
    chips.innerHTML = FAILURE_SCENARIOS.map((s) =>
      `<button type="button" class="fail-chip" role="tab" data-fail-id="${s.id}" aria-selected="false">${s.letter}. ${s.name}</button>`
    ).join("");
    chips.dataset.wired = "1";
    chips.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-fail-id]");
      if (!btn) return;
      index = ids.indexOf(btn.dataset.failId);
      paint();
    });
  }
  const prev = root.querySelector("#failurePrev");
  const next = root.querySelector("#failureNext");
  if (prev && !prev.dataset.wired) {
    prev.dataset.wired = "1";
    prev.onclick = () => {
      index = (index + FAILURE_SCENARIOS.length - 1) % FAILURE_SCENARIOS.length;
      paint();
    };
  }
  if (next && !next.dataset.wired) {
    next.dataset.wired = "1";
    next.onclick = () => {
      index = (index + 1) % FAILURE_SCENARIOS.length;
      paint();
    };
  }
  paint();
  return {
    getScenarioId: () => FAILURE_SCENARIOS[index].id,
    setScenarioId(id) {
      const i = ids.indexOf(id);
      if (i >= 0) {
        index = i;
        paint();
      }
    },
    evaluate: () => bagEval
  };
}

export function initFailureCase(options = {}) {
  const document = options.document || globalThis.document;
  if (!document?.getElementById("failureCaseApp")) return null;
  return renderFailureCase(document, options);
}
