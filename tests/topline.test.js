import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TOPLINE, SAP_AMENDMENT } from "../js/data/model-config.js";
import { ZEFF } from "../js/math/survival.js";
import {
  analyzeTopline,
  obfFirstLookZ,
  waldIntervalFromP
} from "../js/math/topline.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(root, "index.html"), "utf8");

test("topline facts stay locked to the Nov 17, 2026 release", () => {
  assert.equal(TOPLINE.hr, 0.59);
  assert.equal(TOPLINE.pTwoSided, 0.035);
  assert.equal(TOPLINE.mosGps, 24);
  assert.equal(TOPLINE.mosBat, 14.7);
  assert.equal(TOPLINE.events, 80);
  assert.equal(TOPLINE.ciDisclosed, false);
  assert.equal(TOPLINE.kmDisclosed, false);
  assert.equal(SAP_AMENDMENT.finalFrom, 105);
  assert.equal(SAP_AMENDMENT.finalTo, 80);
  assert.equal(SAP_AMENDMENT.interimFrom, 80);
  assert.equal(SAP_AMENDMENT.interimTo, 60);
  assert.equal(SAP_AMENDMENT.blindedPooled, true);
});

test("reconstructed 95% interval uses both printed numbers and stays below 1", () => {
  const analysis = analyzeTopline();
  assert.ok(analysis.wald.lo < TOPLINE.hr && TOPLINE.hr < analysis.wald.hi);
  assert.ok(analysis.wald.hi < 1);
  assert.ok(analysis.wald.lo > 0.3 && analysis.wald.lo < 0.45);
  assert.ok(analysis.wald.hi > 0.9 && analysis.wald.hi < 1);
  assert.ok(Math.abs(analysis.medianRatio - 14.7 / 24) < 1e-12);
  assert.ok(Math.abs(analysis.medianRatio - TOPLINE.hr) > 0.01);
  assert.ok(analysis.gap.eventsImplied < TOPLINE.events);
  assert.ok(analysis.schoenfeld.hi < analysis.wald.hi);
});

test("proportional-hazards curve hits the locked HR and both medians", () => {
  const analysis = analyzeTopline();
  const ph = analysis.scenarios.find((row) => row.id === "ph");
  assert.ok(ph.matchesPoint);
  assert.ok(Math.abs(ph.hr - 0.59) < 0.015);
  assert.ok(Math.abs(ph.medianBat - 14.7) < 0.15);
  assert.ok(Math.abs(ph.medianGps - 24) < 0.15);
  const exponential = analysis.scenarios.find((row) => row.id === "exponential");
  assert.ok(Math.abs(exponential.hr - 14.7 / 24) < 0.01);
  const fade = analysis.scenarios.find((row) => row.id === "fade");
  assert.ok(fade.matchesPoint);
  assert.notEqual(fade.s36, ph.s36);
  const plateau = analysis.scenarios.find((row) => row.id === "plateau35");
  assert.equal(plateau.matchesPoint, false);
  assert.ok(plateau.s36 > ph.s36);
});

test("80 of 105 deaths would have been an interim look, and p=0.035 misses it", () => {
  const boundaryAtAmendedInterim = obfFirstLookZ(60 / 80);
  assert.ok(Math.abs(boundaryAtAmendedInterim - ZEFF) < 0.03);
  const analysis = analyzeTopline();
  assert.equal(analysis.interim.crosses, false);
  assert.ok(analysis.interim.zObs < analysis.interim.zBound);
  assert.ok(analysis.interim.pBound < 0.025);
  assert.ok(analysis.interim.pBound > 0.015);
  assert.ok(analysis.interim.zIfPrintedPScalesToFinal > analysis.interim.zBound);
});

test("wald helper is deterministic", () => {
  const a = waldIntervalFromP(0.59, 0.035);
  const b = waldIntervalFromP(0.59, 0.035);
  assert.equal(a.lo, b.lo);
  assert.equal(a.hi, b.hi);
});

test("bullish and bearish edges stay inside the reconstructed interval", () => {
  const { outlook, wald } = analyzeTopline();
  const { magnitude, shape } = outlook;
  assert.ok(Math.abs(magnitude.bull.hr - wald.lo) < 1e-9);
  assert.ok(Math.abs(magnitude.bear.hr - wald.hi) < 1e-9);
  assert.ok(magnitude.bull.median > 30);
  assert.ok(magnitude.bear.median > 14.7 && magnitude.bear.median < 18);
  assert.ok(magnitude.bull.s36 > magnitude.bear.s36);
  assert.ok(magnitude.bull.rmst36 > magnitude.bear.rmst36);
  assert.ok(Math.abs(shape.bull.medianGps - 24) < 0.2);
  assert.ok(Math.abs(shape.bear.medianGps - 24) < 0.2);
  assert.equal(shape.bear.insideCi, true);
  assert.ok(shape.bull.s36 > shape.bear.s36);
});

test("KM tab is in the page and states the locked hazard ratio", () => {
  assert.match(html, /id="tab-km"/);
  assert.match(html, /data-tab="km"/);
  assert.match(html, /HR <b>0\.59<\/b>/);
  assert.match(html, /Nov 14, 2022/);
});
