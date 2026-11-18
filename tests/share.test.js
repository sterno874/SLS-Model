import test from "node:test";
import assert from "node:assert/strict";
import {
  b64urlEncode,
  b64urlDecode,
  buildShareHash,
  decodeShareHash,
  parseEmbedMode,
  DEFAULT_STATE,
  SHARE_SCHEMA_VERSION,
  SHARE_P,
  SHARE_INV,
  SHARE_SLSP,
  SHARE_VALP,
  SHARE_FIELD_DEFS
} from "../js/ui/state.js";
import { ELN_PRESETS } from "../js/data/model-config.js";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const mainJs = readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "js", "main.js"),
  "utf8"
);

const clone = (o) => JSON.parse(JSON.stringify(o));
const hashLen = (h) => h.length;

/** Mirror of js/main.js applyRegalPreset — sets exactly these gps fields. */
function applyForward(state, name) {
  const q = SHARE_P[name];
  const g = state.gps;
  g.bat = q.bat; g.batc = q.batc; g.gpsc = q.gpsc; g.gpsu = q.gpsu;
  g.delay = q.delay; g.mid = q.mid; g.k = q.k; g.autofit = !!q.auto;
  g.xtx = q.xtx != null ? q.xtx : 0; g.cens = q.cens != null ? q.cens : 0;
  if (q.mcFloor != null) g.mcFloor = !!q.mcFloor;
  Object.assign(g,ELN_PRESETS[name]);
  state.regalMode = "forward";
  state.activeRegalPreset = name;
  return state;
}

/** The state the app shows on a fresh load: defaults + "best" preset applied. */
function freshLoadState() {
  return applyForward(clone(DEFAULT_STATE), "best");
}

test("default (fresh-load) share link is tiny and round-trips exactly", () => {
  const s = freshLoadState();
  const hash = buildShareHash(s);
  assert.match(hash, /^#s1=/);
  assert.ok(hashLen(hash) < 20, `default hash too long: ${hashLen(hash)} (${hash})`);
  assert.deepEqual(decodeShareHash(hash), s);
  assert.equal(SHARE_SCHEMA_VERSION,5);
});

test("schema-v4 deltas retain prior status and efficacy defaults",()=>{
  const decoded=decodeShareHash("#s1="+b64urlEncode(JSON.stringify({sv:4})));
  assert.equal(decoded.v,4);
  assert.equal(decoded.gps.assumeStatus,true);
  assert.equal(decoded.gps.gpsDurFav,74);
  assert.equal(decoded.gps.gpsDurInt,51);
});

test("schema-v3 deltas retain the former central baseline", () => {
  const hash="#s1="+b64urlEncode(JSON.stringify({sv:3}));
  const decoded=decodeShareHash(hash);
  assert.equal(decoded.v,3);
  assert.equal(decoded.gps.cens,26);
  assert.equal(decoded.gps.gpsDurFav,60);
  assert.equal(decoded.gps.gpsDurInt,37);
  assert.equal(decoded.gps.gpsXtx,13);
});

test("every forward REGAL preset encodes short and round-trips", () => {
  for (const name of Object.keys(SHARE_P)) {
    const s = applyForward(clone(DEFAULT_STATE), name);
    const hash = buildShareHash(s);
    assert.ok(hashLen(hash) < 100, `forward "${name}" hash ${hashLen(hash)}: ${hash}`);
    assert.deepEqual(decodeShareHash(hash), s, `forward "${name}" round-trip`);
  }
});

test("every valuation preset encodes short and round-trips (was the longest payload)", () => {
  for (const name of Object.keys(SHARE_VALP)) {
    const s = freshLoadState();
    s.tab = "value";
    s.activeValPreset = name;
    Object.assign(s.val, SHARE_VALP[name]);
    const hash = buildShareHash(s);
    assert.ok(hashLen(hash) < 100, `val "${name}" hash ${hashLen(hash)}: ${hash}`);
    assert.deepEqual(decodeShareHash(hash), s, `val "${name}" round-trip`);
  }
});

test("every SLS-009 preset encodes short and round-trips", () => {
  for (const name of Object.keys(SHARE_SLSP)) {
    const s = freshLoadState();
    s.tab = "sls009";
    s.activeSlsPreset = name;
    Object.assign(s.sls, SHARE_SLSP[name]);
    const hash = buildShareHash(s);
    assert.ok(hashLen(hash) < 100, `sls "${name}" hash ${hashLen(hash)}: ${hash}`);
    assert.deepEqual(decodeShareHash(hash), s, `sls "${name}" round-trip`);
  }
});

test("inverse REGAL preset round-trips (bat/gpsu carried as deltas)", () => {
  const s = clone(DEFAULT_STATE);
  s.regalMode = "inverse";
  s.activeInvPreset = "cw42";
  // simulate a solved inverse result written back to sliders
  const q = SHARE_INV.cw42;
  s.gps.gpsc = q.gpsc; s.gps.batcap = q.batcap; s.gps.delay = q.delay;
  s.gps.mid = q.mid; s.gps.k = q.k; s.gps.xtx = q.xtx; s.gps.cens = q.cens;
  s.gps.mcFloor = !!q.mcFloor;
  s.gps.bat = 8.123456; s.gps.gpsu = 27.654321; // solver output
  const hash = buildShareHash(s);
  const decoded = decodeShareHash(hash);
  assert.equal(decoded.gps.bat, 8.123456);
  assert.equal(decoded.gps.gpsu, 27.654321);
  assert.equal(decoded.regalMode, "inverse");
  assert.equal(decoded.activeInvPreset, "cw42");
  assert.deepEqual(decoded, s);
});

test("a custom slider tweak is short and exact", () => {
  const s = freshLoadState();
  s.tab = "value";
  s.val.v_platform = 6.5;
  s.ui.explainLvl = "phd";
  const hash = buildShareHash(s);
  assert.ok(hashLen(hash) < 60, `custom hash ${hashLen(hash)}: ${hash}`);
  assert.deepEqual(decodeShareHash(hash), s);
});

test("dilution stress shares round-trip", () => {
  const s = freshLoadState();
  s.tab = "value";
  s.val.v_shares = 240;
  const d = decodeShareHash(buildShareHash(s));
  assert.equal(d.val.v_shares, 240);
});

test("legacy bind preset marker restores as best + binding IA", () => {
  const s = freshLoadState();
  s.activeRegalPreset = "bind";
  s.gps.mcFloor = true;
  const d = decodeShareHash(buildShareHash(s));
  assert.equal(d.activeRegalPreset, "bind");
  assert.equal(d.gps.mcFloor, true);
});

test("arbitrary full state round-trips (all fields, tabs, modes, explain levels)", () => {
  const s = clone(DEFAULT_STATE);
  s.tab = "explain";
  s.regalMode = "inverse";
  s.activeRegalPreset = "bull";
  s.activeInvPreset = "cw50";
  s.activeSlsPreset = "bear";
  s.activeValPreset = "cw";
  s.gps.bat = 7.5; s.gps.k = 0.23; s.gps.zfut = 0.55;
  s.gps.autofit = true; s.gps.fhTest = true; s.gps.mcFloor = false; s.gps.cutoff = 80;
  s.sls.sls_flev = 320;
  s.val.v_riskadj = false; s.val.v_pgps = 80; s.val.v_psls = 40;
  s.ui.showUncertainty = true; s.ui.irm_lead = 4.5; s.ui.bf_e58 = 70;
  s.ui.bf_cure = 30; s.ui.explainLvl = "col";
  assert.deepEqual(decodeShareHash(buildShareHash(s)), s);
});

test("share hash round-trips irm_lead at 0 and 6 (edge of slider)", () => {
  for (const lead of [0, 6]) {
    const s = freshLoadState();
    s.ui.irm_lead = lead;
    const decoded = decodeShareHash(buildShareHash(s));
    assert.equal(decoded.ui.irm_lead, lead, `irm_lead=${lead} must survive share encode/decode`);
  }
});

test("default irm_lead=3 is omitted from delta payload", () => {
  const s = freshLoadState();
  assert.equal(s.ui.irm_lead, 3);
  const hash = buildShareHash(s);
  const payload = JSON.parse(b64urlDecode(hash.slice(4)));
  assert.equal(payload.il, undefined, "default lead-time should not bloat share hash");
});

test("rounds float noise instead of emitting 12-decimal values", () => {
  const s = freshLoadState();
  s.gps.k = 0.1 + 0.2; // 0.30000000000000004
  const hash = buildShareHash(s);
  const payload = JSON.parse(b64urlDecode(hash.slice(4)));
  assert.equal(payload.kk, 0.3);
});

test("legacy #s= full-state hashes still decode (backward compat)", () => {
  const legacy = {
    v: 1,
    tab: "gps",
    regalMode: "inverse",
    activeRegalPreset: "best",
    gps: { bat: 10, gpsc: 42, gpsu: 27, mcFloor: true },
    ui: { explainLvl: "phd" }
  };
  const hash = "#s=" + b64urlEncode(JSON.stringify(legacy));
  const decoded = decodeShareHash(hash);
  assert.equal(decoded.regalMode, "inverse");
  assert.equal(decoded.gps.gpsc, 42);
  assert.equal(decoded.ui.explainLvl, "phd");
});

test("v2 share links ignore the retired stratF score artifact", () => {
  const hash = "#s1=" + b64urlEncode(JSON.stringify({ sv: 2, sf: 0.87 }));
  const decoded = decodeShareHash(hash);
  assert.equal(decoded.v, 2);
  assert.equal(decoded.gps.modelFamily, "eln");
  assert.equal("stratF" in decoded.gps, false);
});

test("corrupt or unknown hashes decode to null (caller falls back)", () => {
  assert.equal(decodeShareHash("#s1=%%%not-base64%%%"), null);
  assert.equal(decodeShareHash("#s=@@@garbage@@@"), null);
  assert.equal(decodeShareHash("#nonsense"), null);
  assert.equal(decodeShareHash(""), null);
  assert.equal(decodeShareHash(null), null);
});

test("b64url encode strips padding and url-unsafe chars; unicode round-trip", () => {
  const enc = b64urlEncode('{"v":1,"tab":"value"}');
  assert.ok(!enc.includes("+"));
  assert.ok(!enc.includes("/"));
  assert.ok(!enc.endsWith("="));
  const unicode = "Δ≥±—share/test?foo=bar";
  const enc2 = b64urlEncode(unicode);
  assert.ok(!enc2.includes("+") && !enc2.includes("/"));
  assert.equal(b64urlDecode(enc2), unicode);
});

test("decode tolerates a hash missing the leading # or with a URL prefix", () => {
  const s = freshLoadState();
  s.val.v_mult = 6;
  const hash = buildShareHash(s);
  assert.deepEqual(decodeShareHash(hash.slice(1)), s); // no leading #
  assert.deepEqual(decodeShareHash("https://x.app/" + hash), s); // full URL
});

test("share field code map is a bijection (no duplicate codes or fields)", () => {
  const codes = SHARE_FIELD_DEFS.map((d) => d[0]);
  const fields = SHARE_FIELD_DEFS.map((d) => `${d[1]}.${d[2]}`);
  assert.equal(new Set(codes).size, codes.length, "duplicate short code");
  assert.equal(new Set(fields).size, fields.length, "duplicate field");
});

test("parseEmbedMode reads embed flag from a delta hash", () => {
  const hash = buildShareHash({ ...clone(DEFAULT_STATE), embed: true });
  assert.equal(parseEmbedMode("", hash), true);
  assert.equal(parseEmbedMode("", buildShareHash(freshLoadState())), false);
});

test("main.js wires restoreFromHash to decodeShareHash (not legacy #s= only)", () => {
  assert.match(mainJs, /decodeShareHash/);
  assert.match(mainJs, /hasShareHash/);
  assert.doesNotMatch(mainJs, /location\.hash\.startsWith\("#s="\)/);
});

test("failure tab round-trips in share hash", () => {
  const s = clone(DEFAULT_STATE);
  s.tab = "failure";
  const decoded = decodeShareHash(buildShareHash(s));
  assert.equal(decoded.tab, "failure");
});
test("biology tab round-trips in share hash", () => {
  const s = freshLoadState();
  s.tab = "biology";
  const hash = buildShareHash(s);
  const decoded = decodeShareHash(hash);
  assert.equal(decoded.tab, "biology");
  assert.deepEqual(decoded, s);
});

test("statistics tab round-trips in share hash", () => {
  const s = freshLoadState();
  s.tab = "statistics";
  const hash = buildShareHash(s);
  const decoded = decodeShareHash(hash);
  assert.equal(decoded.tab, "statistics");
  assert.deepEqual(decoded, s);
});

test("sls009 bear preset + slider delta round-trips full state", () => {
  const s = freshLoadState();
  s.tab = "sls009";
  s.activeSlsPreset = "bear";
  Object.assign(s.sls, SHARE_SLSP.bear);
  s.sls.tp_sls = 11.5;
  const hash = buildShareHash(s);
  const decoded = decodeShareHash(hash);
  assert.equal(decoded.tab, "sls009");
  assert.equal(decoded.activeSlsPreset, "bear");
  assert.equal(decoded.sls.tp_sls, 11.5);
  assert.equal(decoded.sls.sls_os, SHARE_SLSP.bear.sls_os);
  assert.deepEqual(decoded, s);
});

test("valuation cw preset + P(approval) sliders round-trip", () => {
  const s = freshLoadState();
  s.tab = "value";
  s.activeValPreset = "cw";
  Object.assign(s.val, SHARE_VALP.cw);
  s.val.v_pgps = 72;
  s.val.v_psls = 48;
  s.val.v_platform = 5.5;
  const hash = buildShareHash(s);
  const decoded = decodeShareHash(hash);
  assert.equal(decoded.tab, "value");
  assert.equal(decoded.activeValPreset, "cw");
  assert.equal(decoded.val.v_pgps, 72);
  assert.equal(decoded.val.v_psls, 48);
  assert.equal(decoded.val.v_platform, 5.5);
  assert.deepEqual(decoded, s);
});

test("preset-only sls009 bull URL encodes tab + sp marker (slider deltas omitted)", () => {
  const s = freshLoadState();
  s.tab = "sls009";
  s.activeSlsPreset = "bull";
  Object.assign(s.sls, SHARE_SLSP.bull);
  const hash = buildShareHash(s);
  const payload = JSON.parse(b64urlDecode(hash.slice(4)));
  assert.equal(payload.t, "sls009");
  assert.equal(payload.sp, "bull");
  assert.equal(payload.so, undefined);
  assert.deepEqual(decodeShareHash(hash), s);
});

test("preset-only value bull URL encodes tab + vp marker", () => {
  const s = freshLoadState();
  s.tab = "value";
  s.activeValPreset = "bull";
  Object.assign(s.val, SHARE_VALP.bull);
  const hash = buildShareHash(s);
  const payload = JSON.parse(b64urlDecode(hash.slice(4)));
  assert.equal(payload.t, "value");
  assert.equal(payload.vp, "bull");
  assert.deepEqual(decodeShareHash(hash), s);
});
