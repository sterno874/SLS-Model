# SELLAS Life Sciences ($SLS) — Interactive Model

[![License: AGPL v3](https://img.shields.io/badge/License-AGPL_v3-blue.svg)](LICENSE)
&nbsp;**Live:** https://sls-model.vercel.app

A primary-sourced, open-source interactive model of SELLAS's pipeline and valuation — split into HTML, CSS, and ES-module JavaScript for maintainability. Everything is transparent and hackable: **every adjustable input is an undisclosed assumption**, every verified number is locked with its source, and the exact math behind each tab is one click away.

> ⚠️ **Educational / analytical only — not investment, medical, legal, or financial advice.** The Nov 17, 2026 topline locked the primary hazard ratio at 0.59 (two-sided p=0.035; median OS 24.0 vs 14.7 months). The 95% CI and Kaplan–Meier curves were not released. Sliders on the REGAL tab are the pre-readout sensitivity model.

## Tabs

1. **REGAL / GPS (Phase 3)** — pre-readout survival explorer. The primary result is locked on the KM tab: HR 0.59, two-sided p=0.035, median OS 24.0 vs 14.7 months (Nov 17, 2026).
2. **SLS-009 (Phase 2)** — single-arm-vs-historical model for the CDK9 inhibitor (r/r + frontline AML), with a Monte-Carlo of the r/r effect and a hypothetical frontline Phase-3 power calc.
3. **Valuation & WT1 platform** — a transparent peak-sales × multiple model with a **survival-driven prevalence pool** (longer survival ⇒ more years on therapy ⇒ bigger pool), risk-adjusted by probability of approval, plus a Monte-Carlo over the enterprise value.
4. **Explain (ELI5 → PhD)** — the same three models explained at six depths, sources named/linked.
5. **Statistics** — visual explanations of the survival, event, likelihood, log-rank, and valuation equations.
6. **Biology** — sourced GPS/WT1 and SLS-009/CDK9 mechanism explainers with evidence-strength labels.
7. **Understanding the failure case** — historical pre-readout walkthrough of worlds that would have kept the unweighted exact-80 Z below 2.012.
8. **KM & 95% CI** — curve families that can pass through the published medians, the reconstructed same-test 95% interval, the 2022 blinded SAP change (final deaths 105→80; not an early efficacy stop), and the line between the CR2 primary result and unpublished curve, CR1, and other WT1 uses.

## Methodology

Click the **📐 Methodology** button on each tab. The statistical toolkit (all standard, primary-sourced in-app):
- Unstratified marginal-arm log-rank/Pike approximation in the app (Mantel 1966; Peto & Peto 1972); REGAL's actual primary method is a Cox model stratified by CR1 duration, poor-vs-other cytogenetics, CR2/CRp2 and MRD (Cox 1972)
- Schoenfeld events-for-power (1981/83) — contextualizes the 0.636 proportional-hazards design reference
- Lan-DeMets O'Brien-Fleming α-spending (1979/1983); group-sequential conditional power with √(t₁/t₂) correlation (Jennison & Turnbull 2000; Proschan & Hunsberger 1995)
- RMST (Uno 2014); Fleming-Harrington weighted log-rank (1991) for late-effect penalty
- Mixture-cure models (Boag 1949); left-truncation / immortal-time bias (Suissa 2008)
- Finite-population multinomial pseudo-likelihood weighting for pooled event timing

The timing engine treats 126 randomized participants as one finite survival process and propagates enrollment, independent OS WCLFU, and timing-shape uncertainty. Efficacy is independently averaged across null/shared-tail, proportional-hazards, delayed/waning, durable/cure, and leaky/responder families. Final aggregate-data scoring is normalized to confirmed event indices and always contains exactly 80 deaths. This is an approximation because patient-level event order and risk sets are unavailable.

HCT rates by arm, HCT timing, post-HCT outcomes, WCLFU, enrollment, actual randomization split, SAP strata, and efficacy-family probabilities are not identifiable from public REGAL data. Their ranges are source-aware assumptions. Biological survival, being without an observed death, administrative censoring, and independent LTFU remain separate quantities.

## Research memo

Tagged due-diligence notes (verified / partial / community / rejected) live in **[RESEARCH.md](RESEARCH.md)** — Q2 cash/shares, REGAL anchors, the Van der Maas private-email sensitivity, SLS-009 registry/site changes, Fatima 2026 and other new studies, Reddit review, and external-model audits.

## Key sources

Clinical: REGAL design paper (Jamy & Cicic, *Future Oncol* 2025, PMC11760237); ClinicalTrials.gov NCT04229979; SELLAS PRs (60/72/78-event updates, Nov-2022 "~2× pooled mOS"); QUAZAR AML-001; Kurosawa *Haematologica* 2010; VIALE-A (DiNardo *NEJM* 2020); AVALON (Todisco *Cancer* 2023); Brayer 2015; Maslak 2018; Forman & Rowe *Blood* 2013. Market: SEER/ACS AML incidence; Venclexta sales; Cheever 2009 (WT1 = NCI #1 antigen). Full clickable lists live in each tab's **References**.

Community due-diligence framing (the lead-time/IRM argument, fitted-scenario tables, binding-vs-weighted-test discussion) is attributed to **"Confident Web" (u/Confident-Web-7118)** and incorporated as *adjustable scenarios, not established fact*.

### Event anchoring policy (REGAL)

Confirmed PR milestones are **locked** where forward projection applies:

| Events | Month | Source |
|--------|-------|--------|
| 60 | ~46 | Jan 2025 interim PR |
| 72 | ~58 | Dec 2025 PR |
| 78 | ~63 (11 May 2026) | Q1 2026 PR |
| Historical <80 wording | ~66 (11 Aug 2026) | Default-off superseded sensitivity; Q2 phrase only, no numeric count/cutoff |
| **80** | **~68 (28 Oct 2026)** | **80th-event trigger. Topline Nov 17, 2026: HR 0.59, p=0.035, mOS 24.0 vs 14.7. CI and KM unpublished.** |

- **Forward timing:** T80 is pinned to the Oct 28 announcement (trial month 68). The August “approaching” phrase is a historical sensitivity toggle (default off).
- **Timing pseudo-likelihood:** one multinomial over deaths by the 60/72/78/80 intervals and survival without observed death, respecting the fixed 126-person population and monotone cumulative deaths. The optional August term is a superseded binomial sensitivity.
- **Efficacy:** pooled anchors do not update family weights or arm-effect priors. Every path is scored at the exact 80-event information set. That explorer is pre-readout. The reported primary HR is locked at 0.59 on the KM tab; the CI and Kaplan–Meier curve are still unpublished.

Regression checks for anchoring live in `tests/math.test.js` (`T80`, `t80Analysis`, `Tfor`, `eventsAtAnchored`).

### Community DD validation (REGAL tab)

A **Community perspectives (validated)** panel (lazy-loaded on expand) synthesizes high-signal posts from **u/Thetamancer**, **u/uhguy85**, **u/Remarkable-Big-9849**, **u/neo2551**, and cross-checks **u/uhdisj41** against primary sources (ClinicalTrials.gov, SELLAS IR/GlobeNewswire, SEC, Jamy/Cicic design paper, Kurosawa 2010, Nalin et al. 2026 control-arm meta-analysis). Each claim is tagged ✅ verified / ⚠️ partial / ❌ not as fact / 🔬 model output. Reddit URLs are linked; model-only numbers (e.g. 99.99% MC success, Bayes 62× strawman, unverified BAT HSCT fractions) are excluded from factual display or explicitly caveated.

## Run locally
Serve the repo root as static files (ES modules require HTTP — `file://` will not load `js/main.js`):

```bash
python3 -m http.server 8080
# open http://localhost:8080/
```

Or open via any static host. No build step, no npm dependencies, no server-side storage. Vercel Web Analytics loads only on `*.vercel.app` deployments (not local file open).

Math regression: `npm test` (or `node verify_math.js`) — loads `js/math/survival.js` via the test suite in `tests/`. Also runs in GitHub Actions on push/PR to `main` (see `.github/workflows/verify-math.yml`).

## File structure

```
SLS-Model/
├── index.html          # HTML shell, meta/OG tags, analytics snippet, AGPL footer
├── RESEARCH.md         # Tagged DD memo (verified / partial / community / rejected)
├── css/
│   └── main.css        # All styles (~100 compact lines)
├── js/
│   ├── main.js         # App init, tabs, REGAL/SLS-009/valuation/explain UI, MC, share URL
│   ├── ui/state.js     # Share encoding, valuation metrics, header-strip helpers
│   ├── ui/market-quote.js  # Live quote fetch/format (client)
│   └── math/
│       └── survival.js # Pure survival/HR/event math (CI-tested via verify_math.js)
├── api/quote.js        # Vercel serverless proxy (Yahoo Finance)
├── tests/              # Node test runner (math, presets, share URL, valuation)
├── verify_math.js      # Back-compat alias → npm test
├── package.json        # `"type": "module"`; npm test only (no build)
├── vercel.json         # Static deploy config
└── tools/
    └── finalize_split.cjs  # Re-split from monolithic index.html (maintenance)
```

## Shareable scenario links
Every slider, tab, preset, and mode can be encoded in the URL hash — **fully client-side, zero server storage**:

```
https://sls-model.vercel.app/#s=eyJ2IjoxLCJ0YWIiOiJncHMiLCJyZWdhbE1vZGUiOiJmb3J3YXJkIi...
```

Click **Copy share link** in the header to copy the current scenario. On load, if `#s=...` is present, the app decodes base64url JSON and restores state before the first render. No backend, database, or localStorage required.

## Embed mode
Strip chrome for iframe embeds — active tab content, sliders, charts, and core functionality only:

```
https://sls-model.vercel.app/?embed=1#s=eyJ2IjoxLCJ0YWIiOiJncHMi...
```

Hides header branding excess, footer, bottom nav, share/print toolbar, methodology/how-it-works panels, and readout tracker. White background, minimal padding. Mobile bottom nav is also hidden in embed mode.

## Deploy (Vercel)
This is a zero-config static site with one optional serverless function for live quotes. Import the GitHub repo at [vercel.com/new](https://vercel.com/new); Vercel serves `index.html` automatically and deploys `api/quote.js` as `/api/quote`. Assign the domain `sls-model.vercel.app` in the project's Domains settings. Enable **Web Analytics** in the Vercel project settings → **Analytics** tab (required for visitor counts to flow).

### Delayed stock quote (header strip)

The biology-first header strip shows **approx price** (`~$X.XX`), **approx market cap** (`~$XM` / `~$XB`), and **model vs mkt** upside. Quotes load asynchronously (does not block page render) and refresh every 5 minutes.

| Source | When used | Price | Market cap |
|--------|-----------|-------|------------|
| **Yahoo quoteSummary** | Primary (server-side) | ✅ | ✅ |
| **Yahoo v8 chart** | Fallback if quoteSummary fails | ✅ | Implied only (`price × model FD shares`) |

No API keys required. Yahoo endpoints are unofficial and delayed — the header is labeled **Approx · delayed**. Market cap is labeled **implied cap** when computed from model share count.

**CORS:** Browser calls only `/api/quote` on the same origin. Direct client calls to Yahoo are blocked by CORS — do not remove the proxy for production.

**ToS note:** Yahoo endpoints are unofficial and not licensed for redistribution; use for ballpark context only.

## Contributing
PRs welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). The whole point is to **poke holes**: challenge an assumption, tighten a prior, fix a method, add a source. Please cite primary sources for any factual change.

## License
**GNU AGPL-3.0-or-later** — free for everyone to use, run, study, share, and improve. If you modify it and run it on a server, you must offer users your modified source too (the AGPL network clause). This keeps it open and free for all; it cannot be taken private. See [LICENSE](LICENSE).

Copyright © 2026 sterno874 and contributors.
