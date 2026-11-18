/** Curated failure-case walkthrough. Numbers are computed live from the engine;
 *  this file only stores mechanisms, knobs, and evidence-aware copy. */

export const FAILURE_TEST = Object.freeze({
  name: "Unweighted Cox / unweighted log-rank (Pike) score",
  method: "analyzeAtEventIndex + analyzeLR",
  weighted: false,
  elnStratified: false,
  zBoundary: 2.012,
  note: "Pooled unstratified marginal-arm score. REGAL's published primary analysis is a Cox model stratified by CR1 duration, poor-vs-other cytogenetics, CR2/CRp2 and MRD — not by ELN.",
  citeIds: Object.freeze(["regal-design", "nct-regal", "pike-mantel", "lan-demets", "event-80"])
});

export const FAILURE_SCENARIOS = Object.freeze([
  Object.freeze({
    id: "null-shared-tail",
    name: "Null / shared tail",
    letter: "a",
    mechanism: "GPS and BAT share the same survival curve. Either there is no GPS effect, or both arms keep the same long-surviving minority. With no arm contrast, Z stays near zero.",
    knobs: Object.freeze(["efficacyFamily = null", "GPS = BAT mixture", "shared ELN BAT tail"]),
    apply: (base) => ({ ...base, efficacyFamily: "null", fh: false }),
    plausibility: "possible",
    rationale: "A true null is always possible because the public data are pooled deaths only. A shared long tail can also look like 'no incremental GPS benefit.' The slow 60→72→78→80 path is harder for a weak-BAT null: that world usually over-predicts deaths unless the shared tail is itself strong.",
    vsBag: "Best Available Guess keeps a durable-family GPS contrast. This scenario sets that contrast to zero.",
    citeIds: Object.freeze(["event-60", "event-72", "event-78", "event-80", "no-regal-source"]),
    defaultSelected: true
  }),
  Object.freeze({
    id: "strong-bat",
    name: "Strong BAT (≈28–34% 3y OS)",
    letter: "b",
    mechanism: "Control survival is much better than the historical CR2/no-HCT prior. GPS then needs a larger incremental effect to clear Z = 2.012 at only 80 deaths.",
    knobs: Object.freeze(["BAT 3y OS fav/int/adv ≈ 38/32/22%", "mixture 3y OS ≈ 30%", "GPS durable shares unchanged"]),
    apply: (base, eln) => ({
      params: { ...base, fh: false, efficacyFamily: "durable" },
      eln: { ...eln, bat3Fav: 38, bat3Int: 32, bat3Adv: 22 }
    }),
    plausibility: "possible",
    rationale: "Kurosawa 2010 whole-cohort no-HCT 3y OS was ~14%, but selected favorable CR2 subgroups were much higher. A mixed REGAL-like 28–34% 3y BAT is above the central prior and above typical unselected CR2/no-HCT series. The 2026 CR1 non-transplant Haematologica benchmark (median OS 19 months) is a better-prognosis CR1 clock, not a CR2 BAT proof. Strong BAT does slow events, so it can still fit the public trajectory.",
    vsBag: "BAG uses BAT 3y OS 33/20/4% by ELN group (mixture nearer ~18%). This lifts the intermediate/adverse tails into the high-20s/low-30s.",
    citeIds: Object.freeze(["kurosawa-2010", "no-regal-source"])
  }),
  Object.freeze({
    id: "high-hct",
    name: "High transplant, both arms",
    letter: "c",
    mechanism: "Post-randomization allo-HCT at ~25% in both arms, with a strong post-HCT tail, pulls both curves toward a shared rescue outcome and dilutes any GPS-only contrast.",
    knobs: Object.freeze(["BAT HCT 25%", "GPS HCT 25%", "post-HCT median 20m", "post-HCT tail 55%"]),
    apply: (base, eln) => ({
      params: { ...base, fh: false, xtx: 0.25 },
      eln: { ...eln, batXtx: 25, gpsXtx: 25, txMedian: 20, txCure: 55 }
    }),
    plausibility: "possible",
    rationale: "REGAL required transplant-ineligibility at entry, but later HCT is compatible with ITT OS. Arm-specific HCT rates are undisclosed. 25% is the top of the model's 3–25% assumption range — high, not impossible. Pre-HCT deaths remain deaths.",
    vsBag: "BAG uses 12% HCT in each arm with a 16-month post-HCT median and 45% tail.",
    citeIds: Object.freeze(["nct-regal", "forman-rowe", "no-regal-source"])
  }),
  Object.freeze({
    id: "ltfu-contrast",
    name: "High independent LTFU vs 0% LTFU",
    letter: "d",
    mechanism: "Independent OS withdrawal/loss-to-follow-up censors people who may still be biologically alive or already dead. High common-arm WCLFU removes observed deaths and information; 0% assumes essentially complete OS capture.",
    knobs: Object.freeze(["WCLFU 15% by month 36 (this card)", "contrast vs 0% and vs BAG 10%", "26% previously rejected"]),
    apply: (base) => ({ ...base, fh: false, cens: 0.15, timingCens: 0.15 }),
    contrast: Object.freeze({ zero: 0, bag: 0.10, high: 0.15, rejected: 0.26 }),
    plausibility: "possible",
    rationale: "Parikh 2021 oncology registration trials that reported LTFU averaged ~5.8% experimental / 8.5% control (ranges to ~19%). BAG uses 10% by month 36, sampled 2–15%. Fifteen percent is the top of that range. Twenty-six percent was rejected as too aggressive. High LTFU can mimic a slow event pace without proving efficacy. Independent LTFU is not administrative censoring at the analysis date and not treatment discontinuation.",
    vsBag: "BAG independent OS WCLFU is 10% by month 36. This card uses 15%; the walkthrough also reports the 0% contrast from the same engine.",
    citeIds: Object.freeze(["parikh-2021", "fda-os", "enrollment-pr", "nct-regal"])
  }),
  Object.freeze({
    id: "waning-gps",
    name: "No durable GPS benefit / waning",
    letter: "e",
    mechanism: "Any early GPS separation fades before the 80-death information set. At exact-80, the residual contrast is too small for Z > 2.012.",
    knobs: Object.freeze(["delayed/waning family", "onset 3m", "waning from month 8 over 8m", "efficacy HR 0.70 then → 1"]),
    apply: (base) => ({
      ...base,
      fh: false,
      efficacyFamily: "delayed",
      delay: 3,
      efficacyHr: 0.70,
      waningMonth: 8,
      waningSpan: 8
    }),
    plausibility: "possible",
    rationale: "Vaccine and IO studies often show delayed or transient effects. GPS Phase 2 CR2 suggested a durable signal in a small, selected n — that does not prove a Phase 3 plateau. A waning world can fail even if early KM plots looked encouraging.",
    vsBag: "BAG durable-family benefit is assigned to ELN-specific GPS durable shares (35/20/2%) and does not fade after onset.",
    citeIds: Object.freeze(["maslak-2018", "fh-1991", "no-regal-source"])
  }),
  Object.freeze({
    id: "delayed-misses-window",
    name: "Delayed benefit misses the 80-event window",
    letter: "f",
    mechanism: "GPS benefit starts late (≈10 months). Many of the 80 deaths occur before onset, so the exact-80 unweighted score mostly sees the no-benefit window.",
    knobs: Object.freeze(["delayed family", "onset 10m", "efficacy HR 0.50 after onset", "waning off (month 36)"]),
    apply: (base) => ({
      ...base,
      fh: false,
      efficacyFamily: "delayed",
      delay: 10,
      efficacyHr: 0.50,
      waningMonth: 36,
      waningSpan: 18
    }),
    plausibility: "possible",
    rationale: "Classic immuno-oncology risk at a small event total: a late curve split can be real and still miss an 80-death unweighted test. Fleming–Harrington late weighting is an exploratory sensitivity in this app, not the SAP primary. The Oct 28 trigger does not add follow-up after database lock for this analysis.",
    vsBag: "BAG durable onset is 3 months, so most of the 80-death window is already in the benefited period.",
    citeIds: Object.freeze(["maslak-2018", "fh-1991", "event-80", "no-regal-source"])
  }),
  Object.freeze({
    id: "adverse-eln",
    name: "Adverse-heavy ELN mix",
    letter: "g",
    mechanism: "The enrolled mix is much more ELN adverse. Adverse GPS durable benefit is modeled near 2%, so the marginal-arm contrast shrinks and deaths arrive faster.",
    knobs: Object.freeze(["ELN mix 10 / 35 / 55%", "GPS durable adv 2%", "ELN used as mixture only — not a REGAL stratum"]),
    apply: (base, eln) => ({
      params: { ...base, fh: false, efficacyFamily: "durable" },
      eln: { ...eln, mixFav: 10, mixInt: 35, mixAdv: 55 }
    }),
    plausibility: "stretch",
    rationale: "REGAL does not stratify by ELN; it uses poor cytogenetics vs all others. ELN adverse ≠ poor cytogenetics. An adverse-heavy mix usually over-predicts the observed 60/72/78/80 pace. Treat this as a stress case, not a likely enrolled population.",
    vsBag: "BAG mix is 23 / 52 / 25% favorable / intermediate / adverse.",
    citeIds: Object.freeze(["eln-2022", "regal-design", "no-regal-source"])
  }),
  Object.freeze({
    id: "coin-flip",
    name: "Coin-flip near the boundary",
    letter: "h",
    mechanism: "A proportional-hazards shift sized so the expected unweighted exact-80 Z sits just below the O'Brien–Fleming boundary (Z = 2.012). Ordinary sampling variation, not a dramatic biological miss, decides significance.",
    knobs: Object.freeze(["PH family", "efficacy HR 0.59", "no delay / no waning", "expected Z ≈ 1.99"]),
    apply: (base) => ({
      ...base,
      fh: false,
      efficacyFamily: "ph",
      efficacyHr: 0.59
    }),
    plausibility: "likely",
    rationale: "Eighty deaths is a small information set. Under this ELN baseline, a PH hazard ratio near 0.59 produces expected exact-80 Z ≈ 1.99 (just shy of 2.012), so coin-flip noise decides the call. The equal-weight PH family center (HR 0.76) is weaker (Z ≈ 1.03) and is not itself a boundary case — do not confuse the family prior center with this near-boundary stress.",
    vsBag: "BAG durable-family exact-80 point is HR ~0.75 / Z ~1.31 — stronger than a null, but still below the boundary and below this coin-flip stress. The central deliverable remains the five-family average, not either point.",
    citeIds: Object.freeze(["lan-demets", "schoenfeld", "regal-design", "no-regal-source"])
  })
]);

export const FAILURE_STATUS_VOCAB = Object.freeze({
  biologicallyAlive: "Latent survival-curve expectation: still alive in the data-generating process, whether or not OS follow-up was retained.",
  withoutObservedDeath: "Enrolled minus model-observed deaths. Includes administrative censors still being followed and independent LTFU censors.",
  administrativelyCensored: "Still in follow-up and censored at the analysis / T80 date because they have not died yet. Not lost.",
  independentLtfu: "Independent withdrawal or loss to OS follow-up before a death is observed. These people may be biologically alive or dead; do not add this row to biologically alive."
});
