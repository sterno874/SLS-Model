import test from "node:test";
import assert from "node:assert/strict";
import {
  THRESH,
  IFLOOR,
  T2,
  hazardRatio,
  hrGaugeState,
  inverseSolve,
  passesVerdict,
  isBiologicallyPlausible
} from "../js/math/survival.js";
import {
  b64urlEncode,
  b64urlDecode,
  buildShareHash,
  decodeShareHash,
  parseEmbedMode,
  isValidTab,
  tabVisibility,
  paramsFromPresetQ,
  paramsFromPreset,
  isPlausible,
  computeValuationMetrics,
  computeFrozenBestEst,
  FROZEN_BEST_EST,
  VALID_TABS,
  EXPLAIN_LEVELS,
  REQUIRED_PRESET_KEYS,
  REQUIRED_INV_KEYS,
  BASIC_SHARES_M,
  FD_SHARES_M,
  ATM_SHARES_M,
  formatShareDilutionSubtitle,
  sliderLockReason,
  isSliderLocked,
  ELN_UNUSED_SLIDER_IDS
} from "../js/ui/state.js";
import { mk } from "./helpers.js";
import { P, INV, PLAUSIBLE_PRESET_NAMES, INVERSE_PRESET_NAMES } from "./fixtures/presets.js";
import { REGAL_PRESETS } from "../js/data/model-config.js";

const PARAM_SHAPE_KEYS = [
  "bat",
  "batc",
  "batk",
  "gpsc",
  "gpsu",
  "delay",
  "xtx",
  "cens",
  "osmode",
  "mid",
  "k",
  "fh",
  "zfut"
];

const VAL_DEFAULTS = {
  cr2: 2800,
  cr1: 5500,
  gpen: 45,
  gprice: 145,
  gyears: 2.8,
  flpool: 9000,
  rrpool: 3500,
  spen: 38,
  sprice: 145,
  syears: 1.4,
  platform: 2.5,
  mult: 5,
  shares: 217.6,
  cash: 138.3,
  riskadj: true,
  pgps: 65,
  psls: 55
};

test("ELN BAG locks only unused pooled knobs", () => {
  const eln = { modelFamily: "eln", regalMode: "forward", benefitModel: "durable", autofit: false };
  for (const id of ELN_UNUSED_SLIDER_IDS) {
    assert.ok(isSliderLocked(id, eln), `${id} should be locked in ELN`);
    assert.match(sliderLockReason(id, eln), /legacy|unused|replaced/i);
  }
  assert.ok(isSliderLocked("autofit", eln));
  assert.ok(isSliderLocked("gpsNonDurableGain", eln));
  for (const id of ["delay", "cens", "mid", "k", "zfut"]) {
    assert.equal(sliderLockReason(id, eln), null, `${id} must stay live in ELN`);
  }
  const leaky = { ...eln, benefitModel: "leaky" };
  assert.equal(sliderLockReason("gpsNonDurableGain", leaky), null);
  const inverse = { modelFamily: "pooled", regalMode: "inverse", benefitModel: "durable" };
  assert.ok(isSliderLocked("bat", inverse));
  assert.ok(isSliderLocked("gpsu", inverse));
  assert.equal(sliderLockReason("gpsc", inverse), null, "inverse must keep GPS cure live");
  assert.equal(sliderLockReason("xtx", inverse), null);
  assert.equal(sliderLockReason("delay", inverse), null);
});

test("paramsFromPreset('best') returns full survival param shape", () => {
  const p = paramsFromPreset("best", null, "forward", P, INV);
  assert.ok(p);
  for (const k of PARAM_SHAPE_KEYS) assert.ok(k in p, `missing key ${k}`);
  assert.equal(p.osmode, "itt");
  assert.equal(p.batk, 1);
  assert.equal(p.fh, false);
});

test("paramsFromPreset('best') maps percent sliders to fractions", () => {
  const p = paramsFromPreset("best", null, "forward", P, INV);
  assert.equal(p.bat, P.best.bat);
  assert.ok(Math.abs(p.batc - P.best.batc / 100) < 1e-9);
  assert.ok(Math.abs(p.gpsc - P.best.gpsc / 100) < 1e-9);
  assert.equal(p.gpsu, P.best.gpsu);
});

for (const name of Object.keys(P)) {
  test(`forward preset "${name}" has required slider keys`, () => {
    const q = P[name];
    for (const k of REQUIRED_PRESET_KEYS) {
      assert.ok(k in q, `${name} missing ${k}`);
      assert.ok(Number.isFinite(q[k]), `${name}.${k} should be finite`);
    }
    assert.ok("mcFloor" in q, `${name} should declare mcFloor`);
  });
}

for (const name of Object.keys(INV)) {
  test(`inverse preset "${name}" has required solver keys`, () => {
    const q = INV[name];
    for (const k of REQUIRED_INV_KEYS) {
      assert.ok(k in q, `${name} missing ${k}`);
      assert.ok(Number.isFinite(q[k]), `${name}.${k} should be finite`);
    }
  });
}

test("paramsFromPresetQ matches paramsFromPreset for forward presets", () => {
  for (const name of PLAUSIBLE_PRESET_NAMES) {
    const fromQ = paramsFromPresetQ(P[name]);
    const fromPreset = paramsFromPreset(name, null, "forward", P, INV);
    assert.deepEqual(fromQ, fromPreset);
  }
});

test("paramsFromPreset inverse cw42 returns finite solved medians", () => {
  const p = paramsFromPreset("cw42", null, "inverse", P, INV);
  assert.ok(p);
  for (const k of ["bat", "batc", "gpsc", "gpsu"]) {
    assert.ok(Number.isFinite(p[k]), `${k} should be finite`);
  }
  assert.ok(passesVerdict(p));
});

for (const name of INVERSE_PRESET_NAMES) {
  test(`inverse preset "${name}" solves to plausible params`, () => {
    const p = paramsFromPreset(name, null, "inverse", P, INV);
    assert.ok(p, `inverse ${name} should solve`);
    assert.ok(isPlausible(p));
  });
}

test("share state round-trip via buildShareHash (v1 delta format)", () => {
  const sample = {
    v: 1,
    tab: "gps",
    regalMode: "inverse",
    gps: { bat: 10, gpsc: 42 },
    ui: { explainLvl: "phd" }
  };
  const hash = buildShareHash(sample);
  assert.match(hash, /^#s1=/);
  const decoded = decodeShareHash(hash);
  assert.equal(decoded.regalMode, "inverse");
  assert.equal(decoded.gps.bat, 10);
  assert.equal(decoded.gps.gpsc, 42);
  assert.equal(decoded.ui.explainLvl, "phd");
});

test("b64url encode avoids padding and url-unsafe chars", () => {
  const enc = b64urlEncode('{"v":1,"tab":"value"}');
  assert.ok(!enc.includes("+"));
  assert.ok(!enc.includes("/"));
  assert.ok(!enc.endsWith("="));
});

test("parseEmbedMode detects ?embed=1", () => {
  assert.equal(parseEmbedMode("?embed=1", ""), true);
  assert.equal(parseEmbedMode("embed=1", ""), true);
});

test("parseEmbedMode detects embed flag inside share hash", () => {
  const hash = buildShareHash({ v: 1, embed: true, tab: "gps" });
  assert.equal(parseEmbedMode("", hash), true);
});

test("parseEmbedMode returns false without embed signals", () => {
  assert.equal(parseEmbedMode("", ""), false);
  assert.equal(parseEmbedMode("?tab=gps", "#s=abc"), false);
});

test("isValidTab accepts all primary tabs", () => {
  for (const t of VALID_TABS) assert.ok(isValidTab(t));
  assert.ok(!isValidTab("settings"));
});

test("tabVisibility exposes one active tab at a time", () => {
  for (const active of VALID_TABS) {
    const vis = tabVisibility(active);
    const shown = Object.entries(vis).filter(([, on]) => on).map(([id]) => id);
    assert.deepEqual(shown, [active]);
  }
});

test("tabVisibility throws on invalid tab id", () => {
  assert.throws(() => tabVisibility("bogus"), /invalid tab/);
});

for (const name of PLAUSIBLE_PRESET_NAMES) {
  test(`isPlausible true for biology-first preset "${name}"`, () => {
    const p = paramsFromPreset(name, null, "forward", P, INV);
    assert.ok(isPlausible(p));
    assert.ok(passesVerdict(p));
    assert.ok(isBiologicallyPlausible(p));
  });
}

test("isPlausible false for ridge noeffect preset (events fit, biology fails)", () => {
  const p = paramsFromPreset("noeffect", null, "forward", P, INV);
  assert.ok(passesVerdict(p));
  assert.ok(!isBiologicallyPlausible(p));
  assert.ok(!isPlausible(p));
});

test("hrGaugeState: biology-first ELN BAG misses final Z; legacy pooled ridge clears", () => {
  const bag = paramsFromPreset("best", null, "forward", P, INV);
  // Fixtures P is LEGACY_REGAL_PRESETS — pooled ridge, not ELN BAG.
  assert.equal(bag.modelFamily, "pooled");
  const legacy = hrGaugeState(bag, 72);
  assert.ok(legacy.hrM58 < IFLOOR);
  assert.ok(legacy.finalClears);
  assert.ok(legacy.hrForFinal < THRESH);

  // Live central Best Available Guess is ELN durable exact-80 (~0.75 / Z~1.31).
  const elnBag = paramsFromPreset("best", REGAL_PRESETS.best, "forward");
  assert.equal(elnBag.modelFamily, "eln");
  const gs = hrGaugeState(elnBag, 72);
  assert.equal(gs.t80, 68);
  assert.ok(Math.abs(gs.hrForFinal - 0.746) < 0.01);
  assert.ok(Math.abs(gs.zReadout - 1.31) < 0.02);
  assert.equal(gs.finalClears, false);
});

test("hrGaugeState: bear preset HR near win threshold", () => {
  const bear = paramsFromPreset("bear", null, "forward", P, INV);
  const gs = hrGaugeState(bear, 72);
  const hr = hazardRatio(T2, bear);
  assert.ok(hr >= 0.52 && hr < 0.636);
  assert.equal(typeof gs.interimClearsFloor, "boolean");
  assert.equal(typeof gs.finalClears, "boolean");
});

test("hrGaugeState: bull preset strongly clears final threshold", () => {
  const bull = paramsFromPreset("bull", null, "forward", P, INV);
  const gs = hrGaugeState(bull, 72);
  assert.ok(gs.hrForFinal < 0.4);
  assert.ok(gs.finalClears);
});

test("inverseSolve cw42 preset yields finite BAT and GPS uncured medians", () => {
  const q = INV.cw42;
  const ir = inverseSolve(
    mk({ gpsc: q.gpsc / 100, bat: 8, delay: q.delay, xtx: 0, cens: 0 }),
    q.batcap
  );
  assert.ok(ir.sol);
  assert.ok(Number.isFinite(ir.sol.bat));
  assert.ok(Number.isFinite(ir.sol.gpsu));
});

test("computeFrozenBestEst: durable point HR and risk-adj equity $/sh", () => {
  const f = computeFrozenBestEst();
  assert.ok(Math.abs(f.gpsHr - 0.746035) < 0.001);
  assert.ok(Math.abs(f.slsOsRatio - FROZEN_BEST_EST.slsPreset.sls_bench / FROZEN_BEST_EST.slsPreset.sls_os) < 1e-9);
  assert.match(f.label, /Durable-family point sensitivity/);
  assert.match(f.label, /risk-adj/i);
  assert.match(f.neutralRidgeHrNote, /Legacy pooled ridge/);
  const riskAdj = computeValuationMetrics(VAL_DEFAULTS);
  const gross = computeValuationMetrics({ ...VAL_DEFAULTS, riskadj: false });
  assert.ok(Math.abs(f.EV - riskAdj.EV) < 0.01);
  assert.ok(Math.abs(f.ps - riskAdj.ps) < 0.01);
  assert.ok(Math.abs(f.psGross - gross.ps) < 0.01);
  assert.ok(f.ps < f.psGross);
  // Q2 base: risk-adj equity $/sh ≈ $46.96; gross ≈ $69.13
  assert.ok(Math.abs(f.ps - 46.96) < 0.1);
  assert.ok(Math.abs(f.psGross - 69.13) < 0.1);
});

test("computeFrozenBestEst: live P(approval) overrides update risk-adj $/sh", () => {
  const base = computeFrozenBestEst();
  const lower = computeFrozenBestEst({ pgps: 40, psls: 30 });
  assert.ok(lower.ps < base.ps);
  assert.ok(Math.abs(lower.gpsHr - base.gpsHr) < 1e-9);
});

test("computeValuationMetrics risk-adjusted lowers peak vs gross", () => {
  const adj = computeValuationMetrics(VAL_DEFAULTS);
  const gross = computeValuationMetrics({ ...VAL_DEFAULTS, riskadj: false });
  assert.ok(adj.totPeak < gross.totPeak);
  assert.ok(adj.EV < gross.EV);
  assert.equal(adj.riskAdjusted, true);
  assert.equal(gross.riskAdjusted, false);
});

test("computeValuationMetrics EV scales with multiple", () => {
  const base = computeValuationMetrics(VAL_DEFAULTS);
  const higher = computeValuationMetrics({ ...VAL_DEFAULTS, mult: 6 });
  assert.ok(higher.EV > base.EV);
});

test("dilution stress raises share count and lowers equity $/sh", () => {
  const base = computeValuationMetrics(VAL_DEFAULTS);
  const stress = computeValuationMetrics({ ...VAL_DEFAULTS, shares: ATM_SHARES_M });
  assert.equal(BASIC_SHARES_M, 201.9);
  assert.equal(FD_SHARES_M, 217.6);
  assert.equal(ATM_SHARES_M, 241.6);
  assert.ok(stress.ps < base.ps);
  assert.ok(Math.abs(stress.EV - base.EV) < 0.01, "EV must not change with share count");
});

test("basic vs FD vs ATM-stress shares show expected $/sh spread at same EV", () => {
  const atFD = computeValuationMetrics(VAL_DEFAULTS);
  const atBasic = computeValuationMetrics({ ...VAL_DEFAULTS, shares: BASIC_SHARES_M });
  const atATM = computeValuationMetrics({ ...VAL_DEFAULTS, shares: ATM_SHARES_M });
  assert.ok(atBasic.ps > atFD.ps);
  assert.ok(atATM.ps < atFD.ps);
  assert.ok(Math.abs(atBasic.EV - atFD.EV) < 0.01);
  assert.ok(Math.abs(atATM.EV - atFD.EV) < 0.01);
  assert.ok(Math.abs(atFD.ps - 46.96) < 0.15);
  assert.ok(Math.abs(atBasic.ps - atFD.ps * (217.6 / 201.9)) < 0.05);
  assert.ok(Math.abs(atATM.ps - atFD.ps * (217.6 / 241.6)) < 0.05);
});

test("formatShareDilutionSubtitle highlights delta vs 217.6M FD", () => {
  assert.equal(formatShareDilutionSubtitle(217.6), "");
  assert.match(formatShareDilutionSubtitle(241.6), /217\.6M FD/);
  assert.match(formatShareDilutionSubtitle(241.6), /EV unchanged/);
});

test("EXPLAIN_LEVELS lists six explain tiers", () => {
  assert.equal(EXPLAIN_LEVELS.length, 6);
  assert.deepEqual(EXPLAIN_LEVELS, ["eli5", "ms", "hs", "col", "pro", "phd"]);
});
