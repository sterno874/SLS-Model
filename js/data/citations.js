/** Primary-source citation catalog for UI footnotes and assumption labels.
 *  Community posts are pointers only — never sole support for a numeric claim. */

export const CITE = Object.freeze({
  regalDesign: Object.freeze({
    id: "regal-design",
    label: "Jamy & Cicic, Future Oncol 2025",
    kind: "primary",
    supports: "REGAL design: N≈126/127, 1:1, event-driven ITT OS, final at 80 deaths, one-sided α=0.025, PH design HR 0.636, Lan–DeMets OBF interim, stratified Cox (CR1 duration, poor-vs-other cytogenetics, CR2/CRp2, MRD)",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/",
    doi: "10.1080/14796694.2024.2447808"
  }),
  nctRegal: Object.freeze({
    id: "nct-regal",
    label: "ClinicalTrials.gov NCT04229979",
    kind: "primary",
    supports: "Registry: ACTIVE_NOT_RECRUITING, 127 enrolled / 126 randomized, stratification factors, dosing schedule, long-term OS follow-up after treatment",
    url: "https://clinicaltrials.gov/study/NCT04229979"
  }),
  event60: Object.freeze({
    id: "event-60",
    label: "SELLAS interim PR (23 Jan 2025)",
    kind: "primary",
    supports: "60 deaths; IDMC recommended continuation",
    url: "https://www.globenewswire.com/news-release/2025/01/23/3014244/0/en/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia.html"
  }),
  event72: Object.freeze({
    id: "event-72",
    label: "SELLAS REGAL update (29 Dec 2025)",
    kind: "primary",
    supports: "72 pooled deaths",
    url: "https://www.globenewswire.com/news-release/2025/12/29/3210926/0/en/SELLAS-Life-Sciences-Provides-Update-on-Pivotal-Phase-3-REGAL-Trial-of-Galinpepimut-S-GPS-in-Acute-Myeloid-Leukemia-AML.html"
  }),
  event78: Object.freeze({
    id: "event-78",
    label: "SELLAS Q1 2026 PR (11–12 May 2026)",
    kind: "primary",
    supports: "78 pooled deaths",
    url: "https://www.globenewswire.com/news-release/2026/05/12/3293399/0/en/sellas-life-sciences-reports-first-quarter-2026-financial-results-and-provides-corporate-update.html"
  }),
  event80: Object.freeze({
    id: "event-80",
    label: "SELLAS 80th-event PR (28 Oct 2026)",
    kind: "primary",
    supports: "80th death announced; database lock / unblinding / SAP analysis; topline guided this quarter; no arm-level HR/Z",
    url: "https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Reaches-80th-Event-in-Phase-3-REGAL-Trial-of-Galinpepimut-S-GPS-in-Acute-Myeloid-Leukemia/default.aspx"
  }),
  topline: Object.freeze({
    id: "regal-topline",
    label: "SELLAS REGAL topline (17 Nov 2026)",
    kind: "primary",
    supports: "Primary endpoint met: HR 0.59, two-sided p=0.035, median OS 24.0 vs 14.7 months, 80 deaths, 126 randomized. 95% CI and KM curves not in the release.",
    url: "https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Announces-Positive-Pivotal-Phase-3-REGAL-Trial-Data-Showing-Immunotherapeutic-Cancer-Vaccine-Galinpepimut-S-GPS-Demonstrated-a-Statistically-Significant-and-Clinically-Meaningful-Improvement-in-Overall-Survival-in-Patients-with-A/default.aspx"
  }),
  sap2022: Object.freeze({
    id: "regal-sap-2022",
    label: "SELLAS REGAL SAP update (14 Nov 2022)",
    kind: "primary",
    supports: "Blinded pooled review: enrollment 116 → 125–140, interim 80 → 60 deaths, final 105 → 80 deaths, design HR 0.636 (12.6 vs 8.0 months), conservative O'Brien-Fleming, FDA notified via IND",
    url: "https://www.globenewswire.com/news-release/2022/11/14/2554907/0/en/sellas-life-sciences-announces-update-on-phase-3-regal-clinical-trial-evaluating-lead-asset-galinpepimut-s-in-acute-myeloid-leukemia.html"
  }),
  event80Gn: Object.freeze({
    id: "event-80-gn",
    label: "GlobeNewswire 80th-event wire (28 Oct 2026)",
    kind: "primary",
    supports: "Same 80th-event announcement (wire copy)",
    url: "https://www.globenewswire.com/news-release/2026/10/28/3390187/0/en/sellas-life-sciences-reaches-80th-event-in-phase-3-regal-trial-of-galinpepimut-s-gps-in-acute-myeloid-leukemia.html"
  }),
  augustApproaching: Object.freeze({
    id: "aug-approaching",
    label: "SELLAS Q2 2026 update (11 Aug 2026)",
    kind: "primary",
    supports: "Historical wording “approaching” the 80th event — no numeric count or cutoff; superseded by Oct 28 announcement",
    url: "https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Reports-Second-Quarter-2026-Financial-Results-and-Provides-Corporate-Update/default.aspx"
  }),
  q2_10q: Object.freeze({
    id: "q2-10q",
    label: "SELLAS Q2 2026 10-Q",
    kind: "primary",
    supports: "Cash $138.3M (Jun 30 2026); basic shares ~201.9M (Aug 10 2026); ATM up to $150M unused",
    url: "https://www.sec.gov/Archives/edgar/data/1390478/000139047826000012/sls-20260630.htm"
  }),
  enrollmentPr: Object.freeze({
    id: "enrollment-pr",
    label: "SELLAS enrollment / IDMC PR (29 Apr 2024)",
    kind: "primary",
    supports: "Enrollment complete; long-term OS follow-up after treatment; 66 discontinuations are treatment stops, not OS WCLFU",
    url: "https://www.globenewswire.com/news-release/2024/04/29/2871141/0/en/SELLAS-Life-Sciences-Announces-Positive-Recommendation-of-Independent-Data-Monitoring-Committee-Following-Completion-of-Enrollment-in-REGAL-Phase-3-Study.html"
  }),
  kurosawa2010: Object.freeze({
    id: "kurosawa-2010",
    label: "Kurosawa et al., Haematologica 2010",
    kind: "primary",
    supports: "Historical relapsed AML no-HCT 3-yr OS ~14% whole-cohort; CR2/no-HCT subgroups higher (e.g. intermediate ~19%) — BAT biology cap prior, not REGAL-observed",
    url: "https://haematologica.org/article/view/5781",
    doi: "10.3324/haematol.2009.020602"
  }),
  maslak2018: Object.freeze({
    id: "maslak-2018",
    label: "Maslak et al., Blood Advances 2018",
    kind: "primary",
    supports: "GPS Phase 2 CR2 median OS 16.3 mo; immune-response rate ~64% (9/14) — selection-biased single-arm, not REGAL",
    url: "https://doi.org/10.1182/bloodadvances.2017014175",
    doi: "10.1182/bloodadvances.2017014175"
  }),
  brayer2015: Object.freeze({
    id: "brayer-2015",
    label: "Brayer et al. / GPS Phase 2 CR1 context",
    kind: "primary",
    supports: "Earlier GPS CR1 signal including durable plateaus in selected patients — not REGAL CR2 population",
    url: "https://pubmed.ncbi.nlm.nih.gov/25964258/"
  }),
  cheever2009: Object.freeze({
    id: "cheever-2009",
    label: "Cheever et al., Clin Cancer Res 2009",
    kind: "primary",
    supports: "WT1 ranked NCI #1 cancer antigen",
    url: "https://pubmed.ncbi.nlm.nih.gov/19723653/",
    doi: "10.1158/1078-0432.CCR-09-0737"
  }),
  parikh2021: Object.freeze({
    id: "parikh-2021",
    label: "Parikh et al., JNCCN 2021",
    kind: "primary",
    supports: "Oncology registration-trial WCLFU means ~5.8% experimental / 8.5% control among reporting trials — justifies 2–15% assumption range; not REGAL-specific",
    url: "https://pubmed.ncbi.nlm.nih.gov/34030125/"
  }),
  fdaOsGuidance: Object.freeze({
    id: "fda-os",
    label: "FDA oncology OS estimand guidance",
    kind: "primary",
    supports: "OS from randomization to death any cause; living patients censored at last known alive; treatment discontinuation ≠ study withdrawal from OS follow-up",
    url: "https://www.fda.gov/regulatory-information/search-fda-guidance-documents/oncology-endpoints-overall-survival"
  }),
  schoenfeld: Object.freeze({
    id: "schoenfeld",
    label: "Schoenfeld 1981/1983",
    kind: "method",
    supports: "Events-for-power formula; contextualizes design HR 0.636 as ~50%-power MDE at 80 events under PH",
    url: "https://pubmed.ncbi.nlm.nih.gov/7194827/"
  }),
  lanDeMets: Object.freeze({
    id: "lan-demets",
    label: "Lan & DeMets 1983 / O'Brien–Fleming 1979",
    kind: "method",
    supports: "α-spending / OBF group-sequential boundaries; app models final Z≈2.012 and interim efficacy ≈2.34",
    url: "https://pubmed.ncbi.nlm.nih.gov/6661857/"
  }),
  cox1972: Object.freeze({
    id: "cox-1972",
    label: "Cox 1972",
    kind: "method",
    supports: "Proportional-hazards / stratified Cox primary analysis class used by REGAL SAP",
    url: "https://rss.onlinelibrary.wiley.com/doi/10.1111/j.2517-6161.1972.tb00899.x"
  }),
  pikeMantel: Object.freeze({
    id: "pike-mantel",
    label: "Mantel 1966; Peto & Peto 1972",
    kind: "method",
    supports: "Unstratified log-rank / Pike O–E approximation used in-app when SAP strata unavailable",
    url: "https://pubmed.ncbi.nlm.nih.gov/4161424/"
  }),
  fh1991: Object.freeze({
    id: "fh-1991",
    label: "Fleming & Harrington 1991",
    kind: "method",
    supports: "FH(0,1) late-weighted log-rank — exploratory sensitivity only in this app",
    url: "https://doi.org/10.1002/9781118150672"
  }),
  jennisonTurnbull: Object.freeze({
    id: "jennison-turnbull",
    label: "Jennison & Turnbull 2000; Proschan & Hunsberger 1995",
    kind: "method",
    supports: "Group-sequential Brownian correlation ρ=√(t1/t2) for conditional power",
    url: "https://pubmed.ncbi.nlm.nih.gov/7661703/"
  }),
  suissa2008: Object.freeze({
    id: "suissa-2008",
    label: "Suissa 2008",
    kind: "method",
    supports: "Immortal-time / left-truncation framing for CR2→randomization lead-time display",
    url: "https://pubmed.ncbi.nlm.nih.gov/18591620/"
  }),
  eln2022: Object.freeze({
    id: "eln-2022",
    label: "ELN 2022 AML risk classification (Döhner et al.)",
    kind: "primary",
    supports: "Favorable / intermediate / adverse prognostic taxonomy used only as a mixture constructor — not a REGAL analysis stratum; poor cytogenetics ≠ ELN adverse",
    url: "https://doi.org/10.1182/blood.2022015850",
    doi: "10.1182/blood.2022015850"
  }),
  formirowe2013: Object.freeze({
    id: "forman-rowe",
    label: "Forman & Rowe, Blood 2013",
    kind: "primary",
    supports: "Post-HCT CR2 survival context for transplant-rescue sensitivity (not REGAL-observed HCT rates)",
    url: "https://pubmed.ncbi.nlm.nih.gov/23670726/"
  }),
  nalin2026: Object.freeze({
    id: "nalin-2026",
    label: "Nalin et al. 2026 control-arm meta-analysis",
    kind: "primary",
    supports: "Control-arm overperformance distributions in oncology — community “90% max” claim rejected as stated",
    url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC12882696/"
  }),
  zainaldin2022: Object.freeze({
    id: "zainaldin-2022",
    label: "Zainaldin et al., Leuk Lymphoma 2022",
    kind: "primary",
    supports: "Post-venetoclax r/r AML historical mOS ~2.4–2.6 mo (company SLS-009 comparator)",
    url: "https://doi.org/10.1080/10428194.2022.2113530",
    doi: "10.1080/10428194.2022.2113530"
  }),
  fatima2026: Object.freeze({
    id: "fatima-2026",
    label: "Fatima et al., Blood Cancer J 2026",
    kind: "primary",
    supports: "n=356 post–Ven-HMA failure: overall mOS 4.0 mo; active Ven-containing salvage 6.0 mo — central SLS-009 external benchmark",
    url: "https://doi.org/10.1038/s41408-026-01612-w",
    doi: "10.1038/s41408-026-01612-w"
  }),
  dinardo2020: Object.freeze({
    id: "dinardo-2020",
    label: "DiNardo et al., NEJM 2020 (VIALE-A)",
    kind: "primary",
    supports: "Frontline Aza/Ven mOS 14.7 mo, HR 0.66 — hypothetical SLS-009 Ph3 anchor",
    url: "https://pubmed.ncbi.nlm.nih.gov/32023337/",
    doi: "10.1056/NEJMoa2012971"
  }),
  nctSls009: Object.freeze({
    id: "nct-sls009",
    label: "ClinicalTrials.gov NCT04588922",
    kind: "primary",
    supports: "SLS-009 Phase 2 registry",
    url: "https://clinicaltrials.gov/study/NCT04588922"
  }),
  noRegalSource: Object.freeze({
    id: "no-regal-source",
    label: "No REGAL-specific public source",
    kind: "assumption",
    supports: "Modeling assumption / prior — arm split, SAP joint strata allocations, arm-specific HCT/WCLFU, efficacy-family probabilities, and arm-level HR/Z are undisclosed",
    url: null
  })
});

/** Map uncertainty / assumption fields → citation ids + assumption label. */
export const ASSUMPTION_CITATIONS = Object.freeze({
  mixFav: Object.freeze({ kind: "assumption", citeIds: ["eln-2022", "no-regal-source"], note: "ELN mix not disclosed for REGAL; taxonomy from ELN 2022." }),
  mixInt: Object.freeze({ kind: "assumption", citeIds: ["eln-2022", "no-regal-source"], note: "ELN mix not disclosed for REGAL." }),
  mixAdv: Object.freeze({ kind: "assumption", citeIds: ["eln-2022", "regal-design", "no-regal-source"], note: "ELN adverse ≠ poor cytogenetics (REGAL stratum)." }),
  batMosFav: Object.freeze({ kind: "assumption", citeIds: ["kurosawa-2010", "no-regal-source"], note: "ELN-explicit BAT medians are priors, not REGAL-observed." }),
  batMosInt: Object.freeze({ kind: "assumption", citeIds: ["kurosawa-2010", "no-regal-source"], note: "Clock (from relapse vs CR2 vs rand) uncertain." }),
  batMosAdv: Object.freeze({ kind: "assumption", citeIds: ["kurosawa-2010", "no-regal-source"], note: "Adverse-risk BAT prior; not REGAL-observed." }),
  bat3Fav: Object.freeze({ kind: "assumption", citeIds: ["kurosawa-2010", "no-regal-source"], note: "3y OS prior by ELN group." }),
  bat3Int: Object.freeze({ kind: "assumption", citeIds: ["kurosawa-2010", "no-regal-source"], note: "CR2/no-HCT intermediate subgroup historically higher than whole-cohort 14%." }),
  bat3Adv: Object.freeze({ kind: "assumption", citeIds: ["kurosawa-2010", "no-regal-source"], note: "Adverse 3y OS prior." }),
  gpsDurFav: Object.freeze({ kind: "assumption", citeIds: ["maslak-2018", "brayer-2015", "no-regal-source"], note: "Independent durable-response sensitivity; not fitted to 60/72/78/80." }),
  gpsDurInt: Object.freeze({ kind: "assumption", citeIds: ["maslak-2018", "no-regal-source"], note: "Independent durable-response sensitivity." }),
  gpsDurAdv: Object.freeze({ kind: "assumption", citeIds: ["no-regal-source"], note: "Conservative adverse durable share — modeling assumption." }),
  gpsNonDurableGain: Object.freeze({ kind: "assumption", citeIds: ["no-regal-source"], note: "Leaky non-durable multiplier — modeling assumption." }),
  batXtx: Object.freeze({ kind: "assumption", citeIds: ["nct-regal", "forman-rowe", "no-regal-source"], note: "Post-rand HCT allowed under ITT; arm rates undisclosed." }),
  gpsXtx: Object.freeze({ kind: "assumption", citeIds: ["nct-regal", "forman-rowe", "no-regal-source"], note: "Post-rand HCT allowed under ITT; arm rates undisclosed." }),
  txMonth: Object.freeze({ kind: "assumption", citeIds: ["no-regal-source"], note: "HCT timing not disclosed." }),
  txMedian: Object.freeze({ kind: "assumption", citeIds: ["forman-rowe", "no-regal-source"], note: "Post-HCT OS sensitivity; not REGAL-observed." }),
  txCure: Object.freeze({ kind: "assumption", citeIds: ["forman-rowe", "no-regal-source"], note: "Post-HCT long-tail sensitivity; not REGAL-observed." }),
  bat: Object.freeze({ kind: "assumption", citeIds: ["kurosawa-2010", "no-regal-source"], note: "Legacy pooled BAT median prior." }),
  batc: Object.freeze({ kind: "assumption", citeIds: ["kurosawa-2010", "no-regal-source"], note: "Legacy BAT plateau; constrained by 3y OS biology cap." }),
  gpsc: Object.freeze({ kind: "assumption", citeIds: ["maslak-2018", "brayer-2015", "no-regal-source"], note: "Legacy GPS durable fraction prior." }),
  gpsu: Object.freeze({ kind: "assumption", citeIds: ["maslak-2018", "no-regal-source"], note: "Legacy GPS residual median prior." }),
  delay: Object.freeze({ kind: "assumption", citeIds: ["nct-regal", "maslak-2018"], note: "Onset ≈ priming schedule (~3 mo); anamnestic recall could be faster." }),
  xtx: Object.freeze({ kind: "assumption", citeIds: ["nct-regal", "forman-rowe", "no-regal-source"], note: "Common-arm HCT sensitivity; arm-specific rates undisclosed." }),
  cens: Object.freeze({ kind: "assumption", citeIds: ["parikh-2021", "fda-os", "enrollment-pr", "nct-regal"], note: "Independent OS WCLFU prior; REGAL rate undisclosed. Not treatment discontinuation." }),
  mid: Object.freeze({ kind: "assumption", citeIds: ["nct-regal", "enrollment-pr", "no-regal-source"], note: "Aggregate enrollment midpoint; patient-level dates unavailable." }),
  k: Object.freeze({ kind: "assumption", citeIds: ["nct-regal", "no-regal-source"], note: "Enrollment-shape sensitivity." }),
  timingMedian: Object.freeze({ kind: "timing_nuisance", citeIds: ["event-60", "event-72", "event-78", "event-80"], note: "Pooled timing nuisance informed by confirmed anchors only." }),
  timingShape: Object.freeze({ kind: "timing_nuisance", citeIds: ["event-60", "event-72", "event-78", "event-80"], note: "Pooled timing shape nuisance." }),
  timingTail: Object.freeze({ kind: "timing_nuisance", citeIds: ["event-60", "event-72", "event-78", "event-80"], note: "Pooled timing tail nuisance." }),
  timingCens: Object.freeze({ kind: "assumption", citeIds: ["parikh-2021", "no-regal-source"], note: "WCLFU in timing model; REGAL-specific rate undisclosed." }),
  timingMid: Object.freeze({ kind: "assumption", citeIds: ["nct-regal", "no-regal-source"], note: "Enrollment midpoint in timing model." }),
  timingK: Object.freeze({ kind: "assumption", citeIds: ["nct-regal", "no-regal-source"], note: "Enrollment shape in timing model." }),
  familyWeights: Object.freeze({ kind: "assumption", citeIds: ["no-regal-source"], note: "Equal 20% family weights are configured priors — not inferred from pooled counts." }),
  zBoundary: Object.freeze({ kind: "method", citeIds: ["regal-design", "lan-demets"], note: "Modeled OBF final Z≈2.012 at 80 events; exact SAP boundary implementation not fully public." }),
  designHr: Object.freeze({ kind: "primary", citeIds: ["regal-design", "schoenfeld"], note: "PH design alternative HR 0.636 — detection threshold context, not expected effect." }),
  cashShares: Object.freeze({ kind: "primary", citeIds: ["q2-10q"], note: "Cash / basic shares from Q2 2026 10-Q; FD share count is modeled." }),
  sapStrata: Object.freeze({ kind: "primary", citeIds: ["regal-design", "nct-regal"], note: "Published strata listed; joint allocations and arm effects unavailable → app uses unstratified marginal score." })
});

export function citeById(id) {
  return Object.values(CITE).find((c) => c.id === id) || null;
}

export function citesForField(field) {
  const row = ASSUMPTION_CITATIONS[field];
  if (!row) return [];
  return row.citeIds.map(citeById).filter(Boolean);
}

export function formatCiteLink(c) {
  if (!c) return "";
  if (!c.url) return `<span class="cite-assump" title="${c.supports}">${c.label}</span>`;
  return `<a href="${c.url}" target="_blank" rel="noopener" title="${c.supports}">${c.label}</a>`;
}

/** Compact HTML for a field's assumption + sources (for details/tooltips). */
export function assumptionCiteHtml(field) {
  const meta = ASSUMPTION_CITATIONS[field];
  if (!meta) return "";
  const links = citesForField(field).map(formatCiteLink).join(" · ");
  const kind = meta.kind === "primary" ? "fact" : meta.kind === "method" ? "method" : "assumption";
  return `<span class="tag ${kind === "fact" ? "f" : kind === "method" ? "m" : "a"}">${kind}</span> ${meta.note}${links ? ` <span class="cite">${links}</span>` : ""}`;
}

/** Hub panel: grouped primary facts vs assumptions. */
export function citationHubHtml() {
  const trial = [CITE.regalDesign, CITE.nctRegal, CITE.event60, CITE.event72, CITE.event78, CITE.event80, CITE.augustApproaching, CITE.q2_10q, CITE.enrollmentPr];
  const biology = [CITE.kurosawa2010, CITE.maslak2018, CITE.eln2022, CITE.parikh2021, CITE.cheever2009, CITE.zainaldin2022, CITE.fatima2026, CITE.dinardo2020, CITE.formirowe2013];
  const methods = [CITE.cox1972, CITE.pikeMantel, CITE.lanDeMets, CITE.schoenfeld, CITE.fh1991, CITE.jennisonTurnbull, CITE.suissa2008, CITE.fdaOsGuidance];
  const li = (c) => c.url
    ? `<li><a href="${c.url}" target="_blank" rel="noopener"><b>${c.label}</b></a> — ${c.supports}</li>`
    : `<li><b>${c.label}</b> — ${c.supports}</li>`;
  return `<div class="cite-hub">
    <p><span class="tag f">fact</span> Primary sources readers can open. <span class="tag a">assumption</span> items still cite the nearest literature or state that no REGAL-specific public source exists.</p>
    <details open><summary>Trial anchors &amp; design</summary><ul>${trial.map(li).join("")}</ul></details>
    <details><summary>Biology / external benchmarks</summary><ul>${biology.map(li).join("")}</ul></details>
    <details><summary>Statistical methods</summary><ul>${methods.map(li).join("")}</ul></details>
    <details><summary>Undisclosed REGAL inputs (assumptions)</summary>
      <ul>
        <li>${assumptionCiteHtml("familyWeights")}</li>
        <li>${assumptionCiteHtml("cens")}</li>
        <li>${assumptionCiteHtml("batXtx")}</li>
        <li>${assumptionCiteHtml("mixAdv")}</li>
        <li>${assumptionCiteHtml("gpsDurFav")}</li>
        <li>${assumptionCiteHtml("sapStrata")}</li>
        <li>${assumptionCiteHtml("zBoundary")}</li>
        <li><span class="tag a">assumption</span> ${CITE.noRegalSource.supports}</li>
      </ul>
    </details>
    <p class="field-note">Full tagged memo: <a href="RESEARCH.md" target="_blank" rel="noopener">RESEARCH.md</a>.</p>
  </div>`;
}

/** Coverage rows for verification / tests. */
export function citationCoverageRows() {
  return Object.entries(ASSUMPTION_CITATIONS).map(([field, meta]) => {
    const cites = citesForField(field);
    const hasPrimaryUrl = cites.some((c) => c.url && c.kind !== "assumption");
    const onlyAssumption = cites.every((c) => c.kind === "assumption" || !c.url);
    return {
      field,
      kind: meta.kind,
      note: meta.note,
      status: hasPrimaryUrl ? "cited" : onlyAssumption ? "assumption-labeled" : "missing",
      labels: cites.map((c) => c.label)
    };
  });
}
