/** Locked REGAL topline arithmetic.
 *  Disclosed inputs are the Nov 17, 2026 point estimates. Confidence intervals,
 *  Kaplan–Meier bands, and the original-plan interim comparison are reconstructions. */

import { Phi } from "./survival.js";
import { SAP_AMENDMENT, TOPLINE } from "../data/model-config.js";

const LN2 = Math.log(2);

export function invPhi(p) {
  if (!(p > 0 && p < 1)) throw new Error("invPhi expects a probability in (0,1)");
  let lo = -12, hi = 12;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (Phi(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Same-test Wald interval. Valid only if the printed HR and p-value share one SE. */
export function waldIntervalFromP(hr, pTwoSided, level = 0.95) {
  const zP = invPhi(1 - pTwoSided / 2);
  const se = Math.abs(Math.log(hr)) / zP;
  const z = invPhi(1 - (1 - level) / 2);
  return {
    kind: "reconstructed_wald_same_test",
    level,
    zP,
    se,
    lo: Math.exp(Math.log(hr) - z * se),
    hi: Math.exp(Math.log(hr) + z * se)
  };
}

/** Textbook 1:1 Schoenfeld SE at a fixed event count. Ignores the printed p-value. */
export function schoenfeldInterval(hr, events, level = 0.95, allocation = 0.5) {
  const se = 1 / Math.sqrt(events * allocation * (1 - allocation));
  const z = invPhi(1 - (1 - level) / 2);
  return {
    kind: "schoenfeld_equal_allocation",
    level,
    se,
    events,
    lo: Math.exp(Math.log(hr) - z * se),
    hi: Math.exp(Math.log(hr) + z * se)
  };
}

export function informationGap(hr, pTwoSided, events, allocation = 0.5) {
  const wald = waldIntervalFromP(hr, pTwoSided);
  const schoenfeld = schoenfeldInterval(hr, events);
  const eventsImplied = 1 / (allocation * (1 - allocation) * wald.se * wald.se);
  return {
    zFromP: wald.zP,
    seFromP: wald.se,
    seSchoenfeld: schoenfeld.se,
    eventsImplied,
    eventsDisclosed: events
  };
}

/** Lan–DeMets O'Brien–Fleming spending, one-sided alpha. At the first look, the
 *  boundary is the normal quantile of the cumulative spend. */
export function obfSpend(information, alpha = 0.025) {
  const t = Math.min(1, Math.max(1e-6, information));
  const zAlpha = invPhi(1 - alpha / 2);
  return Math.min(alpha, Math.max(0, 2 - 2 * Phi(zAlpha / Math.sqrt(t))));
}

export function obfFirstLookZ(information, alpha = 0.025) {
  return invPhi(1 - obfSpend(information, alpha));
}

export function originalPlanInterim(spec = TOPLINE, plan = SAP_AMENDMENT) {
  const zObs = invPhi(1 - spec.pTwoSided / 2);
  const information = plan.interimFrom / plan.finalFrom;
  const zBound = obfFirstLookZ(information);
  const pBound = 2 * (1 - Phi(zBound));
  return {
    information,
    lookEvents: plan.interimFrom,
    finalEvents: plan.finalFrom,
    zObs,
    zBound,
    pBound,
    crosses: zObs >= zBound,
    zIfPrintedPScalesToFinal: zObs * Math.sqrt(plan.finalFrom / plan.interimFrom),
    zIfHrPersistsSchoenfeld: Math.abs(Math.log(spec.hr)) * Math.sqrt(plan.finalFrom) / 2
  };
}

export function weibullSurvival(median, shape) {
  return (t) => (t <= 0 ? 1 : Math.exp(-LN2 * Math.pow(t / median, shape)));
}

export function shapeForMedianHr(hr, medianBat, medianGps) {
  return Math.log(hr) / Math.log(medianBat / medianGps);
}

export function gpsMedianForHr(hr, medianBat, shape) {
  return medianBat / Math.pow(hr, 1 / shape);
}

export function plateauSurvival(median, cure) {
  if (!(cure >= 0 && cure < 0.5)) return null;
  const ratio = (0.5 - cure) / (1 - cure);
  const mu = (LN2 * median) / -Math.log(ratio);
  return (t) => (t <= 0 ? 1 : cure + (1 - cure) * Math.exp((-LN2 * t) / mu));
}

export function delayedGpsSurvival(medianBat, medianGps, delay) {
  const sDelay = Math.exp((-LN2 * delay) / medianBat);
  if (!(delay > 0) || !(medianGps > delay) || !(sDelay > 0.5)) return null;
  const mu = (LN2 * (medianGps - delay)) / Math.log(sDelay / 0.5);
  return (t) => {
    if (t <= 0) return 1;
    if (t <= delay) return Math.exp((-LN2 * t) / medianBat);
    return sDelay * Math.exp((-LN2 * (t - delay)) / mu);
  };
}

export function medianOfSurvival(s, step = 0.05, limit = 240) {
  let prevT = 0, prevS = 1;
  for (let t = step; t <= limit; t += step) {
    const now = s(t);
    if (now <= 0.5) return prevT + ((prevS - 0.5) / (prevS - now)) * (t - prevT);
    prevT = t;
    prevS = now;
  }
  return null;
}

/** Simultaneous-entry log-rank / Pike HR. Positive benefitZ means fewer GPS deaths. */
export function logRankArms(sBat, sGps, n = 63, horizon = 72, dt = 0.1) {
  let oGps = 0, eGps = 0, variance = 0, deaths = 0;
  for (let t = 0; t < horizon - 1e-9; t += dt) {
    const bat0 = sBat(t), bat1 = sBat(t + dt);
    const gps0 = sGps(t), gps1 = sGps(t + dt);
    const nBat = n * bat0, nGps = n * gps0;
    const dBat = Math.max(0, n * (bat0 - bat1));
    const dGps = Math.max(0, n * (gps0 - gps1));
    const d = dBat + dGps;
    const nTot = nBat + nGps;
    if (d <= 1e-10 || nTot <= 1) continue;
    const expectedGps = (d * nGps) / nTot;
    variance += d * (nGps / nTot) * (nBat / nTot) * Math.max(0, (nTot - d) / (nTot - 1));
    oGps += dGps;
    eGps += expectedGps;
    deaths += d;
  }
  const oBat = deaths - oGps;
  const eBat = deaths - eGps;
  const hr = eGps > 0 && eBat > 0 && oBat > 0 ? (oGps / eGps) / (oBat / eBat) : NaN;
  const benefitZ = variance > 0 ? (eGps - oGps) / Math.sqrt(variance) : NaN;
  return { hr, benefitZ, deaths, oGps, eGps };
}

function fadeSurvival(medianBat, medianGps, split, earlyHr) {
  const lateHr = (medianBat - split * earlyHr) / (medianGps - split);
  if (!(lateHr > 0) || !(earlyHr > 0)) return null;
  const lambda = LN2 / medianBat;
  const cum = (t) => (t <= split ? earlyHr * t : earlyHr * split + lateHr * (t - split));
  return {
    lateHr,
    survival: (t) => (t <= 0 ? 1 : Math.exp(-lambda * cum(t)))
  };
}

function fitFade(spec) {
  const split = 12;
  let best = null;
  for (let early = 0.2; early <= 1.15; early += 0.005) {
    const built = fadeSurvival(spec.mosBat, spec.mosGps, split, early);
    if (!built) continue;
    const sBat = weibullSurvival(spec.mosBat, 1);
    const score = logRankArms(sBat, built.survival, spec.perArm);
    const gap = Math.abs(Math.log(score.hr / spec.hr));
    if (!best || gap < best.gap) best = { early, late: built.lateHr, survival: built.survival, score, gap };
  }
  return best;
}

function scenarioRow(id, label, detail, sBat, sGps, spec, wald) {
  const score = logRankArms(sBat, sGps, spec.perArm);
  const insideCi = score.hr >= wald.lo && score.hr <= wald.hi;
  return {
    id,
    label,
    detail,
    sBat,
    sGps,
    hr: score.hr,
    benefitZ: score.benefitZ,
    deaths: score.deaths,
    medianBat: medianOfSurvival(sBat),
    medianGps: medianOfSurvival(sGps),
    s12: sGps(12),
    s24: sGps(24),
    s36: sGps(36),
    matchesPoint: Math.abs(score.hr - spec.hr) <= 0.03,
    insideCi
  };
}

export function kmScenarios(spec = TOPLINE, wald = waldIntervalFromP(spec.hr, spec.pTwoSided)) {
  const shape = shapeForMedianHr(spec.hr, spec.mosBat, spec.mosGps);
  const sBat = weibullSurvival(spec.mosBat, 1);
  const rows = [
    scenarioRow(
      "ph",
      "Proportional hazards, mild Weibull",
      "Common shape chosen so the constant HR equals 0.59 while both published medians are held fixed.",
      weibullSurvival(spec.mosBat, shape),
      weibullSurvival(spec.mosGps, shape),
      spec,
      wald
    ),
    scenarioRow(
      "exponential",
      "Exponential",
      "Constant hazards. The HR is then the median ratio 14.7/24.0, which sits next to 0.59 and inside the reconstructed interval.",
      sBat,
      weibullSurvival(spec.mosGps, 1),
      spec,
      wald
    )
  ];
  const delayed = delayedGpsSurvival(spec.mosBat, spec.mosGps, 6);
  if (delayed) {
    rows.push(scenarioRow(
      "delay6",
      "No separation for 6 months",
      "GPS tracks BAT until month 6, then falls so the GPS median is still 24 months.",
      sBat,
      delayed,
      spec,
      wald
    ));
  }
  const plateau = plateauSurvival(spec.mosGps, 0.35);
  if (plateau) {
    rows.push(scenarioRow(
      "plateau35",
      "35% GPS plateau",
      "A reported median requires the plateau to sit below 50%. Hitting 24 months with a 35% tail forces the other patients to die faster.",
      sBat,
      plateau,
      spec,
      wald
    ));
  }
  const fade = fitFade(spec);
  if (fade) {
    rows.push(scenarioRow(
      "fade",
      "Early benefit, later fade",
      `Piecewise hazard ratio ${fade.early.toFixed(2)} through month 12, then ${fade.late.toFixed(2)}, constrained to both medians and fitted toward HR 0.59.`,
      sBat,
      fade.survival,
      spec,
      wald
    ));
  }
  return rows;
}

export function restrictedMean(survival, tau = 36, dt = 0.1) {
  let area = 0;
  for (let t = 0; t < tau - 1e-9; t += dt) area += ((survival(t) + survival(t + dt)) / 2) * dt;
  return area;
}

/** Exponential until the published median, then a shorter residual median. */
export function lateDropSurvival(median, residualMedian) {
  const early = weibullSurvival(median, 1);
  return (t) => {
    if (t <= median) return early(t);
    return 0.5 * Math.exp((-LN2 * (t - median)) / residualMedian);
  };
}

function armSnapshot(survival, hr, median) {
  return {
    hr,
    median,
    s12: survival(12),
    s24: survival(24),
    s36: survival(36),
    rmst36: restrictedMean(survival, 36),
    survival
  };
}

function fitLateDrop(spec, wald) {
  const sBat = weibullSurvival(spec.mosBat, 1);
  let best = null;
  for (let residual = 3; residual <= 18.01; residual += 0.5) {
    const sGps = lateDropSurvival(spec.mosGps, residual);
    const row = scenarioRow(
      "late-drop",
      "Median, then the curve falls",
      `GPS follows an exponential median of 24 months, then the remaining patients have a ${residual.toFixed(1)}-month median. This is the weakest late tail that still sits inside the reconstructed 95% interval.`,
      sBat,
      sGps,
      spec,
      wald
    );
    if (!row.insideCi) continue;
    if (!best || row.s36 < best.s36) best = { ...row, residualMedian: residual };
  }
  return best;
}

export function outlooks(spec = TOPLINE, wald = waldIntervalFromP(spec.hr, spec.pTwoSided)) {
  const curves = phConfidenceCurves(spec, wald);
  const scenarios = kmScenarios(spec, wald);
  const plateau = scenarios.find((row) => row.id === "plateau35");
  const late = fitLateDrop(spec, wald);
  const bat = armSnapshot(curves.point.sBat, 1, spec.mosBat);
  return {
    magnitude: {
      bat,
      bull: armSnapshot(curves.lo.sGps, curves.lo.hr, curves.lo.medianGps),
      bear: armSnapshot(curves.hi.sGps, curves.hi.hr, curves.hi.medianGps)
    },
    shape: {
      bull: plateau,
      bear: late
    }
  };
}

export function phConfidenceCurves(spec = TOPLINE, wald = waldIntervalFromP(spec.hr, spec.pTwoSided)) {
  const shape = shapeForMedianHr(spec.hr, spec.mosBat, spec.mosGps);
  const arm = (hr) => {
    const medianGps = gpsMedianForHr(hr, spec.mosBat, shape);
    return {
      hr,
      medianGps,
      sBat: weibullSurvival(spec.mosBat, shape),
      sGps: weibullSurvival(medianGps, shape)
    };
  };
  return {
    shape,
    point: arm(spec.hr),
    lo: arm(wald.lo),
    hi: arm(wald.hi)
  };
}

export const CLAIM_LINES = Object.freeze([
  Object.freeze({
    id: "cr2",
    setting: "CR2 / CRp2 maintenance, transplant-ineligible",
    now: "The randomized primary endpoint was met in this population: HR 0.59, two-sided p=0.035, median OS 24.0 versus 14.7 months. That is the evidence SELLAS cited for an FDA meeting and a BLA aimed at this setting.",
    wait: "The confidence interval, Kaplan–Meier shape, censoring, BAT mix, and secondary endpoints are still unpublished. Those decide durability and how close the result sits to no effect."
  }),
  Object.freeze({
    id: "cr1",
    setting: "CR1 maintenance",
    now: "REGAL did not enroll CR1. Oral azacitidine is already an approved maintenance option in transplant-ineligible CR1. A CR1 claim needs its own randomized comparison.",
    wait: "Nothing in the topline substitutes for that trial."
  }),
  Object.freeze({
    id: "wt1",
    setting: "Other WT1 cancers",
    now: "The company called the result Phase 3 validation of the WT1 peptide platform. The trial itself is one AML maintenance population with low disease burden.",
    wait: "Solid tumors and other hematologic uses still require their own studies. A maintenance win does not establish activity against bulky disease."
  }),
  Object.freeze({
    id: "mechanism",
    setting: "Why patients lived longer",
    now: "The survival gap is in the direction GPS was designed to work: immune recognition of residual WT1-positive cells, with a mild injection-site safety description.",
    wait: "Leukemia-free survival, MRD, and immune-response correlations were not released, so salvage therapy after relapse is still a possible contributor."
  }),
  Object.freeze({
    id: "safety",
    setting: "Safety",
    now: "SELLAS reported no new safety signals and mostly grade 1/2 local reactions, with HCT rare and balanced.",
    wait: "Grade ≥3 rates, serious adverse events, and discontinuations were not given as numbers."
  })
]);

export function analyzeTopline(spec = TOPLINE) {
  const wald = waldIntervalFromP(spec.hr, spec.pTwoSided);
  const schoenfeld = schoenfeldInterval(spec.hr, spec.events);
  return {
    spec,
    plan: SAP_AMENDMENT,
    wald,
    schoenfeld,
    gap: informationGap(spec.hr, spec.pTwoSided, spec.events),
    interim: originalPlanInterim(spec),
    scenarios: kmScenarios(spec, wald),
    curves: phConfidenceCurves(spec, wald),
    outlook: outlooks(spec, wald),
    medianRatio: spec.mosBat / spec.mosGps
  };
}
