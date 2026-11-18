import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseHTML } from "linkedom";
import { FAILURE_SCENARIOS, FAILURE_TEST } from "../js/data/failure-scenarios.js";
import {
  evaluateFailureScenario, evaluateAllFailureScenarios, scenarioParams,
  renderFailureCase, bestAvailableGuessParams
} from "../js/ui/failure-case.js";
import { analyzeAtEventIndex, analyzeLR, T5, E4, EVENT80_CONFIRMED, ZFINAL } from "../js/math/survival.js";
import { VALID_TABS } from "../js/ui/state.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(root, "index.html"), "utf8");
const js = readFileSync(path.join(root, "js/main.js"), "utf8");

const REQUIRED_IDS = [
  "null-shared-tail", "strong-bat", "high-hct", "ltfu-contrast",
  "waning-gps", "delayed-misses-window", "adverse-eln", "coin-flip"
];

test("failure tab is wired in HTML, nav, and VALID_TABS", () => {
  assert.ok(VALID_TABS.includes("failure"));
  assert.match(html, /id="tab-failure"/);
  assert.match(html, /data-tab="failure"/);
  assert.match(html, /Understanding the failure case/);
  assert.match(html, /id="failureCaseApp"/);
  assert.match(html, /id="failureChips"/);
  assert.match(html, /id="failurePrev"/);
  assert.match(html, /id="failureNext"/);
  assert.match(html, /id="failureLive"/);
  assert.match(js, /tabsRendered=\{[^}]*failure/);
  assert.match(js, /"failure","km"\]\.forEach\(id=>\{\$\("tab-"\+id\)/);
});

test("curated scenarios cover the requested failure mechanisms", () => {
  assert.deepEqual(FAILURE_SCENARIOS.map((s) => s.id), REQUIRED_IDS);
  assert.equal(FAILURE_TEST.weighted, false);
  assert.equal(FAILURE_TEST.elnStratified, false);
  assert.match(FAILURE_TEST.name, /unweighted/i);
});

test("every scenario is scored with unweighted exact-80 Cox, not FH", () => {
  const bag = bestAvailableGuessParams();
  for (const scenario of FAILURE_SCENARIOS) {
    const p = scenarioParams(scenario, bag);
    assert.equal(p.fh, false, scenario.id);
    const result = evaluateFailureScenario(scenario, bag);
    assert.equal(result.fh, false);
    assert.equal(result.exact80Deaths, 80);
    assert.ok(Number.isFinite(result.hr) && Number.isFinite(result.z), scenario.id);
    const live = analyzeAtEventIndex(result.t80, p, 80);
    assert.ok(Math.abs(live.hr - result.hr) < 1e-9, scenario.id);
    assert.ok(Math.abs(live.z - result.z) < 1e-9, scenario.id);
    const lr = analyzeLR(result.t80, { ...p, fh: false });
    assert.ok(Number.isFinite(lr.z));
    const weighted = analyzeLR(result.t80, { ...p, fh: true });
    if (Number.isFinite(weighted.z) && Math.abs(weighted.z - lr.z) > 1e-6) {
      assert.notEqual(result.calendarLrZ, weighted.z);
    }
  }
});

test("T80 is the announced 80th-event month and 80 is confirmed", () => {
  assert.equal(EVENT80_CONFIRMED, true);
  assert.equal(E4, 80);
  assert.equal(T5, 68);
  const all = evaluateAllFailureScenarios();
  assert.equal(all.bag.t80, 68);
  assert.equal(all.bag.exact80Deaths, 80);
  for (const row of all.scenarios) assert.equal(row.t80, 68);
});

test("null / shared-tail fails or sits far from the boundary; coin-flip is nearer", () => {
  const all = evaluateAllFailureScenarios();
  const byId = Object.fromEntries(all.scenarios.map((s) => [s.id, s]));
  assert.ok(byId["null-shared-tail"].z < ZFINAL);
  assert.ok(byId["null-shared-tail"].fails);
  assert.ok(Math.abs(byId["null-shared-tail"].hr - 1) < 0.08);
  assert.ok(byId["coin-flip"].z > byId["null-shared-tail"].z);
  assert.ok(byId["waning-gps"].z < all.bag.z);
  assert.ok(byId["delayed-misses-window"].z < all.bag.z);
  // Coin-flip must be a true near-boundary stress (|Z−2.012| < 0.05), not the weak PH family center.
  assert.ok(Math.abs(byId["coin-flip"].z - ZFINAL) < 0.05, `coin-flip Z=${byId["coin-flip"].z}`);
  assert.ok(byId["coin-flip"].z > 1.9);
  assert.ok(byId["coin-flip"].fails || byId["coin-flip"].significant);
});

test("adverse-heavy ELN mix is labeled a stretch and reports honest trajectory fit", () => {
  const adverse = evaluateFailureScenario(FAILURE_SCENARIOS.find((s) => s.id === "adverse-eln"));
  assert.equal(adverse.plausibility, "stretch");
  assert.equal(typeof adverse.fit.pass, "boolean");
  assert.ok(adverse.fit.rows.length === 4);
  assert.ok(adverse.fit.rows.some((r) => r.label.includes("80")));
});

test("LTFU contrast uses live 0% / 10% / 15% / 26% evaluations", () => {
  const ltfu = evaluateFailureScenario(FAILURE_SCENARIOS.find((s) => s.id === "ltfu-contrast"));
  assert.ok(ltfu.contrast.zero && ltfu.contrast.bag && ltfu.contrast.high && ltfu.contrast.rejected);
  assert.equal(ltfu.contrast.zero.cens, 0);
  assert.equal(ltfu.contrast.rejected.cens, 0.26);
  assert.ok(Number.isFinite(ltfu.contrast.zero.z));
  assert.ok(Number.isFinite(ltfu.contrast.high.z));
});

test("walkthrough steps scenarios and updates live numbers", () => {
  const { document } = parseHTML(`<!doctype html><div id="failureCaseApp">
    <div id="failureChips"></div>
    <button id="failurePrev"></button>
    <div id="failureStepLabel"></div>
    <button id="failureNext"></button>
    <div id="failureLive"></div>
    <div id="failureStatusVocab"></div>
  </div>`);
  const ui = renderFailureCase(document);
  assert.ok(ui);
  const live = () => document.getElementById("failureLive").textContent;
  const first = live();
  assert.match(first, /Exact-80/);
  assert.match(first, /unweighted Cox/i);
  ui.setScenarioId("coin-flip");
  const second = live();
  assert.notEqual(second, first);
  assert.match(document.getElementById("failureStepLabel").textContent, /Coin-flip/);
  document.getElementById("failureNext").click();
  assert.match(document.getElementById("failureStepLabel").textContent, /Null \/ shared tail/);
});
