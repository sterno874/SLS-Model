import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CITE, ASSUMPTION_CITATIONS, citationHubHtml, assumptionCiteHtml,
  citationCoverageRows, citeById
} from "../js/data/citations.js";
import { FAILURE_SCENARIOS, FAILURE_TEST } from "../js/data/failure-scenarios.js";
import { ELN_UNCERTAINTY, REGAL_UNCERTAINTY } from "../js/data/model-config.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const html = readFileSync(path.join(root, "index.html"), "utf8");
const mainJs = readFileSync(path.join(root, "js/main.js"), "utf8");

test("citation catalog entries have labels and either a URL or assumption kind", () => {
  for (const c of Object.values(CITE)) {
    assert.ok(c.id && c.label && c.supports, c.id);
    if (c.kind === "assumption") assert.equal(c.url, null);
    else assert.ok(c.url && /^https?:\/\//.test(c.url), c.id);
  }
});

test("every uncertainty field maps to an assumption citation row", () => {
  for (const field of Object.keys(ELN_UNCERTAINTY)) {
    assert.ok(ASSUMPTION_CITATIONS[field], `missing ASSUMPTION_CITATIONS.${field}`);
  }
  for (const field of Object.keys(REGAL_UNCERTAINTY)) {
    assert.ok(ASSUMPTION_CITATIONS[field], `missing ASSUMPTION_CITATIONS.${field}`);
  }
});

test("citation coverage has no silent missing rows", () => {
  const rows = citationCoverageRows();
  assert.ok(rows.length >= 20);
  for (const row of rows) {
    assert.notEqual(row.status, "missing", row.field);
    assert.ok(row.status === "cited" || row.status === "assumption-labeled", row.field);
  }
});

test("citation hub HTML includes primary REGAL anchors and assumption labels", () => {
  const hub = citationHubHtml();
  assert.match(hub, /NCT04229979/);
  assert.match(hub, /80th-event/);
  assert.match(hub, /Kurosawa/);
  assert.match(hub, /No REGAL-specific public source/);
  assert.match(hub, /RESEARCH\.md/);
});

test("index and main wire the citation hub", () => {
  assert.match(html, /id="citationHubPanel"/);
  assert.match(html, /id="citationHubHost"/);
  assert.match(html, /id="elnCiteHost"/);
  assert.match(mainJs, /initCitationHub/);
  assert.match(mainJs, /citationHubHtml/);
});

test("every failure scenario carries citeIds that resolve", () => {
  assert.ok((FAILURE_TEST.citeIds || []).length >= 3);
  for (const id of FAILURE_TEST.citeIds) assert.ok(citeById(id), id);
  for (const sc of FAILURE_SCENARIOS) {
    assert.ok(Array.isArray(sc.citeIds) && sc.citeIds.length >= 1, sc.id);
    for (const id of sc.citeIds) assert.ok(citeById(id), `${sc.id}:${id}`);
  }
});

test("assumptionCiteHtml marks WCLFU and family weights honestly", () => {
  assert.match(assumptionCiteHtml("cens"), /assumption|Parikh|FDA/i);
  assert.match(assumptionCiteHtml("familyWeights"), /configured priors|assumption/i);
  assert.match(assumptionCiteHtml("mixAdv"), /poor cytogenetics/i);
});
