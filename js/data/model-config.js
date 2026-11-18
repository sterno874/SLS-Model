/** Canonical model inputs. Keep this module DOM-free so the UI, worker, scripts,
 * and tests all consume exactly the same presets and evidence metadata. */

export const ASSET_VERSION = "20261118-topline-hr-lock";

export const TRIAL = Object.freeze({
  randomized: 126,
  perArm: 63,
  enrolledReported2024: 127,
  enrollmentEndMonth: 38,
  eventMonths: Object.freeze({ interim: 46, december2025: 58, may2026: 63, august2026: 66, october2026: 68 }),
  eventCounts: Object.freeze({ interim: 60, december2025: 72, may2026: 78, october2026: 80 }),
  finalEvents: 80,
  finalAlphaOneSided: 0.025,
  designHr: 0.636
});

export const EVIDENCE_METADATA = Object.freeze({
  confirmedEventAnchors:Object.freeze([
    Object.freeze({events:60,month:46,date:"2025-01-23",status:"confirmed",source:"SELLAS interim PR"}),
    Object.freeze({events:72,month:58,date:"2025-12-29",status:"confirmed",source:"SELLAS trial update PR"}),
    Object.freeze({events:78,month:63,date:"2026-05-11",status:"confirmed",source:"SELLAS Q1 2026 PR"}),
    Object.freeze({events:80,month:68,date:"2026-10-28",status:"confirmed",source:"SELLAS 80th-event PR",note:"Announcement date; exact death date not separately disclosed. That PR did not include arm-level HR or Z. Topline followed on 2026-11-17."})
  ]),
  augustWording:Object.freeze({month:66,date:"2026-08-11",status:"historical_wording_superseded",defaultEnabled:false,text:"approaching the 80th event",numericCount:null,supersededBy:"80th event announced 2026-10-28"}),
  event80Announcement:Object.freeze({
    date:"2026-10-28",
    month:68,
    events:80,
    src:"https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Reaches-80th-Event-in-Phase-3-REGAL-Trial-of-Galinpepimut-S-GPS-in-Acute-Myeloid-Leukemia/default.aspx",
    globeNewswire:"https://www.globenewswire.com/news-release/2026/10/28/3390187/0/en/sellas-life-sciences-reaches-80th-event-in-phase-3-regal-trial-of-galinpepimut-s-gps-in-acute-myeloid-leukemia.html",
    nextSteps:"database lock, unblinding, SAP primary-endpoint analysis",
    toplineGuidance:"superseded by the Nov 17, 2026 topline (HR 0.59, p=0.035)",
    armLevelHrDisclosed:false
  }),
  nonIdentifiable:Object.freeze([
    "95% CI for the hazard ratio","Kaplan–Meier curves and numbers at risk",
    "deaths and censoring by arm","secondary endpoints including LFS and MRD",
    "BAT regimen mix","grade ≥3 adverse-event counts",
    "SAP joint strata","arm-specific WCLFU",
    "arm-specific post-randomization HCT timing and post-HCT curves"
  ])
});

/** Nov 17, 2026 primary-endpoint topline. Point estimates are locked.
 *  The 95% CI and Kaplan–Meier curves were not in the release. */
export const TOPLINE = Object.freeze({
  date:"2026-11-17",
  hr:0.59,
  pTwoSided:0.035,
  mosGps:24.0,
  mosBat:14.7,
  events:80,
  randomized:126,
  perArm:63,
  population:"AML in CR2 or later, or CRp2 or later, ineligible for or unable to undergo allogeneic transplant",
  control:"investigator’s choice of observation, hypomethylating agent, and/or venetoclax, and/or low-dose cytarabine",
  ciDisclosed:false,
  kmDisclosed:false,
  armDeathsDisclosed:false,
  secondaryDisclosed:false,
  safety:"generally well tolerated; treatment-related events mostly grade 1/2 injection-site reactions; no new safety signals reported; counts not released",
  balance:"prognostic stratification factors well balanced; post-randomization HCT limited and equally distributed",
  bla:"FDA meeting planned; BLA preparations guided for the first half of 2027",
  src:"https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Announces-Positive-Pivotal-Phase-3-REGAL-Trial-Data-Showing-Immunotherapeutic-Cancer-Vaccine-Galinpepimut-S-GPS-Demonstrated-a-Statistically-Significant-and-Clinically-Meaningful-Improvement-in-Overall-Survival-in-Patients-with-A/default.aspx",
  label:"SELLAS REGAL topline (17 Nov 2026)"
});

/** Nov 14, 2022 blinded pooled SAP/protocol update. Not an unblinded efficacy stop. */
export const SAP_AMENDMENT = Object.freeze({
  date:"2022-11-14",
  blindedPooled:true,
  pooledOs:"about two-fold longer than the original SAP assumption",
  enrollmentFrom:116,
  enrollmentLow:125,
  enrollmentHigh:140,
  enrolled:126,
  interimFrom:80,
  interimTo:60,
  finalFrom:105,
  finalTo:80,
  designHr:0.636,
  designMosGps:12.6,
  designMosBat:8.0,
  spending:"conservative O’Brien–Fleming",
  fda:"notified through an IND filing",
  src:"https://www.globenewswire.com/news-release/2022/11/14/2554907/0/en/sellas-life-sciences-announces-update-on-phase-3-regal-clinical-trial-evaluating-lead-asset-galinpepimut-s-in-acute-myeloid-leukemia.html",
  label:"SELLAS REGAL SAP update (14 Nov 2022)"
});

export const REGAL_PRESETS = Object.freeze({
  best: { bat: 13, batc: 0, gpsc: 42, gpsu: 42.5, delay: 3, mid: 28, k: 0.15, auto: false, xtx: 0, cens: 10, mcFloor: true, irm_lead: 3 },
  bind: { bat: 13, batc: 0, gpsc: 42, gpsu: 42.5, delay: 3, mid: 28, k: 0.15, auto: false, xtx: 0, cens: 10, mcFloor: true, irm_lead: 3 },
  nonbind: { bat: 13, batc: 0, gpsc: 42, gpsu: 42.5, delay: 3, mid: 28, k: 0.15, auto: false, xtx: 0, cens: 10, mcFloor: false, irm_lead: 3 },
  moderate: { bat: 11, batc: 13, gpsc: 28, gpsu: 34, delay: 2, mid: 25, k: 0.15, auto: false, xtx: 0, cens: 0, mcFloor: true, irm_lead: 3 },
  critique: { bat: 10.5, batc: 12, gpsc: 18, gpsu: 30.5, delay: 2, mid: 25, k: 0.15, auto: false, xtx: 6, cens: 18, mcFloor: true, irm_lead: 3 },
  bull: { bat: 10, batc: 1, gpsc: 40, gpsu: 38, delay: 0, mid: 25, k: 0.15, auto: false, xtx: 0, cens: 0, mcFloor: false, irm_lead: 3 },
  bear: { bat: 10, batc: 16, gpsc: 14, gpsu: 29, delay: 2, mid: 25, k: 0.15, auto: false, xtx: 8, cens: 18, mcFloor: true, irm_lead: 3 },
  cw: { bat: 10.5, batc: 1, gpsc: 41, gpsu: 35.5, delay: 0, mid: 25, k: 0.15, auto: false, xtx: 0, cens: 0, mcFloor: false, irm_lead: 3 },
  capbreach: { bat: 10.5, batc: 21, gpsc: 12, gpsu: 25.5, delay: 2, mid: 25, k: 0.15, auto: false, xtx: 8, cens: 15, mcFloor: true, irm_lead: 3 },
  noeffect: { bat: 14, batc: 28, gpsc: 28, gpsu: 14, delay: 0, mid: 25, k: 0.15, auto: false, xtx: 0, cens: 0, mcFloor: true, irm_lead: 3 },
  vdm: { bat: 16.8, batc: 0, batk: 1.16, gpsc: 0, gpsu: 16.3, delay: 3, mid: 25, k: 0.15, auto: false, xtx: 0, cens: 0, mcFloor: true, irm_lead: 0 },
  vdmfit: { bat: 16.8, batc: 0, batk: 1.16, gpsc: 61, gpsu: 6.5, delay: 0, mid: 25, k: 0.15, auto: false, xtx: 0, cens: 0, mcFloor: true, irm_lead: 0 }
});

/** Frozen homogeneous family used only for legacy sensitivity/regression. */
export const LEGACY_REGAL_PRESETS = Object.freeze(Object.fromEntries(
  Object.entries(REGAL_PRESETS).filter(([name])=>name!=="bind"&&name!=="nonbind").map(([name,preset])=>[
    name,
    Object.freeze({
      ...preset,
      ...(name==="best"||name==="bind"||name==="nonbind"?{mid:25,cens:0}:{}),
      modelFamily:"pooled"
    })
  ])
));

export const INVERSE_PRESETS = Object.freeze({
  cw42: { gpsc: 42, batcap: 14, delay: 3, xtx: 0, cens: 0, mid: 25, k: 0.15, mcFloor: false },
  cw35: { gpsc: 35, batcap: 14, delay: 2, xtx: 0, cens: 0, mid: 25, k: 0.15, mcFloor: false },
  cw50: { gpsc: 50, batcap: 14, delay: 4, xtx: 0, cens: 0, mid: 25, k: 0.15, mcFloor: false },
  cwbind: { gpsc: 42, batcap: 14, delay: 3, xtx: 0, cens: 0, mid: 25, k: 0.15, mcFloor: true }
});

export const SLS_PRESETS = Object.freeze({
  best: { sls_os: 8.9, sls_bench: 4.0, sls_orr: 46, fl_base: 14.7, fl_sls: 20, tp_base: 5.3, tp_sls: 13 },
  obs: { sls_os: 8.9, sls_bench: 2.5, sls_orr: 46, fl_base: 14.7, fl_sls: 22, tp_base: 5.3, tp_sls: 15 },
  bear: { sls_os: 6.5, sls_bench: 6.0, sls_orr: 35, fl_base: 14.7, fl_sls: 17, tp_base: 5.3, tp_sls: 10 },
  bull: { sls_os: 11, sls_bench: 2.2, sls_orr: 55, fl_base: 14.7, fl_sls: 24, tp_base: 5.3, tp_sls: 16 }
});

export const VALUATION_PRESETS = Object.freeze({
  best: { v_cr2: 2800, v_cr1: 5500, v_gpen: 45, v_gprice: 145, v_gyears: 2.8, v_flpool: 9000, v_rrpool: 3500, v_spen: 38, v_sprice: 145, v_syears: 1.4, v_platform: 2.5, v_mult: 5, v_shares: 217.6, v_cash: 138.3 },
  cons: { v_cr2: 2000, v_cr1: 4000, v_gpen: 30, v_gprice: 125, v_gyears: 2.0, v_flpool: 7000, v_rrpool: 2800, v_spen: 22, v_sprice: 125, v_syears: 1.0, v_platform: 0.5, v_mult: 4, v_shares: 220, v_cash: 138.3 },
  bull: { v_cr2: 3800, v_cr1: 7500, v_gpen: 58, v_gprice: 185, v_gyears: 3.5, v_flpool: 11000, v_rrpool: 4500, v_spen: 50, v_sprice: 175, v_syears: 1.8, v_platform: 4, v_mult: 6.5, v_shares: 214, v_cash: 138.3 },
  cw: { v_cr2: 3000, v_cr1: 6000, v_gpen: 58, v_gprice: 165, v_gyears: 3.2, v_flpool: 11000, v_rrpool: 4500, v_spen: 45, v_sprice: 165, v_syears: 1.7, v_platform: 4, v_mult: 5.5, v_shares: 217.6, v_cash: 138.3 }
});

export const DEFAULT_ELN = Object.freeze({
  mixFav: 23, mixInt: 52, mixAdv: 25,
  batMosFav: 20, batMosInt: 16, batMosAdv: 12,
  bat3Fav: 33, bat3Int: 20, bat3Adv: 4,
  // Independently specified efficacy assumptions. These are not fitted to the
  // pooled 60/72/78 event trajectory.
  gpsDurFav: 35, gpsDurInt: 20, gpsDurAdv: 2,
  gpsNonDurableGain: 1.2,
  gpsXtx: 12, batXtx: 12,
  benefitModel: "durable",
  txMonth: 6, txMedian: 16, txCure: 45
});

/** Central model-family probabilities are explicit assumptions, not inferred
 * from blinded pooled event counts. All families retain non-zero mass. */
export const EFFICACY_FAMILIES = Object.freeze({
  null: Object.freeze({ label:"Null / shared tail", weight:.20, efficacyHr:1 }),
  ph: Object.freeze({ label:"Proportional-hazards shift", weight:.20, efficacyHr:.76 }),
  delayed: Object.freeze({ label:"Delayed / waning benefit", weight:.20, efficacyHr:.64, delay:4, waningMonth:18, waningSpan:18 }),
  durable: Object.freeze({ label:"Durable / cure benefit", weight:.20 }),
  responder: Object.freeze({ label:"Leaky / responder benefit", weight:.20, gpsNonDurableGain:1.25 })
});

export const TIMING_DEFAULTS = Object.freeze({
  timingMedian:15.5,
  timingShape:.82,
  timingTail:.16,
  timingCens:.10,
  timingMid:28,
  timingK:.15,
  /** Optional wording interpretation is intentionally disabled centrally. */
  assumeStatus:false
});

const eln = (overrides) => Object.freeze({ ...DEFAULT_ELN, ...overrides });
export const ELN_PRESETS = Object.freeze({
  best: eln({}),
  bind: eln({}),
  nonbind: eln({}),
  moderate: eln({ gpsDurFav: 50, gpsDurInt: 30, gpsDurAdv: 0 }),
  critique: eln({ gpsDurFav: 38, gpsDurInt: 19, gpsDurAdv: 0 }),
  bull: eln({ gpsDurFav: 70, gpsDurInt: 52, gpsDurAdv: 2, gpsNonDurableGain: 1.15, benefitModel: "leaky" }),
  bear: eln({ bat3Fav: 30, bat3Int: 16.4, bat3Adv: 6.6, gpsDurFav: 25, gpsDurInt: 10, gpsDurAdv: 0 }),
  cw: eln({ gpsDurFav: 66, gpsDurInt: 44, gpsDurAdv: 0, benefitModel: "durable" }),
  capbreach: eln({ batMosFav: 22, batMosInt: 18, batMosAdv: 14, gpsDurFav: 25, gpsDurInt: 10 }),
  noeffect: eln({ gpsDurFav: 0, gpsDurInt: 0, gpsDurAdv: 0, gpsXtx: 12 }),
  vdm: eln({ batMosFav: 20.2, batMosInt: 16.8, batMosAdv: 14, gpsDurFav: 0, gpsDurInt: 0, gpsDurAdv: 0 }),
  vdmfit: eln({ batMosFav: 20.2, batMosInt: 16.8, batMosAdv: 14, gpsDurFav: 80, gpsDurInt: 55, gpsDurAdv: 8 })
});

/** These are model-input distributions, not confidence intervals. */
export const ELN_UNCERTAINTY = Object.freeze({
  mixFav: { kind: "assumption_range", lo: 15, hi: 32, sd: 4.5, source: "Community ELN-mix sensitivity" },
  mixInt: { kind: "assumption_range", lo: 42, hi: 62, sd: 5, source: "Community ELN-mix sensitivity" },
  mixAdv: { kind: "assumption_range", lo: 16, hi: 35, sd: 4.5, source: "Community ELN-mix sensitivity" },
  batMosFav: { kind: "assumption_range", lo: 16, hi: 25, sd: 2.3, source: "ELN-explicit model assumption" },
  batMosInt: { kind: "assumption_range", lo: 13.5, hi: 20.2, sd: 1.7, source: "VDM/community sensitivity; clock uncertain" },
  batMosAdv: { kind: "assumption_range", lo: 9, hi: 16, sd: 1.8, source: "VDM/community sensitivity; clock uncertain" },
  bat3Fav: { kind: "assumption_range", lo: 25, hi: 42, sd: 4.3, source: "Community/clinical sensitivity" },
  bat3Int: { kind: "assumption_range", lo: 14, hi: 25, sd: 2.8, source: "Community/clinical sensitivity" },
  bat3Adv: { kind: "assumption_range", lo: 1, hi: 9, sd: 2, source: "Community/clinical sensitivity" },
  gpsDurFav: { kind: "assumption_range", lo: 10, hi: 65, sd: 13, source: "Independent GPS durable-response sensitivity; not event-anchor fitted" },
  gpsDurInt: { kind: "assumption_range", lo: 3, hi: 45, sd: 10, source: "Independent GPS durable-response sensitivity; not event-anchor fitted" },
  gpsDurAdv: { kind: "assumption_range", lo: 0, hi: 8, sd: 2, source: "Conservative adverse-risk durable-response assumption" },
  gpsNonDurableGain: { kind: "assumption_range", lo: 1, hi: 1.5, sd: 0.12, source: "Non-durable GPS benefit sensitivity" },
  batXtx: { kind:"assumption_range",lo:3,hi:25,sd:5,source:"REGAL arm-specific post-randomization HCT rate undisclosed" },
  gpsXtx: { kind:"assumption_range",lo:3,hi:25,sd:5,source:"REGAL arm-specific post-randomization HCT rate undisclosed" },
  txMonth: { kind:"assumption_range",lo:3,hi:12,sd:2,source:"REGAL post-randomization HCT timing undisclosed" },
  txMedian: { kind:"assumption_range",lo:10,hi:26,sd:4,source:"Post-HCT OS sensitivity; not REGAL-observed" },
  txCure: { kind:"assumption_range",lo:25,hi:60,sd:8,source:"Post-HCT long-tail sensitivity; not REGAL-observed" }
});

export const REGAL_UNCERTAINTY = Object.freeze({
  bat: { kind:"assumption_range",lo:6,hi:20,sd:2,source:"Legacy pooled BAT sensitivity" },
  batc: { kind:"assumption_range",lo:0,hi:.30,sd:.025,source:"Legacy pooled BAT-tail sensitivity" },
  gpsc: { kind:"assumption_range",lo:0,hi:.75,sd:.15,source:"Legacy pooled GPS durable-fraction sensitivity" },
  gpsu: { kind:"assumption_range",lo:6,hi:55,sd:13.5,source:"Legacy pooled GPS residual-median sensitivity" },
  delay: { kind:"assumption_range",lo:0,hi:6,sd:1.5,source:"GPS onset sensitivity" },
  xtx: { kind:"assumption_range",lo:0,hi:.25,sd:.04,source:"Legacy common-HCT sensitivity" },
  cens: { kind:"assumption_range",lo:.02,hi:.15,sd:.03,source:"Independent OS WCLFU by month 36; conservative range around oncology final-analysis benchmarks, not administrative censoring or treatment discontinuation" },
  mid: { kind:"assumption_range",lo:15,hi:35,sd:3.5,source:"Aggregate enrollment-curve sensitivity" },
  k: { kind:"assumption_range",lo:.08,hi:.30,sd:.04,source:"Aggregate enrollment-shape sensitivity" }
  ,timingMedian:{kind:"timing_nuisance",lo:11,hi:22,sd:2.2,source:"Pooled event-timing model; informed by confirmed 60/72/78/80 anchors only"}
  ,timingShape:{kind:"timing_nuisance",lo:.5,hi:1.3,sd:.16,source:"Pooled event-timing model; informed by confirmed 60/72/78/80 anchors only"}
  ,timingTail:{kind:"timing_nuisance",lo:.05,hi:.30,sd:.06,source:"Pooled event-timing model; informed by confirmed 60/72/78/80 anchors only"}
  ,timingCens:{kind:"timing_nuisance",lo:.02,hi:.15,sd:.03,source:"Independent OS WCLFU sensitivity in pooled timing model; REGAL-specific rate undisclosed"}
  ,timingMid:{kind:"timing_nuisance",lo:15,hi:35,sd:3.5,source:"Aggregate enrollment midpoint sensitivity in pooled timing model"}
  ,timingK:{kind:"timing_nuisance",lo:.08,hi:.30,sd:.04,source:"Aggregate enrollment-shape sensitivity in pooled timing model"}
});

export const MODEL_INTERVAL_LEVEL=0.90;

export const REPORTED_INTERVALS = Object.freeze({
  vdmBatMos: { kind: "published_ci", level: 0.95, point: 16.8, lo: 12.3, hi: 27.4, source: "Private correspondence reported by u/neo2551; unverified" },
  vdmBat3: { kind: "published_ci", level: 0.95, point: 18.6, lo: 10.7, hi: 32.2, source: "Private correspondence reported by u/neo2551; unverified" }
});

export const FACTS = Object.freeze({
  cashM: 138.3,
  basicSharesM: 201.9,
  fullyDilutedSharesM: 217.6,
  atmStressSharesM: 241.6
});
