// Compatibility entry point: the corrected family-averaged report is now the
// default. Set LEGACY_SINGLE_FAMILY_ANALYSIS=1 only to reproduce the retired
// single-family sensitivity below.
if(!process.env.LEGACY_SINGLE_FAMILY_ANALYSIS){
  await import("./run_eln_scenarios.js");
  process.exit(0);
}
import {
  T4, E1, E2, E3, ZFINAL, ZFUT, Phi, eventsAt,
  medianOf, analyzeLR, analyzeAtEventIndex, anchorLogLikelihood, t80Analysis, t80Quantile, interimContribution, monthToDate,
  sBAT, passesVerdict, consistent
} from "../js/math/survival.js";
import { SHARE_P } from "../js/ui/state.js";
import { truncatedNormal, weightedQuantile } from "../js/math/stats.js";

const ranges = {
  bat: [6, 20], batc: [0, 0.30], gpsc: [0, 0.75], gpsu: [6, 55],
  delay: [0, 6], xtx: [0, 0.25], cens: [0, 0.30], mid: [15, 32], k: [0.08, 0.30]
};
const sd = { bat: 2, batc: 0.025, gpsc: 0.15, gpsu: 13.5, delay: 1.5, xtx: 0.04, cens: 0.05, mid: 2.5, k: 0.04 };
const fields = Object.keys(sd);

function params(q) {
  return {
    bat: q.bat, batc: q.batc / 100, batk: q.batk != null ? q.batk : 1, gpsc: q.gpsc / 100, gpsu: q.gpsu,
    delay: q.delay, xtx: q.xtx / 100, cens: q.cens / 100, mid: q.mid, k: q.k,
    osmode: "itt", fh: false, assumeStatus: q.assumeStatus === true, zfut: ZFUT,
    timingMedian:15.5,timingShape:.82,timingTail:.16,timingCens:.10,timingMid:28,timingK:.15
  };
}

let seed = 0x5e11a5;
function uniform() {
  seed = (1664525 * seed + 1013904223) >>> 0;
  return (seed + 0.5) / 4294967296;
}
function normal() {
  const u = uniform(), v = uniform();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function truncated(field, center) {
  const [lo, hi] = ranges[field];
  return truncatedNormal(center, sd[field], lo, hi, normal, uniform);
}
function calendar(month) {
  return monthToDate(month).toLocaleString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

function run(name, preset, binding, draws) {
  const center = params(preset);
  const rows = [];
  for (let i = 0; i < draws; i++) {
    const p = { osmode: "itt", batk: center.batk, fh: false, assumeStatus: center.assumeStatus, zfut: ZFUT,
      timingMedian:15.5,timingShape:.82,timingTail:.16,timingCens:.10,timingMid:28,timingK:.15 };
    for (const field of fields) p[field] = truncated(field, center[field]);
    const e58 = eventsAt(58, p, 80);
    const e46 = eventsAt(46, p, 80), e63 = eventsAt(63, p, 80);
    const logLikelihood = anchorLogLikelihood(p,80);
    const likelihood = Math.exp(logLikelihood);
    if (!(likelihood > 0)) continue;
    const interimZ = analyzeLR(46, p).z;
    const { t80, Tan, Dan } = t80Analysis(p, 72, 80, uniform());
    const final = analyzeAtEventIndex(Tan,p,80);
    if (!Number.isFinite(final.hr)) continue;
    const { w, pw: pWin } = interimContribution(binding, likelihood, interimZ, final.z, Dan, p.zfut);
    if (w > 0) rows.push({ w, pWin, hr: final.hr, t80, fit: consistent(p, 80), fitErr: Math.sqrt(((e46-E1)**2+(e58-E2)**2+(e63-E3)**2)/3) });
  }
  const weight = rows.reduce((s, x) => s + x.w, 0);
  const weight2 = rows.reduce((s, x) => s + x.w * x.w, 0);
  const pWin = rows.reduce((s, x) => s + x.w * x.pWin, 0) / weight;
  const t50 = weightedQuantile(rows, "t80", 0.5);
  return {
    scenario: name,
    interim: binding ? "binding" : "non-binding",
    usable: rows.length,
    effectiveN: Math.round(weight * weight / weight2),
    strictFitWeightPct: +(100 * rows.reduce((s, x) => s + (x.fit ? x.w : 0), 0) / weight).toFixed(1),
    anchorRmse: +(rows.reduce((s, x) => s + x.w * x.fitErr, 0) / weight).toFixed(2),
    successPct: +(100 * pWin).toFixed(1),
    failurePct: +(100 * (1 - pWin)).toFixed(1),
    hrMean: +(rows.reduce((s, x) => s + x.w * x.hr, 0) / weight).toFixed(3),
    hrMedian: +weightedQuantile(rows, "hr", 0.5).toFixed(3),
    hr90: [weightedQuantile(rows, "hr", 0.05), weightedQuantile(rows, "hr", 0.95)].map(x => +x.toFixed(3)),
    t80MedianMonth: +t50.toFixed(2),
    t80MedianDate: calendar(t50),
    t80Parameter80: [weightedQuantile(rows, "t80", 0.1), weightedQuantile(rows, "t80", 0.9)].map(calendar)
  };
}

const draws = Number(process.env.ANALYSIS_DRAWS || 5000);
const scenarios = [
  run("Best Available Guess", SHARE_P.best, true, draws),
  run("Best Available Guess", SHARE_P.best, false, draws),
  run("Moderate-effect", SHARE_P.moderate, true, draws),
  run("Bear", SHARE_P.bear, true, draws)
];
const best = params(SHARE_P.best);
const vdmPoints = ["vdm", "vdmfit"].map((name) => {
  const p = params(SHARE_P[name]);
  const analysis = t80Analysis(p, 72, 110);
  return {
    scenario: name,
    reportedBatMedian: +medianOf(sBAT, p).toFixed(2),
    reportedBat3YearPct: +(100 * sBAT(36, p)).toFixed(1),
    events: [46, 58, 63, T4].map((month) => +eventsAt(month, p, 110).toFixed(1)),
    anchorCompatible: passesVerdict(p),
    readoutHr: +analyzeAtEventIndex(analysis.Tan,p,80).hr.toFixed(3)
  };
});
console.log(JSON.stringify({
  asOf: "2026-10-29",
  statusMonth: T4,
  drawsPerScenario: draws,
  bestEventTime: {
    median: calendar(t80Quantile(best, 0.5)),
    predictive80: [calendar(t80Quantile(best, 0.1)), calendar(t80Quantile(best, 0.9))]
  },
  vdmPoints,
  scenarios
}, null, 2));
