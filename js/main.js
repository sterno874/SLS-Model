"use strict";

import {
  LN2,
  N_ARM,
  LMAX,
  T1,
  T2,
  T3,
  T4,
  T5,
  E1,
  E2,
  E3,
  E4,
  EVENT80_CONFIRMED,
  THRESH,
  IFLOOR,
  CURRENT_EVENT_ANCHOR,
  CURRENT_EVENT_STATUS,
  CURRENT_PUBLIC_SEARCH,
  PR_SOURCES,
  HRMAX,
  ZFINAL,
  rmst,
  ZEFF,
  ZFUT,
  Phi,
  phi,
  monthLabel,
  monthToDate,
  fmtCalMonth,
  fmtCalRange,
  lpois,
  poisLE,
  enrollCDF,
  sBATbase,
  sGPSbase,
  sBAT,
  sGPS,
  poolS,
  armDeaths,
  armStatus,
  eventsAt,
  timingEventsAt,
  eventsAtAnchored,
  eventsAtStatusConditioned,
  t80ConditionalCdf,
  statusLogLikelihood,
  T80PrPace,
  T80,
  t80Quantile,
  t80Analysis,
  mcPathToT80,
  hazardRatio,
  analyzeLR,
  analyzeAtEventIndex,
  hrGaugeState,
  condPow,
  interimContribution,
  medianOf,
  consistent,
  passesVerdict,
  isBiologicallyPlausible,
  BAT_MED_CAP,
  autofitCure,
  batcFor3yrCap,
  DEFAULT_IRM_LEAD,
  cr2OnsetFromIrm
} from './math/survival.js';
import { truncatedNormal, weightedQuantile } from './math/stats.js';
import {
  parseEmbedMode,
  buildShareHash,
  decodeShareHash,
  paramsFromPreset as paramsFromPresetPure,
  paramsFromPresetQ,
  isPlausible,
  MASTER_SWEEP_STOPS,
  masterSweepFromBaseline,
  computeValuationMetrics as computeValuationMetricsPure,
  computeFrozenBestEst,
  DEFAULT_CASH_M,
  FD_SHARES_M,
  formatShareDilutionSubtitle,
  withElnRuntime,
  normalizeElnMix,
  sliderLockReason,
  ELN_UNUSED_SLIDER_IDS
} from './ui/state.js';
import {
  ASSET_VERSION,
  REGAL_PRESETS,
  INVERSE_PRESETS,
  SLS_PRESETS,
  VALUATION_PRESETS,
  ELN_PRESETS,
  DEFAULT_ELN,
  EFFICACY_FAMILIES,
  ELN_UNCERTAINTY,
  REGAL_UNCERTAINTY,
  TOPLINE
} from './data/model-config.js';
import { renderToplinePanel } from './ui/topline-panel.js';
import {
  DEFAULT_TICKER,
  formatApproxPrice,
  buildQuoteMeta,
  computeVsMarketUpside,
  startLiveQuotePoll
} from './ui/market-quote.js';
import { initBioDiagrams } from './ui/bio-diagrams.js';
import { initTutorial } from './ui/tutorial.js';
import { initFailureCase } from './ui/failure-case.js';
import { citationHubHtml, assumptionCiteHtml } from './data/citations.js';

const $ = id => document.getElementById(id);
function onClick(id, fn){const el=$(id);if(el)el.onclick=fn;}
function on(id, ev, fn){const el=$(id);if(el)el.addEventListener(ev,fn);}
function onChange(id, fn){const el=$(id);if(el)el.onchange=fn;}
function createCalculationWorker(){return new Worker(new URL("./workers/regal-mc-worker.js?v="+ASSET_VERSION,import.meta.url),{type:"module"});}

let liveQuote = null;
let stopQuotePoll = null;

// ---------- plausibility gating (UI) ----------
let lastConsistentP=null;
function updatePlausibilityUI(p,plausible,approxFit,bioReject){
  const w=$("plausibilityWarn");
  if(w){
    if(plausible)w.hidden=true;
    else if(bioReject){
      w.hidden=false;
      const bm=medianOf(sBAT,p);
      w.innerHTML="<b>Strict event-fit diagnostic passes (60/72/78)</b>, but BAT mOS "+(bm===null?">240":bm.toFixed(1))+" m exceeds biological priors (&gt;"+BAT_MED_CAP+" m; above QUAZAR CR1 placebo). HR≈1 null-effect worlds are <b>structurally possible on pooled counts, biologically rejected</b> — not a live clinical scenario.";
    }else if(approxFit){
      w.hidden=false;
      w.textContent="Fits the separate timing anchors but fails a biological sensitivity screen. No pooled-mOS hard floor is applied.";
    }else{
      w.hidden=false;
      w.textContent="Current timing parameters miss the strict blinded-event diagnostic (e46/e58/e63). Monte Carlo uses continuous finite-population pseudo-likelihood weights.";
    }
  }
  const wrap=$("chartWrap"),msg=$("chartStaleMsg"),out=$("outputCard");
  const showStale=!plausible&&!bioReject;
  if(wrap)wrap.classList.toggle("chart-stale",showStale);
  if(msg)msg.hidden=!!plausible||!!bioReject||!lastConsistentP;
  if(out)out.classList.toggle("output-stale",showStale);
}

// ---------- loading overlay ----------
let loadCount = 0;
function showLoading(msg){
  loadCount++;
  const ov=$("loadOverlay"),msgEl=$("loadMsg");
  if(msgEl&&msg)msgEl.textContent=msg;
  if(ov){ov.classList.add("visible");ov.setAttribute("aria-busy","true");}
}
function hideLoading(){
  loadCount=Math.max(0,loadCount-1);
  if(loadCount===0){
    const ov=$("loadOverlay");
    if(ov){ov.classList.remove("visible");ov.setAttribute("aria-busy","false");}
  }
}
function forceHideLoading(){
  loadCount=0;
  clearTimeout(updateSpinnerTimer);updateSpinnerTimer=null;
  const ov=$("loadOverlay");
  if(ov){ov.classList.remove("visible");ov.setAttribute("aria-busy","false");}
}
function deferWithLoading(fn,msg){
  showLoading(msg||"Computing…");
  requestAnimationFrame(()=>{
    setTimeout(()=>{
      try{fn();}finally{hideLoading();}
    },0);
  });
}
// ---------- perf: debounce, lazy tabs, deferred panels ----------
function debounce(fn,ms){
  let t;return function(){clearTimeout(t);const a=arguments,s=this;t=setTimeout(()=>fn.apply(s,a),ms);};
}
let updateTimer=null,updateSpinnerTimer=null,pendingDrawRaf=null,pendingDrawP=null,pendingDrawLight=false,lastBandsKey="";
let sliderDragging=false;
const tabsRendered={gps:false,sls009:false,value:false,explain:false,statistics:false,biology:false,failure:false,km:false};
const tabsDirty={sls009:true,value:true,explain:true};
function panelOpen(id){const el=$(id);return!!(el&&el.open);}
function scheduleDraw(p,light){
  const plausible=isPlausible(p);
  const eventFit=passesVerdict(p);
  const bioReject=eventFit&&!plausible;
  const approxFit=!plausible&&!bioReject&&consistent(p);
  if(plausible||approxFit||bioReject)lastConsistentP=Object.assign({},p);
  // Freeze chart on last fitting scenario when current params miss anchors (matches chartStaleMsg).
  const drawP=plausible||bioReject?p:(lastConsistentP||null);
  pendingDrawP=drawP;
  updatePlausibilityUI(p,plausible,approxFit,bioReject);
  if(pendingDrawRaf){pendingDrawLight=pendingDrawLight&&!!light;return;}
  pendingDrawLight=!!light;
  pendingDrawRaf=requestAnimationFrame(()=>{const lp=pendingDrawLight;pendingDrawRaf=null;pendingDrawLight=false;if(pendingDrawP)draw(pendingDrawP,lp);else drawEmptyChart();});
}
function initSliderDrag(){
  document.addEventListener("pointerdown",e=>{
    if(e.target&&e.target.type==="range")sliderDragging=true;
  },true);
  function endDrag(event){
    if(!sliderDragging)return;
    sliderDragging=false;
    if(event&&event.target&&event.target.id==="masterSweep")return;
    scheduleBandSegments(readParams(),true);
    updateNow(true);
  }
  document.addEventListener("pointerup",endDrag);
  document.addEventListener("pointercancel",endDrag);
}
function drawEmptyChart(){
  const cv=$("chart");if(!cv)return;
  const dpr=window.devicePixelRatio||1,W=920,H=430;
  cv.width=W*dpr;cv.height=H*dpr;cv.style.height=H+"px";
  const ctx=cv.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  ctx.fillStyle="#9aa1ac";ctx.font="13px sans-serif";ctx.textAlign="center";
  ctx.fillText("No consistent scenario yet — apply Best Available Guess or enable auto-fit",W/2,H/2);
  chartParams=null;
}
let updateRaf=null;
function clearRegalMCOutput(msg){
  cancelRegalMC();
  const status=$("mcStatus"),stats=$("mcStats"),hist=$("mcHist");
  if(status)status.textContent=msg||"inputs changed — click Run";
  if(stats)stats.textContent="";
  if(hist)hist.innerHTML="";
}
function scheduleUpdate(){
  lastMcPwin=null; // params changed → any prior MC P(win) is stale until MC is re-run
  clearRegalMCOutput();
  cancelTornado("inputs changed — recompute");
  cancelReadoutWorker();
  cancelAnalysisWorkers();
  cancelInverseSolve();
  cancelBandSegmentsWorker();
  if(restoringState){updateNow();return;}
  // Throttle the light gauge/event/verdict update to one run per animation frame so the
  // readouts track the slider live; heavy work (band windows, readout MC, open panels)
  // is deferred internally to drag-end.
  if(updateRaf)return;
  updateRaf=requestAnimationFrame(()=>{
    updateRaf=null;clearTimeout(updateSpinnerTimer);updateSpinnerTimer=null;hideLoading();updateNow();
  });
}
function refreshOpenPanels(){
  if(panelOpen("panelModelTables"))renderModelTables();
  if(panelOpen("panelIRM"))renderIRM();
  if(panelOpen("panelBayes"))updateBayes();
  if(panelOpen("panelBacktest"))renderBacktest();
}

// ---------- anchor-constrained inversion (mixture-cure inverse fit to event anchors) ----------
// Community DD by u/Confident-Web-7118 popularized this framing — see References [14]
let regalMode="forward";
let activeRegalPreset="best",activeInvPreset="cw42",activeSlsPreset="best",activeValPreset="best";
let activeTab="gps",restoringState=false;
let readoutTimer=null;
function highlightPresets(sel,attr,id){document.querySelectorAll(sel).forEach(b=>b.classList.toggle("p-def",b.dataset[attr]===id));}
function refreshRegalPresetHighlight(){
  if(regalMode==="inverse"){highlightPresets("button[data-inv]","inv",activeInvPreset);document.querySelectorAll("button[data-preset]").forEach(b=>b.classList.remove("p-def"));}
  else{highlightPresets("button[data-preset]","preset",activeRegalPreset);document.querySelectorAll("button[data-inv]").forEach(b=>b.classList.remove("p-def"));}
}
let inverseSolveWorker=null,inverseSolveApplying=false;
function cancelInverseSolve(){
  if(inverseSolveWorker){inverseSolveWorker.terminate();inverseSolveWorker=null;}
}
function requestInverseSolve(base){
  cancelInverseSolve();
  const worker=createCalculationWorker();
  inverseSolveWorker=worker;
  if($("invStatus"))$("invStatus").textContent="Solving anchors in background…";
  worker.onmessage=event=>{
    if(inverseSolveWorker!==worker)return;
    if(event.data?.type==="error"){inverseSolveWorker=null;worker.terminate();$("invStatus").textContent="Inverse solve failed: "+event.data.message;return;}
    if(event.data?.type!=="done")return;
    inverseSolveWorker=null;worker.terminate();
    if(!event.data.sol){$("invStatus").textContent=event.data.reason||"inverse solve failed";return;}
    applyInverseResult(event.data);
    inverseSolveApplying=true;
    try{updateNow(true);}finally{inverseSolveApplying=false;}
  };
  worker.onerror=event=>{if(inverseSolveWorker!==worker)return;inverseSolveWorker=null;worker.terminate();if($("invStatus"))$("invStatus").textContent="Inverse solve failed: "+(event.message||"worker error");};
  worker.postMessage({mode:"inverseSolve",base,cap:+$("batcap").value});
}
function applyInverseResult(r){
  if(!r||!r.sol){$("invStatus").textContent=r&&r.reason?r.reason:"";return false;}
  const s=r.sol;
  $("bat").value=(Math.round(s.bat*2)/2);$("batc").value=Math.round(s.batc*100);$("gpsu").value=(Math.round(s.gpsu*2)/2).toFixed(1);
  $("invBat").textContent=s.bat.toFixed(1)+" m";$("invBatc").textContent=(s.batc*100).toFixed(0)+"% plateau · "+(sBAT(36,s)*100).toFixed(0)+"% 3yr OS";
  $("invGpsu").textContent=s.gpsu.toFixed(1)+" m";
  const pm=medianOf(poolS,s),hr=hazardRatio(T2,s);
  $("invPool").textContent=pm===null?">240 m":pm.toFixed(1)+" m";
  $("invHR").textContent=isNaN(hr)?"—":hr.toFixed(2);
  $("invErr").textContent=r.err<1?"exact":r.err.toFixed(1);
  $("invStatus").textContent="Mandatory constraint: reproduce 60/72/78 + <80. GPS cure "+(s.gpsc*100).toFixed(0)+"% is the swept structural assumption (see cw35/cw42/cw50 presets and inversion MC); BAT 3-yr OS "+(sBAT(36,s)*100).toFixed(0)+"% (≤"+$("batcap").value+"% cap). Least-squares fit (exponential BAT k=1) — CW uses Weibull k≈0.85 grid search. Structural tail→GPS assignment — not arm-level proof.";
  return true;
}
function setRegalMode(mode){
  lastMcPwin=null; // mode switch changes the effective params → invalidate cached MC P(win)
  if(mode==="inverse")setMasterSweepActive(false);
  cancelInverseSolve();
  clearRegalMCOutput("mode changed — click Run");
  regalMode=mode;
  if(mode==="inverse"&&$("modelFamily"))$("modelFamily").value="pooled";
  $("modeForward").classList.toggle("active",mode==="forward");
  $("modeInverse").classList.toggle("active",mode==="inverse");
  document.querySelectorAll("[data-regal-mode]").forEach(el=>{
    const m=el.dataset.regalMode;
    el.hidden=!(m==="both"||m===mode);
  });
  // Slider enablement is owned by updateModelFamilyUI so inverse/ELN/autofit
  // locks cannot overwrite each other.
  ["batDerivedTag","batcDerivedTag","gpsuDerivedTag"].forEach(id=>{const e=$(id);if(e)e.hidden=mode!=="inverse";});
  $("mcPanelTitle").textContent=mode==="inverse"?"Monte Carlo — implied HR distribution (anchor-constrained inversion)":"Monte Carlo — final-HR distribution";
  $("mcPanelHint").innerHTML=mode==="inverse"
    ?'<b>Inverse sensitivity:</b> sweep the absolute GPS plateau and BAT 3-year cap, re-solve hidden medians, then weight fit continuously. This legacy single-family inversion is not the central family-averaged PoS. <span class="cite">CW framing: <a href="https://www.reddit.com/r/sellaslifesciences/comments/1tnh66g/why_the_randomization_window_leads_to_an/" target="_blank" rel="noopener">IRM post</a></span>'
    :'Samples timing nuisance assumptions, weights them by a fixed-126 multinomial pseudo-likelihood at confirmed 60/72/78 anchors, and independently averages five efficacy families. The optional Aug interpretation is separate and default-off. Every final score has exactly 80 events. <span class="tag m">Model sensitivity</span>';
  refreshRegalPresetHighlight();
  update();
}
onClick("modeForward",()=>setRegalMode("forward"));
onClick("modeInverse",()=>setRegalMode("inverse"));

// ---------- slider config ----------
const DATA_WHY="GREEN = values that pass strict diagnostics around announced pooled events 60/72/78/80. The historical Aug “approaching” sensitivity (default off) separately favors worlds with fewer than 80 events at m66 when enabled; it is superseded by the Oct 28 80 @ m68 announcement. Monte Carlo uses continuous likelihood weights rather than this strict window.";
const CFG=[
 {id:"bat", field:"bat", min:6,max:20,step:0.1,sc:1,   sig:{b3:[6,16],b2:[7,14],b1:[8.5,12.5],mu:10.5}, imp:[15,20],
   why:"PRIOR (blue): median of the non-tail BAT component — a FROM-RANDOMIZATION quantity. REGAL design assumes 8.0m [1]; ven-era CR2/R-R salvage ~8–12m by mutation [10]; Kurosawa CR2 transplant-INELIGIBLE supports the low end [9]. NOTE: the ≤6-mo CR2→randomization window + &gt;6-mo life-expectancy entry criterion positively select the cohort, lifting this ~1–3mo above from-CR2 literature (left-truncation / lead-time) — this shifts the ABSOLUTE median, NOT the HR. 1σ 8.5–12.5m, 3σ to 16m.",
   impwhy:"IMPLAUSIBLE (>15m): exceeds QUAZAR's CR1-placebo median of 14.8m [6] — CR2 is a worse-prognosis state than CR1, so its median must be lower. No CR2 transplant-ineligible dataset supports a median this high [8][9]. Implausible, not impossible."},
 {id:"batc",field:"batc",min:0,max:30,step:1,  sc:0.01,sig:{b3:[0,12],b2:[0,8],b1:[0,5],mu:1}, imp:[20,30],
   why:"PRIOR (blue): additive long-survivor PLATEAU fraction (batc) — flat tail patients, NOT total 3-yr OS. Kurosawa CR2 transplant-ineligible ~14% [9] is a 3-YR OS biology cap; at typical BAT medians the Weibull tail alone already yields ~15% at 3yr with batc=0, so little room remains for extra plateau. Static 1σ 0–5% (μ≈1%); blue band shrinks with BAT median vs the cap slider (default 14%). NOTE: event-fit tension at 18–24% plateau persists (see impwhy).",
   impwhy:"IMPLAUSIBLE (>20% plateau): at typical BAT medians pushes 3-yr OS well above the Kurosawa ~14% cap even before GPS benefit. Bear preset (16%) is a deliberate stress test. The puzzle: data + no-halt fits push into high-plateau zones anyway — mild evidence the interim was NON-binding OR the control arm is unusually favorable. Use the transplant slider for a legitimate tail."},
 {id:"gpsc",field:"gpsc",min:0,max:75,step:1,  sc:0.01,sig:{b3:[0,70],b2:[0,55],b1:[10,40],mu:25},
   why:"PRIOR (blue): GPS cure/plateau fraction — highly uncertain. Phase 2 CR1 showed a ~47% 3-yr plateau [1] (but selection-biased); Phase 2 CR2 (the closest analog) showed NO plateau [7]; T-cell immune-response rate ~64% [1]. HLA/responder-mix biology may mean moderate cure + longer benefited uncured tail rather than a uniform cure probability. Wide band on purpose."},
 {id:"gpsu",field:"gpsu",min:6,max:55,step:0.1,sc:1,   sig:{b3:[6,55],b2:[8,48],b1:[13,40],mu:20},
   why:"PRIOR (blue): median OS of non-cured GPS patients. Phase 2 CR2 GPS median OS 16.3m [7]; Phase 2 CR1 median DFS 16.9m [1]. 1σ 13–27m. The m63 event point pulls fits toward the high end."},
 {id:"delay",field:"delay",min:0,max:6,step:0.5,sc:1,  sig:{b3:[0,6],b2:[0,5],b1:[0.5,3.5],mu:2},
   why:"PRIOR (blue): months before GPS separates from BAT. GPS primes over ~3 months (6 q2-weekly doses) [1]; CR2 patients have prior WT1 exposure so an anamnestic recall could be faster. 1σ 0.5–3.5m."},
 {id:"xtx", field:"xtx",min:0,max:25,step:1,   sc:0.01,sig:{b3:[0,20],b2:[0,15],b1:[2,10],mu:6}, imp:[18,25],
   why:"PRIOR (blue): % of each arm transplanted AFTER enrollment. Eligibility is judged only at entry [2], so later transplant is allowed; OS counts their survival (ITT) [2]. Historically <20% of relapsed AML reach transplant even when eligible [8]; transplanted CR2 ~40–50% cured [8].",
   impwhy:"IMPLAUSIBLE (>18%): this is a transplant-INELIGIBLE-at-entry cohort [2]; even in transplant-eligible relapsed AML, <20% actually reach transplant [8]."},
 {id:"cens",field:"cens",min:0,max:50,step:1,  sc:0.01,sig:{b3:[0,20],b2:[2,15],b1:[5,10],mu:7},
   why:"ASSUMPTION RANGE (blue): independent withdrawal/loss to OS follow-up (WCLFU) by month 36—not administrative censoring at data cutoff and not treatment discontinuation. Oncology registration trials averaged 5.8% experimental / 8.5% control WCLFU at final analysis; the 10% central value deliberately hedges upward because REGAL is small, international and open-label. Sampled range 2–15%. SELLAS's 66 treatment discontinuations are not an OS-censoring count."},
 {id:"mid", field:"mid",min:15,max:35,step:1,  sc:1,   sig:{b3:[17.5,35],b2:[20,33],b1:[24,31],mu:28},
   why:"ASSUMPTION RANGE (blue): enrollment S-curve midpoint. First patient was 8 Feb 2021; 105 patients (ex-China) were reported by Nov 2023; April 2024 reporting described 127 enrolled and later reporting confirmed 126 randomized. Exact enrollment dates are unavailable."},
 {id:"k",   field:"k",min:0.08,max:0.30,step:0.01,sc:1,sig:{b3:[0.08,0.27],b2:[0.08,0.23],b1:[0.11,0.19],mu:0.15},
   why:"ASSUMPTION RANGE (blue): steepness of the enrollment S-curve. Enrollment accelerated after the Nov 2022 protocol amendment; patient-level enrollment dates are unavailable."}
];
function pct(v,mn,mx){return Math.min(100,Math.max(0,(v-mn)/(mx-mn)*100));}
function readoutHr(p,cutoff){
  cutoff=cutoff!=null?cutoff:+(($("cutoff")&&$("cutoff").value)||72);
  return hrGaugeState(p,cutoff).hrForFinal;
}

function batcPriorSig(p){
  const c=CFG.find(x=>x.id==="batc");if(!c)return null;
  const cap3=+$("batcap")?.value||14;
  const maxPct=Math.min(c.max,Math.round(batcFor3yrCap(p,p.bat,cap3)*100));
  const s=c.sig;
  return{b1:[0,Math.min(s.b1[1],maxPct)],b2:[0,Math.min(s.b2[1],maxPct)],b3:[0,Math.min(s.b3[1],maxPct)],mu:Math.min(s.mu,maxPct),maxPct,cap3};
}
function updateBatcSigmaBand(p){
  const sig=$("sigma-batc");if(!sig||regalMode==="inverse")return;
  const c=CFG.find(x=>x.id==="batc");const bands=batcPriorSig(p);if(!c||!bands)return;
  const segs=sig.querySelectorAll(".seg:not(.imp)"),keys=["b3","b2","b1"];
  keys.forEach((k,i)=>{const lohi=bands[k],s=segs[i];if(!s)return;
    s.style.left=pct(lohi[0],c.min,c.max)+"%";s.style.width=Math.max(0,pct(lohi[1],c.min,c.max)-pct(lohi[0],c.min,c.max))+"%";});
  sig.title=c.why+" At BAT median "+p.bat.toFixed(1)+" mo, plateau ≤ "+bands.maxPct+"% keeps 3-yr OS ≤ "+bands.cap3+"% cap.";
  const hint=$("batcCapHint");if(hint)hint.textContent="At BAT median "+p.bat.toFixed(1)+" mo, plateau ≤ "+bands.maxPct+"% keeps 3-yr OS ≤ "+bands.cap3+"% cap.";
}

// build static sigma strips once
function buildBands(){
  CFG.forEach(c=>{
    const host=$("band-"+c.id);if(!host)return;
    const sig=document.createElement("div");sig.className="strip sigma";
    if(c.id==="batc")sig.id="sigma-batc";
    sig.title=c.why||"Prior plausibility band (1σ/2σ/3σ).";
    const mk=(lohi,op)=>{const s=document.createElement("div");s.className="seg";
      s.style.left=pct(lohi[0],c.min,c.max)+"%";s.style.width=(pct(lohi[1],c.min,c.max)-pct(lohi[0],c.min,c.max))+"%";
      s.style.background="rgba(47,111,237,"+op+")";return s;};
    sig.appendChild(mk(c.sig.b3,0.14));sig.appendChild(mk(c.sig.b2,0.28));sig.appendChild(mk(c.sig.b1,0.5));
    if(c.imp){const im=document.createElement("div");im.className="seg imp";im.title=c.impwhy||"Biologically implausible (no supporting dataset).";
      im.style.left=pct(c.imp[0],c.min,c.max)+"%";im.style.width=(pct(c.imp[1],c.min,c.max)-pct(c.imp[0],c.min,c.max))+"%";sig.appendChild(im);}
    const data=document.createElement("div");data.className="strip data";data.id="data-"+c.id;data.title=DATA_WHY;
    const mark=document.createElement("div");mark.className="marker";mark.id="mark-"+c.id;
    host.appendChild(sig);host.appendChild(data);host.appendChild(mark);
  });
}
// update dynamic data-consistent strips + markers
// Cheap: only reposition each slider's marker (safe to run live on every input).
function renderBandMarkers(){
  CFG.forEach(c=>{
    const mk=$("mark-"+c.id);if(!mk)return;
    const cur=+$(c.id).value;mk.style.left="calc("+pct(cur,c.min,c.max)+"% - 1px)";
  });
}
// Heavy: recompute each slider's green consistency window in a worker after drag-end.
let bandSegmentsWorker=null;
function cancelBandSegmentsWorker(){
  if(bandSegmentsWorker){bandSegmentsWorker.terminate();bandSegmentsWorker=null;}
}
function applyBandSegments(bands){
  bands.forEach(({id,runs})=>{
    const c=CFG.find(config=>config.id===id);
    const strip=$("data-"+c.id);if(!strip)return;strip.innerHTML="";
    runs.forEach(r=>{const s=document.createElement("div");s.className="seg";
      s.style.left=pct(r[0],c.min,c.max)+"%";s.style.width=Math.max(0.8,pct(r[1],c.min,c.max)-pct(r[0],c.min,c.max))+"%";
      s.style.background="var(--data)";s.style.opacity="0.75";strip.appendChild(s);});
  });
}
function renderBandSegments(p){
  cancelBandSegmentsWorker();
  const worker=createCalculationWorker();
  bandSegmentsWorker=worker;
  worker.onmessage=event=>{
    if(bandSegmentsWorker!==worker)return;
    if(event.data?.type==="error"){cancelBandSegmentsWorker();return;}
    if(event.data?.type!=="done")return;
    bandSegmentsWorker=null;worker.terminate();applyBandSegments(event.data.bands);
  };
  worker.onerror=()=>{if(bandSegmentsWorker===worker)cancelBandSegmentsWorker();};
  worker.postMessage({mode:"bandSegments",ctr:p,bins:110,configs:CFG.map(c=>({id:c.id,field:c.field,min:c.min,max:c.max,scale:c.sc,steps:44}))});
}
function renderBands(p){renderBandSegments(p);renderBandMarkers();}
let bandsSegTimer=null;
// Recompute the (expensive) green windows only after the slider settles; the memo key
// then skips genuinely-redundant recomputes (e.g. re-applying the same preset).
function scheduleBandSegments(p,force){
  if(!force&&sliderDragging)return;
  cancelBandSegmentsWorker();
  const bk=JSON.stringify(p)+regalMode;
  if(restoringState){if(bk!==lastBandsKey){lastBandsKey=bk;renderBandSegments(p);}return;}
  clearTimeout(bandsSegTimer);
  bandsSegTimer=setTimeout(()=>{
    bandsSegTimer=null;
    if(sliderDragging&&!force)return;
    if(bk===lastBandsKey)return;
    lastBandsKey=bk;renderBandSegments(p);
  },160);
}

// ---------- chart ----------
let showUncertainty=false;
let lastMcPwin=null,lastMcMeta=null,lastPointPwin=null;
let chartLayout=null,chartPinMonth=null,chartParams=null;
let masterSweepActive=true,masterSweepApplying=false,masterSweepRaf=null;
let masterSweepBaseline=null,masterSweepLastValue=75;
function fmtAsOf(iso){if(!iso)return'';const d=new Date(iso+'T12:00:00');return d.toLocaleDateString('en-US',{month:'short',year:'numeric',day:'numeric'});}
function initFactsAsOf(){
  document.querySelectorAll('.facts .fgrid > div').forEach(el=>{
    if(el.dataset.asOf)return;
    const h=el.innerHTML;
    if(h.includes('sls-20260630')||h.includes('Second-Quarter-2026')||h.includes('Q2 2026'))el.dataset.asOf='2026-08-11';
    else if(h.includes('s41408-026-01612-w')||h.includes('Fatima 2026'))el.dataset.asOf='2026-08-17';
    else if(h.includes('3293399')||h.includes("Q1'26")||h.includes('Q1 2026')){el.dataset.asOf='2026-05-11';if(h.includes('78')||h.includes('Event timeline'))el.dataset.eventAnchor='78';}
    else if(h.includes('3210926')||h.includes("Dec'25")){el.dataset.asOf='2025-12-29';if(h.match(/\b72\b/)&&h.includes('event'))el.dataset.eventAnchor='72';}
    else if(h.includes('3014244')||h.includes("Jan'25")||h.includes('Interim (60')){el.dataset.asOf='2025-01-23';if(h.includes('60')||h.includes('Interim'))el.dataset.eventAnchor='60';}
    else if(h.includes('2871255')||h.includes('Apr 2024'))el.dataset.asOf='2024-04-29';
    else if(h.includes('PMC11760237')||h.includes('[design]')||h.includes('[NCT]'))el.dataset.asOf='2025-01-01';
    else if(h.includes('ASH 2025')||h.includes('3423/552036'))el.dataset.asOf='2025-12-01';
    else if(h.includes('3115485')||h.includes('Jul 2025'))el.dataset.asOf='2025-07-15';
    else if(h.includes('20260331')||h.includes('Mar 31, 2026'))el.dataset.asOf='2026-03-31';
    else if(h.includes('Mar 2026')&&h.includes('frontline'))el.dataset.asOf='2026-03-01';
    else if(h.includes('SEER')||h.includes('Cheever'))el.dataset.asOf='2024-01-01';
    else el.dataset.asOf='2026-09-18';
    const sp=document.createElement('span');sp.className='as-of';sp.textContent='[as of '+fmtAsOf(el.dataset.asOf)+']';
    el.appendChild(sp);
    const ec=+(el.dataset.eventAnchor||0);
    if(ec>0&&ec<CURRENT_EVENT_ANCHOR.count){
      const ns=PR_SOURCES[CURRENT_EVENT_ANCHOR.count];
      const badge=document.createElement('span');badge.className='stale-badge';
      badge.innerHTML='⚠️ stale · <a href="'+ns.src+'" target="_blank" rel="noopener">'+CURRENT_EVENT_ANCHOR.count+' @ '+ns.label+'</a>';
      el.appendChild(badge);
    }
  });
}
function getEmbedMode(){
  return parseEmbedMode(location.search,location.hash);
}
let embedMode=getEmbedMode();
function applyEmbedMode(){
  embedMode=getEmbedMode();
  document.body.classList.toggle('embed-mode',embedMode);
}
applyEmbedMode();
function getCurrentPwin(){
  if(lastMcPwin!=null&&!isNaN(lastMcPwin))return{pw:lastMcPwin,src:lastMcMeta?.label||'Poisson-weighted Monte Carlo model result'};
  const p=readParams(),binding=$("mcFloor").checked,cutoff=+$("cutoff").value;
  const pw=integratedPointPwin(p,binding,cutoff);
  lastPointPwin=pw;
  return{pw:pw,src:'T80-integrated point P(win) from current sliders (cutoff m'+cutoff+')'};
}
function integratedPointPwin(p,binding,cutoff,n){n=n||9;const thIA=analyzeLR(46,p).z;let total=0;for(let i=0;i<n;i++){const{Tan,Dan}=t80Analysis(p,cutoff,80,(i+0.5)/n),th=analyzeAtEventIndex(Tan,p,80).z;total+=interimContribution(binding,1,thIA,th,Dan,p.zfut).pw;}return total/n;}
const PWIN_VALUATION_CONFIRM_MSG=
  "Tab 1 P(win) measures statistical significance at the REGAL readout — not FDA approval probability.\n\n" +
  "P(GPS) in Valuation is a separate user prior for risk-adjusting peak sales. Copy anyway?";
function usePwinInValuation(){
  if(!confirm(PWIN_VALUATION_CONFIRM_MSG))return;
  const{pw,src}=getCurrentPwin();
  const pct=Math.round(Math.max(30,Math.min(95,pw*100)));
  $("v_pgps").value=pct;$("v_vpgps").textContent=pct+'%';
  tabsDirty.value=true;
  switchTab('value');
  const lbl=$("v_pgps").closest('label');
  if(lbl){lbl.classList.add('val-highlight');setTimeout(()=>lbl.classList.remove('val-highlight'),2500);}
  showToast('P(GPS) set to '+pct+'% — '+src);
  if(activeTab==='value')renderVal();
}
function applyDilutionStress(sharesM){
  const el=$("v_shares");
  if(!el)return;
  el.value=String(sharesM);
  clearValMCOutput("inputs changed — click Run");
  document.querySelectorAll("[data-dilution-stress]").forEach((b)=>{
    b.classList.toggle("p-def",Math.abs(Number(b.dataset.dilutionStress)-sharesM)<0.05);
  });
  tabsDirty.value=true;
  refreshLiveQuotePollIfSharesChanged(sharesM);
  if(activeTab==="value")renderVal();
  else updateBestEstStrip();
  if(!restoringState)updateHashQuiet();
}
function scheduleReadoutUpdate(){if(sliderDragging)return;clearTimeout(readoutTimer);readoutTimer=setTimeout(updateReadoutTracker,400);}
let readoutWorker=null;
function cancelReadoutWorker(){if(readoutWorker){readoutWorker.terminate();readoutWorker=null;}}
function updateReadoutVisibility(){
  const el=$("readoutEstimate");
  if(el)el.hidden=(activeTab!=='gps'||embedMode);
}
function updateReadoutTracker(){
  cancelReadoutWorker();
  updateReadoutVisibility();
  if(activeTab!=='gps'||embedMode)return; // skip the expensive path MC when the readout panel is hidden
  const p=readParams(),t80=T80(p);
  if($("reDate"))$("reDate").textContent=EVENT80_CONFIRMED?"Nov 17, 2026":fmtCalMonth(t80);
  if($("reEvents"))$("reEvents").textContent=CURRENT_EVENT_ANCHOR.count+'/80';
  if(EVENT80_CONFIRMED){
    if($("reCI"))$("reCI").textContent="Topline HR "+TOPLINE.hr.toFixed(2)+" · two-sided p="+TOPLINE.pTwoSided.toFixed(3)+" · mOS "+TOPLINE.mosGps.toFixed(1)+" vs "+TOPLINE.mosBat.toFixed(1)+" mo";
    const paceEl=$("rePace");
    if(paceEl)paceEl.hidden=true;
    const link=$("reAnchorLink");
    if(link){link.href=TOPLINE.src;link.textContent="Nov 17, 2026 topline";}
    return;
  }
  if($("reCI"))$("reCI").textContent="90% event-time interval: computing in background…";
  const worker=createCalculationWorker();
  readoutWorker=worker;
  worker.onmessage=event=>{
    if(readoutWorker!==worker)return;
    if(event.data?.type==="error"){readoutWorker=null;worker.terminate();if($("reCI"))$("reCI").textContent="90% event-time interval unavailable";return;}
    if(event.data?.type!=="done")return;
    readoutWorker=null;worker.terminate();
    const times=event.data.times,qf=q=>times[Math.min(times.length-1,Math.floor(q*times.length))];
    const p10=qf(0.05),p90=qf(0.95);
    if($("reCI"))$("reCI").textContent='90% event-time interval: '+fmtCalRange(p10,p90)+' · '+(p.assumeStatus?'uses optional Aug <80 interpretation':'confirmed 78-only mode')+'; no announcement found through '+CURRENT_PUBLIC_SEARCH.date;
  };
  worker.onerror=()=>{if(readoutWorker===worker){readoutWorker=null;worker.terminate();if($("reCI"))$("reCI").textContent="90% event-time interval unavailable";}};
  worker.postMessage({mode:"t80Paths",ctr:p,draws:120,bins:60,iterations:12,batSd:0.4,gpscSd:0,...elnMcPayload()});
  const paceEl=$("rePace");
  if(paceEl)paceEl.hidden=true;
}
function hasShareHash(hash){
  if(!hash||!hash.trim())return false;
  let h=hash.trim();if(!h.startsWith("#"))h="#"+h;
  return h.startsWith("#s1=")||h.startsWith("#s=");
}
function gpsParamsFromShareState(s){
  if(!s||!s.gps)return null;
  const g=s.gps;
  return withElnRuntime({osmode:'itt',bat:g.bat,batc:g.batc/100,batk:g.batk||1,gpsc:g.gpsc/100,gpsu:g.gpsu,
    delay:g.delay,xtx:g.xtx/100,cens:g.cens/100,mid:g.mid,k:g.k,fh:!!g.fhTest,
    assumeStatus:g.assumeStatus===true,zfut:g.zfut!=null?g.zfut:ZFUT,binding:!!g.mcFloor,
    modelFamily:g.modelFamily||"pooled",efficacyFamily:g.efficacyFamily||"durable",
    timingMedian:g.timingMedian,timingShape:g.timingShape,timingTail:g.timingTail,timingCens:g.timingCens,timingMid:g.timingMid,timingK:g.timingK},g);
}
function paramsFromShareHash(hash){
  if(!hash||!hash.trim())return null;
  try{const s=decodeShareHash(hash.trim());return gpsParamsFromShareState(s);}catch(e){return null;}
}
function initScmpSelects(){
  const opts=[{v:'',l:'— pick preset —'}];
  for(const n in P)opts.push({v:'f:'+n,l:PRESET_NAMES[n]||n});
  for(const n in INV)opts.push({v:'i:'+n,l:(PRESET_NAMES[n]||n)+' (inv)'});
  ['scmpA','scmpB'].forEach(id=>{const sel=$(id);if(!sel)return;
    sel.innerHTML=opts.map(o=>'<option value="'+o.v+'">'+o.l+'</option>').join('');
    if(id==='scmpA')sel.value='f:best';if(id==='scmpB')sel.value='f:bull';});
}
function resolveScmpScenario(selId,hashId){
  const hash=$(hashId).value.trim();
  if(hash){const pr=paramsFromShareHash(hash);if(pr)return{params:pr,binding:pr.binding,label:'Share URL'};}
  const v=$(selId).value;if(!v)return null;
  const mode=v.startsWith('i:')?'inverse':'forward',name=v.slice(2);
  const q=mode==='inverse'?INV[name]:P[name];
  return q?{name,q,mode,binding:q.mcFloor!=null?q.mcFloor:true,label:PRESET_NAMES[name]||name}:null;
}
function runScenarioDiff(){
  stopAnalysisWorker("scenario");
  const a=resolveScmpScenario('scmpA','scmpHashA'),b=resolveScmpScenario('scmpB','scmpHashB');
  if(!a||!b){$("scmpStatus").textContent='Could not resolve both scenarios';return;}
  const cutoff=+($("cutoff")&&$("cutoff").value)||72,worker=createCalculationWorker();
  analysisWorkers.scenario=worker;$("scmpRun").disabled=true;$("scmpStatus").textContent="starting background comparison…";
  worker.onmessage=event=>{
    if(analysisWorkers.scenario!==worker)return;
    const data=event.data||{};
    if(data.type==="scenarioProgress"){$("scmpStatus").textContent=data.completed+"/2 scenarios · running in background…";return;}
    if(data.type==="error"){stopAnalysisWorker("scenario");$("scmpRun").disabled=false;$("scmpStatus").textContent="Comparison failed: "+data.message;return;}
    if(data.type!=="done")return;
    stopAnalysisWorker("scenario");$("scmpRun").disabled=false;
    const [ma,mb]=data.rows;if(!ma||!mb||ma.error||mb.error){$("scmpStatus").textContent="Could not resolve both scenarios";return;}
    $("scmpHdrA").textContent=a.label;$("scmpHdrB").textContent=b.label;
    const rows=[
      ['Readout HR (final gauge)',ma.hr,mb.hr,false],['Events @ m46 (model)',ma.e46,mb.e46,null],['Events @ m58 (model)',ma.e58,mb.e58,null],
      ['Events @ m63 (model; PR=78)',ma.e63,mb.e63,null],['P(win)',ma.pw*100,mb.pw*100,true],['BAT 3-yr OS %',ma.bat3,mb.bat3,true],
      ['GPS cure %',ma.gpsc,mb.gpsc,true],['BAT median mOS',ma.batMed,mb.batMed,true]
    ];
    $("scmpBody").innerHTML=rows.map(r=>{
      const fmt=v=>isNaN(v)?'—':(r[0].includes('%')||r[0]==='P(win)'?v.toFixed(0)+'%':v.toFixed(2));
      const d=r[1]!=null&&r[2]!=null&&!isNaN(r[1])&&!isNaN(r[2])?r[2]-r[1]:NaN;
      let dcls='',ds='—';
      if(!isNaN(d)){const good=r[3]===null?null:(r[0].startsWith('Readout HR')?d<0:d>0);dcls=good===null?'':(good?'scmp-delta-pos':'scmp-delta-neg');ds=(d>0?'+':'')+(r[0]==='P(win)'?d.toFixed(0)+'pp':d.toFixed(2));}
      return '<tr><td>'+r[0]+'</td><td>'+fmt(r[1])+'</td><td>'+fmt(r[2])+'</td><td class="'+dcls+'">'+ds+'</td></tr>';
    }).join('');
    $("scmpStatus").textContent='done';
  };
  worker.onerror=event=>{if(analysisWorkers.scenario!==worker)return;stopAnalysisWorker("scenario");$("scmpRun").disabled=false;$("scmpStatus").textContent="Comparison failed: "+(event.message||"worker error");};
  const items=[a,b].map((item,i)=>({...item,id:i===0?"a":"b",cutoff,draws:120}));
  worker.postMessage({mode:"scenarioBatch",items,P,INV,specs:mcFieldSpecs(),draws:120,...elnMcPayload()});
}
function updateEventSensitivity(){
  stopAnalysisWorker("event");
  const m79=+$("ev79").value,m80=+$("ev80").value;
  $("vEv79").textContent='m'+m79+' ('+fmtCalMonth(m79)+')';$("vEv80").textContent='m'+m80+' ('+fmtCalMonth(m80)+')';
  if(m79<T3){$("evSensOut").innerHTML='<span style="color:var(--bad)">79th event must be at or after confirmed anchor m'+T3+' (78 events).</span>';return;}
  if(m80<=m79){$("evSensOut").innerHTML='<span style="color:var(--bad)">80th event month must be after 79th.</span>';return;}
  const p=readParams(),binding=$("mcFloor").checked,cutoff=Math.max(m80,+$("cutoff").value);
  const baseHr=hazardRatio(T2,p);
  const pace79=m79-T3,pace80=m80-m79;
  const prDec='Company PR pace after 72 @ m58: ~12 deaths in 12 mo (<a href="https://www.globenewswire.com/news-release/2025/12/29/3210926/0/en/SELLAS-Life-Sciences-Provides-Update-on-Pivotal-Phase-3-REGAL-Trial-of-Galinpepimut-S-GPS-in-Acute-Myeloid-Leukemia-AML.html" target="_blank" rel="noopener">Dec 2025</a>); +6 in ~5 mo to 78 (<a href="https://www.globenewswire.com/news-release/2026/05/12/3293399/0/en/sellas-life-sciences-reports-first-quarter-2026-financial-results-and-provides-corporate-update.html" target="_blank" rel="noopener">May 2026</a>) ≈ slower.';
  const slowFactor=pace80>pace79?1.05:0.98;
  const adj=Object.assign({},p,{gpsc:Math.min(0.75,p.gpsc*slowFactor),batc:Math.max(0,p.batc*(2-slowFactor))});
  const adjHr=hazardRatio(T2,adj);
  const t80=T80(p),tPace=T80PrPace();
  const aAt80=analyzeAtEventIndex(m80,p,80),thIA=analyzeLR(46,p).z;
  const pwAt80=binding?condPow(thIA,aAt80.z,80,p.zfut).cp:Phi(aAt80.z-ZFINAL);
  $("evSensOut").innerHTML="Computing P(win) scenarios in background…";
  const worker=createCalculationWorker();
  analysisWorkers.event=worker;
  worker.onmessage=event=>{
    if(analysisWorkers.event!==worker)return;
    const data=event.data||{};
    if(data.type==="error"){stopAnalysisWorker("event");$("evSensOut").textContent="Event sensitivity calculation failed: "+data.message;return;}
    if(data.type!=="done")return;
    stopAnalysisWorker("event");
    const byId=Object.fromEntries(data.results.map(r=>[r.id,r.pw])),basePw=byId.base,adjPw=byId.adjusted;
    $("evSensOut").innerHTML='<b>Scenario (78 locked @ m'+T3+'):</b> 79th @ m'+m79+' ('+fmtCalMonth(m79)+', +'+pace79.toFixed(0)+' mo) · 80th @ m'+m80+' ('+fmtCalMonth(m80)+', +'+pace80.toFixed(0)+' mo after 79th)<br>'+
      prDec+'<br><b>Baseline</b> (anchored projection): HR '+baseHr.toFixed(2)+' · P(win) '+(100*basePw).toFixed(0)+'% · model 80th ~m'+t80.toFixed(0)+' ('+fmtCalMonth(t80)+') · PR pace m'+tPace.toFixed(1)+'<br>'+
      '<b>If 80th @ m'+m80+'</b> (80 events, anchored): readout HR '+aAt80.hr.toFixed(2)+' · P(win) '+(100*pwAt80).toFixed(0)+'% · vs baseline '+((pwAt80-basePw)*100).toFixed(0)+'pp<br>'+
      '<b>Deceleration-adjusted curves</b> (±GPS cure / BAT tail heuristic): HR '+adjHr.toFixed(2)+' ('+(adjHr-baseHr>0?'+':'')+(adjHr-baseHr).toFixed(2)+') · P(win) '+(100*adjPw).toFixed(0)+'% · fit quality '+(consistent(adj)?'<span style="color:var(--good)">OK</span>':'<span style="color:var(--warn)">relaxed</span>');
  };
  worker.onerror=()=>{if(analysisWorkers.event===worker){stopAnalysisWorker("event");$("evSensOut").textContent="Event sensitivity calculation failed";}};
  worker.postMessage({mode:"pwinBatch",specs:mcFieldSpecs(),draws:120,...elnMcPayload(),tasks:[
    {id:"base",ctr:p,binding,cutoff,seed:0xE7E47},
    {id:"adjusted",ctr:adj,binding,cutoff,seed:0xE7E47}
  ]});
}
function chartMonthFromEvent(cx,cy){
  if(!chartLayout)return null;
  const L=chartLayout.L,R=chartLayout.R,Tp=chartLayout.Tp,B=chartLayout.B,W=chartLayout.W,H=chartLayout.H,tmax=chartLayout.tmax;
  const rect=$("chart").getBoundingClientRect();
  const x=cx-rect.left,y=cy-rect.top;
  if(x<L||x>W-R||y<Tp||y>H-B)return null;
  const t=(x-L)/(W-L-R)*tmax;
  return Math.max(0,Math.min(tmax,t));
}
function showChartTip(t,p,pinned){
  const tip=$("chartTip"),pin=$("chartPinPanel");
  if(t==null){tip.classList.remove('show');if(!pinned)pin.classList.remove('show');return;}
  const sb=sBAT(t,p),sg=sGPS(t,p),sp=poolS(t,p);
  tip.innerHTML='<b>m'+t.toFixed(1)+'</b><br>BAT S(t)='+(100*sb).toFixed(1)+'%<br>GPS S(t)='+(100*sg).toFixed(1)+'%<br>Pooled S(t)='+(100*sp).toFixed(1)+'%';
  tip.classList.add('show');
  if(pinned){
    const med=medianOf(poolS,p);
    pin.innerHTML='<b>Pinned @ m'+t.toFixed(1)+'</b> · Pooled S='+(100*sp).toFixed(1)+'% · RMST to m'+t.toFixed(0)+': BAT '+rmst(sBAT,p,t).toFixed(1)+' mo, GPS '+rmst(sGPS,p,t).toFixed(1)+' mo, pooled '+rmst(poolS,p,t).toFixed(1)+' mo'+(med!=null?' · Pooled median OS ~'+med.toFixed(1)+' m':'');
    pin.classList.add('show');
  }
}
function positionChartTip(cx,cy){
  const wrap=$("chartWrap"),tip=$("chartTip"),r=wrap.getBoundingClientRect();
  tip.style.left=Math.min(Math.max(4,cx-r.left+12),r.width-200)+'px';
  tip.style.top=Math.min(Math.max(4,cy-r.top-8),r.height-100)+'px';
}
function initChartInteraction(){
  const cv=$("chart");if(!cv)return;
  cv.style.cursor='crosshair';
  cv.addEventListener('mousemove',e=>{
    if(chartPinMonth!=null)return;
    const t=chartMonthFromEvent(e.clientX,e.clientY);
    if(t==null||!chartParams){showChartTip(null);return;}
    showChartTip(t,chartParams,false);positionChartTip(e.clientX,e.clientY);
  });
  cv.addEventListener('mouseleave',()=>{if(chartPinMonth==null)showChartTip(null);});
  cv.addEventListener('click',e=>{
    const t=chartMonthFromEvent(e.clientX,e.clientY);
    if(t==null||!chartParams)return;
    chartPinMonth=t;showChartTip(t,chartParams,true);positionChartTip(e.clientX,e.clientY);
    $("chartTip").classList.add('pinned');
  });
  cv.addEventListener('touchend',e=>{
    e.preventDefault();
    const touch=e.changedTouches[0];
    const t=chartMonthFromEvent(touch.clientX,touch.clientY);
    if(t==null||!chartParams)return;
    chartPinMonth=chartPinMonth===t?null:t;
    if(chartPinMonth!=null){showChartTip(t,chartParams,true);positionChartTip(touch.clientX,touch.clientY);$("chartTip").classList.add('pinned');}
    else{showChartTip(null);$("chartTip").classList.remove('pinned');$("chartPinPanel").classList.remove('show');}
  },{passive:false});
}
function mcEnvelope(p,nDraws){
  nDraws=nDraws||400;const tmax=60,pts=[];const ctr=Object.assign({},p);
  let state=0x5EED1234;
  const random=()=>{state+=0x6D2B79F5;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};
  const normal=()=>{let u=0,v=0;while(!u)u=random();while(!v)v=random();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
  for(let t=0;t<=tmax;t+=1)pts.push({t,bat:[],gps:[],pool:[]});
  for(let i=0;i<nDraws;i++){
    let q={...ctr,osmode:"itt",batk:ctr.batk,fh:ctr.fh,zfut:ctr.zfut};
    for(const f of MCFIELDS) q[f]=sampleField(f,ctr[f],0.5,normal,random);
    if(ctr.modelFamily!=="pooled"){
      const e=readElnInputs();
      const latent={bat:normal(),efficacy:normal(),hct:normal(),postHct:normal()};
      for(const [field,u] of Object.entries(ELN_UNCERTAINTY)){
        let group=null;if(/^bat(?:Mos|3)/.test(field))group="bat";else if(/^gpsDur/.test(field))group="efficacy";else if(/^(?:batXtx|gpsXtx)$/.test(field))group="hct";else if(/^(?:txMedian|txCure)$/.test(field))group="postHct";
        const correlated=group?()=>.65*latent[group]+Math.sqrt(1-.65**2)*normal():normal;
        e[field]=truncatedNormal(e[field],u.sd*.5,u.lo,u.hi,correlated,random);
      }
      q=withElnRuntime(q,e);
    }
    for(let j=0;j<pts.length;j++){const t=pts[j].t;pts[j].bat.push(sBAT(t,q));pts[j].gps.push(sGPS(t,q));pts[j].pool.push(poolS(t,q));}
  }
  function qtl(a,q){const s=a.slice().sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(q*s.length))];}
  return pts.map(pt=>({t:pt.t,bLo:qtl(pt.bat,.05),bHi:qtl(pt.bat,.95),gLo:qtl(pt.gps,.05),gHi:qtl(pt.gps,.95),pLo:qtl(pt.pool,.05),pHi:qtl(pt.pool,.95)}));
}
function getCSS(v){return getComputedStyle(document.documentElement).getPropertyValue(v).trim();}
function draw(p,light){
  chartParams=p;
  const cv=$("chart"),dpr=window.devicePixelRatio||1,W=920,H=430;
  cv.width=W*dpr;cv.height=H*dpr;cv.style.height=H+"px";
  const ctx=cv.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  const L=54,R=16,Tp=12,B=38,tmax=60;
  chartLayout={L,R,Tp,B,W,H,tmax};
  const X=t=>L+(W-L-R)*t/tmax,Y=s=>Tp+(H-Tp-B)*(1-s);
  ctx.strokeStyle="#eef0f3";ctx.fillStyle="#9aa1ac";ctx.font="11px sans-serif";ctx.lineWidth=1;
  for(let s=0;s<=1.0001;s+=0.25){ctx.beginPath();ctx.moveTo(L,Y(s));ctx.lineTo(W-R,Y(s));ctx.stroke();ctx.textAlign="right";ctx.fillText((s*100).toFixed(0)+"%",L-6,Y(s)+3);}
  for(let t=0;t<=tmax;t+=12){ctx.strokeStyle="#f3f4f6";ctx.beginPath();ctx.moveTo(X(t),Tp);ctx.lineTo(X(t),H-B);ctx.stroke();ctx.fillStyle="#9aa1ac";ctx.textAlign="center";ctx.fillText(t+"m",X(t),H-B+16);}
  ctx.textAlign="center";ctx.fillStyle="#6b7280";ctx.fillText("Months from randomization",(L+W-R)/2,H-4);
  ctx.save();ctx.translate(14,(Tp+H-B)/2);ctx.rotate(-Math.PI/2);ctx.fillText("Overall survival",0,0);ctx.restore();
  ctx.strokeStyle="#c9ccd2";ctx.setLineDash([5,4]);
  ctx.beginPath();ctx.moveTo(L,Y(0.5));ctx.lineTo(W-R,Y(0.5));ctx.stroke();
  ctx.beginPath();ctx.moveTo(X(36),Tp);ctx.lineTo(X(36),H-B);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle="#9aa1ac";ctx.textAlign="left";ctx.fillText("36 mo",X(36)+4,Tp+10);
  if(showUncertainty&&!light){
    const env=mcEnvelope(p,masterSweepActive?80:160);
    function fillBand(loFn,hiFn,color){ctx.fillStyle=color;ctx.beginPath();let started=false;
      for(let i=0;i<env.length;i++){const x=X(env[i].t),y=Y(hiFn(env[i]));if(!started){ctx.moveTo(x,y);started=true;}else ctx.lineTo(x,y);}
      for(let i=env.length-1;i>=0;i--){ctx.lineTo(X(env[i].t),Y(loFn(env[i])));}
      ctx.closePath();ctx.fill();}
    fillBand(e=>e.gLo,e=>e.gHi,"rgba(47,111,237,.12)");
    fillBand(e=>e.bLo,e=>e.bHi,"rgba(214,69,69,.12)");
    fillBand(e=>e.pLo,e=>e.pHi,"rgba(138,143,153,.08)");
  }
  function curve(fn,color,w,dash){ctx.strokeStyle=color;ctx.lineWidth=w;ctx.setLineDash(dash||[]);ctx.beginPath();for(let t=0;t<=tmax;t+=0.5){const x=X(t),y=Y(fn(t,p));t===0?ctx.moveTo(x,y):ctx.lineTo(x,y);}ctx.stroke();ctx.setLineDash([]);}
  curve(poolS,"rgba(138,143,153,.75)",2,[6,4]);
  curve(sBAT,getCSS('--bat'),2.6);
  curve(sGPS,getCSS('--gps'),2.6);
  ctx.font="12px sans-serif";ctx.textAlign="left";
  const lx=X(38),ly=Tp+8;
  ctx.fillStyle=getCSS('--gps');ctx.fillRect(lx,ly,14,3);ctx.fillStyle="#333";ctx.fillText("GPS"+(showUncertainty?" ±5–95%":""),lx+18,ly+4);
  ctx.fillStyle=getCSS('--bat');ctx.fillRect(lx,ly+16,14,3);ctx.fillStyle="#333";ctx.fillText("BAT"+(showUncertainty?" ±5–95%":""),lx+18,ly+20);
  ctx.fillStyle="rgba(138,143,153,.75)";ctx.fillRect(lx,ly+32,14,3);ctx.fillStyle="#333";ctx.fillText("Pooled",lx+18,ly+36);
}

// ---------- render ----------
function fmtM(x){return x===null?'<small>Not reached</small>':x.toFixed(1)+' <small>m</small>';}
function badge(el,ok,mid){el.textContent=ok?'OK':(mid?'close':'off');el.className='badge '+(ok?'b-good':(mid?'b-warn':'b-bad'));}

function hrMarkLeft(hr){return "calc("+Math.min(100,Math.max(0,hr/HRMAX*100))+"% - 1.5px)";}

function readElnInputs(){return{
  mixFav:+$("mixFav").value,mixInt:+$("mixInt").value,mixAdv:+$("mixAdv").value,
  batMosFav:+$("batMosFav").value,batMosInt:+$("batMosInt").value,batMosAdv:+$("batMosAdv").value,
  bat3Fav:+$("bat3Fav").value,bat3Int:+$("bat3Int").value,bat3Adv:+$("bat3Adv").value,
  gpsDurFav:+$("gpsDurFav").value,gpsDurInt:+$("gpsDurInt").value,gpsDurAdv:+$("gpsDurAdv").value,
  gpsNonDurableGain:+$("gpsNonDurableGain").value,batXtx:+$("batXtx").value,gpsXtx:+$("gpsXtx").value,
  benefitModel:$("benefitModel").value,
  txMonth:+($("txMonth")?.value||6),txMedian:+($("txMedian")?.value||16),txCure:+($("txCure")?.value||45)
};}
function readParams(){
  const base={bat:+$("bat").value,batc:+$("batc").value/100,batk:+$("batk").value,gpsc:+$("gpsc").value/100,gpsu:+$("gpsu").value,delay:+$("delay").value,xtx:+$("xtx").value/100,cens:+$("cens").value/100,osmode:"itt",mid:+$("mid").value,k:+$("k").value,fh:$("fhTest").checked,assumeStatus:$("assumeStatus").checked,zfut:+$("zfut").value,modelFamily:regalMode==="inverse"?"pooled":$("modelFamily").value,efficacyFamily:"durable",timingMedian:15.5,timingShape:.82,timingTail:.16,timingCens:.10,timingMid:28,timingK:.15};
  return withElnRuntime(base,readElnInputs());
}
function lockWrapFor(id){
  const el=$(id);if(!el)return null;
  if(id==="autofit")return $("autofitWrap")||el.closest("label");
  return el.closest(".ctrl")||el.closest("label");
}
function applySliderLock(id,reason){
  const el=$(id);if(!el)return;
  el.disabled=!!reason;
  const wrap=lockWrapFor(id);
  if(!wrap)return;
  wrap.classList.toggle("disabled",!!reason);
  wrap.classList.toggle("legacy-lock",!!reason);
  let note=wrap.querySelector(":scope > .lock-reason");
  if(reason){
    if(!note){note=document.createElement("small");note.className="lock-reason";wrap.appendChild(note);}
    note.hidden=false;note.textContent=reason;
  }else if(note){note.hidden=true;note.textContent="";}
}
function updateModelFamilyUI(p){
  const eln=p.modelFamily==="eln";
  const ctx={modelFamily:p.modelFamily,regalMode,benefitModel:p.benefitModel||$("benefitModel")?.value,autofit:!!$("autofit")?.checked};
  const lockIds=[...ELN_UNUSED_SLIDER_IDS,"autofit","gpsNonDurableGain"];
  for(const id of lockIds)applySliderLock(id,sliderLockReason(id,ctx));
  for(const id of [...ELN_INPUT_FIELDS,"benefitModel"]){
    if(id==="gpsNonDurableGain")continue;
    const el=$(id);if(el)el.disabled=!eln;
  }
  if($("elnInputs"))$("elnInputs").classList.toggle("is-inactive",!eln);
  const banner=$("legacyLockBanner");
  if(banner){
    if(eln){
      banner.hidden=false;
      banner.innerHTML="<b>ELN engine is active.</b> Faded BAT median / plateau, GPS plateau / residual mOS, pooled transplant %, and Weibull-k sliders are legacy pooled knobs and do not enter the score. Use the ELN mix, subgroup mOS / 3-year OS, durable shares, and arm-specific HCT inputs above. Onset delay, WCLFU, enrollment, family weights, HCT timing, and post-HCT survival stay live. The master sweep still writes the faded counterparts so switching to legacy pooled keeps a matching scenario.";
    }else if(regalMode==="inverse"){
      banner.hidden=false;
      banner.innerHTML="<b>Inverse solve is active.</b> BAT median, BAT plateau, and GPS residual mOS are derived (not free inputs). GPS cure, delay, WCLFU, enrollment, and pooled HCT stay live.";
    }else{
      banner.hidden=true;banner.textContent="";
    }
  }
}

function update(full){
  const light=!full&&(sliderDragging||masterSweepApplying);
  let p=readParams();
  updateModelFamilyUI(p);
  let noSol=null;
  if(regalMode==="inverse"){
    $("vBatCap").textContent=$("batcap").value+"%";
    if(!light){
      if(!inverseSolveApplying){requestInverseSolve(p);return;}
      p=readParams();
    }
  } else {
    const auto=$("autofit").checked;
    if(auto&&!light&&p.modelFamily!=="eln"){const r=autofitCure(p);if(r.sol===null)noSol=r.reason;else{p.gpsc=r.sol;$("gpsc").value=Math.round(r.sol*100);}}
  }
  $("vBat").textContent=p.bat.toFixed(1)+" m";$("vBatc").textContent=(p.batc*100).toFixed(0)+"% plateau · "+(sBAT(36,p)*100).toFixed(0)+"% 3yr OS";
  updateBatcSigmaBand(p);
  $("vGpsc").textContent=(p.gpsc*100).toFixed(0)+"%";$("vGpsu").textContent=p.gpsu.toFixed(1)+" m";
  $("vDelay").textContent=p.delay.toFixed(1)+" m";$("vMid").textContent=p.mid+" m";$("vK").textContent=p.k.toFixed(2);
  $("vXtx").textContent=(p.xtx*100).toFixed(0)+"%";$("vCens").textContent=(p.cens*100).toFixed(0)+"%";
  $("vBatk").textContent=p.batk.toFixed(2);$("vZfut").textContent=p.zfut.toFixed(2);
  $("testWeightStatus").textContent=p.fh?"Exploratory late-weighted FH(0,1) active":"Unstratified marginal log-rank active";

  scheduleDraw(p,light&&!masterSweepActive);
  renderBandMarkers();
  if(!light)scheduleBandSegments(p);

  if(noSol&&!light){
    $("oHRnum").textContent="—";$("oIAstatus").textContent="—";
    $("hrInterimMark").style.left="-99px";$("hrReadoutMark").style.left="-99px";
    $("oHRreadoutCtx").textContent="";$("oHRfootnote").textContent="";
    $("verdict").className="verdict v-none";
    $("verdict").textContent="NO SOLUTION: "+noSol+". (Same dead-end the DD hit with a 4-month delay — the assumed shape can't fit the data.)";
    ["oBatMed","oGpsMed","oPoolMed","oBatCr2","oGpsCr2","oPoolCr2","oBat3","oGps3","oRmst","o80","e1","e2","e3","e4","e5","pm"].forEach(i=>{const el=$(i);if(el)el.textContent="—";});$("oPower").textContent="";
    $("note").innerHTML=noteText();return;
  }

  const bm=medianOf(sBAT,p),gm=medianOf(sGPS,p),pmv=medianOf(poolS,p);
  $("oBatMed").innerHTML=fmtM(bm);$("oGpsMed").innerHTML=fmtM(gm);
  if($("oPoolMed"))$("oPoolMed").innerHTML=fmtM(pmv);
  $("oBat3").innerHTML=(sBAT(36,p)*100).toFixed(0)+' <small>%</small>';
  $("oGps3").innerHTML=(sGPS(36,p)*100).toFixed(0)+' <small>%</small>';
  if(!light)renderLeadTimeSensitivity(bm,gm,pmv);

  // RMST (48-mo horizon) + projected 80th event + significance/power check
  const dR=rmst(sGPS,p,48)-rmst(sBAT,p,48);
  $("oRmst").innerHTML=(dR>=0?'+':'')+dR.toFixed(1)+' <small>mo</small>';
  const cutoff=+$("cutoff").value; $("vCut").textContent=cutoff;
  const binding=$("mcFloor").checked;
  const gs=hrGaugeState(p,cutoff,light?60:110,light?12:undefined);
  const{t80,Tan,Dan}=gs;
  updateMasterSweepReadout(p,gs);
  if(EVENT80_CONFIRMED){
    $("o80").innerHTML='m'+T5.toFixed(0)+' <small>'+monthLabel(T5)+'</small> <span class="tag f" style="font-size:9px;vertical-align:1px">announced Oct 28, 2026 · exact death date not separately disclosed</span>';
  }else{
    const t10=t80Quantile(p,0.1,T4,light?60:110,light?12:undefined),t90=t80Quantile(p,0.9,T4,light?60:110,light?12:undefined);
    const statusMode=p.assumeStatus?'historical Aug &lt;80 sensitivity on':'confirmed 78-only mode';
    $("o80").innerHTML=(t80<=84?('~m'+t80.toFixed(1)):'&gt;m84')+' <small>'+monthLabel(t80)+'</small> <span class="tag m" style="font-size:9px;vertical-align:1px">predictive median · 80% interval '+fmtCalRange(t10,t90)+' · '+statusMode+'</span>';
  }
  if(!light){
    const thIA=analyzeLR(46,p).z, aFin=analyzeAtEventIndex(Tan,p,80),th80=aFin.z;
    const pStop=1-Phi(ZEFF-thIA);
    const pWin=integratedPointPwin(p,binding,cutoff);
    lastPointPwin=pWin;
    const t80Label=EVENT80_CONFIRMED
      ?("announced T80 m"+T5+(t80<=cutoff?" (by selected cutoff)":" (after selected cutoff)"))
      :("predictive median T80 ~m"+t80.toFixed(0)+(t80<=cutoff?" (by selected cutoff)":" (after selected cutoff)"));
    $("oPower").innerHTML="<b>Exact-80 score check</b>: "+t80Label+" · score D="+aFin.events.toFixed(0)+" · HR "+aFin.hr.toFixed(2)+" · log-rank Z="+th80.toFixed(2)+" · interim Z="+thIA.toFixed(2)+" (early-efficacy probability "+(100*pStop).toFixed(0)+"%) · <b style='color:"+(pWin>0.5?'var(--good)':'var(--bad)')+"'>T80-integrated point-family P(significant) = "+(100*pWin).toFixed(0)+"%</b> "+(binding?"<small>(conditioned on continuation)</small>":"<small>(informational IA; no continuation selection)</small>");
  }
  if(chartPinMonth!=null)showChartTip(chartPinMonth,p,true);
  if(!light)scheduleReadoutUpdate();
  const hrFin=gs.hrForFinal;
  // Interim HR line is a PH-equivalent translation of the modeled Z boundary.
  const hrIA=gs.hrInterim;
  $("oIAstatus").innerHTML=isNaN(hrIA)
    ?"—"
    :("<b>Model-implied interim HR <b>"+hrIA.toFixed(2)+"</b>.</b> The ≈0.547 line is a PH translation of the app’s assumed OBF Z boundary, not a disclosed HR. "+(gs.interimClearsFloor
      ?'<span class="ia-pass">This scenario does not cross the translated efficacy line.</span>'
      :'<span class="ia-warn">This scenario crosses the translated line despite the verified IDMC continuation</span>; the stopping implementation may have been non-binding or this scenario may overstate the interim effect (<a href="https://www.globenewswire.com/news-release/2025/01/23/3014244/0/en/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia.html" target="_blank" rel="noopener">Jan 2025 PR</a>).')+' <span class="tag m">interpretation</span>');
  $("hrInterim").style.left=(IFLOOR/HRMAX*100)+"%"; // 0.547 early-stop floor line
  $("hrInterimMark").style.left=isNaN(hrIA)?"-99px":hrMarkLeft(hrIA);
  // final readout row — 0.636 threshold only, no red hatch
  $("oHRreadoutCtx").textContent="@ m"+gs.Tan.toFixed(0)+" (~"+gs.Dan.toFixed(0)+" events)";
  $("oHRnum").innerHTML=isNaN(hrFin)
    ?"—"
    :("HR <b>"+hrFin.toFixed(2)+"</b> — "+(gs.finalClears
      ?'<span class="ia-pass">log-rank Z clears final boundary</span>'
      :'<span class="ia-fail">log-rank Z misses final boundary</span>'));
  $("hrThresh").style.left=(THRESH/HRMAX*100)+"%";
  $("hrReadoutMark").style.left=isNaN(hrFin)?"-99px":hrMarkLeft(hrFin);
  const foot=$("oHRfootnote");
  if(foot){
    let ft="Final verdict uses modeled log-rank Z &gt;2.01. HR 0.636 @ 80 events is the proportional-hazards design reference (<a href=\"https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/\" target=\"_blank\" rel=\"noopener\">Jamy &amp; Cicic 2025</a>). <span class=\"tag m\">Model output</span>";
    if(!isNaN(gs.hrM58)&&!gs.readoutSameAsM58){
      ft+=" For context: HR @ m58 was <b>"+gs.hrM58.toFixed(2)+"</b> — effect can strengthen after the interim.";
    }
    foot.innerHTML=ft;
  }
  const gn=$("hrGaugeNote");
  if(gn){
    gn.style.display="block";
    gn.innerHTML="<b>Two model translations:</b> interim OBF Z boundary translated to a PH-equivalent HR ≈0.547 (@ 60 events) vs final Z=2.01, with PH-equivalent HR 0.636 (@ 80 events; <a href=\"https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/\" target=\"_blank\" rel=\"noopener\">Jamy &amp; Cicic 2025</a>). "
      +(binding
        ?"Monte Carlo below uses <b>binding</b> interim — weights scenarios by P(IDMC continues)."
        :"Monte Carlo below uses <b>non-binding</b> interim — IA is informational only.");
  }

  if(!light){
  const ev1=timingEventsAt(T1,p),ev2=timingEventsAt(T2,p),ev3=timingEventsAt(T3,p),ev4=timingEventsAt(T4,p),ev5=timingEventsAt(T5,p);
  const ev4Conditioned=eventsAtStatusConditioned(T4,p);
  const statusLike=p.assumeStatus?Math.exp(statusLogLikelihood(p)):1;
  $("e1").textContent=ev1.toFixed(1);$("e2").textContent=ev2.toFixed(1);
  $("e3").innerHTML=ev3.toFixed(1)+' <span class="tag m" style="font-size:9px">model</span> · confirmed <b>78</b>';
  if($("e5"))$("e5").innerHTML=ev5.toFixed(1)+' <span class="tag m" style="font-size:9px">model</span> · announced <b>80</b>';
  $("e4").innerHTML=p.assumeStatus
    ?(ev4Conditioned.toFixed(1)+' <span class="tag m" style="font-size:9px">E[count | historical &lt;80]</span>')
    :'<span class="tag m" style="font-size:9px">historical sensitivity off · raw model '+ev4.toFixed(1)+'</span>';
  const ok1=Math.abs(ev1-E1)<=4,mid1=Math.abs(ev1-E1)<=8;
  const ok2=Math.abs(ev2-E2)<=3,mid2=Math.abs(ev2-E2)<=7;
  const ok3=Math.abs(ev3-E3)<=3,mid3=Math.abs(ev3-E3)<=7;
  const ok5=EVENT80_CONFIRMED?(Math.abs(ev5-E4)<=3):(true),mid5=EVENT80_CONFIRMED?(Math.abs(ev5-E4)<=7):(true);
  const ok4=!p.assumeStatus||statusLike>=0.05,mid4=!p.assumeStatus||statusLike>=0.01;
  badge($("b1"),ok1,mid1);badge($("b2"),ok2,mid2);badge($("b3"),ok3,mid3);
  if($("b5"))badge($("b5"),ok5,mid5);
  badge($("b4"),ok4,mid4);
  $("pm").innerHTML=fmtM(pmv);badge($("bpm"),true,false);
  $("fu36").textContent=(enrollCDF(T3-36,p.mid,p.k)*100).toFixed(0)+"%";

  const cons=ok1&&ok2&&ok3&&ok5&&ok4;
  const bioOk=isBiologicallyPlausible(p);
  const v=$("verdict");
  // Verdict uses the SAME readout HR (gs.hrForFinal) as the final gauge above, so "clears/misses" never contradicts the gauge.
  const vHr=hrFin,vClears=gs.finalClears;
  const iaTension=gs.interimWouldStop
    ?" Model-implied interim HR "+hrIA.toFixed(2)+" crosses the app’s PH-translated efficacy line despite the verified continuation; the binding status and actual interim HR are not public."
    :"";
  const fitLabel=EVENT80_CONFIRMED
    ?(p.assumeStatus?"announced 60/72/78/80 plus historical Aug <80 sensitivity":"announced 60/72/78/80")
    :(p.assumeStatus?"60/72/78 plus historical Aug <80 sensitivity":"confirmed 60/72/78 only");
  if(!cons){v.className="verdict v-none";v.textContent="Scenario does NOT adequately match "+fitLabel+". Timing pseudo-likelihood weighting is continuous; these badges are strict diagnostics, not hard model gates.";}
  else if(!bioOk){v.className="verdict v-ridge";v.textContent="Fits "+fitLabel+", but BAT mOS "+(bm===null?">240":bm.toFixed(1))+" m exceeds biological priors (>"+BAT_MED_CAP+" m). Median-path HR "+vHr.toFixed(2)+" is structurally possible on pooled counts but biologically rejected."+iaTension;}
  else if(vClears){v.className="verdict v-win";v.textContent="Fits "+fitLabel+"; exact-80 log-rank Z "+gs.zReadout.toFixed(2)+" clears the final Z="+ZFINAL.toFixed(2)+" boundary. HR "+vHr.toFixed(2)+" is descriptive; 0.636 is the proportional-hazards design reference, not the implemented verdict rule."+iaTension;}
  else{v.className="verdict v-lose";v.textContent="Fits "+fitLabel+" but exact-80 log-rank Z "+gs.zReadout.toFixed(2)+" misses the final Z="+ZFINAL.toFixed(2)+" boundary. HR "+vHr.toFixed(2)+" is descriptive; 0.636 is the proportional-hazards design reference."+iaTension;}
  $("note").innerHTML=noteText();
  }
}

function noteText(){
  return "<b>How to read this:</b> green strips are point-scenario diagnostics. The central Monte Carlo uses a separate finite-population timing likelihood and independent efficacy-family priors. Blue strips are assumption ranges unless explicitly sourced as reported confidence intervals. The actual arm split, ELN mix, HCT process, WCLFU and SAP strata are undisclosed. The Aug “approaching” toggle is a historical wording sensitivity (default off), superseded by the Oct 28 80th-event announcement.";
  /*
  return "Reading the strips: the <b>green lower strip</b> is the answer to ‘where does the timeline limit this input?’ — it's the set of values for this slider that still fit 60/72/78 events (<a href=\"https://www.globenewswire.com/news-release/2025/01/23/3014244/0/en/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia.html\" target=\"_blank\" rel=\"noopener\">60</a>, <a href=\"https://www.globenewswire.com/news-release/2025/12/29/3210926/0/en/SELLAS-Life-Sciences-Provides-Update-on-Pivotal-Phase-3-REGAL-Trial-of-Galinpepimut-S-GPS-in-Acute-Myeloid-Leukemia-AML.html\" target=\"_blank\" rel=\"noopener\">72</a>, <a href=\"https://www.globenewswire.com/news-release/2026/05/12/3293399/0/en/sellas-life-sciences-reports-first-quarter-2026-financial-results-and-provides-corporate-update.html\" target=\"_blank\" rel=\"noopener\">78</a>), holding your other sliders fixed — <b>event fit is mandatory</b>; GPS cure fraction is swept (inverse MC, cw35/cw42/cw50), not a free pick. Move one slider and watch the others' green windows shift: that coupling <em>is</em> the identification problem. The <b>blue upper strip</b> is the prior (1σ/2σ/3σ) from published data. "+
  "What the trajectory pins down: to yield only ~72–78 deaths of 126 by now, pooled survival runs well above historical CR2 (~8–11m, <a href=\"https://pubmed.ncbi.nlm.nih.gov/33661271/\" target=\"_blank\" rel=\"noopener\">Stahl 2021</a>). What it does NOT pin down: a no-effect world can still fit if BOTH arms share a ~28% long-survivor tail — try the ‘Ridge: null effect’ preset (HR≈1.00): it fits the anchors but requires BAT mOS ~24 m, above biological priors (&gt;15 m). That is <b>structurally possible on pooled counts, biologically rejected</b> — not equally plausible with biology-first worlds. The data span runs from HR 1.0 (non-credible null on the ridge) to ~0.15 (big effect); the arm split is unidentifiable (drag BAT with auto-fit on, watch HR swing). "+
  "Transplant &amp; censoring: eligibility is judged only at entry (<a href=\"https://clinicaltrials.gov/study/NCT04229979\" target=\"_blank\" rel=\"noopener\">NCT04229979</a>), so patients can be transplanted afterward. ‘Transplant after enrollment’ (ITT mode) adds a ~45%-cure tail to BOTH arms (<a href=\"https://pubmed.ncbi.nlm.nih.gov/?term=Forman+Rowe+myth+second+remission+acute+leukemia+adult\" target=\"_blank\" rel=\"noopener\">Forman &amp; Rowe 2013</a>) — it lifts BAT's 3-yr OS and pulls the HR toward 1.0. ‘Censoring/dropout’ lowers observed events, so true survival is worse than the raw counts imply (~15% in Ph2 GPS, <a href=\"https://www.onclive.com/view/maintenance-galinpepimut-s-appears-effective-and-safe-in-aml-in-second-cr\" target=\"_blank\" rel=\"noopener\">Brayer/OncLive</a>). "+
  "Red hatched zones = biologically IMPLAUSIBLE BAT profiles: median &gt;15m (above QUAZAR's CR1 placebo of 14.8m, <a href=\"https://www.nejm.org/doi/full/10.1056/NEJMoa2001094\" target=\"_blank\" rel=\"noopener\">QUAZAR NEJM</a>) or chemo-only tail &gt;18% (vs ~5–15% historical, <a href=\"https://haematologica.org/article/view/5781\" target=\"_blank\" rel=\"noopener\">Kurosawa</a>). Implausible, not impossible — transplant crossover can legitimately create a BAT tail. "+
  "Caveats: HR is an approximate log-rank/Pike estimate, not the stratified Cox; 3-yr OS is <span class=\"tag m\">model output</span> but only ~40% of patients have 36-mo follow-up; transplant-censoring's HR effect and differential dropout are not fully modeled.";
  */
}

// ---------- Monte Carlo (pseudo-likelihood-weighted model interval) ----------
function rn(){let u=0,v=0;while(!u)u=Math.random();while(!v)v=Math.random();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}
function mcDrawLimit(defaultN,key){
  const cfg=typeof window!=="undefined"?window.__SLS_MODEL_MC_DRAWS:null;
  const raw=cfg&&typeof cfg==="object"?cfg[key]:cfg;
  const n=Number(raw);
  return Number.isFinite(n)&&n>0?Math.floor(n):defaultN;
}
const SD={};CFG.forEach(c=>SD[c.field]=(c.sig.b1[1]-c.sig.b1[0])/2*c.sc);
function sampleField(f,mu,sdScale,normal,uniform){const c=CFG.find(x=>x.field===f);const scale=sdScale==null?1:sdScale;return truncatedNormal(mu,SD[f]*scale,c.min*c.sc,c.max*c.sc,normal||rn,uniform||Math.random);}
const MCFIELDS=["bat","batc","gpsc","gpsu","delay","xtx","cens","mid","k"];
function mcFieldSpecs(){return MCFIELDS.map(field=>{const u=REGAL_UNCERTAINTY[field];return{field,sd:u.sd,min:u.lo,max:u.hi,kind:u.kind,source:u.source};});}
function familyWeightPayload(){
  const ids={null:"familyWeightNull",ph:"familyWeightPh",delayed:"familyWeightDelayed",durable:"familyWeightDurable",responder:"familyWeightResponder"},out={};
  for(const [family,id] of Object.entries(ids))out[family]=Math.max(0,+($(id)?.value??EFFICACY_FAMILIES[family].weight*100));
  return out;
}
function elnMcPayload(){
  const centers=readElnInputs();
  const specs=Object.entries(ELN_UNCERTAINTY).map(([field,u])=>({field,kind:u.kind,sd:u.sd,min:u.lo,max:u.hi,source:u.source}));
  return{elnCenters:centers,elnSpecs:$("modelFamily").value==="eln"?specs:[],familyWeights:familyWeightPayload(),seed:0x51A5EED};
}
let regalMcWorker=null;
function cancelRegalMC(){
  if(regalMcWorker){regalMcWorker.terminate();regalMcWorker=null;}
  const btn=$("mcRun");if(btn)btn.disabled=false;
}
function finishRegalMC(worker){
  if(regalMcWorker!==worker)return false;
  worker.terminate();regalMcWorker=null;
  $("mcRun").disabled=false;
  return true;
}
function runMC(){
  cancelRegalMC();
  const mode=regalMode,ctr=readParams(),worker=createCalculationWorker();
  regalMcWorker=worker;$("mcRun").disabled=true;
  worker.onmessage=event=>{
    if(regalMcWorker!==worker)return;
    const data=event.data||{};
    if(data.type==="progress"){
      $("mcStatus").textContent=data.tried.toLocaleString()+" draws · "+data.usable.toLocaleString()+" usable · running in background…";
      return;
    }
    if(data.type==="error"){
      if(finishRegalMC(worker))$("mcStatus").textContent="Monte Carlo failed: "+data.message;
      return;
    }
    if(data.type!=="done"||!finishRegalMC(worker))return;
    renderMC(data.acc,data.tried);
    if(data.mode==="inverse"&&data.acc.length>=80){
      const qf=(field,q)=>weightedQuantile(data.acc,field,q);
      $("mcStats").innerHTML+=' &nbsp;·&nbsp; implied GPS residual median '+qf("gpsu",0.5).toFixed(1)+'m ['+qf("gpsu",0.05).toFixed(1)+', '+qf("gpsu",0.95).toFixed(1)+']';
    }
  };
  worker.onerror=event=>{
    if(finishRegalMC(worker))$("mcStatus").textContent="Monte Carlo failed: "+(event.message||"worker error");
  };
  const specs=mcFieldSpecs();
  worker.postMessage({
    mode,ctr,binding:$("mcFloor").checked,cutoff:+$("cutoff").value,specs,...elnMcPayload(),
    maxDraws:mcDrawLimit(mode==="inverse"?80000:220000,mode==="inverse"?"inverse":"regal"),
    timeLimitMs:mode==="inverse"?4000:3600,baseCap:+$("batcap").value,gpscSd:SD.gpsc||0.08
  });
}
function renderMC(acc,tried){
  acc.sort((a,b)=>a.hr-b.hr);const n=acc.length;
  if(n<80){$("mcStatus").textContent=n+" usable draws — widen priors or loosen the floor";$("mcStats").textContent="";$("mcHist").innerHTML="";return;}
  let W=0,W2=0,WP=0,W35=0,Wreach=0,Wfit=0,Werr=0;
  for(const x of acc){W+=x.w;W2+=x.w*x.w;WP+=x.w*x.pw;if(x.hr<0.35)W35+=x.w;if(x.reached)Wreach+=x.w;if(x.fit)Wfit+=x.w;Werr+=x.w*(x.fitErr||0);}
  const ESS=W*W/W2, win=WP/W;
  function wq(q){let c=0;const t=q*W;for(let i=0;i<n;i++){c+=acc[i].w;if(c>=t)return acc[i].hr;}return acc[n-1].hr;}
  const med=wq(0.5),lo=wq(0.05),hi=wq(0.95);
  lastMcPwin=win;
  lastMcMeta={binding:$("mcFloor").checked,fh:$("fhTest").checked,cutoff:+$("cutoff").value,modelFamily:$("modelFamily").value,label:"Finite-population pseudo-likelihood-weighted 90% model interval · five-family average (includes null prior; not durable-only BAG) · exact-80 score · "+($("mcFloor").checked?"continuation-conditioned":"informational IA")};
  $("mcStatus").textContent=tried.toLocaleString()+" draws · effective N ≈ "+Math.round(ESS).toLocaleString()+" · "+(100*Wreach/W).toFixed(0)+"% reach 80th event by cutoff";
  const familySlice=id=>{const rows=acc.filter(x=>x.family===id),fw=rows.reduce((s,x)=>s+x.w,0),fp=rows.reduce((s,x)=>s+x.w*x.pw,0);return{fw,pSig:fw?fp/fw:NaN};};
  const durableSlice=familySlice("durable"),responderSlice=familySlice("responder");
  const byFamily=Object.keys(EFFICACY_FAMILIES).map(id=>{const sl=familySlice(id);return sl.fw?'<b>'+EFFICACY_FAMILIES[id].label+':</b> P(sig) '+(100*sl.pSig).toFixed(0)+'% / P(fail) '+(100*(1-sl.pSig)).toFixed(0)+'% ('+(100*sl.fw/W).toFixed(0)+'% conditioned mass)':'';}).filter(Boolean).join(' · ');
  const belief=Number.isFinite(durableSlice.pSig)||Number.isFinite(responderSlice.pSig)
    ?' The headline mixes five configured priors (default 20% each, including null) — not the durable Best Available Guess.'+(Number.isFinite(durableSlice.pSig)?' If you still believe durable GPS, that slice is '+(100*durableSlice.pSig).toFixed(0)+'%.':'')+(Number.isFinite(responderSlice.pSig)?' Leaky/responder is '+(100*responderSlice.pSig).toFixed(0)+'%.':'')
    :'';
  $("mcStats").innerHTML="Five-family-averaged P(significant at exactly 80 deaths) = <span style='color:"+(win>0.5?"var(--good)":"var(--bad)")+"'>"+(100*win).toFixed(0)+"%</span> · P(failure)="+(100*(1-win)).toFixed(0)+"% &nbsp;·&nbsp; median HR "+med.toFixed(2)+" &nbsp;·&nbsp; 90% model interval ["+lo.toFixed(2)+", "+hi.toFixed(2)+"] &nbsp;·&nbsp; exact score D="+Math.round(acc.reduce((s,x)=>s+(x.scoreEvents||80)*x.w,0)/W)+" &nbsp;·&nbsp; strict-fit weight "+(100*Wfit/W).toFixed(0)+"% · timing-anchor RMSE "+(Werr/W).toFixed(1)+" events<br><span style='color:var(--muted);font-weight:400'>"+byFamily+"<br>Finite-population multinomial pseudo-likelihood weights timing nuisance only; efficacy-family probabilities remain configured priors."+belief+" Endpoint reach is separate.</span>";
  // Dynamic lower bound so bullish/cw/high-cure scenarios (HR well below 0.30) still render full bars & on-screen markers.
  const HIST_HI=1.05;
  const loBound=Math.min(0.10,Math.floor(Math.min(lo,acc[0].hr)*20)/20);
  const span=HIST_HI-loBound;
  const histX=v=>Math.max(0,Math.min(100,(v-loBound)/span*100));
  const bins=[];for(let b=loBound;b<HIST_HI-1e-9;b+=0.05){let c=0,wp=0;for(const x of acc)if(x.hr>=b&&x.hr<b+0.05){c+=x.w;wp+=x.w*x.pw;}bins.push([b,100*c/W,c>0?wp/c:0]);}
  const maxp=Math.max.apply(null,bins.map(x=>x[1]).concat([1]));
  let h='<div class="mc-hist-wrap"><div class="mc-hist-bars">';
  bins.forEach(function(bp){const b=bp[0],pc=bp[1],binWin=bp[2],col=binWin>=0.5?"var(--good)":"var(--bad)";
    h+='<div title="HR '+b.toFixed(2)+'–'+(b+0.05).toFixed(2)+': '+pc.toFixed(1)+'% weight · mean P(significant) '+(100*binWin).toFixed(0)+'%" style="flex:1;height:'+(pc/maxp*100).toFixed(1)+'%;background:'+col+';border-radius:2px 2px 0 0;min-height:'+(pc>0?2:0)+'px"></div>';});
  h+='</div><div class="mc-hist-markers">';
  h+='<div class="mc-hist-marker lo" style="left:'+histX(lo).toFixed(1)+'%" title="5th pct"></div>';
  h+='<div class="mc-hist-marker med" style="left:'+histX(med).toFixed(1)+'%" title="median"></div>';
  h+='<div class="mc-hist-marker hi" style="left:'+histX(hi).toFixed(1)+'%" title="95th pct"></div>';
  h+='</div></div><div class="mc-hist-axis">';
  bins.forEach(function(bp){h+='<div>'+((Math.round(bp[0]*100))%10===0?bp[0].toFixed(1):"")+'</div>';});
  h+='</div><div class="mc-hist-caption">Green = HR bin with mean P(significant) ≥50%; red = lower. HR 0.636 is only the proportional-hazards design reference. Bar height = % model weight. <b>Markers:</b> 5th '+lo.toFixed(2)+' · median '+med.toFixed(2)+' · 95th '+hi.toFixed(2)+'</div>';
  $("mcHist").innerHTML=h;
  if(panelOpen("panelModelTables"))renderModelTables();
}

// ---------- presets (every slider set) ----------
// Best Available Guess: biology-first ELN durable-family point (exact-80 HR ~0.75 / Z ~1.31).
// gpsu is step-aligned (0.1). Historical Aug <80 @ m66 sensitivity remains available but default-off.
const P=REGAL_PRESETS;
const INV=INVERSE_PRESETS;
const ELN_INPUT_FIELDS=["mixFav","mixInt","mixAdv","batMosFav","batMosInt","batMosAdv","bat3Fav","bat3Int","bat3Adv","gpsDurFav","gpsDurInt","gpsDurAdv","gpsNonDurableGain","batXtx","gpsXtx","txMonth","txMedian","txCure"];
function writeElnInputs(nameOrValues){
  const e=typeof nameOrValues==="string"?(ELN_PRESETS[nameOrValues]||DEFAULT_ELN):(nameOrValues||DEFAULT_ELN);
  for(const id of ELN_INPUT_FIELDS){
    const el=$(id);if(!el||e[id]==null)continue;
    const minAttr=el.getAttribute("min"),maxAttr=el.getAttribute("max"),stepAttr=el.getAttribute("step");
    const min=minAttr==null||minAttr===""?-Infinity:+minAttr,max=maxAttr==null||maxAttr===""?Infinity:+maxAttr,step=+stepAttr||0;
    let value=Math.max(min,Math.min(max,+e[id]));
    if(step&&Number.isFinite(min))value=min+Math.round((value-min)/step)*step;
    el.value=String(Math.max(min,Math.min(max,Math.round(value*1e6)/1e6)));
  }
  if($("benefitModel"))$("benefitModel").value=e.benefitModel==="leaky"?"leaky":"durable";
}
const MASTER_PRESET_POS={critique:25,moderate:50,best:75,bull:100};
const MASTER_FIELDS=["bat","batc","gpsc","gpsu","delay","xtx","cens","mid","k","batk"];
function masterSweepStage(value){
  const v=+value;
  const exact=MASTER_SWEEP_STOPS.find(point=>Math.abs(point.at-v)<0.01);
  if(exact)return exact.label;
  const hi=MASTER_SWEEP_STOPS.findIndex(point=>point.at>v),a=MASTER_SWEEP_STOPS[hi-1],b=MASTER_SWEEP_STOPS[hi];
  return a.label+" → "+b.label;
}
/** Writes every master-sweep axis, including ELN-unused pooled sliders.
 *  Disabled fields are still updated so switching to legacy pooled keeps a matching counterpart. */
function writeMasterSweepSliders(q){
  const set=(id,value)=>{
    const el=$(id);if(!el)return;
    const minAttr=el.getAttribute("min"),maxAttr=el.getAttribute("max"),stepAttr=el.getAttribute("step");
    const min=minAttr==null||minAttr===""?-Infinity:+minAttr,max=maxAttr==null||maxAttr===""?Infinity:+maxAttr,step=+stepAttr||0;
    let next=Math.max(min,Math.min(max,+value));
    if(step&&Number.isFinite(min))next=min+Math.round((next-min)/step)*step;
    el.value=String(Math.max(min,Math.min(max,Math.round(next*10000)/10000)));
  };
  set("bat",q.bat);set("batc",q.batc);set("gpsc",q.gpsc);set("gpsu",q.gpsu);
  set("delay",q.delay);set("xtx",q.xtx);set("cens",q.cens);set("mid",q.mid);set("k",q.k);
  if($("batk"))$("batk").value=String(q.batk!=null?q.batk:1);
  if(q.auto!=null)$("autofit").checked=!!q.auto;
}
function updateMasterSweepReadout(p,gs){
  const value=+$("masterSweep").value;
  $("masterSweepLabel").textContent=masterSweepActive?masterSweepStage(value):"Custom controls";
  $("masterSweepHr").textContent=Number.isFinite(gs.hrForFinal)?gs.hrForFinal.toFixed(2):"—";
  const hardFit=passesVerdict(p)&&isBiologicallyPlausible(p);
  $("masterSweepFit").textContent=hardFit?(EVENT80_CONFIRMED?"60/72/78/80 fit ✓":"60/72/78 fit ✓"):"constraint edge exceeded";
  $("masterSweepFit").className=hardFit?"master-fit-ok":"master-fit-bad";
  const desc=$("masterSweepStateDescription");
  if(desc){
    const family=p.modelFamily==="eln"?"ELN-explicit":"legacy pooled";
    const effect=p.modelFamily==="eln"?(p.benefitModel==="leaky"?"leaky non-durable benefit":"durable responders only"):"homogeneous arm curves";
    const mix=p.modelFamily==="eln"?" · ELN mix "+[p.elnMix.fav,p.elnMix.int,p.elnMix.adv].map(x=>(x*100).toFixed(0)+"%").join(" / "):"";
    desc.textContent="Current state: "+family+" · "+effect+mix+" · exact-80 model HR "+(Number.isFinite(gs.hrForFinal)?gs.hrForFinal.toFixed(2):"—")+".";
  }
}
function setMasterSweepActive(active){
  masterSweepActive=!!active;
  const panel=$("masterSweepPanel");if(panel)panel.classList.toggle("is-inactive",!masterSweepActive);
  if(!masterSweepActive){
    if(masterSweepRaf){cancelAnimationFrame(masterSweepRaf);masterSweepRaf=null;}
    masterSweepBaseline=null;
  }
}
function syncMasterSweepToPreset(name){
  const position=MASTER_PRESET_POS[name];
  if(position==null){setMasterSweepActive(false);return;}
  $("masterSweep").value=String(position);
  masterSweepLastValue=position;masterSweepBaseline=null;
  setMasterSweepActive(true);
}
function scheduleMasterSweepUpdate(){
  lastMcPwin=null;clearRegalMCOutput("master scenario changed — click Run");
  cancelTornado("master scenario changed — recompute");cancelReadoutWorker();cancelAnalysisWorkers();cancelInverseSolve();
  if(masterSweepRaf)return;
  masterSweepRaf=requestAnimationFrame(()=>{
    masterSweepRaf=null;masterSweepApplying=true;
    try{update(false);}finally{masterSweepApplying=false;}
  });
}
function applyMasterSweep(value){
  if(regalMode!=="forward")setRegalMode("forward");
  clearTimeout(bandsSegTimer);bandsSegTimer=null;cancelBandSegmentsWorker();
  const v=Math.max(0,Math.min(100,+value));
  if(!masterSweepBaseline){
    masterSweepBaseline={
      q:{...Object.fromEntries(MASTER_FIELDS.map(id=>[id,+$(id).value])),auto:$("autofit").checked},
      eln:readElnInputs(),
      modelFamily:$("modelFamily").value,
      anchorValue:masterSweepLastValue
    };
  }
  const swept=masterSweepFromBaseline(v,masterSweepBaseline.anchorValue,masterSweepBaseline,P,ELN_PRESETS);
  writeMasterSweepSliders(swept.q);
  if(swept.modelFamily==="eln")writeElnInputs(swept.eln);
  $("modelFamily").value=swept.modelFamily;
  masterSweepLastValue=v;
  activeRegalPreset=null;
  setMasterSweepActive(true);refreshRegalPresetHighlight();
  if(!showUncertainty){showUncertainty=true;$("showUncertainty").checked=true;}
  scheduleMasterSweepUpdate();
}
/** Write forward-preset slider fields with step snapping so range inputs cannot drift. */
function writeRegalPresetSliders(q){
  const set=(id,val,step)=>{
    const el=$(id);if(!el)return;
    const s=step!=null?step:(+el.step||1);
    const snapped=Math.round(val/s)*s;
    const decimals=s>0&&s<1?Math.max(0,Math.ceil(-Math.log10(s)-1e-12)):0;
    el.value=decimals?snapped.toFixed(decimals):String(Math.round(snapped));
  };
  set("bat",q.bat,0.1);set("batc",q.batc,1);set("gpsc",q.gpsc,1);set("gpsu",q.gpsu,0.1);
  set("delay",q.delay,0.5);set("mid",q.mid,1);set("k",q.k,0.01);
  $("autofit").checked=!!q.auto;
  set("xtx",q.xtx!=null?q.xtx:0,1);set("cens",q.cens!=null?q.cens:0,1);
  if(q.mcFloor!=null)$("mcFloor").checked=!!q.mcFloor;
  // Method knobs are not in P[] but must not silently differ from the preset path.
  if($("batk"))$("batk").value=String(q.batk!=null?q.batk:1);
}
function regalPresetMatches(name){
  const q=P[name];if(!q)return false;
  const p=readParams(),e=ELN_PRESETS[name]||DEFAULT_ELN,ui=readElnInputs();
  const xt=q.xtx!=null?q.xtx:0,ce=q.cens!=null?q.cens:0;
  return p.bat===q.bat&&Math.round(p.batc*100)===q.batc&&Math.round(p.gpsc*100)===q.gpsc
    &&p.gpsu===q.gpsu&&p.delay===q.delay&&p.mid===q.mid&&Math.abs(p.k-q.k)<1e-9
    &&Math.abs(p.batk-(q.batk!=null?q.batk:1))<1e-9
    &&Math.round(p.xtx*100)===xt&&Math.round(p.cens*100)===ce
    &&!$("autofit").checked===!q.auto
    &&(q.mcFloor==null||!!$("mcFloor").checked===!!q.mcFloor)
    &&$("modelFamily").value==="eln"
    &&ELN_INPUT_FIELDS.every(id=>Math.abs((+ui[id]||0)-(+e[id]||0))<1e-6)
    &&ui.benefitModel===(e.benefitModel||"durable");
}
/** Clear sticky Best/… highlight once the user (or a stale hash) moves off the preset. */
function syncRegalPresetMarker(){
  if(regalMode!=="forward"||!activeRegalPreset||!P[activeRegalPreset])return;
  if(!regalPresetMatches(activeRegalPreset)){
    activeRegalPreset=null;
    refreshRegalPresetHighlight();
  }
}
function applyRegalPreset(name,q){
  lastMcPwin=null; // preset changes params → invalidate cached MC P(win)
  clearRegalMCOutput("preset changed — click Run");
  q=q||P[name];
  if(!q)return;
  activeRegalPreset=name;
  writeRegalPresetSliders(q);
  writeElnInputs(name);
  if($("modelFamily"))$("modelFamily").value="eln";
  // Range inputs can coerce; force any field that still disagrees with the preset table.
  const expect=paramsFromPresetQ(q);
  const got=readParams();
  if(got.bat!==expect.bat)$("bat").value=String(expect.bat);
  if(Math.abs(got.batk-expect.batk)>1e-9)$("batk").value=String(expect.batk);
  if(Math.round(got.batc*100)!==Math.round(expect.batc*100))$("batc").value=String(Math.round(expect.batc*100));
  if(Math.round(got.gpsc*100)!==Math.round(expect.gpsc*100))$("gpsc").value=String(Math.round(expect.gpsc*100));
  if(got.gpsu!==expect.gpsu)$("gpsu").value=(Math.round(expect.gpsu*2)/2).toFixed(1);
  if(got.delay!==expect.delay)$("delay").value=String(expect.delay);
  if(got.mid!==expect.mid)$("mid").value=String(expect.mid);
  if(Math.abs(got.k-expect.k)>1e-9)$("k").value=String(expect.k);
  syncMasterSweepToPreset(name);
  // Lead-time is display-only sensitivity; presets reset to a sensible default (does not affect event fit).
  if($("irm_lead"))$("irm_lead").value=String(q.irm_lead!=null?q.irm_lead:DEFAULT_IRM_LEAD);
  if(regalMode==="inverse")setRegalMode("forward");
  else{refreshRegalPresetHighlight();update();}
}
function applyInversePreset(name,q){
  lastMcPwin=null; // preset changes params → invalidate cached MC P(win)
  clearRegalMCOutput("preset changed — click Run");
  q=q||INV[name];activeInvPreset=name;
  $("gpsc").value=q.gpsc;$("batcap").value=q.batcap;
  $("delay").value=q.delay;$("mid").value=q.mid;$("k").value=q.k;
  $("xtx").value=q.xtx!=null?q.xtx:0;$("cens").value=q.cens!=null?q.cens:0;
  if(q.mcFloor!=null)$("mcFloor").checked=!!q.mcFloor;
  if($("irm_lead"))$("irm_lead").value=String(q.irm_lead!=null?q.irm_lead:DEFAULT_IRM_LEAD);
  setMasterSweepActive(false);
  if($("modelFamily"))$("modelFamily").value="pooled";
  setRegalMode("inverse");
}
document.querySelectorAll("button[data-preset]").forEach(b=>b.onclick=()=>applyRegalPreset(b.dataset.preset));
document.querySelectorAll("button[data-inv]").forEach(b=>b.onclick=()=>applyInversePreset(b.dataset.inv));

["bat","batc","gpsc","gpsu","delay","xtx","cens","mid","k","cutoff","batk","zfut","fhTest","autofit","batcap","modelFamily","benefitModel","familyWeightNull","familyWeightPh","familyWeightDelayed","familyWeightDurable","familyWeightResponder",...ELN_INPUT_FIELDS].forEach(id=>{
  const el=$(id);if(!el)return;
  el.addEventListener("input",()=>{if(MASTER_FIELDS.includes(id)||ELN_INPUT_FIELDS.includes(id)||id==="batk"||id==="autofit"||id==="modelFamily"||id==="benefitModel")setMasterSweepActive(false);syncRegalPresetMarker();scheduleUpdate();});
});
on("masterSweep","input",function(){applyMasterSweep(this.value);});
on("masterSweep","change",function(){masterSweepApplying=true;try{updateNow(true);}finally{masterSweepApplying=false;}});
on("mcRun","click",function(){
  $("mcStatus").textContent="starting background simulation…";
  runMC();
});
on("mcNeutral","click",function(){applyRegalPreset("best");$("mcStatus").textContent="Best Available Guess priors set — click Run";});

// ================= SHAREABLE URL STATE (#1) =================
function captureState(){
  if(regalMode==="forward")syncRegalPresetMarker();
  return{v:5,tab:activeTab,regalMode,activeRegalPreset,activeInvPreset,activeSlsPreset,activeValPreset,
    gps:{bat:+$("bat").value,batc:+$("batc").value,batk:+$("batk").value,gpsc:+$("gpsc").value,gpsu:+$("gpsu").value,delay:+$("delay").value,xtx:+$("xtx").value,cens:+$("cens").value,mid:+$("mid").value,k:+$("k").value,batcap:+$("batcap").value,autofit:$("autofit").checked,fhTest:$("fhTest").checked,zfut:+$("zfut").value,mcFloor:$("mcFloor").checked,assumeStatus:$("assumeStatus").checked,cutoff:+$("cutoff").value,modelFamily:$("modelFamily").value,efficacyFamily:"average",timingMedian:15.5,timingShape:.82,timingTail:.16,timingCens:.10,timingMid:28,timingK:.15,...Object.fromEntries(Object.entries({familyWeightNull:"null",familyWeightPh:"ph",familyWeightDelayed:"delayed",familyWeightDurable:"durable",familyWeightResponder:"responder"}).map(([field,family])=>[field,+($(field)?.value??EFFICACY_FAMILIES[family].weight*100)])),...readElnInputs()},
    sls:{sls_os:+$("sls_os").value,sls_bench:+$("sls_bench").value,sls_orr:+$("sls_orr").value,fl_base:+$("fl_base").value,fl_sls:+$("fl_sls").value,tp_base:+$("tp_base").value,tp_sls:+$("tp_sls").value,sls_flev:+$("sls_flev").value},
    val:{v_cr2:+$("v_cr2").value,v_cr1:+$("v_cr1").value,v_gpen:+$("v_gpen").value,v_gprice:+$("v_gprice").value,v_gyears:+$("v_gyears").value,v_flpool:+$("v_flpool").value,v_rrpool:+$("v_rrpool").value,v_spen:+$("v_spen").value,v_sprice:+$("v_sprice").value,v_syears:+$("v_syears").value,v_platform:+$("v_platform").value,v_mult:+$("v_mult").value,v_shares:+$("v_shares").value,v_cash:+$("v_cash").value,v_riskadj:$("v_riskadj").checked,v_pgps:+$("v_pgps").value,v_psls:+$("v_psls").value},
    ui:{showUncertainty,irm_lead:+$("irm_lead").value,bf_e58:+$("bf_e58").value,bf_cure:+$("bf_cure").value,explainLvl:curLvl}};
}
function encodeStateToHash(){return buildShareHash(captureState());}
const GPS_SHARE_KEYS=["bat","batc","batk","gpsc","gpsu","delay","xtx","cens","mid","k","batcap","zfut","cutoff","modelFamily","timingMedian","timingShape","timingTail","timingCens","timingMid","timingK","familyWeightNull","familyWeightPh","familyWeightDelayed","familyWeightDurable","familyWeightResponder",...ELN_INPUT_FIELDS,"benefitModel"];
const SLS_SHARE_KEYS=["sls_os","sls_bench","sls_orr","fl_base","fl_sls","tp_base","tp_sls","sls_flev"];
const VAL_SHARE_KEYS=["v_cr2","v_cr1","v_gpen","v_gprice","v_gyears","v_flpool","v_rrpool","v_spen","v_sprice","v_syears","v_platform","v_mult","v_shares","v_cash","v_pgps","v_psls"];
function applySliderValues(ids,block){
  if(!block)return;
  for(const id of ids){if(block[id]==null)continue;const el=$(id);if(el)el.value=block[id];}
}
function applyState(s){
  if(!s||![1,2,3,4,5].includes(s.v))return false;
  restoringState=true;lastMcPwin=null; // restoring a shared state changes params → invalidate cached MC P(win)
  clearRegalMCOutput("state restored — click Run");
  try{
    if(Object.prototype.hasOwnProperty.call(s,"activeRegalPreset"))activeRegalPreset=s.activeRegalPreset;
    activeInvPreset=s.activeInvPreset||activeInvPreset;
    activeSlsPreset=s.activeSlsPreset||activeSlsPreset;activeValPreset=s.activeValPreset||activeValPreset;
    applySliderValues(GPS_SHARE_KEYS,s.gps);
    if(s.gps){if(s.gps.autofit!=null)$("autofit").checked=s.gps.autofit;if(s.gps.fhTest!=null)$("fhTest").checked=s.gps.fhTest;if(s.gps.mcFloor!=null)$("mcFloor").checked=s.gps.mcFloor;if(s.gps.assumeStatus!=null)$("assumeStatus").checked=s.gps.assumeStatus;}
    applySliderValues(SLS_SHARE_KEYS,s.sls);
    applySliderValues(VAL_SHARE_KEYS,s.val);
    if(s.val&&s.val.v_riskadj!=null&&$("v_riskadj"))$("v_riskadj").checked=!!s.val.v_riskadj;
    if(s.ui){if(s.ui.showUncertainty!=null){showUncertainty=s.ui.showUncertainty;$("showUncertainty").checked=showUncertainty;}if(s.ui.irm_lead!=null)$("irm_lead").value=s.ui.irm_lead;if(s.ui.bf_e58!=null)$("bf_e58").value=s.ui.bf_e58;if(s.ui.bf_cure!=null)$("bf_cure").value=s.ui.bf_cure;if(s.ui.explainLvl)curLvl=s.ui.explainLvl;}
    // Named REGAL presets are source of truth for survival sliders. Stale share-hash
    // deltas (e.g. old gpsu after P.best recalibration) must not keep ★ selected
    // while drawing a non-fitting scenario.
    const mode=s.regalMode||"forward";
    if(mode==="inverse"){
      if(s.activeInvPreset&&INV[s.activeInvPreset]){
        const iq=INV[s.activeInvPreset];
        $("gpsc").value=iq.gpsc;$("batcap").value=iq.batcap;
        $("delay").value=iq.delay;$("mid").value=iq.mid;$("k").value=iq.k;
        $("xtx").value=iq.xtx!=null?iq.xtx:0;$("cens").value=iq.cens!=null?iq.cens:0;
        if(iq.mcFloor!=null)$("mcFloor").checked=!!iq.mcFloor;
      }
      setRegalMode("inverse");
    }else{
      if(activeRegalPreset==="bind"||activeRegalPreset==="nonbind"){
        writeRegalPresetSliders(P.best);
        writeElnInputs("best");
        $("mcFloor").checked=activeRegalPreset==="bind";
        activeRegalPreset="best";
      }else if(activeRegalPreset&&P[activeRegalPreset]){writeRegalPresetSliders(P[activeRegalPreset]);writeElnInputs(activeRegalPreset);}
      syncMasterSweepToPreset(activeRegalPreset);
      if(regalMode!=="forward")setRegalMode("forward");
      else{refreshRegalPresetHighlight();updateNow();}
    }
    highlightPresets("button[data-sls]","sls",activeSlsPreset);highlightPresets("button[data-val]","val",activeValPreset);
    tabsRendered.gps=true;
    if(s.sls)tabsDirty.sls009=true;
    if(s.val)tabsDirty.value=true;
    if(s.tab)switchTab(s.tab);
    else if(s.ui&&s.ui.explainLvl){curLvl=s.ui.explainLvl;renderTab("explain",true);}
    updateNow();
  }finally{restoringState=false;}
  return true;
}
function restoreFromHash(){
  if(!hasShareHash(location.hash))return false;
  const s=decodeShareHash(location.hash);
  if(!s){console.warn("Could not restore state from URL: unrecognized or corrupt hash");showToast("Share link hash invalid — using defaults");history.replaceState(null,"",location.pathname+location.search);return false;}
  try{return applyState(s);}catch(e){console.warn("Could not restore state from URL",e);showToast("Share link hash invalid — using defaults");history.replaceState(null,"",location.pathname+location.search);return false;}
}
function showToast(msg){let t=document.querySelector(".toast");if(!t){t=document.createElement("div");t.className="toast";document.body.appendChild(t);}t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2200);}
function updateHashQuiet(){if(restoringState)return;const nh=encodeStateToHash();if(location.hash!==nh)history.replaceState(null,"",location.pathname+location.search+nh);}
onClick("btnShare",()=>{const url=location.origin+location.pathname+encodeStateToHash();navigator.clipboard.writeText(url).then(()=>showToast("Link copied — fully client-side, no server storage")).catch(()=>{prompt("Copy this link:",url);});updateHashQuiet();});
onClick("btnPrint",()=>{updatePrintSummary();window.print();});
onChange("showUncertainty",function(){showUncertainty=this.checked;deferWithLoading(()=>updateNow(true),"Computing uncertainty bands…");});

function paramsFromPreset(name,q,mode){
  return paramsFromPresetPure(name,q,mode,P,INV);
}

// ================= TORNADO (#2) =================
let tornadoWorker=null;
function cancelTornado(msg){
  if(tornadoWorker){tornadoWorker.terminate();tornadoWorker=null;}
  const btn=$("tornadoRun");if(btn)btn.disabled=false;
  if(msg&&$("tornadoStatus"))$("tornadoStatus").textContent=msg;
}
function renderTornado(basePw,baseHr,results){
  results.sort((a,b)=>Math.max(Math.abs(a.lo),Math.abs(a.hi))-Math.max(Math.abs(b.lo),Math.abs(b.hi))).reverse();
  const maxD=Math.max(0.01,...results.flatMap(r=>[Math.abs(r.lo),Math.abs(r.hi)]));
  let h='<div style="font-size:12px;margin-bottom:6px">Baseline P(win)='+(100*basePw).toFixed(0)+'%, HR='+baseHr.toFixed(2)+'</div>';
  results.forEach(r=>{
    const loW=Math.abs(r.lo)/maxD*45,hiW=Math.abs(r.hi)/maxD*45;
    h+='<div class="tornado-row"><div class="tornado-lbl">'+r.lbl+'</div><div class="tornado-bar">';
    if(r.lo<0)h+='<div class="neg" style="width:'+loW+'%"></div>';
    if(r.hi>0)h+='<div class="pos" style="width:'+hiW+'%"></div>';
    h+='</div><div class="tornado-val">'+(r.lo*100).toFixed(0)+' / +'+(r.hi*100).toFixed(0)+'pp</div></div>';
  });
  $("tornadoChart").innerHTML=h;
}
function runTornado(){
  cancelTornado();
  const base=readParams(),worker=createCalculationWorker();
  tornadoWorker=worker;$("tornadoStatus").textContent="starting background calculation…";$("tornadoRun").disabled=true;
  worker.onmessage=event=>{
    if(tornadoWorker!==worker)return;
    const data=event.data||{};
    if(data.type==="tornadoProgress"){
      if(data.results&&data.results.length)renderTornado(data.basePw,data.baseHr,data.results);
      $("tornadoStatus").textContent=data.completed+"/"+data.total+" sensitivities · "+data.label+" · running in background…";
      return;
    }
    if(data.type==="error"){
      cancelTornado();$("tornadoStatus").textContent="Tornado failed: "+data.message;return;
    }
    if(data.type!=="done")return;
    tornadoWorker=null;worker.terminate();$("tornadoRun").disabled=false;
    renderTornado(data.basePw,data.baseHr,data.results);$("tornadoStatus").textContent="done";
  };
  worker.onerror=event=>{if(tornadoWorker!==worker)return;cancelTornado();$("tornadoStatus").textContent="Tornado failed: "+(event.message||"worker error");};
  const specs=mcFieldSpecs();
  const tornadoSpecs=[
    {lbl:"GPS cure",field:"gpsc",pct:0.20},
    {lbl:"BAT tail",field:"batc",pct:0.20},
    {lbl:"BAT median",field:"bat",pct:0.20},
    {lbl:"GPS uncured",field:"gpsu",pct:0.20},
    {lbl:"Independent OS LTFU",field:"cens",pct:0.20},
    {lbl:"Binding IA",field:"_bind",toggle:true}
  ].map(sp=>{
    if(sp.toggle)return sp;
    const c=CFG.find(x=>x.field===sp.field),ctr=base[sp.field];
    return{...sp,loValue:Math.max(c.min*c.sc,ctr*(1-sp.pct)),hiValue:Math.min(c.max*c.sc,ctr*(1+sp.pct))};
  });
  worker.postMessage({mode:"tornado",ctr:base,binding:$("mcFloor").checked,cutoff:+$("cutoff").value,specs,tornadoSpecs,draws:mcDrawLimit(80,"tornado"),...elnMcPayload()});
}
onClick("tornadoRun",runTornado);

// ================= BAYES FACTOR (#3) =================
function nullStrawman(){return{bat:8,batc:0,batk:1,gpsc:0,gpsu:8,delay:0,xtx:0,cens:0,osmode:"itt",mid:25,k:0.15,fh:false,zfut:ZFUT};}
function nullHetero(){return{bat:10,batc:0.18,batk:0.85,gpsc:0.05,gpsu:14,delay:0,xtx:0,cens:0,osmode:"itt",mid:25,k:0.15,fh:false,zfut:ZFUT};}
function altHyp(curePct){return{bat:10,batc:0.14,batk:1,gpsc:curePct/100,gpsu:32,delay:1.5,xtx:0.06,cens:0.12,osmode:"itt",mid:25,k:0.15,fh:false,zfut:ZFUT};}
function poisLogL(p,e46,e58,e63){
  const e58v=eventsAt(58,p,100),e46v=eventsAt(46,p,100),e63v=eventsAt(63,p,100);
  const l2=Math.max(0,e58v-e46v),l3=Math.max(0,e63v-e58v);
  return lpois(e46,e46v)+lpois(e58-e46,l2)+lpois(e63-e58,l3);
}
function updateBayes(){
  const e58=+$("bf_e58").value,cure=+$("bf_cure").value;
  $("bfE58").textContent=e58;$("bfCure").textContent=cure+"%";
  const alt=altHyp(cure),ns=nullStrawman(),nh=nullHetero();
  const e46=60,e63=78;
  const lAlt=poisLogL(alt,e46,e58,e63),lStraw=poisLogL(ns,e46,e58,e63),lHet=poisLogL(nh,e46,e58,e63);
  const bfStraw=Math.exp(lAlt-lStraw),bfHet=Math.exp(lAlt-lHet);
  const bfMarg=Math.exp(lAlt-Math.log(Math.exp(lStraw)+Math.exp(lHet)));
  $("bfResult").innerHTML="BF (alt vs strawman null): <b>"+bfStraw.toFixed(1)+"×</b> — CW's ~62× claim uses this comparison<br>"+
    "BF (alt vs heterogeneous BAT null): <b>"+bfHet.toFixed(2)+"×</b> — collapses toward 1 under realistic competing null<br>"+
    "Marginal BF (alt vs both nulls): <b>"+bfMarg.toFixed(2)+"×</b><br>"+
    '<span style="font-weight:400;font-size:12px;color:var(--muted)">Approximate Poisson likelihood ratio on pooled event increments — not a full Bayesian model. Sources: <a href="https://www.reddit.com/r/ValueInvesting/comments/1ri8rrb/sls_deepest_due_diligence_for_regal_trial_from_a/" target="_blank">CW Part 1</a> · <a href="https://www.reddit.com/r/pennystocks/comments/1h8v0zv/critique_of_confident_webs_sls_dd/" target="_blank">uhdisj41 critique</a></span>';
}
["bf_e58","bf_cure"].forEach(id=>on(id,"input",updateBayes));

// ================= CW-STYLE CURRENT-MODEL TABLES =================
function tableValue(value,cls){
  return "<span class='num"+(cls?" "+cls:"")+"'>"+value+"</span>";
}
function renderModelTables(){
  const p=readParams(),lead=readLeadTime(),cutoff=+$("cutoff").value,binding=$("mcFloor").checked;
  const bm=medianOf(sBAT,p),gm=medianOf(sGPS,p),pmv=medianOf(poolS,p);
  const {t80,Tan,Dan}=t80Analysis(p,cutoff,110),aFinal=analyzeAtEventIndex(Tan,p,80),aInterim=analyzeLR(T1,p);
  const pwinInfo=getCurrentPwin(),pwin=pwinInfo.pw,pfail=1-pwin;
  const batStatus=armStatus(t80,p,sBAT),gpsStatus=armStatus(t80,p,sGPS);
  const e46=eventsAt(T1,p),e58=eventsAt(T2,p),e63=eventsAt(T3,p);
  const anchorRmse=Math.sqrt(((e46-E1)**2+(e58-E2)**2+(e63-E3)**2)/3);
  const plausible=passesVerdict(p)&&isBiologicallyPlausible(p);
  const selectedLabel=regalMode==="inverse"
    ?((PRESET_NAMES[activeInvPreset]||activeInvPreset)+" · inverse")
    :((activeRegalPreset&&PRESET_NAMES[activeRegalPreset])||"Custom controls");
  const med=v=>v==null?"NR (>240 m)":v.toFixed(1)+" m";
  const pwinCls=pwin>=0.8?"model-win":(pwin>=0.5?"model-caution":"model-fail");
  const resultCls=aFinal.z>ZFINAL?"model-win":"model-fail";
  const elnRows=p.modelFamily==="eln"?[
    ["Model family","ELN-explicit","Favorable/intermediate/adverse prognostic mixture used to construct marginal curves; these are not REGAL analysis strata."],
    ["ELN mix",(100*p.elnMix.fav).toFixed(0)+"% / "+(100*p.elnMix.int).toFixed(0)+"% / "+(100*p.elnMix.adv).toFixed(0)+"%","Favorable / intermediate / adverse assumption; normalized to 100%."],
    ["ELN BAT mOS",p.elnBatMos.fav.toFixed(1)+" / "+p.elnBatMos.int.toFixed(1)+" / "+p.elnBatMos.adv.toFixed(1)+" m","Subgroup model inputs; assumption ranges, not REGAL confidence intervals."],
    ["ELN BAT 3-year OS",(100*p.elnBat3.fav).toFixed(1)+"% / "+(100*p.elnBat3.int).toFixed(1)+"% / "+(100*p.elnBat3.adv).toFixed(1)+"%","Subgroup model inputs; assumption ranges."],
    ["ELN GPS durable allocation",(100*p.elnGpsDurable.fav).toFixed(0)+"% / "+(100*p.elnGpsDurable.int).toFixed(0)+"% / "+(100*p.elnGpsDurable.adv).toFixed(0)+"%","Durable fraction within each GPS stratum; adverse-risk near zero in the conservative default."],
    ["Non-durable GPS effect",p.benefitModel==="leaky"?p.gpsNonDurableGain.toFixed(2)+"× survival time":"None","Default makes non-durable GPS patients follow their own ELN baseline curve."]
  ]:[
    ["Model family","Legacy pooled homogeneous","Preserves the pre-ELN curve family for sensitivity and old share links."]
  ];
  const summaryRows=[
    ["Scenario",selectedLabel,"Current preset or custom-slider state; this is not a disclosed REGAL result."],
    ...elnRows,
    ["Significance test",p.fh?"Exploratory late-weighted FH(0,1)":"Unstratified marginal log-rank",(p.fh?"Later deaths receive more weight; this is not the published primary method.":"Pooled arm risk sets only; REGAL's poor-vs-other cytogenetics and other analysis strata are unavailable.")],
    ["BAT mOS — from randomization",med(bm),"Model-implied IRM median. Implied CR2-onset ≈ "+fmtCr2Onset(bm,lead)+" after the display-only "+lead.toFixed(1)+"-month lead adjustment."],
    ["BAT 3-year OS",(100*sBAT(36,p)).toFixed(1)+"%","From-randomization model survival, including the BAT tail and ITT transplant setting."],
    ["GPS durable plateau",p.modelFamily==="eln"?"Risk-specific (above)":(100*p.gpsc).toFixed(1)+"%","Structural model parameter; not an observed or adjudicated cure rate."],
    ["GPS uncured residual mOS",p.modelFamily==="eln"?(p.benefitModel==="durable"?"Same as ELN BAT baseline":"Risk baseline × "+p.gpsNonDurableGain.toFixed(2)):p.gpsu.toFixed(1)+" m","Post-onset declining GPS component."],
    ["GPS overall mOS — from randomization",med(gm),"Median of the full GPS mixture curve; may be not reached when the modeled plateau is large."],
    ["GPS 3-year OS",(100*sGPS(36,p)).toFixed(1)+"%","Full GPS mixture survival at 36 months from randomization."],
    ["Pooled mOS",med(pmv),"Blinded 50/50 model mixture; descriptive model output, with no public hard-floor anchor."],
    ["Independent OS WCLFU by month 36",(100*p.cens).toFixed(1)+"%","Common-arm non-informative model assumption. Treatment discontinuation, relapse, transplant and administrative censoring are not counted as LTFU."],
    ["Anchor residual RMSE",anchorRmse.toFixed(2)+" events","Root-mean-square miss against public pooled anchors 60/72/78; lower is a closer fit."],
    [EVENT80_CONFIRMED?"Announced 80th event":"Projected 80th event",
      "m"+t80.toFixed(1)+" · "+fmtCalMonth(t80),
      EVENT80_CONFIRMED?"Public timing bound from the Oct 28, 2026 announcement; exact death date not separately disclosed.":"Conditional predictive median; historical Aug-status sensitivity is optional and default-off."],
    ["BAT / GPS biologically alive @ T80",batStatus.alive.toFixed(1)+" / "+gpsStatus.alive.toFixed(1),"Latent survival-curve expectation regardless of whether OS follow-up was retained; not the undisclosed arm split."],
    ["BAT / GPS without observed death @ T80",batStatus.withoutObservedDeath.toFixed(1)+" / "+gpsStatus.withoutObservedDeath.toFixed(1),"Enrollment minus model-observed deaths. This includes both administrative censors still alive and independent LTFU censors."],
    ["BAT / GPS independent-LTFU censored @ T80",batStatus.ltfuCensored.toFixed(1)+" / "+gpsStatus.ltfuCensored.toFixed(1),"Expected WCLFU before an observed death/status cutoff. These patients can be biologically alive or dead, so this row must not be added to biological alive."],
    ["Interim HR / Z",aInterim.hr.toFixed(3)+" / "+aInterim.z.toFixed(2),"Expected model score at 60-event interim timing; the actual unblinded values are unknown."],
    ["Readout HR / Z",aFinal.hr.toFixed(3)+" / "+aFinal.z.toFixed(2),"At m"+Tan.toFixed(1)+" and ~"+Dan.toFixed(0)+" events. HR is Pike-style descriptive; Z drives the app verdict."],
    ["Margin to final Z boundary",(aFinal.z-ZFINAL>=0?"+":"")+(aFinal.z-ZFINAL).toFixed(2),aFinal.z>ZFINAL?"Expected score clears Z="+ZFINAL.toFixed(3)+".":"Expected score misses Z="+ZFINAL.toFixed(3)+"."],
    ["P(significant win)",tableValue((100*pwin).toFixed(1)+"%",pwinCls),pwinInfo.src+"."],
    ["P(failure)",tableValue((100*pfail).toFixed(1)+"%",pfail>0.5?"model-fail":(pfail>0.2?"model-caution":"model-win")),"Complement of the displayed P(significant win); not FDA approval probability."],
    ["Point-scenario verdict",tableValue(aFinal.z>ZFINAL?"SIGNIFICANT":"MISSES",resultCls),(plausible?"Passes event-fit and biological screens.":"Fails at least one strict event-fit or biological screen.")+" Statistical verdict uses modeled Z, not HR 0.636 as a second rule."]
  ];
  const summaryBody=$("modelSummaryBody");
  if(summaryBody)summaryBody.innerHTML=summaryRows.map(r=>"<tr><td>"+r[0]+"</td><td>"+r[1]+"</td><td>"+r[2]+"</td></tr>").join("");

  const survivalBody=$("modelSurvivalBody"),followupMonths=[0,6,12,24,36,48,60];
  if(survivalBody)survivalBody.innerHTML=followupMonths.map(month=>{
    const bat=100*sBAT(month,p),gps=100*sGPS(month,p),pool=100*poolS(month,p);
    return "<tr><td>"+month+" m</td><td class='num'>"+bat.toFixed(1)+"%</td><td class='num'>"+gps.toFixed(1)+"%</td><td class='num'>"+pool.toFixed(1)+"%</td><td class='num'>"+(gps-bat>=0?"+":"")+(gps-bat).toFixed(1)+" pp</td></tr>";
  }).join("");

  const checkpoints=[
    {month:T1,public:E1+" announced",note:"Interim timing; model is compared with the 60-death pooled anchor."},
    {month:T2,public:E2+" announced",note:"December 2025 pooled event update."},
    {month:T3,public:E3+" announced",note:"May 2026 confirmed pooled event count."},
    {month:T5,public:E4+" announced",note:"Oct 28, 2026 80th-event PR; public timing bound. Exact death date not separately disclosed; no arm-level HR/Z."},
    {month:T4,public:p.assumeStatus?"Historical “approaching 80” → <80":"Historical sensitivity off",note:"Superseded Aug 11 Q2 wording sensitivity; not a disclosed event count."},
    ...(EVENT80_CONFIRMED?[]:[{month:t80,public:"80-event trigger (projected)",note:"Conditional predictive T80; raw curve deaths can differ because the projection is anchored to public counts."}])
  ];
  const eventsBody=$("modelEventsBody");
  if(eventsBody)eventsBody.innerHTML=checkpoints.map(row=>{
    const db=armDeaths(row.month,p,sBATbase,110),dg=armDeaths(row.month,p,sGPSbase,110),a=analyzeLR(row.month,p);
    return "<tr><td class='num'>m"+row.month.toFixed(1)+" · "+fmtCalMonth(row.month)+"</td><td>"+row.public+"</td><td class='num'>"+(db+dg).toFixed(1)+"</td><td class='num'>"+db.toFixed(1)+" / "+dg.toFixed(1)+"</td><td class='num'>"+a.hr.toFixed(3)+"</td><td class='num'>"+a.z.toFixed(2)+"</td><td>"+row.note+"</td></tr>";
  }).join("");

  const meta=$("modelTableMeta");
  if(meta)meta.textContent=selectedLabel+" · "+(p.modelFamily==="eln"?"ELN-explicit marginal curves":"legacy pooled")+" · "+(p.fh?"FH(0,1) exploratory":"unstratified marginal score")+" · "+(binding?"continuation-conditioned":"informational")+" interim · cutoff m"+cutoff+" · generated "+new Date().toLocaleString();
  const status=$("modelTablesStatus");if(status)status.textContent="Current calculations rendered";
}
function clearModelTablePrint(){
  document.body.classList.remove("print-model-tables");
  const sheet=$("modelTablePrintSheet");if(sheet)sheet.replaceChildren();
}
function printModelTables(){
  const panel=$("panelModelTables");if(panel)panel.open=true;
  renderModelTables();
  const view=$("modelTableView"),sheet=$("modelTablePrintSheet");if(!view||!sheet)return;
  sheet.replaceChildren();
  const clone=view.cloneNode(true);
  clone.removeAttribute("id");
  clone.querySelectorAll("[id]").forEach(el=>el.removeAttribute("id"));
  sheet.appendChild(clone);
  document.body.classList.add("print-model-tables");
  requestAnimationFrame(()=>{try{window.print();}finally{setTimeout(clearModelTablePrint,0);}});
}
onClick("modelTablesRefresh",renderModelTables);
onClick("modelTablesPrint",printModelTables);
window.addEventListener("afterprint",clearModelTablePrint);

// ================= LEAD-TIME / IRM SENSITIVITY (display-only) =================
const CW_REF={irm:12.61,hr:0.37,bat3:19.6,batAlive:11.3,gpsAlive:34.7,pool:18.7};
function readLeadTime(){const el=$("irm_lead");return el?+$("irm_lead").value:DEFAULT_IRM_LEAD;}
function fmtCr2Onset(irm,lead){
  const cr2=cr2OnsetFromIrm(irm,lead);
  return cr2==null?"—":cr2.toFixed(1)+" m";
}
/** Update IRM / CR2-onset readouts. Does not touch eventsAt, verdict, or chart. */
function renderLeadTimeSensitivity(bm,gm,pmv){
  const lead=readLeadTime();
  const leadEl=$("irmLead");if(leadEl)leadEl.textContent=lead.toFixed(1)+" m";
  const setCr2=(id,irm)=>{const el=$(id);if(!el)return;el.textContent=irm==null?"CR2-onset: —":("Implied CR2-onset ≈ "+fmtCr2Onset(irm,lead)+" (lead "+lead.toFixed(1)+" m)");};
  setCr2("oBatCr2",bm);setCr2("oGpsCr2",gm);setCr2("oPoolCr2",pmv);
  const note=$("leadTimeNote");
  if(note){
    const batIrm=bm==null?"—":bm.toFixed(1)+" m";
    const batCr2=fmtCr2Onset(bm,lead);
    note.innerHTML="Lead-time sensitivity (display only): BAT IRM <b>"+batIrm+"</b> → implied CR2-onset <b>"+batCr2+"</b> at lead "+lead.toFixed(1)+" m. "
      +"Event fit is a <b>post-selection cohort</b> (≤6 mo CR2→rand + &gt;6 mo life expectancy); lead-time does <b>not</b> relax IA non-stop. "
      +"3-yr OS stays on the from-rand clock. <span class=\"cite\"><a href=\"https://academic.oup.com/aje/article/167/4/492/233064\" target=\"_blank\" rel=\"noopener\">Suissa 2008</a> · <a href=\"https://www.reddit.com/r/sellaslifesciences/comments/1tnh66g/why_the_randomization_window_leads_to_an/\" target=\"_blank\" rel=\"noopener\">CW IRM</a></span>";
  }
  if(panelOpen("panelIRM"))renderIRM();
}
function renderIRM(){
  const lead=readLeadTime();
  const leadEl=$("irmLead");if(leadEl)leadEl.textContent=lead.toFixed(1)+" m";
  const p=readParams();const irmBat=medianOf(sBAT,p),irmGps=medianOf(sGPS,p),irmPool=medianOf(poolS,p);
  const hr=hazardRatio(T2,p),bat3=sBAT(36,p)*100;
  const batStatus=armStatus(63,p,sBAT),gpsStatus=armStatus(63,p,sGPS);
  const cr2Bat=cr2OnsetFromIrm(irmBat,lead),cr2Gps=cr2OnsetFromIrm(irmGps,lead),cr2Pool=cr2OnsetFromIrm(irmPool,lead);
  const rows=[
    ["BAT IRM (from rand)",irmBat!=null?irmBat.toFixed(1)+" m":"—",'10 mo (<a href="https://www.reddit.com/r/ValueInvesting/comments/1ri8rrb/sls_deepest_due_diligence_for_regal_trial_from_a/" target="_blank" rel="noopener">CW anchor</a>)',irmBat!=null?(irmBat-10).toFixed(1)+" m":""],
    ["Implied CR2-onset BAT mOS",cr2Bat!=null?cr2Bat.toFixed(1)+" m":"—",'~8–11 mo (<a href="https://pubmed.ncbi.nlm.nih.gov/33661271/" target="_blank" rel="noopener">Stahl 2021</a> · <a href="https://haematologica.org/article/view/5781" target="_blank" rel="noopener">Kurosawa 2010</a>)',"IRM − "+lead.toFixed(1)+" m"],
    ["GPS IRM (from rand)",irmGps!=null?irmGps.toFixed(1)+" m":"—","—",""],
    ["Implied CR2-onset GPS mOS",cr2Gps!=null?cr2Gps.toFixed(1)+" m":"—","—","IRM − "+lead.toFixed(1)+" m"],
    ["Pooled IRM",irmPool!=null?irmPool.toFixed(1)+" m":"—",CW_REF.pool+" mo",irmPool!=null?(irmPool-CW_REF.pool).toFixed(1)+" m":""],
    ["Implied CR2-onset pooled mOS",cr2Pool!=null?cr2Pool.toFixed(1)+" m":"—","—","IRM − "+lead.toFixed(1)+" m"],
    ["HR @ m58",isNaN(hr)?"—":hr.toFixed(2),CW_REF.hr.toFixed(2),isNaN(hr)?"":(hr-CW_REF.hr).toFixed(2)],
    ["BAT 3-yr OS (from-rand clock)",bat3.toFixed(0)+"%",CW_REF.bat3+"% · literature clock not remapped",(bat3-CW_REF.bat3).toFixed(0)+"pp"],
    ["BAT biologically alive @ m63",batStatus.alive.toFixed(1),CW_REF.batAlive,(batStatus.alive-CW_REF.batAlive).toFixed(1)],
    ["GPS biologically alive @ m63",gpsStatus.alive.toFixed(1),CW_REF.gpsAlive,(gpsStatus.alive-CW_REF.gpsAlive).toFixed(1)],
    ["BAT / GPS without observed death @ m63",batStatus.withoutObservedDeath.toFixed(1)+" / "+gpsStatus.withoutObservedDeath.toFixed(1),"Not equivalent to alive","Includes administrative + LTFU censoring"],
    ["BAT / GPS independent-LTFU censored @ m63",batStatus.ltfuCensored.toFixed(1)+" / "+gpsStatus.ltfuCensored.toFixed(1),"10% by m36 central assumption","May overlap biological alive"]
  ];
  const body=$("irmBody");if(!body)return;
  body.innerHTML=rows.map(r=>{const d=r[3];const cls=d&&parseFloat(d)>0?"pos":(d&&parseFloat(d)<0?"neg":"");
    return "<tr><td>"+r[0]+"</td><td><b>"+r[1]+"</b></td><td>"+r[2]+"</td><td class='irm-delta "+cls+"'>"+(d||"—")+"</td></tr>";}).join("");
}
on("irm_lead","input",()=>{
  // Display-only: refresh IRM/CR2-onset labels without re-solving events.
  const p=readParams();
  renderLeadTimeSensitivity(medianOf(sBAT,p),medianOf(sGPS,p),medianOf(poolS,p));
  if(panelOpen("panelModelTables"))renderModelTables();
  if(!restoringState)updateHashQuiet();
});

// ================= T80 SIMULATOR (#5) =================
const analysisWorkers={t80:null,preset:null,scenario:null,event:null,backtest:null,inverse:null};
function stopAnalysisWorker(key){
  const worker=analysisWorkers[key];
  if(worker){worker.terminate();analysisWorkers[key]=null;}
}
function cancelAnalysisWorkers(){
  ["t80","preset","scenario","event","backtest"].forEach(stopAnalysisWorker);
  [["t80Run","t80Status"],["presetCmpRun","presetCmpStatus"],["scmpRun","scmpStatus"]].forEach(([button,status])=>{
    if($(button))$(button).disabled=false;
    if($(status)&&$(status).textContent.includes("background"))$(status).textContent="inputs changed — recompute";
  });
}
function runT80Sim(){
  stopAnalysisWorker("t80");
  const p=readParams(),N=mcDrawLimit(2000,"t80"),worker=createCalculationWorker();
  analysisWorkers.t80=worker;$("t80Status").textContent="starting background simulation…";$("t80Run").disabled=true;
  worker.onmessage=event=>{
    if(analysisWorkers.t80!==worker)return;
    const data=event.data||{};
    if(data.type==="pathProgress"){$("t80Status").textContent=data.completed.toLocaleString()+"/"+data.total.toLocaleString()+" paths · running in background…";return;}
    if(data.type==="error"){stopAnalysisWorker("t80");$("t80Run").disabled=false;$("t80Status").textContent="Simulation failed: "+data.message;return;}
    if(data.type!=="done")return;
    stopAnalysisWorker("t80");
    const times=data.times;
    const qf=q=>times[Math.min(times.length-1,Math.floor(q*times.length))];
    const med=qf(0.5),p90=qf(0.9),p10=qf(0.1);
    $("t80Stats").innerHTML=EVENT80_CONFIRMED
      ? "80th event <b>announced Oct 28, 2026</b> (trial m"+T5+"). Topline on <b>Nov 17, 2026</b> locked HR "+TOPLINE.hr.toFixed(2)+", two-sided p="+TOPLINE.pTwoSided.toFixed(3)+", median OS "+TOPLINE.mosGps.toFixed(1)+" vs "+TOPLINE.mosBat.toFixed(1)+" months. This timing panel is the historical pooled-count model."
      : "Conditional event median <b>m"+med.toFixed(1)+"</b> ("+fmtCalMonth(med)+") · 80% interval <b>"+fmtCalRange(p10,p90)+"</b> · official &lt;80 status through <b>"+CURRENT_EVENT_STATUS.date+"</b>; no announcement found through <b>"+CURRENT_PUBLIC_SEARCH.date+"</b>";
    const bins=[];for(let b=Math.floor(T4);b<90;b+=1){let c=0;for(const t of times)if(t>=b&&t<b+1)c++;bins.push([b,100*c/N]);}
    const mx=Math.max(...bins.map(x=>x[1]),1);
    $("t80Hist").innerHTML=bins.map(bp=>'<div title="m'+bp[0]+': '+bp[1].toFixed(1)+'%" style="height:'+(bp[1]/mx*100).toFixed(1)+'%"></div>').join("");
    $("t80Status").textContent=N.toLocaleString()+" paths";$("t80Run").disabled=false;
  };
  worker.onerror=event=>{if(analysisWorkers.t80!==worker)return;stopAnalysisWorker("t80");$("t80Run").disabled=false;$("t80Status").textContent="Simulation failed: "+(event.message||"worker error");};
  worker.postMessage({mode:"t80Paths",ctr:p,draws:N,bins:60,iterations:12,batSd:0.5,gpscSd:0.03,...elnMcPayload()});
}
onClick("t80Run",runT80Sim);

// ================= PRESET COMPARISON (#6) =================
const PRESET_NAMES={best:"Best Available Guess",bear:"BAT tail holds survivors (event miss)",bull:"Bull: strong GPS durability (near-miss)",critique:"Critique: modest GPS effect (event miss)",cw:"CW-inspired point (event miss)",capbreach:"Implausible BAT cap (event miss)",noeffect:"ELN null effect (event miss)",vdm:"VDM email literal pair",vdmfit:"VDM BAT + anchor-fit GPS",cw42:"GPS 42% cure (CW inverse)",cw35:"GPS 35% cure (conservative)",cw50:"GPS 50% cure (high sweep)",cwbind:"42% cure + binding IA"};
let lastPresetCmpRows=null;
function renderPresetCmpRows(rows){
  const onlyFit=$("presetCmpPlausible")&&$("presetCmpPlausible").checked;
  const valid=rows.filter(r=>!r.error),shown=onlyFit?valid.filter(r=>r.fit):valid;
  $("presetCmpBody").innerHTML=shown.map(r=>{
    const win=r.clears?"win":"lose";
    return "<tr><td>"+(PRESET_NAMES[r.name]||r.name)+"</td><td>"+r.mode+"</td><td>"+(r.fit?"✓":"✗")+"</td><td class='"+win+"'>"+(isNaN(r.hr)?"—":r.hr.toFixed(2))+"</td><td>"+r.e46.toFixed(0)+"</td><td>"+r.e58.toFixed(0)+"</td><td>"+r.e63.toFixed(0)+"</td><td>"+(isNaN(r.pw)?"—":(100*r.pw).toFixed(0)+"%")+"</td><td>"+r.bat3.toFixed(0)+"%</td><td>"+r.gpsc.toFixed(0)+"%</td></tr>";
  }).join("")||"<tr><td colspan='10' style='text-align:center;color:var(--muted)'>No presets fit the 60/72/78 anchors</td></tr>";
  $("presetCmpStatus").textContent=shown.length+(onlyFit?" of "+valid.length:"")+" presets";
}
function runPresetCmp(){
  stopAnalysisWorker("preset");lastPresetCmpRows=null;
  const cutoff=+$("cutoff").value,items=[];
  for(const name in P)items.push({id:"f:"+name,name,q:P[name],mode:"forward",binding:P[name].mcFloor!=null?P[name].mcFloor:true,cutoff,draws:120});
  for(const name in INV)items.push({id:"i:"+name,name,q:INV[name],mode:"inverse",binding:!!INV[name].mcFloor,cutoff,draws:120});
  const worker=createCalculationWorker();
  analysisWorkers.preset=worker;$("presetCmpStatus").textContent="starting background comparison…";$("presetCmpRun").disabled=true;
  worker.onmessage=event=>{
    if(analysisWorkers.preset!==worker)return;
    const data=event.data||{};
    if(data.type==="scenarioProgress"){$("presetCmpStatus").textContent=data.completed+"/"+data.total+" presets · running in background…";return;}
    if(data.type==="error"){stopAnalysisWorker("preset");$("presetCmpRun").disabled=false;$("presetCmpStatus").textContent="Comparison failed: "+data.message;return;}
    if(data.type!=="done")return;
    stopAnalysisWorker("preset");lastPresetCmpRows=data.rows;renderPresetCmpRows(data.rows);$("presetCmpRun").disabled=false;
  };
  worker.onerror=event=>{if(analysisWorkers.preset!==worker)return;stopAnalysisWorker("preset");$("presetCmpRun").disabled=false;$("presetCmpStatus").textContent="Comparison failed: "+(event.message||"worker error");};
  worker.postMessage({mode:"scenarioBatch",items,P,INV,specs:mcFieldSpecs(),draws:120,...elnMcPayload()});
}
onClick("presetCmpRun",runPresetCmp);
onChange("presetCmpPlausible",()=>{if(lastPresetCmpRows)renderPresetCmpRows(lastPresetCmpRows);});

// ================= MILESTONE BACKTEST (#7) =================
const MILESTONES=[
  {label:"Interim",month:46,events:60,dataThrough:46,src:'<a href="https://www.globenewswire.com/news-release/2025/01/23/3014244/0/en/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia.html" target="_blank" rel="noopener">Jan 2025 PR</a>'},
  {label:"72-event update",month:58,events:72,dataThrough:58,src:'<a href="https://www.globenewswire.com/news-release/2025/12/29/3210926/0/en/SELLAS-Life-Sciences-Provides-Update-on-Pivotal-Phase-3-REGAL-Trial-of-Galinpepimut-S-GPS-in-Acute-Myeloid-Leukemia-AML.html" target="_blank" rel="noopener">Dec 2025 PR</a>'},
  {label:"78-event update",month:63,events:78,dataThrough:63,src:'<a href="https://www.globenewswire.com/news-release/2026/05/12/3293399/0/en/sellas-life-sciences-reports-first-quarter-2026-financial-results-and-provides-corporate-update.html" target="_blank" rel="noopener">May 2026 PR</a>'},
  {label:"Optional Aug interpretation",month:T4,events:"≤79 assumed",dataThrough:T4,src:'<a href="https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Reports-Second-Quarter-2026-Financial-Results-and-Provides-Corporate-Update/default.aspx" target="_blank" rel="noopener">Aug 11 Q2 wording</a>; model assumption, not disclosed numeric status'}
];
function renderBacktest(){
  stopAnalysisWorker("backtest");
  const p=readParams(),binding=$("mcFloor").checked;
  $("backtestCards").innerHTML='<div class="mcard">Computing milestone backtest in background…</div>';
  const worker=createCalculationWorker();
  analysisWorkers.backtest=worker;
  worker.onmessage=event=>{
    if(analysisWorkers.backtest!==worker)return;
    if(event.data?.type==="error"){stopAnalysisWorker("backtest");$("backtestCards").innerHTML='<div class="mcard">Backtest calculation failed: '+event.data.message+'</div>';return;}
    if(event.data?.type!=="done")return;
    stopAnalysisWorker("backtest");
    const byId=Object.fromEntries(event.data.results.map(r=>[r.id,r.pw]));
    $("backtestCards").innerHTML=MILESTONES.map((m,i)=>{
      const hr=hazardRatio(m.month,p),pw=byId[String(i)];
      return '<div class="mcard"><div class="mt">'+m.label+' — '+m.events+' @ m'+m.month+'</div><div class="mv">'+(isNaN(hr)?"—":'HR @ m'+m.month+' '+hr.toFixed(2))+'</div><div style="font-size:12px;color:var(--muted)">Pike snapshot — differs from projected readout HR on the gauge</div><div style="font-size:13px">P(significant|inputs then) ≈ <b>'+(isNaN(pw)?"—":(100*pw).toFixed(0)+"%")+'</b> <span class="tag m">model sensitivity</span></div><div style="font-size:10px;color:var(--muted);margin-top:4px">'+m.src+' · finite-population timing pseudo-likelihood truncated to milestones then known · efficacy priors not re-fit</div></div>';
    }).join("");
  };
  worker.onerror=()=>{if(analysisWorkers.backtest===worker){stopAnalysisWorker("backtest");$("backtestCards").innerHTML='<div class="mcard">Backtest calculation failed</div>';}};
  worker.postMessage({mode:"pwinBatch",specs:mcFieldSpecs(),draws:120,...elnMcPayload(),tasks:MILESTONES.map((m,i)=>({id:String(i),ctr:p,binding,cutoff:Math.max(72,m.month+6),dataThrough:m.dataThrough,seed:0xBAC7E57}))});
}

// ================= PRINT SUMMARY (#9) =================
function updatePrintSummary(){
  const p=readParams(),hr=readoutHr(p);
  const ps=$("printSummary");
  ps.replaceChildren();

  const heading=document.createElement("b");
  heading.textContent="Scenario summary (printed "+new Date().toLocaleDateString()+")";
  ps.appendChild(heading);
  ps.appendChild(document.createElement("br"));

  ps.appendChild(document.createTextNode(
    "Preset: "+(regalMode==="inverse"?PRESET_NAMES[activeInvPreset]:PRESET_NAMES[activeRegalPreset])+" · Mode: "+regalMode
  ));
  ps.appendChild(document.createElement("br"));

  ps.appendChild(document.createTextNode(
    "BAT mOS "+($("oBatMed").textContent||"—")+" · GPS mOS "+($("oGpsMed").textContent||"—")+" · readout HR "+(isNaN(hr)?"—":hr.toFixed(2))
  ));
  ps.appendChild(document.createElement("br"));

  ps.appendChild(document.createTextNode(
    "Events: "+eventsAt(T1,p).toFixed(0)+"/"+E1+" @ m46 · "+eventsAt(T2,p).toFixed(0)+"/"+E2+" @ m58 · "+eventsAt(T3,p).toFixed(0)+"/"+E3+" @ m63"
  ));
}

// ================= COMMUNITY DD (lazy) =================
let communityDDLoaded=false;
function communityDDHtml(){
  return '<p class="cw-note">Synthesis of high-signal r/sellaslifesciences (and cross-post) DD from named contributors. Every factual bullet below was checked against primary sources (ClinicalTrials.gov, SELLAS IR/GlobeNewswire, SEC, Jamy/Cicic design paper, Kurosawa 2010, peer-reviewed critiques). Reddit posts supply <em>framing and models</em>, not trial outcomes.</p>'+
  '<p class="cw-note"><span class="val-ok">✅ verified</span> matches primary source · <span class="val-part">⚠️ partial</span> directionally right, numbers differ · <span class="val-no">❌</span> do not state as fact · <span class="val-model">🔬</span> model output / opinion</p>'+
  '<div class="contrib"><h4>u/Confident-Web-7118 <span class="tag v">integrated above</span></h4>'+
  '<p><b>Who:</b> Long-form REGAL mixture-cure modeler; large WSB/ValueInvesting DD threads. <span class="cite"><a href="https://www.reddit.com/r/ValueInvesting/comments/1ri8rrb/sls_deepest_due_diligence_for_regal_trial_from_a/" target="_blank">Part 1</a> · <a href="https://www.reddit.com/r/pennystocks/comments/1r8rb45/sls_part_2_and_final_deepest_due_diligence_for/" target="_blank">Part 2</a> · <a href="https://www.reddit.com/r/sellaslifesciences/comments/1tnh66g/why_the_randomization_window_leads_to_an/" target="_blank">IRM</a></span></p>'+
  '<p><b>Core thesis:</b> Blinded event deceleration (72 @ m58, 78 @ m63) fits a GPS cure-fraction better than a homogeneous BAT null; anchor-constrained inversion yields BAT mOS ~11 mo after biology caps.</p>'+
  '<ul>'+
  '<li><span class="val-ok">✅</span> Event anchors 60 / 72 / 78 and final trigger 80 — <a href="https://www.globenewswire.com/news-release/2026/05/12/3293399/0/en/sellas-life-sciences-reports-first-quarter-2026-financial-results-and-provides-corporate-update.html" target="_blank">SELLAS PRs</a></li>'+
  '<li><span class="val-ok">✅</span> PH design reference HR 0.636 (~BAT 8.0 vs GPS 12.6 mo); app verdict uses modeled log-rank Z — <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/" target="_blank">Jamy/Cicic 2025</a></li>'+
  '<li><span class="val-ok">✅</span> IRM / lead-time inflation logic (Suissa left-truncation) — <a href="https://academic.oup.com/aje/article/167/4/492/233064" target="_blank">Suissa 2008</a></li>'+
  '<li><span class="val-ok">✅</span> Kurosawa CR2/no-HCT 3-yr OS by cyto: inv(16) 78% n=14, t(8;21) 53% n=18, intermediate 19% n=82, unfavorable 35% n=18 — <a href="https://haematologica.org/article/view/5781" target="_blank">Haematologica 2010 Fig. 4</a></li>'+
  '<li><span class="val-part">⚠️</span> BAT 3-yr OS cap ~13–19% (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1uoc6ug/what_we_can_learn_from_fatima_2026_the_most/" target="_blank">Jul 2026 Fatima post</a>) — Kurosawa whole-cohort no-HCT 14% <span class="val-ok">✅</span>; QUAZAR placebo 27.9% <span class="val-ok">✅</span>; app default batcap 14% mid-band</li>'+
  '<li><span class="val-ok">✅</span> Fatima et al. 2026 is now indexed: n=356 after frontline Ven-HMA failure, mOS 4.0m and 3-yr OS 5%; active Ven-containing salvage mOS 6.0m. It supports the SLS-009 benchmark update, <b>not</b> REGAL CR2 BAT because patients had active relapsed/refractory disease (<a href="https://doi.org/10.1038/s41408-026-01612-w" target="_blank">Blood Cancer J</a>)</li>'+
  '<li><span class="val-part">⚠️</span> REGAL reporting distinguished 127 enrolled from 126 randomized <span class="val-ok">✅</span>; the engine analyzes expected 63/arm. EU CTR age-mix estimates and median age 67 are <span class="val-no">❌</span> not disclosed REGAL outcomes.</li>'+
  '<li><span class="val-no">❌</span> Tsirigotis Apr 30 email — private, unverified</li>'+
  '<li><span class="val-model">🔬</span> Bayes ~62× vs no-cure null — <span class="val-no">❌</span> not robust if BAT has long tail (<a href="https://www.reddit.com/r/pennystocks/comments/1h8v0zv/critique_of_confident_webs_sls_dd/" target="_blank">uhdisj41</a>)</li>'+
  '<li><span class="val-model">🔬</span> Part 2 P(success) 99.9%, BAT mOS 11.4 mo — model outputs; not disclosed trial data</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>u/Thetamancer</h4>'+
  '<p><b>Who:</b> Quantitative Monte Carlo modeler (R); independent stress-test parallel to CW. Best post: <a href="https://www.reddit.com/r/sellaslifesciences/comments/1tnqqp3/memorial_day_dd_200_monte_carlo_simulations/" target="_blank">Memorial Day DD (200M+ sims)</a> (score ~91).</p>'+
  '<p><b>Core thesis:</b> Reverse-fit synthetic REGAL trials to public event milestones; under wide BAT stress (mOS 8–25 mo, Weibull k, up to 30% BAT durable tail), scenarios matching 60/72/78 events usually yield HR &lt; 0.636 at the 80th death. Biological + procedural caps make high-BAT failure scenarios implausible.</p>'+
  '<ul>'+
  '<li><span class="val-ok">✅</span> N≈126, enrollment milestones, 13.5 mo median follow-up @ interim — <a href="https://ir.sellaslifesciences.com/news/News-Details/2025/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia/default.aspx" target="_blank">Jan 2025 IR</a> · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/" target="_blank">design</a></li>'+
  '<li><span class="val-ok">✅</span> 80% GPS-specific T-cell response in blinded random sample — <a href="https://ir.sellaslifesciences.com/news/News-Details/2025/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia/default.aspx" target="_blank">Jan 2025 IR</a> (immunogenicity ≠ OS — see uhdisj41)</li>'+
  '<li><span class="val-model">🔬</span> Three-subgroup GPS (non-responder / responder / durable tail up to 70%) — structural assumption; Phase 2 CR2 n=10 (<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/" target="_blank">Brayer via design paper</a>) shows ~20–30% durable, not 70%</li>'+
  '<li><span class="val-model">🔬</span> Back-loaded enrollment is modeled from aggregate milestones; patient-level dates are unavailable (<a href="https://www.globenewswire.com/news-release/2024/04/29/2871255/0/en/SELLAS-Life-Sciences-Announces-Positive-Recommendation-of-Independent-Data-Monitoring-Committee-Following-Completion-of-Enrollment-in-REGAL-Phase-3-Study.html" target="_blank">Apr 2024 PR</a>)</li>'+
  '<li><span class="val-part">⚠️</span> “No oncology trial had control overperformance &gt;~90%” — Nalin 2026 (<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC12882696/" target="_blank">PMC12882696</a>) reports median overperformance 35% (IQR 20–48%) among overperformers, not a published 90% max; REGAL needing ~140% vs 8 mo protocol is 🔬 arithmetic, not a direct trial precedent</li>'+
  '<li><span class="val-model">🔬</span> Durable-subgroup overlap / BAT tail cap — REGAL stratifies long-CR1, MRD, cyto (<a href="https://clinicaltrials.gov/study/NCT04229979" target="_blank">NCT</a>); prognostic factors correlate — treating them as independent stacks overstates BAT. Debated with bears in <a href="https://www.reddit.com/r/sellaslifesciences/comments/1tqb3wa/a_bearish_take/" target="_blank">bear thread</a></li>'+
  '<li><span class="val-model">🔬</span> Model 4 (drop interim HR &gt;0.5 floor): IDMC may continue despite low interim HR — <span class="val-ok">✅</span> IDMC recommended continue without modification (<a href="https://www.globenewswire.com/news-release/2025/01/23/3014244/0/en/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia.html" target="_blank">PR</a>); OBF early-stop HR≲0.55 is <span class="val-part">⚠️ derived</span>, not published arm-level HR</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>External community model comparators <span class="tag m">not model truth</span></h4>'+
  '<p>Public models are useful triangulation checks, but they do not reveal REGAL arm-level outcomes. Each makes different choices about patient-level simulation, curve shape, recruitment, interim conditioning, and BAT selection.</p>'+
  '<ul>'+
  '<li><span class="val-part">⚠️</span> Vola Corvidae article reports ~77%, but recalculating its checked-in CSV gives ~45% overall/~37% at the stated Weibull-shape pair; wall-clock seeding and artifact mismatch prevent reproducing 77%. <a href="https://vola-corvidae.com/artikel/monte_carlo_simulations_sls.html" target="_blank">article</a> · <a href="https://github.com/Vola-Corvidae/medical-trial-Monte-Carlo-simulation" target="_blank">code</a></li>'+
  '<li><span class="val-part">⚠️</span> MoAlbaek V2’s Aug 26 production bundle reports 91.97% under balanced priors (91.53–92.33% across named priors), with joint-history/interim conditioning and ESS gates. Posterior concentration in cure/responder-cure families remains structural; no HR/T80 posterior is serialized. <a href="https://github.com/moalbaek/Regal_modeling" target="_blank">GitHub</a> · <a href="https://github.com/moalbaek/Regal_modeling/blob/main/data/regal_v2_result_bundle.json" target="_blank">bundle</a></li>'+
  '<li><span class="val-part">⚠️</span> David Pham’s browser fork changed the interim floor and BAT/GPS grids in Aug 2026 but has no checked-in result bundle under those defaults. Treat web output as config/seed-specific. <a href="https://github.com/davidpham87/regal-fitter" target="_blank">GitHub</a></li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>u/uhguy85</h4>'+
  '<p><b>Who:</b> Community explainer focused on interpreting ML outputs and enrollment timing. <a href="https://www.reddit.com/r/sellaslifesciences/comments/1t6uts2/9999_regal_trial_success_rate_what_does_this_mean/" target="_blank">99.99% explainer</a> · <a href="https://www.reddit.com/r/sellaslifesciences/comments/1td14uq/enrollment_cadence_impact_on_bat_mos_calculation/" target="_blank">Enrollment cadence</a></p>'+
  '<p><b>Core thesis:</b> “99.99%” is the fraction of <em>simulated</em> parameter draws that reproduce public milestones <em>and</em> HR &lt; 0.636 — not stock certainty or fraud-free guarantee.</p>'+
  '<ul>'+
  '<li><span class="val-ok">✅</span> HR &lt; 0.636 is the pre-specified win threshold — <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/" target="_blank">design</a></li>'+
  '<li><span class="val-ok">✅</span> Jan 2025 PR: &lt;50% deceased ~10 mo post-enrollment; median follow-up 13.5 mo — <a href="https://ir.sellaslifesciences.com/news/News-Details/2025/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia/default.aspx" target="_blank">IR</a></li>'+
  '<li><span class="val-part">⚠️</span> Median enrollment ≈ Nov 2023 from follow-up arithmetic — reasonable derivation, not company-reported</li>'+
  '<li><span class="val-model">🔬</span> Late enrollment ⇒ BAT mOS 9–11 mo, higher implied GPS cure — model opinion; conflicts with slower event pace if BAT were <em>too</em> short</li>'+
  '<li><span class="val-model">🔬</span> Dissent on interim HR floor: trial may continue even if unblinded interim HR is very low (non-binding efficacy stop) — aligns with Thetamancer Model 4; arm-level interim HR <span class="val-no">❌</span> unknown</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>u/Remarkable-Big-9849</h4>'+
  '<p><b>Who:</b> Biology-focused debater (PhD-level citations in threads). <a href="https://www.reddit.com/r/sellaslifesciences/comments/1u4hw6o/could_covid_have_improved_outcomes_in_aml_trials/" target="_blank">COVID frailty post</a> · top comments on <a href="https://www.reddit.com/r/sellaslifesciences/comments/1tqb3wa/a_bearish_take/" target="_blank">bear thread</a>.</p>'+
  '<p><b>Core thesis:</b> Statistical fits must respect BAT biology — ven+HMA BAT, transplant-bridge tails, and academic-center selection can lift pooled survival without GPS efficacy; cure fractions &gt;~65% are imprudent vs interim death counts.</p>'+
  '<ul>'+
  '<li><span class="val-ok">✅</span> BAT includes venetoclax / HMA / LDAC per investigator choice — <a href="https://clinicaltrials.gov/study/NCT04229979" target="_blank">NCT</a> · <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/" target="_blank">design</a></li>'+
  '<li><span class="val-ok">✅</span> OS ITT: allo-transplant after randomization <em>not</em> censored — <a href="https://clinicaltrials.gov/study/NCT04229979" target="_blank">NCT</a> (transplant-ineligible at entry ≠ no downstream transplant)</li>'+
  '<li><span class="val-part">⚠️</span> “Up to ~⅓ of BAT bridging to HSCT with 30–70% 3-yr OS” — mechanistic argument; fraction <span class="val-no">❌</span> not disclosed blinded</li>'+
  '<li><span class="val-no">❌</span> COVID selectively removed frail CR2 patients — explicit hypothesis only; no epidemiologic proof in post</li>'+
  '<li><span class="val-model">🔬</span> GPS cure &gt;65% inconsistent with ~30 BAT deaths @ interim — arithmetic plausibility check, not primary data</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>u/neo2551</h4>'+
  '<p><b>Who:</b> Quant/data-science background; community-process meta-DD; built early webapp precursor. <a href="https://www.reddit.com/r/sellaslifesciences/comments/1ucz8ra/dd_scientific_process_and_nerds_for_the_win/" target="_blank">Scientific process</a> · <a href="https://www.reddit.com/r/sellaslifesciences/comments/1tnond9/webapp_to_understand_cws_dd/" target="_blank">Webapp post</a></p>'+
  '<p><b>Core thesis:</b> Bull case strengthened by falsifiable community debate; trial success tied to BAT 3-yr OS staying below ~25% (otherwise event math still allows win but with thinner margin).</p>'+
  '<ul>'+
  '<li><span class="val-model">🔬</span> “&gt;90% success if BAT 3-yr OS &lt;25%” — community model synthesis, not SELLAS disclosure</li>'+
  '<li><span class="val-ok">✅</span> Kurosawa whole-cohort no-HCT 3-yr OS ~14% (all relapsed ≥2 mo, not pure CR2; CR2 subgroups higher) anchor — <a href="https://haematologica.org/article/view/5781" target="_blank">Haematologica 2010</a></li>'+
  '<li><span class="val-part">⚠️</span> Private Van der Maas correspondence reportedly gives mOS 16.8m (95% CI 12.3–27.4) and 3-yr OS 18.6% (10.7–32.2). Time zero, cohort extract and rescue/transplant handling are not public; implemented only as VDM sensitivity presets. <a href="https://www.reddit.com/r/sellaslifesciences/comments/1w0lasw/aml_cr2_non_transplant_survival_data_over_bbq_van/" target="_blank">thread</a></li>'+
  '<li><span class="val-model">🔬</span> Community rigor as investment factor — opinion; useful for process, not clinical proof</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>Cross-check: u/uhdisj41 (critique)</h4>'+
  '<p><a href="https://www.reddit.com/r/pennystocks/comments/1h8v0zv/critique_of_confident_webs_sls_dd/" target="_blank">Original critique</a> · <a href="https://www.reddit.com/r/sellaslifesciences/comments/1tocmlg/dd_questions_for_cw_and_thetamancer/" target="_blank">Questions for CW &amp; Thetamancer</a></p>'+
  '<ul>'+
  '<li><span class="val-ok">✅</span> Blinded pooled counts sit on GPS-cure ↔ BAT-heterogeneity ridge — identifiability acknowledged in-app</li>'+
  '<li><span class="val-ok">✅</span> Brayer CR2 GPS mOS 16.3 mo (n=10) vs 5.4 mo control — <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/" target="_blank">design paper Table</a></li>'+
  '<li><span class="val-part">⚠️</span> Immune response ≠ OS benefit — Maslak CR1 immune–survival correlation p≈0.08–0.11 (<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/" target="_blank">design cites Maslak 2018</a>); 80% REGAL immunogenicity still <span class="val-no">❌</span> does not cap durable GPS fraction</li>'+
  '<li><span class="val-model">🔬</span> HLA / mixed-responder biology — Maslak sources support broad HLA/CD4/CD8 design and heterogeneous immune response, but HLA-stratified REGAL OS is undisclosed. Use as a sensitivity, not a default.</li>'+
  '<li><span class="val-model">🔬</span> Cap durable GPS at 25–30% (Phase 2-consistent) before claiming success — stress test implemented via Critique preset / biology caps</li>'+
  '</ul></div>'+
  '<table class="valtbl"><thead><tr><th>Claim (selected)</th><th>Primary source</th><th>Status</th></tr></thead><tbody>'+
  '<tr><td>80 events trigger final OS analysis</td><td><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/" target="_blank">Jamy/Cicic 2025</a></td><td><span class="val-ok">✅</span></td></tr>'+
  '<tr><td>78 events @ 11 May 2026 (blinded)</td><td><a href="https://www.globenewswire.com/news-release/2026/05/12/3293399/0/en/sellas-life-sciences-reports-first-quarter-2026-financial-results-and-provides-corporate-update.html" target="_blank">Q1 2026 PR</a></td><td><span class="val-ok">✅</span></td></tr>'+
  '<tr><td>80th event announced 28 Oct 2026 (no arm HR/Z)</td><td><a href="https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Reaches-80th-Event-in-Phase-3-REGAL-Trial-of-Galinpepimut-S-GPS-in-Acute-Myeloid-Leukemia/default.aspx" target="_blank">80th-event PR</a></td><td><span class="val-ok">✅</span></td></tr>'+
  '<tr><td>Historical Q2 “approaching” 80 @ 11 Aug 2026 (no count)</td><td><a href="https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Reports-Second-Quarter-2026-Financial-Results-and-Provides-Corporate-Update/default.aspx" target="_blank">Q2 update</a></td><td><span class="val-part">⚠️</span> superseded sensitivity</td></tr>'+
  '<tr><td>IDMC continue w/o modification @ 60 events</td><td><a href="https://www.globenewswire.com/news-release/2025/01/23/3014244/0/en/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia.html" target="_blank">Jan 2025 PR</a></td><td><span class="val-ok">✅</span></td></tr>'+
  '<tr><td>80% GPS immune response (sample)</td><td><a href="https://ir.sellaslifesciences.com/news/News-Details/2025/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia/default.aspx" target="_blank">Jan 2025 IR</a></td><td><span class="val-ok">✅</span></td></tr>'+
  '<tr><td>BAT design mOS 8.0 mo</td><td><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/" target="_blank">Design paper</a></td><td><span class="val-ok">✅</span></td></tr>'+
  '<tr><td>CW / TM “99.99%” or “99.9%” success</td><td>Community MC models</td><td><span class="val-model">🔬</span> not trial data</td></tr>'+
  '<tr><td>BAT mOS 19+ required for failure (TM back-loaded)</td><td>Thetamancer MC</td><td><span class="val-model">🔬</span></td></tr>'+
  '<tr><td>No trial ever &gt;90% control overperformance</td><td><a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC12882696/" target="_blank">Nalin 2026</a></td><td><span class="val-no">❌</span> as stated</td></tr>'+
  '<tr><td>~⅓ BAT transplant bridge</td><td>Remarkable-Big estimate</td><td><span class="val-no">❌</span> unverified</td></tr>'+
  '<tr><td>COVID frailty selection in CR2</td><td>Hypothesis only</td><td><span class="val-no">❌</span></td></tr>'+
  '<tr><td>Kurosawa CR2/no-HCT cyto splits (78/53/19/35%)</td><td><a href="https://haematologica.org/article/view/5781" target="_blank">Haematologica 2010</a></td><td><span class="val-ok">✅</span></td></tr>'+
  '<tr><td>QUAZAR placebo 25% 3-yr OS</td><td>Primary 27.9% — <a href="https://www.jons-online.com/articles/oral-azacitidine-oral-aza-in-patients-with-acute-myeloid-leukemia-aml-in-first-remission-after-intensive-chemotherapy-ic-long-term-overall-survival-os-results-from-the-phase-3-quazar-aml-001-trial" target="_blank">ASH 2021</a></td><td><span class="val-no">❌</span></td></tr>'+
  '<tr><td>Fatima 2026 n=356, 5% 3-yr OS</td><td><a href="https://doi.org/10.1038/s41408-026-01612-w" target="_blank">Blood Cancer J, Aug 2026</a></td><td><span class="val-ok">✅</span> different population</td></tr>'+
  '<tr><td>VDM email: 16.8m / 18.6% 3-year OS</td><td><a href="https://www.reddit.com/r/sellaslifesciences/comments/1w0lasw/aml_cr2_non_transplant_survival_data_over_bbq_van/" target="_blank">private correspondence via Reddit</a></td><td><span class="val-part">⚠️</span> sensitivity only</td></tr>'+
  '<tr><td>VIALE-M design 42% 3-yr OS</td><td><a href="https://clinicaltrials.gov/study/NCT04102020" target="_blank">NCT04102020</a> SAP</td><td><span class="val-no">❌</span></td></tr>'+
  '<tr><td>Tsirigotis Apr 30 email</td><td>Private correspondence</td><td><span class="val-no">❌</span></td></tr>'+
  '</tbody></table>'+
  '<p class="cw-note" style="margin-top:10px"><b>Excluded from factual display:</b> CW Bayes 62× and P(success) 99.9% without strawman label; literal “99.99% stock win”; Thetamancer 90% max overperformance claim; Remarkable-Big HSCT bridge fraction; COVID frailty mechanism — all retained only as tagged 🔬/❌ above.</p>';
}
function loadCommunityDD(){
  if(communityDDLoaded)return;
  communityDDLoaded=true;
  const host=$("communityDDHost");
  if(host)host.innerHTML=communityDDHtml();
}

// ================= SLS-009 COMMUNITY DD (lazy) =================
let slsCommunityDDLoaded=false;
function slsCommunityDDHtml(){
  return '<p class="cw-note">Synthesis of high-signal r/sellaslifesciences threads on SLS-009 / tambiciclib. Reddit supplies framing and sentiment; clinical numbers checked against SELLAS IR, ASH abstracts, SEC, and peer-reviewed benchmarks.</p>'+
  '<div class="contrib"><h4>Community bull thesis</h4>'+
  '<p>Recurring themes: post-Ven r/r AML remains poor, but benchmark choice matters—Fatima 2026 reports 4.0m overall and 6.0m with active salvage, versus the older sponsor ~2.4–2.6m comparator. SLS-009+AZA/VEN shows favorable single-arm OS/ORR; frontline optionality (80-pt randomized Ph2) adds upside alongside GPS.</p>'+
  '<ul>'+
  '<li><span class="val-ok">✅</span> ORR 46%, mOS 8.9 mo, 58% ORR in 1-prior-line — <a href="https://ir.sellaslifesciences.com/news/News-Details/2025/SELLAS-Life-Sciences-Presents-Positive-Phase-2-Data-of-SLS009-in-Combination-with-AZAVEN-in-RelapsedRefractory-AML-MR-at-ASH-2025/default.aspx" target="_blank">ASH 2025</a></li>'+
  '<li><span class="val-part">⚠️</span> "3×+ OS vs 2.5 mo life expectancy" — arithmetic ~3.6× at 8.9/2.5; benchmark choice matters (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1j2vjc1/the_promise_of_sls009/" target="_blank">Promise post</a> · <a href="https://www.reddit.com/r/sellaslifesciences/comments/1haptk2/300_overall_survival_compared_to_historical/" target="_blank">300% OS post</a>)</li>'+
  '<li><span class="val-ok">✅</span> Fatima et al. 2026 (n=356) now verifies 4.0m overall mOS after frontline Ven-HMA failure and 6.0m with active Ven-containing salvage; central modeled fold is therefore ~2.2×, not 3.6× (<a href="https://doi.org/10.1038/s41408-026-01612-w" target="_blank">Blood Cancer J</a>)</li>'+
  '<li><span class="val-part">⚠️</span> Compares r/r SLS-009 OS to frontline Vyxeos 9.6 mo — different line of therapy (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1j2vjc1/the_promise_of_sls009/" target="_blank">Promise post</a>)</li>'+
  '<li><span class="val-model">🔬</span> "$5–20B TAM / bidding war" if both GPS and SLS-009 succeed (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1kq581k/bull_case_a_quite_evident_one/" target="_blank">Bull case</a> · <a href="https://www.reddit.com/r/sellaslifesciences/comments/1k796w4/potential_buyers_for_sls/" target="_blank">Potential buyers</a>)</li>'+
  '<li><span class="val-no">❌</span> "100% CR ASXL1+" / "guaranteed FDA approval" — early ASH 2024 subset hype; Jul/Dec 2025 data show 44–50% ORR at optimal dose (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1hfnphz/009_p2a_data_updated_at_ash_is_a_grand_slam_home/" target="_blank">Grand slam post</a>)</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>Community bear / skeptic points</h4>'+
  '<ul>'+
  '<li><span class="val-ok">✅</span> Single-arm vs historical — no concurrent control; selection, responder association, and temporal drift are material (<a href="https://clinicaltrials.gov/study/NCT04588922" target="_blank">NCT</a>)</li>'+
  '<li><span class="val-part">⚠️</span> r/sellaslifesciences bear thread focuses on GPS/CEO, not SLS-009 science (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1koxaq8/bear_cases/" target="_blank">Bear cases</a>)</li>'+
  '<li><span class="val-model">🔬</span> CDK9 class competition (voruciclib, QHRD107) — mechanism not unique (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1h5j4zc/voruciclib_cdk9_inhibitor_in_rr_aml_at_ash_2024/" target="_blank">Voruciclib</a> · <a href="https://www.reddit.com/r/sellaslifesciences/comments/1h18o1n/another_cdk9_inhibitor_in_rr_aml_qhrd107_at_ash/" target="_blank">QHRD107</a>)</li>'+
  '<li><span class="val-model">🔬</span> Regor CDK deal ($850M on Ph1 CR ~28%) cited as M&amp;A comp — not efficacy equivalence (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1h7ftri/regor_cdk_inhibitor_asset_bought_for_850m_in_cash/" target="_blank">Regor post</a>)</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>Regulatory / frontline path (community + primary)</h4>'+
  '<ul>'+
  '<li><span class="val-ok">✅</span> FDA recommended frontline trial incl. biomarker-negative and early ven-resistant cohorts (<a href="https://www.globenewswire.com/news-release/2025/07/15/3115485/0/en/SELLAS-Meets-All-Primary-Endpoints-in-Phase-2-Trial-of-SLS009-in-r-r-AML-and-Receives-FDA-Guidance-to-Advance-into-First-Line-Therapy-Study.html" target="_blank">Jul 2025 PR</a>)</li>'+
  '<li><span class="val-ok">✅</span> First frontline patient enrolled Mar 2026; IMPACT-AML EU ~40 pts (<a href="https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Announces-Enrollment-of-First-Patient-in-Newly-Diagnosed-First-Line-AML-Trial-of-SLS009/default.aspx" target="_blank">Mar 2026</a>)</li>'+
  '<li><span class="val-ok">✅</span> 28/80 frontline patients enrolled by Aug 11, 2026; company guides topline Q4 2026 (<a href="https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Reports-Second-Quarter-2026-Financial-Results-and-Provides-Corporate-Update/default.aspx" target="_blank">Q2 update</a>)</li>'+
  '</ul></div>'+
  '<table class="valtbl"><thead><tr><th>Reddit claim</th><th>Validation</th><th>Thread</th></tr></thead><tbody>'+
  '<tr><td>8.9 mo mOS in post-Ven r/r</td><td><span class="val-ok">✅</span> ASH 2025</td><td><a href="https://www.reddit.com/r/sellaslifesciences/comments/1haptk2/300_overall_survival_compared_to_historical/" target="_blank">300% OS</a></td></tr>'+
  '<tr><td>~2.4–2.6m sponsor historical comparator</td><td><span class="val-part">⚠️</span> older Zainaldin/ASH comparator; app central is Fatima 4.0m</td><td><a href="https://doi.org/10.1038/s41408-026-01612-w" target="_blank">Fatima 2026</a></td></tr>'+
  '<tr><td>No serious side effects</td><td><span class="val-part">⚠️</span> no DLTs/deaths; not zero AEs</td><td><a href="https://www.reddit.com/r/sellaslifesciences/comments/1hfnphz/009_p2a_data_updated_at_ash_is_a_grand_slam_home/" target="_blank">Grand slam</a></td></tr>'+
  '<tr><td>SLS-009 alone worth 15–20× mcap</td><td><span class="val-model">🔬</span> valuation opinion</td><td><a href="https://www.reddit.com/r/sellaslifesciences/comments/1haptk2/300_overall_survival_compared_to_historical/" target="_blank">300% OS</a></td></tr>'+
  '</tbody></table>'+
  '<p class="cw-note" style="margin-top:10px"><b>Excluded as fact:</b> 100% ORR/CR claims from ASH 2024-era posts; "guaranteed FDA approval"; precise frontline topline dates — retained only as tagged 🔬/❌ above.</p>';
}
function loadSlsCommunityDD(){
  if(slsCommunityDDLoaded)return;
  slsCommunityDDLoaded=true;
  const host=$("slsCommunityDDHost");
  if(host)host.innerHTML=slsCommunityDDHtml();
}

// ================= VALUATION COMMUNITY DD (lazy) =================
let valCommunityDDLoaded=false;
function valCommunityDDHtml(){
  return '<p class="cw-note">Synthesis of r/sellaslifesciences valuation and buyout threads. Reddit supplies framing; financial/clinical numbers checked against SEC, SELLAS IR, and peer comps.</p>'+
  '<div class="contrib"><h4>u/Confident-Web-7118 — TAM &amp; peak sales</h4>'+
  '<p>Part 2 DD models GPS peak ~$1.5–2B (CR2+CR1 maintenance) plus SLS-009 upside; uses ~3K CR2 and ~6K CR1 pools from SEER funnel. Platform value for WT1 follow-ons treated separately.</p>'+
  '<ul>'+
  '<li><span class="val-part">⚠️</span> CR2 ~3K / CR1 ~6K new/yr — reasonable SEER-derived estimates, not epidemiology study (<a href="https://www.reddit.com/r/ValueInvesting/comments/1ri8rrb/sls_deepest_due_diligence_for_regal_trial_from_a/" target="_blank">Part 1</a> · <a href="https://www.reddit.com/r/pennystocks/comments/1r8rb45/sls_part_2_and_final_deepest_due_diligence_for/" target="_blank">Part 2</a>)</li>'+
  '<li><span class="val-model">🔬</span> Combined GPS+SLS peak $3–5B+ at bull assumptions — model output, not SEC forecast</li>'+
  '<li><span class="val-ok">✅</span> Onureg as maintenance caution — QUAZAR positive but commercial headwinds (<a href="https://www.nejm.org/doi/full/10.1056/NEJMoa2001094" target="_blank">NEJM 2020</a>)</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>Buyout / M&amp;A thesis (community)</h4>'+
  '<ul>'+
  '<li><span class="val-model">🔬</span> Potential acquirers: Gilead, BMS, AbbVie, J&amp;J, Pfizer — logical AML strategics (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1k796w4/potential_buyers_for_sls/" target="_blank">Potential buyers</a>)</li>'+
  '<li><span class="val-no">❌</span> No disclosed acquisition talks — severance CIC amendments (May 2026) fuel speculation only (<a href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0001390478&amp;type=8-K" target="_blank">8-K</a>)</li>'+
  '<li><span class="val-model">🔬</span> "$5–20B TAM / bidding war if REGAL wins + SLS-009 frontline succeeds" (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1kq581k/bull_case_a_quite_evident_one/" target="_blank">Bull case</a>)</li>'+
  '<li><span class="val-part">⚠️</span> Gilead–Forty Seven ~$4.9B comp cited — <span class="val-ok">✅</span> deal price verified (<a href="https://www.sec.gov/Archives/edgar/data/1667633/000110465920043980/a20-14980_68k.htm" target="_blank">SEC</a>); asset later failed (<a href="https://investors.gilead.com/news/news-details/2023/Gilead-To-Discontinue-Phase-3-ENHANCE-Study-of-Magrolimab-Plus-Azacitidine-in-Higher-Risk-MDS/default.aspx" target="_blank">Gilead 2023</a>)</li>'+
  '<li><span class="val-model">🔬</span> Regor ~$850M CDK deal as early-stage M&amp;A anchor (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1h7ftri/regor_cdk_inhibitor_asset_bought_for_850m_in_cash/" target="_blank">Regor post</a>)</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>u/Thetamancer — REGAL success vs valuation</h4>'+
  '<p>Focuses on trial statistics, not peak sales — but bull valuation threads cite his MC as supporting high P(REGAL success), which feeds P(GPS) in this tab.</p>'+
  '<ul>'+
  '<li><span class="val-model">🔬</span> Wide BAT stress tests still yield HR &lt; 0.636 at 80 events in most draws (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1tnqqp3/memorial_day_dd_200_monte_carlo_simulations/" target="_blank">Memorial Day DD</a>)</li>'+
  '<li><span class="val-part">⚠️</span> Valuation upside from TM work is indirect — trial stats ≠ peak penetration</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>u/Remarkable-Big-9849 — platform biology caution</h4>'+
  '<ul>'+
  '<li><span class="val-ok">✅</span> WT1 antigen validated; GPS mechanism plausible (<a href="https://pubmed.ncbi.nlm.nih.gov/19723653/" target="_blank">Cheever</a>)</li>'+
  '<li><span class="val-part">⚠️</span> HLA / responder mix can make uniform GPS cure assumptions over-simple — primary sources support broad HLA/CD4/CD8 coverage, but community HLA decomposition is not REGAL proof (<a href="https://doi.org/10.1182/bloodadvances.2017014175" target="_blank">Maslak 2018</a>)</li>'+
  '<li><span class="val-part">⚠️</span> Platform $B hard to defend pre-REGAL — solid-tumor programs early (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1tqb3wa/a_bearish_take/" target="_blank">bear thread</a>)</li>'+
  '</ul></div>'+
  '<div class="contrib"><h4>Bear / skeptic valuation points</h4>'+
  '<ul>'+
  '<li><span class="val-ok">✅</span> Binary REGAL — GPS engine worthless if trial fails (<a href="https://www.reddit.com/r/sellaslifesciences/comments/1koxaq8/bear_cases/" target="_blank">Bear cases</a>)</li>'+
  '<li><span class="val-ok">✅</span> Q2 capital structure: basic outstanding ~201.9M (Aug 10, 2026); FD modeled ~217.6M from disclosed warrants/options/RSUs; cash $138.3M (<a href="https://www.sec.gov/Archives/edgar/data/1390478/000139047826000012/sls-20260630.htm" target="_blank">Q2 2026 10-Q</a>)</li>'+
  '<li><span class="val-ok">✅</span> 3D Medicines arbitration claims dismissed Jul 24, 2026; ~$1.0M fees allocated to SELLAS. No disputed China milestone value is included in cash (<a href="https://www.sec.gov/Archives/edgar/data/1390478/000139047826000012/sls-20260630.htm" target="_blank">Q2 2026 10-Q</a>)</li>'+
  '<li><span class="val-part">⚠️</span> Platform value hard to justify pre-REGAL — WT1 antigen validated (<a href="https://pubmed.ncbi.nlm.nih.gov/19723653/" target="_blank">Cheever</a>) but GPS registrational proof pending</li>'+
  '<li><span class="val-model">🔬</span> Bear case: mcap justified only by REGAL lottery ticket; SLS-009 too early — opinion, not primary data</li>'+
  '</ul></div>'+
  '<table class="valtbl"><thead><tr><th>Reddit claim</th><th>Validation</th><th>Thread</th></tr></thead><tbody>'+
  '<tr><td>~3K CR2 + ~6K CR1 addressable/yr</td><td><span class="val-part">⚠️</span> SEER-derived est.</td><td><a href="https://www.reddit.com/r/ValueInvesting/comments/1ri8rrb/sls_deepest_due_diligence_for_regal_trial_from_a/" target="_blank">CW Part 1</a></td></tr>'+
  '<tr><td>4–8× peak sales buyout multiple</td><td><span class="val-part">⚠️</span> market convention</td><td><a href="https://www.reddit.com/r/sellaslifesciences/comments/1kq581k/bull_case_a_quite_evident_one/" target="_blank">Bull case</a></td></tr>'+
  '<tr><td>Gilead/BMS likely buyers</td><td><span class="val-model">🔬</span> strategic fit only</td><td><a href="https://www.reddit.com/r/sellaslifesciences/comments/1k796w4/potential_buyers_for_sls/" target="_blank">Buyers</a></td></tr>'+
  '<tr><td>CIC severance = imminent sale</td><td><span class="val-part">⚠️</span> 8-K verified; causation <span class="val-no">❌</span></td><td><a href="https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&amp;CIK=0001390478&amp;type=8-K" target="_blank">SEC</a></td></tr>'+
  '<tr><td>Onureg proves maintenance TAM is small</td><td><span class="val-part">⚠️</span> no Onureg peak disclosed</td><td><a href="https://www.sec.gov/Archives/edgar/data/14272/000001427225000039/R34.htm" target="_blank">BMS SEC</a></td></tr>'+
  '</tbody></table>'+
  '<p class="cw-note" style="margin-top:10px"><b>Excluded as fact:</b> guaranteed buyout prices; disclosed M&amp;A negotiations; precise Onureg peak sales — retained only as tagged 🔬/❌ above.</p>';
}
function loadValCommunityDD(){
  if(valCommunityDDLoaded)return;
  valCommunityDDLoaded=true;
  const host=$("valCommunityDDHost");
  if(host)host.innerHTML=valCommunityDDHtml();
}

// ================= MOBILE COLLAPSE (#9) =================
function initMobileCollapse(){
  if(window.innerWidth>768)return;
  ["howworks","panelModelTables","panelTornado","panelBayes","panelIRM","panelT80","panelScmp","panelEvtSens","panelPresetCmp","panelBacktest","panelCW","panelCommunity","panelSlsBench","panelSlsBear","panelSlsComp","panelSlsCommunity","panelValWt1","panelValTam","panelValComp","panelValBear","panelValPresets","panelValCommunity"].forEach(id=>{
    const el=$(id);if(el&&el.tagName==="DETAILS")el.open=false;
  });
}
window.addEventListener("resize",initMobileCollapse);

// patch update: debounced sliders call scheduleUpdate; presets/modes call updateNow directly
const _updateOrig=update;
let settleTimer=null;
// Heavy tail (re-render any expanded IRM/Bayes/backtest panels + rewrite the URL hash)
// runs only after the sliders settle, not on every dragged frame.
function scheduleSettle(){
  clearTimeout(settleTimer);
  settleTimer=setTimeout(()=>{
    settleTimer=null;
    if(sliderDragging)return;
    refreshOpenPanels();
    updateHashQuiet();
  },160);
}
function updateNow(forceFull){
  _updateOrig(forceFull===true);
  if(!restoringState){scheduleSettle();}
}
update=updateNow;

function initCitationHub(){
  const hub=$("citationHubHost");
  if(hub)hub.innerHTML=citationHubHtml();
  const elnHost=$("elnCiteHost");
  if(elnHost){
    const fields=["mixFav","mixInt","mixAdv","batMosFav","batMosInt","batMosAdv","bat3Fav","bat3Int","bat3Adv","gpsDurFav","gpsDurInt","gpsDurAdv","gpsNonDurableGain","batXtx","gpsXtx","txMonth","txMedian","txCure","cens","familyWeights","sapStrata"];
    elnHost.innerHTML="<ul class=\"cite-field-list\">"+fields.map(f=>{
      const html=assumptionCiteHtml(f);
      return html?`<li><code>${f}</code> — ${html}</li>`:"";
    }).filter(Boolean).join("")+"</ul>";
  }
  const summary=$("elnUncertaintySummary");
  if(summary && !summary.dataset.citesWired){
    summary.dataset.citesWired="1";
    summary.innerHTML=summary.innerHTML+
      ' <span class="cite">Key priors: <a href="https://haematologica.org/article/view/5781" target="_blank" rel="noopener">Kurosawa 2010</a> · <a href="https://doi.org/10.1182/blood.2022015850" target="_blank" rel="noopener">ELN 2022</a> · <a href="https://pubmed.ncbi.nlm.nih.gov/34030125/" target="_blank" rel="noopener">Parikh 2021 WCLFU</a> · <a href="https://clinicaltrials.gov/study/NCT04229979" target="_blank" rel="noopener">NCT04229979</a>. Expand below for per-field labels.</span>';
  }
}
function initApp(){
  buildBands();
  initCitationHub();
  initSliderDrag();
  applyEmbedMode();
  initFactsAsOf();
  initScmpSelects();
  initChartInteraction();
  if(!hasShareHash(location.hash)){
    // Force Best Available Guess — do not rely on HTML defaults alone.
    regalMode="forward";
    $("modeForward").classList.add("active");$("modeInverse").classList.remove("active");
    applyRegalPreset("best");
  }else{
    const ok=restoreFromHash();
    if(!ok){
      regalMode="forward";
      applyRegalPreset("best");
    }else if(activeTab==="gps"){
      // applyState already updated; ensure Best path is plausible after restore.
      if(regalMode==="forward"&&activeRegalPreset==="best"&&!isPlausible(readParams())){
        applyRegalPreset("best");
      }
    }else renderTab(activeTab,true);
  }
  updateReadoutTracker();
  initMobileCollapse();
  initMobileNav();
  buildBands2();
  tabsRendered.gps=true;
  if(activeTab!=="gps")renderTab(activeTab,true);
  onClick("btnUsePwin",usePwinInValuation);
  document.querySelectorAll("[data-dilution-stress]").forEach((b)=>{
    b.onclick=()=>applyDilutionStress(Number(b.dataset.dilutionStress));
  });
  on("mcFloor","change",function(){syncRegalPresetMarker();lastMcPwin=null;scheduleUpdate();});
  on("assumeStatus","change",function(){lastMcPwin=null;clearRegalMCOutput("status assumption changed — click Run");scheduleUpdate();});
  onClick("scmpRun",runScenarioDiff);
  ["ev79","ev80"].forEach(id=>{const el=$(id);if(el)el.addEventListener("input",updateEventSensitivity);});
  ["panelScmp","panelEvtSens"].forEach(id=>{const el=$(id);if(el)el.addEventListener("toggle",()=>{if(el.open&&id==="panelEvtSens")updateEventSensitivity();});});
  updateBestEstStrip();
  initLiveQuote();
  initTutorial({
    captureState,
    restoreState:applyState
  });
}
let failureWalk=null;
function initFailureWalkthrough(force){
  if(failureWalk&&!force){
    const bagHr=$("failBagHr"),evaled=failureWalk.evaluate();
    if(bagHr&&evaled?.bag){
      bagHr.textContent=evaled.bag.hr.toFixed(3);
      if($("failBagZ"))$("failBagZ").textContent=evaled.bag.z.toFixed(2);
      if($("failBagFit"))$("failBagFit").textContent=evaled.bag.fit.pass?"pass":"fail";
    }
    return failureWalk;
  }
  failureWalk=initFailureCase({
    document,
    onChange(){
      const evaled=failureWalk?.evaluate();
      if(!evaled?.bag)return;
      if($("failBagHr"))$("failBagHr").textContent=evaled.bag.hr.toFixed(3);
      if($("failBagZ"))$("failBagZ").textContent=evaled.bag.z.toFixed(2);
      if($("failBagFit"))$("failBagFit").textContent=evaled.bag.fit.pass?"pass":"fail";
    }
  });
  const evaled=failureWalk?.evaluate();
  if(evaled?.bag){
    if($("failBagHr"))$("failBagHr").textContent=evaled.bag.hr.toFixed(3);
    if($("failBagZ"))$("failBagZ").textContent=evaled.bag.z.toFixed(2);
    if($("failBagFit"))$("failBagFit").textContent=evaled.bag.fit.pass?"pass":"fail";
  }
  return failureWalk;
}
["panelModelTables","panelIRM","panelBayes","panelBacktest","panelCommunity","panelSlsCommunity","panelValCommunity"].forEach(id=>{const el=$(id);if(el)el.addEventListener("toggle",()=>{if(el.open){if(id==="panelCommunity")loadCommunityDD();else if(id==="panelSlsCommunity")loadSlsCommunityDD();else if(id==="panelValCommunity")loadValCommunityDD();else refreshOpenPanels();}});});
requestAnimationFrame(()=>{
  setTimeout(()=>{
    try{initApp();}finally{forceHideLoading();}
  },0);
});

// ================= TABS & METHODOLOGY =================
const TAB_SHORT_LABELS={gps:"REGAL / GPS",sls009:"SLS-009",value:"Valuation",explain:"Explain",statistics:"The Statistics",biology:"Biology",failure:"Failure case",km:"KM & 95% CI"};
function closeMobileNav(){
  const panel=$("mobileNavPanel"),toggle=$("navToggle"),backdrop=$("mobileNavBackdrop");
  if(!panel)return;
  panel.classList.remove("is-open");
  panel.hidden=true;
  if(toggle){toggle.setAttribute("aria-expanded","false");toggle.setAttribute("aria-label","Open sections menu");}
  if(backdrop){backdrop.classList.remove("is-open");backdrop.hidden=true;}
  document.body.classList.remove("nav-open");
}
function openMobileNav(){
  const panel=$("mobileNavPanel"),toggle=$("navToggle"),backdrop=$("mobileNavBackdrop");
  if(!panel||!toggle)return;
  panel.hidden=false;
  requestAnimationFrame(()=>panel.classList.add("is-open"));
  toggle.setAttribute("aria-expanded","true");
  toggle.setAttribute("aria-label","Close sections menu");
  if(backdrop){backdrop.hidden=false;backdrop.classList.add("is-open");}
  document.body.classList.add("nav-open");
}
function syncMobileNav(t){
  document.querySelectorAll(".mobile-nav-item").forEach(x=>{const on=x.dataset.tab===t;x.classList.toggle("active",on);x.setAttribute("aria-current",on?"page":"false");});
  const lbl=$("hdrActiveTab");
  if(lbl&&TAB_SHORT_LABELS[t])lbl.textContent=TAB_SHORT_LABELS[t];
}
function initMobileNav(){
  const panel=$("mobileNavPanel"),toggle=$("navToggle"),backdrop=$("mobileNavBackdrop");
  if(!panel||!toggle)return;
  toggle.onclick=()=>{panel.classList.contains("is-open")?closeMobileNav():openMobileNav();};
  if(backdrop)backdrop.onclick=closeMobileNav;
  document.addEventListener("keydown",e=>{if(e.key==="Escape")closeMobileNav();});
  document.addEventListener("click",e=>{
    if(!panel.classList.contains("is-open"))return;
    const t=e.target;
    if(!panel.contains(t)&&!toggle.contains(t))closeMobileNav();
  });
  panel.querySelectorAll(".mobile-nav-item").forEach(btn=>{
    btn.onclick=()=>{switchTab(btn.dataset.tab);closeMobileNav();if(!restoringState)window.scrollTo(0,0);};
  });
}
function toggleMethod(id){const e=$(id);e.hidden=!e.hidden;}
window.toggleMethod=toggleMethod;
function renderTab(t,force){
  if(t==="sls009"&&(force||tabsDirty.sls009||!tabsRendered.sls009)){renderSLS();tabsRendered.sls009=true;tabsDirty.sls009=false;}
  if(t==="value"&&(force||tabsDirty.value||!tabsRendered.value)){renderVal();tabsRendered.value=true;tabsDirty.value=false;}
  if(t==="explain"&&(force||!tabsRendered.explain)){showLevel(curLvl);tabsRendered.explain=true;}
  if(t==="statistics"){tabsRendered.statistics=true;}
  if(t==="biology"){initBioDiagrams();tabsRendered.biology=true;}
  if(t==="failure"){initFailureWalkthrough(force);tabsRendered.failure=true;}
  if(t==="km"){renderToplinePanel();tabsRendered.km=true;}
}
function switchTab(t){
  activeTab=t;
  document.querySelectorAll(".tabbtn").forEach(x=>{const on=x.dataset.tab===t;x.classList.toggle("active",on);x.setAttribute("aria-selected",on?"true":"false");});
  syncMobileNav(t);
  closeMobileNav();
  ["gps","sls009","value","explain","statistics","biology","failure","km"].forEach(id=>{$("tab-"+id).hidden=(id!==t);});
  updateReadoutVisibility();
  renderTab(t);
  if(!restoringState)updateHashQuiet();
}
document.querySelectorAll(".tabbtn").forEach(b=>b.onclick=()=>{switchTab(b.dataset.tab);if(!restoringState)window.scrollTo(0,0);});
function drawExp(id,arms,tmax){
  const cv=$(id),dpr=window.devicePixelRatio||1,W=920,H=360;cv.width=W*dpr;cv.height=H*dpr;cv.style.height=H+"px";
  const ctx=cv.getContext("2d");ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
  const L=48,R=16,Tp=12,B=34,X=t=>L+(W-L-R)*t/tmax,Y=s=>Tp+(H-Tp-B)*(1-s);
  ctx.font="11px sans-serif";
  for(let s=0;s<=1.001;s+=0.25){ctx.strokeStyle="#eef0f3";ctx.beginPath();ctx.moveTo(L,Y(s));ctx.lineTo(W-R,Y(s));ctx.stroke();ctx.fillStyle="#9aa1ac";ctx.textAlign="right";ctx.fillText((s*100).toFixed(0)+"%",L-6,Y(s)+3);}
  for(let t=0;t<=tmax;t+=6){ctx.strokeStyle="#f3f4f6";ctx.beginPath();ctx.moveTo(X(t),Tp);ctx.lineTo(X(t),H-B);ctx.stroke();ctx.fillStyle="#9aa1ac";ctx.textAlign="center";ctx.fillText(t+"m",X(t),H-B+15);}
  ctx.strokeStyle="#c9ccd2";ctx.setLineDash([5,4]);ctx.beginPath();ctx.moveTo(L,Y(0.5));ctx.lineTo(W-R,Y(0.5));ctx.stroke();ctx.setLineDash([]);
  let ly=Tp+6;arms.forEach(a=>{ctx.strokeStyle=a.c;ctx.lineWidth=2.6;ctx.beginPath();for(let t=0;t<=tmax;t+=0.5){const s=Math.exp(-LN2*t/a.med),x=X(t),y=Y(s);t===0?ctx.moveTo(x,y):ctx.lineTo(x,y);}ctx.stroke();ctx.fillStyle=a.c;ctx.fillRect(X(tmax*0.5),ly,12,3);ctx.fillStyle="#333";ctx.font="12px sans-serif";ctx.textAlign="left";ctx.fillText(a.lbl+" (med "+a.med.toFixed(1)+"m)",X(tmax*0.5)+16,ly+4);ly+=16;});
}

// ================= TAB 2 : SLS-009 =================
function computeValuationMetrics(){
  return computeValuationMetricsPure({
    cr2:+$("v_cr2").value,cr1:+$("v_cr1").value,gpen:+$("v_gpen").value,gprice:+$("v_gprice").value,gyears:+$("v_gyears").value,
    flpool:+$("v_flpool").value,rrpool:+$("v_rrpool").value,spen:+$("v_spen").value,sprice:+$("v_sprice").value,syears:+$("v_syears").value,
    platform:+$("v_platform").value,mult:+$("v_mult").value,shares:+$("v_shares").value,
    cash:$("v_cash")?+$("v_cash").value:DEFAULT_CASH_M,
    riskadj:$("v_riskadj")&&$("v_riskadj").checked,pgps:+$("v_pgps").value,psls:+$("v_psls").value
  });
}
function liveValOverrides(){
  const cashEl=$("v_cash"),raEl=$("v_riskadj");
  return{
    cr2:+$("v_cr2").value,cr1:+$("v_cr1").value,gpen:+$("v_gpen").value,gprice:+$("v_gprice").value,gyears:+$("v_gyears").value,
    flpool:+$("v_flpool").value,rrpool:+$("v_rrpool").value,spen:+$("v_spen").value,sprice:+$("v_sprice").value,syears:+$("v_syears").value,
    platform:+$("v_platform").value,mult:+$("v_mult").value,shares:+$("v_shares").value,
    cash:cashEl?+cashEl.value:DEFAULT_CASH_M,
    riskadj:raEl?raEl.checked:true,pgps:+$("v_pgps").value,psls:+$("v_psls").value
  };
}
function updateBestEstStrip(){
  if(embedMode||!$("bestEstStrip"))return;
  const vo=liveValOverrides();
  const{label,gpsHr,slsOsRatio,EV,ps,psGross,neutralRidgeHrNote,pgps}=computeFrozenBestEst(vo);
  const presetEl=$("bePresetLabel");
  if(presetEl){
    presetEl.textContent=label;
    presetEl.title="Biology-first clinical scenario (fixed). Risk-adj uses valuation P(GPS)="+pgps+"% — a judgmental user prior, not Tab 1 clinical P(win). "+neutralRidgeHrNote+" (identifiability ridge; biology-first readout is scenario-dependent)";
  }
  const gpsEl=$("beGpsHr");
  if(gpsEl){
    gpsEl.textContent=TOPLINE.hr.toFixed(2);
    gpsEl.title="Nov 17, 2026 topline HR. Pre-readout biology-first model on this page was "+(isNaN(gpsHr)?"unavailable":gpsHr.toFixed(2))+". "+neutralRidgeHrNote;
  }
  const ridgeEl=$("beRidgeNote");
  if(ridgeEl)ridgeEl.textContent="p="+TOPLINE.pTwoSided.toFixed(3)+" · "+TOPLINE.mosGps.toFixed(1)+" vs "+TOPLINE.mosBat.toFixed(1)+" mo";
  const slsEl=$("beSlsHr");
  if(slsEl)slsEl.textContent=slsOsRatio.toFixed(2);
  const buyEl=$("beBuyout");
  if(buyEl){
    buyEl.textContent="$"+ps.toFixed(0)+"/sh";
    buyEl.title="Equity $/sh = (EV + cash) / FD shares (risk-adj when enabled). Gross @100% success: $"+psGross.toFixed(0)+"/sh. EV $"+(EV/1000).toFixed(1)+"B.";
  }
  const buyLabelEl=$("beBuyoutLabel");
  if(buyLabelEl)buyLabelEl.innerHTML=(label.indexOf("gross")>=0?"Gross equity $/sh":"Risk-adj equity $/sh")+' <span class="tag m">model</span>';
  const grossEl=$("beGrossPs");
  if(grossEl)grossEl.textContent="gross @100% $"+psGross.toFixed(0)+"/sh";
  updateMarketQuoteUI(vo);
}
function sharesMForQuote(vo){
  const sharesEl=$("v_shares");
  const s=sharesEl?+sharesEl.value:vo?.shares;
  return Number.isFinite(s)&&s>0?s:FD_SHARES_M;
}
function updateMarketQuoteUI(vo){
  if(embedMode)return;
  const priceEl=$("beLivePrice"),metaEl=$("beLiveMeta"),vsEl=$("beVsMkt");
  if(!priceEl&&!metaEl&&!vsEl)return;
  const frozen=computeFrozenBestEst(vo||liveValOverrides());
  if(liveQuote?.loading){
    if(priceEl){priceEl.textContent="…";priceEl.classList.add("best-est-val--loading");}
    if(metaEl)metaEl.textContent="fetching…";
    if(vsEl)vsEl.textContent="—";
    return;
  }
  if(!liveQuote?.ok){
    if(priceEl){priceEl.textContent="—";priceEl.classList.remove("best-est-val--loading");priceEl.classList.add("best-est-val--error");}
    if(metaEl)metaEl.textContent=liveQuote?.error?"quote unavailable":"—";
    if(vsEl)vsEl.textContent="—";
    return;
  }
  const q=liveQuote;
  if(priceEl){
    priceEl.classList.remove("best-est-val--loading","best-est-val--error");
    priceEl.textContent=formatApproxPrice(q.price,q.currency);
    priceEl.title=buildQuoteMeta(q);
  }
  if(metaEl)metaEl.textContent=buildQuoteMeta(q)||"—";
  if(vsEl){
    // Compare model equity and market value on the same modeled fully diluted
    // share denominator; vendor market cap normally uses a basic-share basis.
    const shares=sharesMForQuote(vo);
    const capM=shares*q.price;
    const u=computeVsMarketUpside(frozen.equity,capM);
    vsEl.textContent=u.upsideLabel;
    vsEl.title="Model risk-adj equity $"+(frozen.equity/1000).toFixed(1)+"B vs live price × modeled FD shares "+(capM>=1000?(capM/1000).toFixed(1)+"B":Math.round(capM)+"M");
  }
}
let lastQuoteSharesM=null;
function refreshLiveQuotePollIfSharesChanged(sharesM){
  const s=Number.isFinite(sharesM)&&sharesM>0?sharesM:sharesMForQuote();
  if(!Number.isFinite(s)||s<=0||lastQuoteSharesM===s)return;
  lastQuoteSharesM=s;
  initLiveQuote();
}
function initLiveQuote(){
  if(embedMode||typeof fetch==="undefined")return;
  const sharesM=sharesMForQuote();
  lastQuoteSharesM=sharesM;
  if(stopQuotePoll)stopQuotePoll();
  stopQuotePoll=startLiveQuotePoll(DEFAULT_TICKER,(q)=>{liveQuote=q;updateMarketQuoteUI(liveValOverrides());},{sharesM});
}
function renderSLS(){
  const os=+$("sls_os").value,bench=+$("sls_bench").value,orr=+$("sls_orr").value;
  const flb=+$("fl_base").value,fls=+$("fl_sls").value,tpb=+$("tp_base").value,tps=+$("tp_sls").value;
  $("v_slsos").textContent=os.toFixed(1)+" m";$("v_slsbench").textContent=bench.toFixed(1)+" m";$("v_slsorr").textContent=orr+" %";
  $("v_flbase").textContent=flb.toFixed(1)+" m";$("v_flsls").textContent=fls.toFixed(1)+" m";$("v_tpbase").textContent=tpb.toFixed(1)+" m";$("v_tpsls").textContent=tps.toFixed(1)+" m";
  const fold=os/bench,osRatio=bench/os,gain=os-bench;
  $("oFold").innerHTML=fold.toFixed(1)+'×';$("oHReq").innerHTML=osRatio.toFixed(2);$("oGain").innerHTML='+'+gain.toFixed(1)+' <small>m</small>';$("oORR").innerHTML=orr+' <small>%</small>';
  const ap=Math.min(100,100*(1-Math.exp(-(fold-1)/2))*0.6 + orr/70*40);
  const good=ap>=60;$("oApprov").className="verdict "+(good?"v-win":(ap>=40?"v-none":"v-lose"));
  $("oApprov").innerHTML="<b>Accelerated-approval readiness (heuristic): "+ap.toFixed(0)+"/100.</b> "+(good?"Strong single-arm case — large OS fold-improvement over a dismal benchmark plus solid ORR.":(ap>=40?"Plausible but benchmark-dependent; a randomized confirmatory trial likely needed.":"Weak — needs a bigger effect or higher ORR."));
  $("oFront").innerHTML="<b>Frontline (bigger market):</b> +SLS-009 lifts Aza/Ven mOS by <b>"+(fls-flb).toFixed(1)+" mo</b> ("+flb.toFixed(1)+"→"+fls.toFixed(1)+", control per <a href=\"https://www.nejm.org/doi/full/10.1056/NEJMoa2012971\" target=\"_blank\" rel=\"noopener\">VIALE-A</a>); in TP53-mut by <b>"+(tps-tpb).toFixed(1)+" mo</b> ("+tpb.toFixed(1)+"→"+tps.toFixed(1)+"). <span class=\"tag a\">Projections</span> — a randomized Phase 3 would test them.";
  drawExp("slsChart",[{med:os,c:getCSS('--gps'),lbl:"SLS-009 + AZA/VEN"},{med:bench,c:getCSS('--bat'),lbl:"historical benchmark"}],36);
  if(typeof renderBands2==="function")renderBands2();
}
const debouncedRenderSLS=debounce(renderSLS,75);
function onSlsInput(){clearSlsMCOutput();tabsDirty.sls009=true;if(activeTab==="sls009")debouncedRenderSLS();}
["sls_os","sls_bench","sls_orr","fl_base","fl_sls","tp_base","tp_sls"].forEach(id=>on(id,"input",onSlsInput));

// ================= TAB 3 : VALUATION =================
function fmtB(x){return x>=1000?'$'+(x/1000).toFixed(2)+'B':'$'+x.toFixed(0)+'M';}
function renderVal(){
  const cr2=+$("v_cr2").value,cr1=+$("v_cr1").value,gpen=+$("v_gpen").value/100,gprice=+$("v_gprice").value,gyears=+$("v_gyears").value;
  const flpool=+$("v_flpool").value,rrpool=+$("v_rrpool").value,spen=+$("v_spen").value/100,sprice=+$("v_sprice").value,syears=+$("v_syears").value;
  const platform=+$("v_platform").value,mult=+$("v_mult").value,shares=+$("v_shares").value,cash=$("v_cash")?+$("v_cash").value:DEFAULT_CASH_M;
  $("vv_cr2").textContent=cr2.toLocaleString();$("vv_cr1").textContent=cr1.toLocaleString();$("vv_gpen").textContent=(gpen*100).toFixed(0)+" %";$("vv_gprice").textContent="$"+gprice+" K";$("vv_gyears").textContent=gyears.toFixed(1)+" yr";
  $("vv_flpool").textContent=flpool.toLocaleString();$("vv_rrpool").textContent=rrpool.toLocaleString();$("vv_spen").textContent=(spen*100).toFixed(0)+" %";$("vv_sprice").textContent="$"+sprice+" K";$("vv_syears").textContent=syears.toFixed(1)+" yr";
  $("vv_platform").textContent="$"+platform.toFixed(1)+" B";$("vv_mult").textContent=mult.toFixed(1)+"×";$("vv_shares").textContent=shares.toFixed(1).replace(/\.0$/,"")+" M";
  document.querySelectorAll("[data-dilution-stress]").forEach((b)=>{
    b.classList.toggle("p-def",Math.abs(Number(b.dataset.dilutionStress)-shares)<0.05);
  });
  const cashLab=$("vv_cash");if(cashLab)cashLab.textContent="$"+cash.toFixed(1)+" M";
  const ra=$("v_riskadj")&&$("v_riskadj").checked;
  const raTag=ra?'<span class="tag a">risk-adj</span>':'<span class="tag m">gross</span>';
  const{gpool,gpsPeak,slsPeak,totPeak,EV,equity,ps,evPerShare}=computeValuationMetrics();
  $("oGpsPeak").innerHTML=fmtB(gpsPeak)+" "+raTag;$("oSlsPeak").innerHTML=fmtB(slsPeak)+" "+raTag;$("oTotPeak").innerHTML=fmtB(totPeak)+" "+raTag;
  $("oPool").innerHTML=Math.round(gpool).toLocaleString();
  $("oEV").textContent=fmtB(EV);
  const evHead=$("oEvHead");if(evHead)evHead.innerHTML=(ra?"Risk-adjusted enterprise value":"Gross enterprise value")+' <span class="tag m">model output</span>';
  const eqHead=$("oEquityHead");if(eqHead)eqHead.innerHTML=(ra?"Risk-adj equity value":"Gross equity value")+' <span class="tag m">EV + cash</span>';
  const oEq=$("oEquity");if(oEq)oEq.textContent=fmtB(equity);
  $("oPS").textContent="$"+ps.toFixed(2)+(ra?" risk-adj equity/sh":" gross equity/sh");
  const oPsDil=$("oPsDil");
  if(oPsDil){
    const dilNote=formatShareDilutionSubtitle(shares);
    if(dilNote){oPsDil.textContent=dilNote;oPsDil.hidden=false;}
    else{oPsDil.textContent="";oPsDil.hidden=true;}
  }
  const oEvPs=$("oEvPs");if(oEvPs)oEvPs.textContent="$"+evPerShare.toFixed(2)+" EV/sh";
  const buyLo=(totPeak*Math.max(1,mult-1.5)+platform*1000+cash)/shares, buyHi=(totPeak*(mult+1.5)+platform*1000+cash)/shares;
  $("oBuy").textContent="$"+buyLo.toFixed(0)+"–$"+buyHi.toFixed(0)+"/sh";
  $("oValNote").innerHTML=(ra?"Peaks and EV are risk-adjusted by P(GPS) and P(SLS-009) below. ":"Peaks and EV are <b>gross</b> (100% approval) — enable risk-adjustment in the MC panel to scale peaks. ")+"Peak sales = new-starts × penetration × avg-years-on-therapy × price (<span class=\"tag m\">model output</span>). GPS years are a <span class=\"tag a\">commercial duration assumption</span>, not a protocol cap: CT.gov lists Y2 Q2M and post-2-year Q3M dosing until relapse. EV = "+(ra?"risk-adj ":"")+"peak × "+mult.toFixed(1)+"× + $"+platform.toFixed(1)+"B WT1 platform lump (not peak×multiple). <b>Equity $/sh = (EV + cash) / FD shares</b> (cash $"+cash.toFixed(1)+"M"+(Math.abs(cash-DEFAULT_CASH_M)>0.05?"; default $"+DEFAULT_CASH_M.toFixed(1)+"M":"")+"; basic outstanding ~201.9M vs FD modeled "+shares+"M). Buyout range ≈ equity ±1.5× peak, not peak sales alone. Multiple ~4–8× (<a href=\"https://www.sec.gov/Archives/edgar/data/1667633/000110465920043980/a20-14980_68k.htm\" target=\"_blank\" rel=\"noopener\">Gilead–Forty Seven</a>). Every input is an <span class=\"tag a\">assumption</span>; not investment advice.";
  updateBestEstStrip();
  if(typeof renderBands2==="function")renderBands2();
}
const debouncedRenderVal=debounce(renderVal,75);
function onValInput(){
  clearValMCOutput();
  tabsDirty.value=true;
  refreshLiveQuotePollIfSharesChanged(+$("v_shares").value);
  updateBestEstStrip();
  if(activeTab==="value")debouncedRenderVal();
  else if(!restoringState)updateHashQuiet();
}
["v_cr2","v_cr1","v_gpen","v_gprice","v_gyears","v_flpool","v_rrpool","v_spen","v_sprice","v_syears","v_platform","v_mult","v_shares","v_cash"].forEach(id=>on(id,"input",onValInput));
on("v_riskadj","change",onValInput);
// ---- generic prior/implausible/anchor bands for Tab 2 & 3 sliders ----
const CFG2=[
 {id:"sls_os",min:4,max:16,sig:{b1:[7,11],b2:[5.5,13],b3:[4,15]},anchor:8.9,src:"SELLAS Dec-2024 PR / ASH 2025"},
 {id:"sls_bench",min:1.5,max:7,sig:{b1:[3,5.5],b2:[2,6.5],b3:[1.5,7]},anchor:4.0,src:"Fatima 2026: 4.0m overall after Ven-HMA failure, 6.0m with active Ven-containing salvage; Zainaldin 2022 company comparator ~2.4m"},
 {id:"sls_orr",min:20,max:70,sig:{b1:[40,58],b2:[30,65],b3:[20,70]},anchor:46,src:"SELLAS ASH 2024/2025 (46% all, 58% 1-prior)"},
 {id:"fl_base",min:10,max:20,sig:{b1:[13,16],b2:[12,17],b3:[10,20]},anchor:14.7,src:"VIALE-A, DiNardo NEJM 2020 (14.7m)"},
 {id:"fl_sls",min:14,max:30,sig:{b1:[18,24],b2:[15,27],b3:[14,30]},imp:[28,30],anchor:22,src:"SELLAS / Confident Web projection"},
 {id:"tp_base",min:3,max:8,sig:{b1:[4.5,6],b2:[3.5,7],b3:[3,8]},anchor:5.3,src:"VIALE-A TP53 subgroup (~5.3m)"},
 {id:"tp_sls",min:8,max:20,sig:{b1:[12,17],b2:[9,19],b3:[8,20]},anchor:15,src:"SELLAS / Confident Web projection"},
 {id:"v_cr2",min:1000,max:6000,sig:{b1:[2000,4000],b2:[1500,5000],b3:[1000,6000]},anchor:3000,src:"Confident Web est.; SEER AML incidence ~20.8K/yr"},
 {id:"v_cr1",min:2000,max:12000,sig:{b1:[4000,8000],b2:[3000,10000],b3:[2000,12000]},anchor:6000,src:"Confident Web est.; SEER/ACS; >60% relapse"},
 {id:"v_gpen",min:10,max:80,sig:{b1:[35,65],b2:[25,75],b3:[10,80]},imp:[70,80],src:"assumption (first-in-class maintenance)"},
 {id:"v_gprice",min:100,max:300,sig:{b1:[130,200],b2:[110,250],b3:[100,300]},imp:[250,300],src:"US orphan-oncology pricing comps"},
 {id:"v_gyears",min:1,max:5,sig:{b1:[2,4],b2:[1.5,4.5],b3:[1,5]},src:"commercial average-duration assumption; REGAL can dose Q2M in Year 2 and Q3M after 2 years until relapse (NCT04229979)"},
 {id:"v_flpool",min:5000,max:15000,sig:{b1:[7000,12000],b2:[5000,14000],b3:[5000,15000]},src:"SEER-derived (unfit newly-dx AML)"},
 {id:"v_rrpool",min:2000,max:8000,sig:{b1:[3000,6000],b2:[2000,7000],b3:[2000,8000]},src:"SEER-derived; >60% relapse"},
 {id:"v_spen",min:10,max:70,sig:{b1:[25,55],b2:[15,65],b3:[10,70]},imp:[60,70],src:"assumption (add-on to SoC)"},
 {id:"v_sprice",min:100,max:300,sig:{b1:[130,200],b2:[110,250],b3:[100,300]},imp:[250,300],src:"US oncology pricing comps"},
 {id:"v_syears",min:0.7,max:3,sig:{b1:[1,2],b2:[0.8,2.5],b3:[0.7,3]},src:"derived (active-disease, shorter)"},
 {id:"v_platform",min:0,max:15,sig:{b1:[1,5],b2:[0,8],b3:[0,15]},imp:[10,15],src:"WT1 breadth — Cheever 2009 (NCI #1 antigen); early-stage"},
 {id:"v_mult",min:2,max:10,sig:{b1:[4,7],b2:[3,8],b3:[2,10]},imp:[8,10],src:"biotech oncology M&A convention (~4–8× peak sales)"},
 {id:"v_shares",min:175,max:260,sig:{b1:[210,225],b2:[205,242],b3:[175,260]},anchor:217.6,src:"Q2 2026 10-Q: ~201.9M basic; FD modeled ~217.6M including outstanding warrants/options/RSUs"},
 {id:"v_cash",min:50,max:200,sig:{b1:[120,150],b2:[90,175],b3:[50,200]},anchor:138.3,src:"SELLAS Q2 2026 PR / 10-Q — cash $138.3M Jun 30 2026"}
];
function pctB(v,mn,mx){return Math.min(100,Math.max(0,(v-mn)/(mx-mn)*100));}
function buildBands2(){CFG2.forEach(c=>{const host=$("band2-"+c.id);if(!host)return;host.style.position="relative";host.style.height="12px";host.innerHTML="";
  const strip=document.createElement("div");strip.className="strip sigma";strip.style.top="1px";strip.title=c.src||"";
  const seg=(lohi,op)=>{const s=document.createElement("div");s.className="seg";s.style.left=pctB(lohi[0],c.min,c.max)+"%";s.style.width=(pctB(lohi[1],c.min,c.max)-pctB(lohi[0],c.min,c.max))+"%";s.style.background="rgba(47,111,237,"+op+")";return s;};
  strip.appendChild(seg(c.sig.b3,0.14));strip.appendChild(seg(c.sig.b2,0.28));strip.appendChild(seg(c.sig.b1,0.5));
  if(c.imp){const im=document.createElement("div");im.className="seg imp";im.title="Aggressive / hard to defend — "+(c.src||"");im.style.left=pctB(c.imp[0],c.min,c.max)+"%";im.style.width=(pctB(c.imp[1],c.min,c.max)-pctB(c.imp[0],c.min,c.max))+"%";strip.appendChild(im);}
  host.appendChild(strip);
  if(c.anchor!=null){const a=document.createElement("div");a.style.position="absolute";a.style.top="-3px";a.style.left="calc("+pctB(c.anchor,c.min,c.max)+"% - 4px)";a.style.fontSize="9px";a.style.color="#111";a.textContent="◆";a.title="reported/anchor value: "+c.anchor;host.appendChild(a);}
  const mk=document.createElement("div");mk.className="marker";mk.id="mk2-"+c.id;mk.style.height="12px";host.appendChild(mk);
});}
function renderBands2(){CFG2.forEach(c=>{const m=$("mk2-"+c.id);if(m)m.style.left="calc("+pctB(+$(c.id).value,c.min,c.max)+"% - 1px)";});}

// ---- Tab 2 / Tab 3 preset scenarios ----
const SLSP=SLS_PRESETS;
const secondaryWorkers={sls:null,val:null};
function stopSecondaryWorker(key){
  const worker=secondaryWorkers[key];
  if(worker){worker.terminate();secondaryWorkers[key]=null;}
  const btn=$(key==="sls"?"mcSlsRun":"mcValRun");if(btn)btn.disabled=false;
}
function clearSlsMCOutput(msg){
  stopSecondaryWorker("sls");
  const status=$("mcSlsStatus"),stats=$("mcSlsStats"),hist=$("mcSlsHist");
  if(status)status.textContent=msg||"inputs changed — click Run";
  if(stats)stats.textContent="";
  if(hist)hist.innerHTML="";
}
function clearValMCOutput(msg){
  stopSecondaryWorker("val");
  const status=$("mcValStatus"),stats=$("mcValStats"),hist=$("mcValHist");
  if(status)status.textContent=msg||"inputs changed — click Run";
  if(stats)stats.textContent="";
  if(hist)hist.innerHTML="";
}
document.querySelectorAll("button[data-sls]").forEach(b=>b.onclick=()=>{const name=b.dataset.sls;activeSlsPreset=name;const q=SLSP[name];for(const k in q)$(k).value=q[k];clearSlsMCOutput("preset changed — click Run");highlightPresets("button[data-sls]","sls",name);renderSLS();});
const VALP=VALUATION_PRESETS;
document.querySelectorAll("button[data-val]").forEach(b=>b.onclick=()=>{const name=b.dataset.val;activeValPreset=name;const q=VALP[name];for(const k in q)$(k).value=q[k];clearValMCOutput("preset changed — click Run");highlightPresets("button[data-val]","val",name);renderVal();});

// ---- generic histogram + samplers for Tab 2/3 Monte Carlo ----
function drawHist(hostId,vals,lo,hi,bin,thr,greenBelow){
  const n=vals.length;if(!n){$(hostId).innerHTML="";return;}
  const bins=[];for(let b=lo;b<hi-1e-9;b+=bin){let c=0;for(const v of vals)if(v>=b&&v<b+bin)c++;bins.push([b,100*c/n]);}
  const mx=Math.max.apply(null,bins.map(x=>x[1]).concat([1]));
  const s=vals.slice().sort((a,b)=>a-b);
  const qf=q=>s[Math.min(s.length-1,Math.floor(q*s.length))];
  const p5=qf(0.05),p50=qf(0.5),p95=qf(0.95);
  const span=hi-lo,mk=v=>Math.min(99,Math.max(0,(v-lo)/span*100));
  let h='<div class="mc-hist-wrap"><div class="mc-hist-bars" style="height:120px">';
  bins.forEach(bp=>{const b=bp[0],pc=bp[1];let col="var(--accent)";if(thr!=null)col=(((b+bin/2)<thr)===greenBelow)?"var(--good)":"var(--bad)";h+='<div title="'+b.toFixed(bin<1?2:0)+'–'+(b+bin).toFixed(bin<1?2:0)+': '+pc.toFixed(1)+'%" style="flex:1;height:'+(pc/mx*100).toFixed(1)+'%;background:'+col+';border-radius:2px 2px 0 0;min-height:'+(pc>0?2:0)+'px"></div>';});
  h+='</div>';
  if(n>10){
    h+='<div class="mc-hist-markers" style="height:120px">';
    h+='<div class="mc-hist-marker lo" style="left:'+mk(p5)+'%;height:120px" title="5th pct"></div>';
    h+='<div class="mc-hist-marker med" style="left:'+mk(p50)+'%;height:120px" title="median"></div>';
    h+='<div class="mc-hist-marker hi" style="left:'+mk(p95)+'%;height:120px" title="95th pct"></div>';
    h+='</div></div>';
  }else h+='</div>';
  const step=Math.max(1,Math.ceil(bins.length/8));
  h+='<div class="mc-hist-axis">';
  bins.forEach((bp,i)=>{h+='<div>'+((i%step===0)?bp[0].toFixed(bin<1?2:0):"")+'</div>';});
  h+='</div><div class="mc-hist-caption">5th '+p5.toFixed(bin<1?2:1)+' · median '+p50.toFixed(bin<1?2:1)+' · 95th '+p95.toFixed(bin<1?2:1)+'</div>';
  $(hostId).innerHTML=h;
}
function sd2(id){const c=CFG2.find(x=>x.id===id);return (c.sig.b1[1]-c.sig.b1[0])/2;}
function qtl(a,q){const s=a.slice().sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(q*s.length))];}
function secondarySpecs(ids){return ids.map(id=>{const c=CFG2.find(x=>x.id===id);return{id,sd:sd2(id),min:c.min,max:c.max};});}

function mcSLS(){
  stopSecondaryWorker("sls");
  const ids=["sls_os","sls_bench","fl_base","fl_sls"],N=mcDrawLimit(20000,"sls"),flev=+$("sls_flev").value;
  $("v_slsflev").textContent=flev;$("mcSlsStatus").textContent="running in background…";$("mcSlsRun").disabled=true;
  const worker=createCalculationWorker();secondaryWorkers.sls=worker;
  worker.onmessage=event=>{
    if(secondaryWorkers.sls!==worker)return;
    if(event.data?.type==="error"){stopSecondaryWorker("sls");$("mcSlsStatus").textContent="Simulation failed: "+event.data.message;return;}
    if(event.data?.type!=="done")return;
    stopSecondaryWorker("sls");
    const{folds,flhrs,pwSum,big,draws}=event.data,pFL=100*pwSum/draws;
    $("mcSlsStatus").textContent=draws.toLocaleString()+" draws";
    $("mcSlsStats").innerHTML="r/r: median OS fold <b>"+qtl(folds,.5).toFixed(1)+"×</b> (90% model interval "+qtl(folds,.05).toFixed(1)+"–"+qtl(folds,.95).toFixed(1)+"×), P(≥2× vs benchmark) <b>"+(100*big/draws).toFixed(0)+"%</b> &nbsp;·&nbsp; frontline: median OS ratio <b>"+qtl(flhrs,.5).toFixed(2)+"</b>, <b style='color:"+(pFL>50?'var(--good)':'var(--bad)')+"'>P(Phase-3 significant) "+pFL.toFixed(0)+"%</b> <span style='color:var(--muted);font-size:11px'>(proxy from median ratio, not SAP log-rank)</span>";
    drawHist("mcSlsHist",flhrs,0.4,1.0,0.05,0.75,true);
  };
  worker.onerror=event=>{if(secondaryWorkers.sls!==worker)return;stopSecondaryWorker("sls");$("mcSlsStatus").textContent="Simulation failed: "+(event.message||"worker error");};
  worker.postMessage({mode:"slsMonteCarlo",draws:N,flev,specs:secondarySpecs(ids),centers:Object.fromEntries(ids.map(id=>[id,+$(id).value]))});
}
on("mcSlsRun","click",function(){
  mcSLS();
});
on("sls_flev","input",function(){$("v_slsflev").textContent=$("sls_flev").value;});

function mcVal(){
  stopSecondaryWorker("val");
  const ids=["v_cr2","v_cr1","v_gpen","v_gprice","v_gyears","v_flpool","v_rrpool","v_spen","v_sprice","v_syears","v_platform","v_mult","v_shares","v_cash"];
  const N=mcDrawLimit(20000,"val"),ra=$("v_riskadj").checked,pG=+$("v_pgps").value/100,pS=+$("v_psls").value/100;
  $("mcValStatus").textContent="running in background…";$("mcValRun").disabled=true;
  const worker=createCalculationWorker();secondaryWorkers.val=worker;
  worker.onmessage=event=>{
    if(secondaryWorkers.val!==worker)return;
    if(event.data?.type==="error"){stopSecondaryWorker("val");$("mcValStatus").textContent="Simulation failed: "+event.data.message;return;}
    if(event.data?.type!=="done")return;
    stopSecondaryWorker("val");
    const{evs,pss,draws,riskAdjusted}=event.data;
  const over10=100*evs.filter(v=>v>10).length/N;
  $("mcValStatus").textContent=draws.toLocaleString()+" draws"+(riskAdjusted?" (risk-adjusted)":" (unadjusted)");
  $("mcValStats").innerHTML="median EV <b>$"+qtl(evs,.5).toFixed(1)+"B</b> (90% model interval $"+qtl(evs,.05).toFixed(1)+"–$"+qtl(evs,.95).toFixed(1)+"B) &nbsp;·&nbsp; median equity <b>$"+qtl(pss,.5).toFixed(0)+"/share</b> ($"+qtl(pss,.05).toFixed(0)+"–$"+qtl(pss,.95).toFixed(0)+") &nbsp;·&nbsp; P(EV &gt; $10B) <b>"+over10.toFixed(0)+"%</b>";
  const hi=Math.max(10,Math.min(70,Math.ceil(qtl(evs,.97)/5)*5));
  drawHist("mcValHist",evs,0,hi,hi/24,null,true);
  };
  worker.onerror=event=>{if(secondaryWorkers.val!==worker)return;stopSecondaryWorker("val");$("mcValStatus").textContent="Simulation failed: "+(event.message||"worker error");};
  worker.postMessage({mode:"valMonteCarlo",draws:N,riskAdjusted:ra,pG,pS,specs:secondarySpecs(ids),centers:Object.fromEntries(ids.map(id=>[id,+$(id).value]))});
}
on("mcValRun","click",function(){
  mcVal();
});
["v_pgps","v_psls"].forEach(id=>on(id,"input",function(){$("v_vpgps").textContent=$("v_pgps").value+"%";$("v_vpsls").textContent=$("v_psls").value+"%";onValInput();}));

// ================= TAB 4 : EXPLAIN =================
var curLvl="eli5";
const EXPL={
 eli5:"<h3>The super-simple version</h3>"+
  "<p><b>GPS (the vaccine) — REGAL trial.</b> AML is a blood cancer that often comes back after treatment. GPS (galinpepimut-S) is like a training video for your body's immune soldiers, teaching them to spot a protein called WT1 on cancer cells. In the REGAL trial (<a href='https://clinicaltrials.gov/study/NCT04229979' target='_blank'>NCT04229979</a>), 127 patients were randomly split: half got GPS, half got the doctor's best usual care (watch-and-wait, chemo, or venetoclax). The trial ends when 80 patients have died — 78 so far (<a href='https://www.globenewswire.com/news-release/2026/05/12/3293399/0/en/sellas-life-sciences-reports-first-quarter-2026-financial-results-and-provides-corporate-update.html' target='_blank'>May 2026 update</a>). SELLAS tells us the <i>total</i> deaths at three checkpoints (60, 72, 78) but keeps secret which group each person was in. That secrecy (blinding) keeps the test fair — but it also means we can only guess a <b>range</b> of how well GPS works, not one exact answer. What we <i>don't</i> know: how many deaths were in the GPS group vs the control group.</p>"+
  "<p><b>SLS-009 (the helper pill).</b> Sometimes cancer stops listening to venetoclax, a common AML drug. SLS-009 (tambiciclib) blocks CDK9 and is given with azacitidine + venetoclax in a small Phase 2 test (<a href='https://clinicaltrials.gov/study/NCT04588922' target='_blank'>NCT04588922</a>). At ASH 2025, the least-pretreated patients lived about <b>8.9 months</b> vs about <b>2.5–2.6 months</b> expected from old charts (<a href='https://doi.org/10.1080/10428194.2022.2113530' target='_blank'>Zainaldin 2022</a>). Response rate was 46%. But everyone got the drug — no random coin flip — so we compare to history, not a live control group. A bigger randomized frontline trial started enrolling in March 2026 (<a href='https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Announces-Enrollment-of-First-Patient-in-Newly-Diagnosed-First-Line-AML-Trial-of-SLS009/default.aspx' target='_blank'>SELLAS PR</a>).</p>"+
  "<p><b>How much is the company worth?</b> When a medicine helps people live longer, more patients are on it at the same time, so sales can grow. We estimate peak yearly sales and multiply by ~4–8× (what buyers often pay for cancer drugs) plus extra for the WT1 platform (GPS follow-on trials in ovarian cancer, mesothelioma — <a href='https://s203.q4cdn.com/139585304/files/doc_presentations/2026/Feb/03/Sellas-Corporate-Overview-February-2026.pdf' target='_blank'>SELLAS deck</a>). WT1 was ranked the #1 cancer antigen by NCI (<a href='https://pubmed.ncbi.nlm.nih.gov/19723653/' target='_blank'>Cheever 2009</a>). Venetoclax sold ~$2.6B in 2024 — proof an AML drug can be huge. Gilead paid ~$4.9B for Forty Seven's AML drug in 2020 (<a href='https://www.sec.gov/Archives/edgar/data/1667633/000110465920043980/a20-14980_68k.htm' target='_blank'>SEC</a>), though that drug later failed. Onureg (maintenance AML like GPS) won its trial but didn't become a blockbuster. SELLAS had ~$107M cash in March 2026 (<a href='https://www.globenewswire.com/news-release/2026/05/12/3293399/0/en/sellas-life-sciences-reports-first-quarter-2026-financial-results-and-provides-corporate-update.html' target='_blank'>Q1 2026 PR</a>); basic shares ~181.3M, model uses fully diluted ~222M. Equity per share adds cash to enterprise value. Our numbers are guesses with big error bars, not a price target.</p>"+
  "<p><b>What we honestly don't know:</b> the arm-by-arm death split, the real hazard ratio, whether SLS-009 works in a randomized trial, and what a buyer would actually pay. Sources: SELLAS press releases, <a href='https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/' target='_blank'>trial design paper</a>, and doctor research — nothing invented here.</p>",
 ms:"<h3>A bit more detail (middle school)</h3>"+
  "<p><b>The GPS trial (REGAL).</b> 127 patients with AML in second remission (CR2) were randomly split 1:1 — one group gets GPS (a WT1 cancer vaccine), one gets 'best available therapy' (observation, azacitidine, venetoclax, or low-dose cytarabine). It's a fair coin flip, and doctors track overall survival from randomization. The trial is <b>event-driven</b>: it ends after 80 deaths (78 recorded as of May 2026). SELLAS shares the running total (<a href='https://www.globenewswire.com/news-release/2025/01/23/3014244/0/en/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia.html' target='_blank'>60 at interim</a>; <a href='https://www.globenewswire.com/news-release/2025/12/29/3210926/0/en/sellas-life-sciences-provides-update-on-pivotal-phase-3-regal-trial-of-galinpepimut-s-gps-in-acute-myeloid-leukemia-aml.html' target='_blank'>72 in Dec 2025</a>) but keeps <i>which group</i> each death belongs to secret. That blinding keeps the test honest. Because the split is hidden, our model tries thousands of possibilities and keeps only those matching 60 → 72 → 78.</p>"+
  "<p><b>The key number — hazard ratio (HR).</b> HR compares death rates between groups. HR 0.5 means GPS patients die at half the rate. REGAL 'wins' if HR &lt; 0.636 at 80 deaths (<a href='https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/' target='_blank'>design paper</a>). At 60 deaths, a safety committee (IDMC) looked at unblinded data and said 'keep going' — they did <i>not</i> stop early for success, which means GPS wasn't spectacularly better at that point (HR was above ~0.55).</p>"+
  "<p><b>SLS-009.</b> Selective CDK9 inhibitor (tambiciclib) for post-venetoclax r/r AML-MR. Open-label single-arm Phase 2 + Aza/Ven (<a href='https://clinicaltrials.gov/study/NCT04588922' target='_blank'>NCT04588922</a>): ORR 46% (58% with 1 prior line), CR/CRi 29%, mOS 8.9 mo vs ~2.5 mo historical (<a href='https://ir.sellaslifesciences.com/news/News-Details/2025/SELLAS-Life-Sciences-Presents-Positive-Phase-2-Data-of-SLS009-in-Combination-with-AZAVEN-in-RelapsedRefractory-AML-MR-at-ASH-2025/default.aspx' target='_blank'>ASH 2025</a>; benchmark <a href='https://doi.org/10.1080/10428194.2022.2113530' target='_blank'>Zainaldin 2022</a>). FDA guided a frontline expansion; first patient enrolled Mar 2026. No randomized control in r/r — promising but not proven like REGAL.</p>"+
  "<p><b>Money / valuation.</b> Company value ≈ peak yearly drug sales × a multiple (about 4–8× for oncology) + extra for the WT1 platform (GPS in AML plus follow-on trials in ovarian cancer and mesothelioma — <a href='https://s203.q4cdn.com/139585304/files/doc_presentations/2026/Feb/03/Sellas-Corporate-Overview-February-2026.pdf' target='_blank'>corp deck</a>). WT1 is the #1-ranked cancer antigen (<a href='https://pubmed.ncbi.nlm.nih.gov/19723653/' target='_blank'>Cheever 2009</a>). Venetoclax (Venclexta) sold ~$2.6B in 2024 — proof an AML combo can be huge. But Onureg (oral azacitidine maintenance, a similar setting) had modest uptake despite winning QUAZAR (mOS 24.7 vs 14.8 mo) — a cautionary tale. Comparables like Gilead–Forty Seven (~$4.9B, <a href='https://www.gilead.com/news/news-details/2020/gilead-to-acquire-forty-seven-for-49-billion' target='_blank'>2020</a>) show buyers pay big for pre-approval AML assets — and sometimes lose it all when Ph3 fails. SELLAS had ~$107M cash (Mar 2026, <a href='https://www.globenewswire.com/news-release/2026/05/12/3293399/0/en/sellas-life-sciences-reports-first-quarter-2026-financial-results-and-provides-corporate-update.html' target='_blank'>Q1 2026 PR</a>); basic outstanding ~181.3M vs FD modeled ~222M. Community DD uses ~3K CR2 + ~6K CR1 new patients/yr from SEER — estimates, not gospel.</p>"+
  "<p><b>Honest limits:</b> we cannot know the arm-level death split, the true HR, or peak sales until the trial unblinds and (for SLS-009) a Phase 3 runs. Sources linked in Tabs 1–3.</p>",
 hs:"<h3>High-school level</h3>"+
  "<p><b>Survival curves &amp; the hazard ratio.</b> Doctors plot survival curves — the fraction of each group still alive over time. <b>Median</b> OS is when half have died. The <b>hazard ratio (HR)</b> compares instantaneous death rates: HR 0.5 means GPS patients die at half the control rate. REGAL's primary endpoint is ITT overall survival with a stratified Cox analysis at 80 events (one-sided α=0.025); HR 0.636 is the proportional-hazards design reference, not a standalone win rule. The app shows an unstratified marginal-arm approximation. Design: <a href='https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/' target='_blank'>Jamy &amp; Cicic, Future Oncol 2025</a>; registry: <a href='https://clinicaltrials.gov/study/NCT04229979' target='_blank'>NCT04229979</a>.</p>"+
  "<p><b>The identifiability catch.</b> SELLAS reports <i>pooled</i> death totals (60 at month ~46, 72 at ~58, 78 at ~63) but not the arm split. A pooled count tells you about the <i>average</i> of both groups — many different GPS-vs-control scenarios produce the same totals. Example: strong GPS benefit and a unusually healthy control arm both fit 78 pooled deaths. That's why we report a <b>distribution</b>, not a point HR, using Monte Carlo simulation weighted by how well each scenario matches the announced counts.</p>"+
  "<p><b>Direct parameterization vs anchor-constrained inversion.</b> <b>Direct parameterization</b> (default): you set BAT/GPS survival parameters and the model checks whether they reproduce the blinded counts. <b>Anchor-constrained inversion</b>: flip the direction — anchor the event counts and set GPS cure fraction as the main assumption; the inverse solver <i>derives</i> implied BAT median, GPS uncured mOS, and HR. Cure fraction drives; medians fall out. Same identifiability limits apply — assigning the long tail to GPS is structural, not proven. (<a href='https://www.reddit.com/r/ValueInvesting/comments/1ri8rrb/sls_deepest_due_diligence_for_regal_trial_from_a/' target='_blank' rel='noopener'>CW Part 1</a> · <a href='https://www.reddit.com/r/sellaslifesciences/comments/1tnh66g/why_the_randomization_window_leads_to_an/' target='_blank' rel='noopener'>IRM tables</a> · <a href='https://www.reddit.com/r/pennystocks/comments/1h8v0zv/critique_of_confident_webs_sls_dd/' target='_blank' rel='noopener'>critique</a>.)</p>"+
  "<p><b>Interim analysis &amp; what it implies.</b> At 60 deaths (Jan 2025), the IDMC reviewed unblinded data and recommended continuation (<a href='https://ir.sellaslifesciences.com/news/News-Details/2025/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia/default.aspx' target='_blank'>SELLAS PR</a>). Under O'Brien-Fleming spending, early efficacy stop required HR ≲ 0.55 — they didn't stop, capping how low the interim HR could have been. They also passed futility (GPS wasn't hopeless). Neither proves final success: 0.636 at 80 events is only ~50% power per Schoenfeld — the bar to <i>detect</i> a benefit, not the expected effect size (~0.48 for 90% power).</p>"+
  "<p><b>Historical context for control (BAT).</b> CR2 transplant-ineligible patients historically had poor outcomes: Kurosawa et al. (<a href='https://haematologica.org/article/view/5781' target='_blank'>Haematologica 2010</a>) found a whole-cohort 3-year OS of ~14% (all relapsed, no transplant, survived ≥2 mo — includes non-CR2 patients; the CR2/no-HCT subgroups are higher: intermediate ~19%, unfavorable ~35%, favorable ~50–78%). Venetoclax-era salvage medians are ~8–12 months (<a href='https://pubmed.ncbi.nlm.nih.gov/33661271/' target='_blank'>Stahl, Blood Adv 2021</a>). REGAL's blinded pooled survival looks much better than design assumed (~10 months), per SELLAS's Nov 2022 update — but that doesn't tell us GPS beat control.</p>"+
  "<p><b>SLS-009.</b> Tambiciclib (CDK9i) in open-label single-arm Ph2 + Aza/Ven, post-Ven r/r AML-MR (<a href='https://ashpublications.org/blood/article/146/Supplement%201/3423/552036/' target='_blank'>ASH 2025</a>; <a href='https://www.sec.gov/Archives/edgar/data/1390478/000139047826000004/sls-202603198xkexhibit991.htm' target='_blank'>SEC 8-K</a>): n=35 evaluable, ORR 46% (58% 1-prior-line, mOS NR), mOS 8.9 vs ~2.5–2.6 historical (<a href='https://doi.org/10.1080/10428194.2022.2113530' target='_blank'>Zainaldin 2022</a>). ASXL1/TP53 ORR 48%/57% — subset, not validated. Frontline: randomized ~80-pt Ph2 vs VIALE-A anchor (mOS 14.7, HR 0.66, <a href='https://pubmed.ncbi.nlm.nih.gov/32023337/' target='_blank'>DiNardo 2020</a>). Single-arm vs historical confounded by selection/immortal time; literature benchmark spans 1.7–6.1 mo (<a href='https://pubmed.ncbi.nlm.nih.gov/33661271/' target='_blank'>Stahl 2021</a>).</p>"+
  "<p><b>Valuation.</b> Peak revenue ≈ (new patients/yr × market share × years on therapy) × price. AML incidence ~20,800/yr (<a href='https://seer.cancer.gov/statfacts/html/amyl.html' target='_blank'>SEER</a>). GPS pools ~3K CR2 + ~6K CR1/yr are community estimates from SEER funnel math. EV ≈ peak sales × 4–8× + WT1 platform value (Cheever 2009: WT1 #1 antigen), risk-adjusted by P(approval). Venclexta (~$2.6B) is the upside comp; Onureg (QUAZAR: mOS 24.7 vs 14.8 mo, <a href='https://www.onuregpro.com/efficacy' target='_blank'>QUAZAR AML-001</a>) had modest uptake — BMS doesn't break out sales. Gilead–Forty Seven ~$4.9B pre-approval comp later failed Ph3. Cash ~$107M (Mar 2026); basic outstanding ~181.3M vs FD modeled ~222M.</p>"+
  "<p><b>What remains unknown:</b> arm-level event counts, censoring rates, in-trial BAT median, final HR/p-value, SLS-009 randomized effect, and acquirer willingness-to-pay.</p>",
 col:"<h3>College level</h3>"+
  "<p><b>REGAL design &amp; estimand.</b> Phase 3, open-label, 1:1 randomized, event-driven OS trial (N=127 actual; ~63/arm), AML CR2/CRp2, transplant-ineligible at entry (<a href='https://clinicaltrials.gov/study/NCT04229979' target='_blank'>NCT04229979</a>). Primary: ITT OS, stratified unweighted Cox/log-rank at 80 deaths; win if HR &lt; 0.636 (one-sided α=0.025). One interim at 60 deaths under Lan-DeMets O'Brien-Fleming α-spending (<a href='https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/' target='_blank'>Jamy &amp; Cicic 2025</a>). BAT options: observation, HMA, venetoclax, LDAC — physician's choice. GPS: up to 15 injections over ~18 months.</p>"+
  "<p><b>Non-identifiability from blinded pooled counts.</b> Public data: N_D(t) at t ∈ {m46, m58, m63, m65} plus interim continuation. N_D = f(½(S_GPS + S_BAT)) — the map (S_GPS, S_BAT) ↦ N_D is many-to-one. Arm-level HR is not identifiable without the split or strong structural assumptions. Ridge pathology: mixture-cure GPS (Boag 1949) vs heterogeneous BAT long-tail (Weibull + plateau) can fit identical pooled event trajectories — Bayes factors collapse toward 1 because the data lack discriminating power along that ridge. Any point HR estimate imports priors; we report an approximate-Bayesian posterior (ABC: Beaumont et al. 2002). Tab 1 offers two directions: <b>direct parameterization</b> (set curves → check events) and <b>anchor-constrained inversion</b> (anchor events + GPS cure fraction → derive implied mOS/HR).</p>"+
  "<p><b>Monte Carlo / likelihood.</b> Sample survival priors (ELN-built marginal curves; equal-arm ITT transplant sensitivity; independent OS withdrawal/loss-to-follow-up centered at 10% by month 36 with a 2–15% range), simulate enrollment (back-loaded S-curve: 105 pts by Nov 2023, 126 randomized by Apr 2024), and weight each draw by a fixed-126 multinomial on announced event increments (60, +12, +6, +2 @ m68). The historical Aug m66 wording sensitivity is optional and default-off. Treatment discontinuation and relapse do not cause OS censoring; patients alive and retained at data cutoff are administrative censors, not biological losses. Soft-weight interim continuation: P(continue) = Φ(z_eff − θ_IA) − Φ(z_fut − θ_IA); score win via conditional power with Brownian correlation ρ = √(60/80) (Jennison &amp; Turnbull 2000).</p>"+
  "<p><b>Interim inference &amp; power arithmetic.</b> OBF interim Z ≈ 2.34 ⇒ early-stop HR ≲ 0.55; IDMC continued (Jan 2025, <a href='https://www.globenewswire.com/news-release/2025/01/23/3014244/0/en/SELLAS-Life-Sciences-Announces-Positive-Outcome-of-Interim-Analysis-for-its-Pivotal-Phase-3-REGAL-Trial-of-GPS-in-Acute-Myeloid-Leukemia.html' target='_blank'>PR</a>). Schoenfeld: D = (z_α + z_β)² / [r(1−r)(ln HR)²] — 90% power at HR 0.636 needs ~205 events; at 80 events, 0.636 is the ~50%-power MDE, not the design alternative (~HR 0.48 for 90%).</p>"+
  "<p><b>Lead-time / left-truncation sensitivity (display only).</b> REGAL requires CR2→randomization ≤6 mo and &gt;6 mo life expectancy — a positively selected cohort. The model’s primary clock is <b>from randomization</b> (IRM): event anchors, chart, and verdict use that clock only. The CR2→rand lead-time slider (0–6 mo, default 3) maps IRM medians to implied CR2-onset mOS ≈ max(0, IRM − lead) for comparison with Stahl/Kurosawa literature; it does <b>not</b> change eventsAt, passesVerdict, chart fit, or relax IA non-stop (<a href='https://academic.oup.com/aje/article/167/4/492/233064' target='_blank'>Suissa 2008</a>; <a href='https://www.reddit.com/r/sellaslifesciences/comments/1tnh66g/why_the_randomization_window_leads_to_an/' target='_blank' rel='noopener'>CW IRM</a>). Under PH, HR is invariant to a common lead-time shift.</p>"+
  "<p><b>Control-arm priors &amp; tension.</b> Kurosawa (<a href='https://haematologica.org/article/view/5781' target='_blank'>Haematologica 2010</a>): 158 relapsed / no-HCT / survived ≥2 mo (not pure CR2), whole-cohort 3-yr OS 14% — CR2/no-HCT subgroups higher (intermediate ~19%, unfavorable ~35%, favorable ~50–78%). QUAZAR placebo mOS 14.8 mo (<a href='https://www.onuregpro.com/efficacy' target='_blank'>CR1, healthier population</a>) caps implausible BAT medians. Fitting 60/72/78 while respecting no early stop tends to push BAT long-tail fraction upward — tension with biology unless interim was non-binding or enrolled cohort is favorable. Nov 2022 blinded update: pooled mOS ~2× design assumption (<a href='https://www.globenewswire.com/news-release/2022/11/14/2554907/0/en/SELLAS-Life-Sciences-Announces-Update-on-Phase-3-REGAL-Clinical-Trial-Evaluating-Lead-Asset-Galinpepimut-S-in-Acute-Myeloid-Leukemia.html' target='_blank'>PR</a>) — corroborates high pooled survival, not GPS efficacy.</p>"+
  "<p><b>SLS-009.</b> Tambiciclib (GFH009), selective CDK9i licensed from GenFleet. Single-arm Ph2 + Aza/Ven, post-Ven r/r AML-MR (<a href='https://www.sec.gov/Archives/edgar/data/1390478/000139047826000004/sls-202603198xkexhibit991.htm' target='_blank'>SEC 8-K</a>): n=35 evaluable, ORR 46% (CR/CRi/MLFS), 29% CR/CRi; 1-prior-line ORR 58%, mOS NR; least-pretreated mOS 8.9 vs ~2.6 expected. ASXL1/TP53 responses 48%/57%. Frontline expansion dosed (80-pt trial). Model includes hypothetical Ph3 vs Aza/Ven (VIALE-A: mOS 14.7 mo, HR 0.66). Single-arm historical comparison lacks randomization — selection bias and temporal confounding are real limits.</p>"+
  "<p><b>Valuation framework.</b> Steady-state treated prevalence = annual starts × penetration × mean duration on therapy; peak revenue = prevalence × net price. EV = Σ(peak × multiple) + risk-adjusted WT1 platform (GPS follow-ons in ovarian/mesothelioma per <a href='https://s203.q4cdn.com/139585304/files/doc_presentations/2026/Feb/03/Sellas-Corporate-Overview-February-2026.pdf' target='_blank'>corp deck</a>); multiples 4–8× peak (oncology convention). Risk-adjust by P(approval) user priors (default P(GPS)≈65%, P(SLS)≈55%) — separate from Tab 1 neutral-prior MC P(win) (~50–78%) and from biology-first point P(win). Comps: Venclexta ~$2.6B ('24); Gilead–Forty Seven ~$4.9B for magrolimab pre-approval (<a href='https://www.sec.gov/Archives/edgar/data/1667633/000110465920043980/a20-14980_68k.htm' target='_blank'>SEC</a>, Ph3 discontinued 2023); Onureg modest uptake despite QUAZAR win (sales bundled in BMS SEC). TAM pools (CR2 ~3K, CR1 ~6K/yr) are CW community estimates. SELLAS: $107.1M cash Mar 2026; basic outstanding ~181.3M vs FD modeled ~222M; ATM $150M unused. Equity $/sh = (EV + cash) / FD shares. Buyout EV ≠ realized peak.</p>"+
  "<p><b>Known unknowns:</b> % censored, differential dropout, actual in-trial BAT mix (Ven uptake post-2020), binding vs non-binding interim test, arm-level 78-death split, final p-value. Model outputs are scenarios, not forecasts.</p>",
 pro:"<h3>Professional (biotech / buy-side)</h3>"+
  "<p><b>REGAL — trial architecture.</b> Event-driven ITT OS, N=127, 1:1, 80-death final (78 as of 11 May 2026 per <a href='https://www.globenewswire.com/news-release/2026/05/12/3293399/0/en/sellas-life-sciences-reports-first-quarter-2026-financial-results-and-provides-corporate-update.html' target='_blank'>Q1 2026 PR</a>), one IA at 60 deaths under Lan-DeMets OBF (<a href='https://pmc.ncbi.nlm.nih.gov/articles/PMC11760237/' target='_blank'>Jamy &amp; Cicic 2025</a>: <i>'A Lan-DeMets alpha spending function of O'Brien-Fleming type will be used…'</i>). Primary: stratified unweighted Cox/log-rank, α=0.025 one-sided, HR&lt;0.636 to win (final Z≈2.01). Schoenfeld check: 0.636 is ~50%-power MDE at 80 events; ~90%-power alternative ≈ HR 0.48. Open-label BAT (observation/HMA/Ven/LDAC) — physician's choice confounds cross-arm BAT homogeneity but is ITT-consistent.</p>"+
  "<p><b>Why posterior, not point estimate.</b> 60/72/78 are blinded pooled events ⇒ arm split non-identifiable. <b>Best Available Guess ★</b> is a biology-first ELN prognostic mixture recalibrated after replacing an unsupported 26% independent OS-loss assumption with 10% by month 36 (sampled 2–15%). ELN labels construct the survival curves but are not REGAL analysis strata; poor cytogenetics is not equivalent to ELN adverse. The posterior samples displayed survival, WCLFU and enrollment assumptions, weights the announced event increments, and applies continuation conditioning. Significance uses an unstratified marginal-arm log-rank U/√V with optional FH(0,1) late-effect weighting because actual joint analysis-stratum data are unavailable.</p>"+
  "<p><b>Model-family average &amp; sensitivity.</b> The 29 Oct 2026 central report (default seed 85614317, 350 draws) gives five-family-averaged P(significant)≈22.2%, P(failure)≈77.8%, and family-averaged HR median 0.771 with 90% model interval [0.610, 0.999]; T80 is pinned at m68 by the Oct 28 announcement. Exact-80 durable-family point HR ≈0.746 / Z ≈1.31. These are conditional on the declared priors and timing multinomial—not a frequentist CI or approval probability. Independent pooled-survival corroboration: Nov 2022 PR (<i>'approximately two-fold longer than originally anticipated'</i>). Critique thread (uhdisj41): BF inflated vs no-cure null; along GPS-cure ↔ BAT-heterogeneity ridge, BF→1. Arm-level HR/Z remain undisclosed. The 66 treatment discontinuations (Mar 2024) are not OS WCLFU; REGAL specifies long-term OS follow-up after treatment (<a href='https://www.globenewswire.com/news-release/2024/04/29/2871141/0/en/SELLAS-Life-Sciences-Announces-Positive-Recommendation-of-Independent-Data-Monitoring-Committee-Following-Completion-of-Enrollment-in-REGAL-Phase-3-Study.html' target='_blank'>enrollment PR</a>; <a href='https://clinicaltrials.gov/study/NCT04229979' target='_blank'>registry</a>).</p>"+
  "<p><b>Lead-time / IRM layer.</b> Primary estimand remains ITT OS from randomization. The lead-time slider (0–6 mo, default 3) is a <b>sensitivity display</b>: IRM = model from-rand medians (BAT/GPS/pooled); implied CR2-onset ≈ max(0, IRM − lead). It does not re-fit events, change isBiologicallyPlausible, or reinterpret the IA non-stop. Use it to reconcile REGAL-report medians with from-CR2 literature clocks (Suissa left-truncation; CW IRM tables).</p>"+
  "<p><b>SLS-009 — clinical &amp; commercial.</b> Selective CDK9i (tambiciclib/GFH009, GenFleet license). Single-arm Ph2 + Aza/Ven, post-Ven r/r AML-MR (<a href='https://ir.sellaslifesciences.com/news/News-Details/2025/SELLAS-Life-Sciences-Presents-Positive-Phase-2-Data-of-SLS009-in-Combination-with-AZAVEN-in-RelapsedRefractory-AML-MR-at-ASH-2025/default.aspx' target='_blank'>ASH 2025</a>; <a href='https://www.sec.gov/Archives/edgar/data/1390478/000139047826000004/sls-202603198xkexhibit991.htm' target='_blank'>SEC 8-K</a>): ORR 46–58% by line, mOS 8.9 vs ~2.6 historical (least pretreated), ASXL1/TP53 activity. Frontline 80-pt Ph2 initiated. Value driver: hypothetical Ph3 vs Aza/Ven (VIALE-A mOS 14.7, HR 0.66 [<a href='https://pubmed.ncbi.nlm.nih.gov/32023337/' target='_blank'>DiNardo, NEJM 2020</a>]). r/r signal ≠ randomized win — model it separately. P(approval) and peak-sales assumptions are user-adjustable priors.</p>"+
  "<p><b>Valuation — comps &amp; caveats.</b> Prevalence model: starts × penetration × duration → peak × price. EV = Σ peak × multiple (4–8× onc convention) + risk-adjusted WT1 platform (Cheever 2009 [<a href='https://pubmed.ncbi.nlm.nih.gov/19723653/' target='_blank'>PubMed</a>]; GPS ovarian/meso follow-ons per <a href='https://s203.q4cdn.com/139585304/files/doc_presentations/2026/Feb/03/Sellas-Corporate-Overview-February-2026.pdf' target='_blank'>corp deck</a>). Comps: Venclexta ~$2.6B '24; Gilead–Forty Seven ~$4.9B magrolimab (<a href='https://www.sec.gov/Archives/edgar/data/1667633/000110465920043980/a20-14980_68k.htm' target='_blank'>SEC</a>, Ph3 discontinued 2023); Onureg QUAZAR-positive but BMS bundles revenue (~$1.6B Other Growth group, no Onureg breakout). Regor ~$850M CDK deal cited in community as early M&amp;A anchor. P(GPS)/P(SLS) defaults are user priors (not Tab 1 neutral-prior MC band, not biology-first point P(win)). Cash $107M Mar 2026; basic outstanding ~181.3M (Q1 2026) vs FD modeled ~222M; dilution 90M→181M+ YoY. Equity $/sh = (EV + cash) / FD shares. TAM splits are DD estimates — stress-test in Tab 3 panels.</p>"+
  "<p><b>Positioning summary.</b> REGAL: the Oct 28 80th-event announcement fixes the pooled trigger timing, not treatment benefit or magnitude — no arm-level HR/Z was disclosed. Biology-first Best Available Guess (exact-80 durable-family point): marginal-arm readout HR ~0.75 and Z ~1.31 under current WCLFU/ELN assumptions; the older ~0.50 / Z ~3.09 figure was a pre-v5 calendar-time score. ELN prognostic groups affect this result only through the marginal survival curves; the actual stratified Cox result remains unknown. SLS-009: compelling single-arm signal, needs Ph3. Valuation: wide CrI by design — not a price target.</p>",
 phd:"<h3>PhD — no sugar</h3>"+
  "<p><b>Estimand &amp; identifiability.</b> Target: arm-specific S_j(t), j∈{GPS,BAT}, and stratified-Cox HR at the 80-event analysis (ITT OS from randomization, death from any cause). Public sufficient statistics: pooled event counts N_D(t), t∈{m46,m58,m63,m65}, plus IA continuation at D_IA=60. N_D(t)=Σ_j π_j ∫ h_j(u)S_j(u)du — a functional of ½(S_GPS+S_BAT) under 1:1 randomization. The map (S_GPS,S_BAT)↦{N_D(t_k)} is many-to-one: identical pooled trajectories arise from (i) true GPS benefit + standard BAT, (ii) null effect + inflated BAT heterogeneity/long-tail, (iii) GPS cure fraction + delayed separation + favorable BAT mix. Arm-level HR is <b>non-identified</b> without the split or binding structural constraints. Any scalar HR report imports priors; we emit a posterior over HR under declared generative models.</p>"+
  "<p><b>Likelihood, ABC, &amp; interim.</b> Timing uses one fixed-126 multinomial over announced increments through 80 @ m68; an optional historical m66 wording term (default off) can add P(ΔD≤1) for the superseded Aug “approaching” phrase. Efficacy-family priors are not updated by pooled anchors. Approximate Bayesian computation framing (Beaumont et al., <i>Genetics</i> 2002) is retained as model-sensitivity language, not a formal posterior. IA continuation factor: w_cont = Φ(z_eff−θ_IA)−Φ(z_fut−θ_IA) with z_eff≈2.34 (OBF, Lan-DeMets 1983), z_fut≈0.4 (mild futility). Conditional power for 'win': CP = ∫_{z_fut}^{z_eff} φ(z−θ_IA) Φ((θ_80+ρ(z−θ_IA)−z_final)/√(1−ρ²)) dz / P(continue), ρ=√(D_IA/D_F) — canonical GS Brownian correlation of sequential log-rank scores (Jennison-Turnbull 2000; Proschan-Hunsberger 1995). The app uses marginal-arm log-rank drift θ = (Σw(O−E))/√(Σw²V), with w=1 (LR) or (1−Ŝ_pool) for FH(0,1). It does not reconstruct the published poor-vs-other cytogenetics and other analysis strata.</p>"+
  "<p><b>Bayes-factor / ridge critique — correct and important.</b> Large BFs require a discriminating alternative. Against a no-cure null, cure-structured GPS models inflate BF — but blinded pooled counts cannot discriminate GPS mixture-cure from BAT Weibull+plateau along the <b>identifiability ridge</b>: both reproduce 60/72/78 with comparable Poisson weights ⇒ marginal BF→1. Assigning the durable stratum to GPS is a modeling choice, not an empirical identification. Schoenfeld power: 90% at HR 0.636 requires ~205 events; at 80 events, HR 0.636 is the ~50%-power detection threshold — interpreting 0.636 as the 'expected effect' is a category error. IA non-crossing (θ_IA below z_eff) truncates ultra-low-HR posterior mass (observed IA HR ≳ 0.55 under PH). Under the current five-family average, binding vs informational IA barely moves P(significant) (~22% class); the biology-first durable point has only modest point P(win)≈Φ(Z−2.012)≈24% (Z≈1.31). Valuation P(GPS) (default 65%) is a separate user prior. The SAP binding status is not fully public.</p>"+
  "<p><b>Generative-model tensions.</b> (1) Lead-time/left-truncation: ≤6-mo CR2→rand + &gt;6-mo life-expectancy entry (Suissa 2008, AJE) inflates from-randomization medians ~1–3 mo vs from-CR2 literature — HR-invariant under PH but shifts absolute BAT/GPS medians and event timing. (2) BAT-tail biology: Kurosawa (<a href='https://haematologica.org/article/view/5781' target='_blank'>Haematologica 2010</a>) whole-cohort 3-yr OS 14% (no-HCT relapsed ≥2 mo, not pure CR2; CR2 subgroups higher) vs event-fit pushing fitted BAT plateau ≥18–24% — unresolved tension unless IA non-binding, favorable enrollment, or transplant crossover. (3) Missing OS status: the model uses 10% common-arm independent WCLFU by month 36 (2–15% sampled); REGAL has not disclosed it, and informative/differential loss remains unidentified. Administrative cutoff censoring and treatment discontinuation are not biological loss. (4) Open-label BAT: post-2020 Ven availability in control arm may improve BAT relative to Kurosawa-era priors — confounds external benchmarks, not internal HR if ITT maintained.</p>"+
  "<p><b>Posterior summary &amp; calibration.</b> All Monte Carlo probabilities are conditional on the displayed input ranges, event-likelihood approximation and interim assumptions. The biology-first exact-80 durable-family point has marginal-arm readout HR≈0.75 and Z≈1.31; the older ≈0.50 / Z≈3.09 figure was a pre-v5 calendar-time score. Neither is the unavailable SAP-stratified result. ELN decomposition changes the output only through its effect on the two marginal curves. RMST (Uno 2014) would be more robust than HR under NPH/delayed GPS effect; FH weighting remains an exploratory sensitivity.</p>"+
  "<p><b>SLS-009 — evidence grade.</b> Open-label single-arm Ph2 + Aza/Ven, post-Ven r/r AML-MR (<a href='https://www.sec.gov/Archives/edgar/data/1390478/000139047826000004/sls-202603198xkexhibit991.htm' target='_blank'>SEC 8-K</a>; <a href='https://ashpublications.org/blood/article/146/Supplement%201/3423/552036/' target='_blank'>ASH 2025</a>): ORR 46%, CR/CRi 29%, mOS 8.9 mo (least pretreated) vs external benchmark ~2.4–2.6 mo (<a href='https://doi.org/10.1080/10428194.2022.2113530' target='_blank'>Zainaldin 2022</a>) — large apparent effect but confounded by selection, immortal time, and historical-control drift (Stahl-like salvage cohorts ~6 mo mOS). ASXL1/TP53 subset ORRs hypothesis-generating. Frontline randomized Ph2 (~80 pts US + IMPACT-AML EU) enrolling (<a href='https://ir.sellaslifesciences.com/news/News-Details/2026/SELLAS-Life-Sciences-Announces-Enrollment-of-First-Patient-in-Newly-Diagnosed-First-Line-AML-Trial-of-SLS009/default.aspx' target='_blank'>Mar 2026</a>); commercial option value modeled vs VIALE-A (mOS 14.7, HR 0.66). Tab 2 MC frontline power uses Schoenfeld Z at user-set event count — not a disclosed SAP. r/r single-arm signal ≠ P(registrational success).</p>"+
  "<p><b>Valuation — epistemic limits.</b> EV = Σ risk-adjusted(peak_j × multiple_j) + WT1 platform lump. Peak = (incidence × penetration × duration) × price — each input is a prior. WT1 platform slider captures GPS follow-on optionality (ovarian Ph2 completed, mesothelioma, GPS-Plus, China license per <a href='https://s203.q4cdn.com/139585304/files/doc_presentations/2026/Feb/03/Sellas-Corporate-Overview-February-2026.pdf' target='_blank'>corp deck</a>) beyond modeled AML peaks; SLS-009 is CDK9, not WT1. Multiples 4–8× are convention. Comps: Venclexta ~$2.6B (realized); Gilead–Forty Seven ~$4.9B pre-approval magrolimab — failed Ph3 (ENHANCE 2023); Onureg/QUAZAR (HR 0.69, mOS 24.7 vs 14.8) with undisclosed peak sales bounds maintenance TAM optimism. P(GPS)/P(SLS) defaults (65%/55%) are <b>user priors</b> for risk-adjustment — not Tab 1 neutral-prior MC P(win) (~50–78%) and not biology-first point P(win); not NPV-discounted DCF. TAM (CR2 ~3K/yr) is community DD. Cash $107.1M Mar 2026; basic outstanding ~181.3M vs FD modeled ~222M; ATM $150M unused. Equity $/sh = (EV + cash) / FD shares. CIC severance amendments ≠ disclosed M&amp;A.</p>"+
  "<p><b>Primary refs:</b> Cox 1972; Schoenfeld 1981/83; O'Brien &amp; Fleming 1979; Lan &amp; DeMets 1983; Fleming-Harrington 1991; Jennison-Turnbull 2000; Uno 2014 (RMST); Boag 1949 (cure); Suissa 2008 (lead-time); Kurosawa 2010; DiNardo 2020 (VIALE-A); Beaumont 2002 (ABC). Full citation lists in Tabs 1–3 References.</p>"
};
function refreshExplainFacts(html){
  const sls='<p><b>SLS-009 evidence.</b> The open-label, single-arm r/r AML-MR cohort reported ORR 46% and mOS 8.9 months in the least-pretreated group. The sponsor cited older ~2.4–2.6-month comparators, while Fatima et al. 2026 (n=356) supports the model’s more conservative <b>4.0-month central external benchmark</b> and 6.0-month active-salvage stress. These are not randomized controls; selection and historical drift remain material. The randomized ~80-patient frontline Phase 2 is enrolling. <a href="https://doi.org/10.1038/s41408-026-01612-w" target="_blank">Fatima 2026</a> · <a href="https://clinicaltrials.gov/study/NCT04588922" target="_blank">NCT04588922</a></p>';
  const valuation='<p><b>Valuation limits.</b> The peak-sales model uses judgmental pricing, penetration, duration, multiples, and P(approval) inputs—not regulatory forecasts or outputs of Tab 1. Q2 cash was <b>$138.3M</b>; basic shares were ~201.9M and modeled fully diluted shares are ~217.6M. The unused $150M ATM is a possible dilution sensitivity, not issued stock. <a href="https://www.sec.gov/Archives/edgar/data/1390478/000139047826000012/sls-20260630.htm" target="_blank">Q2 2026 10-Q</a></p>';
  const interim='<p><b>Interim interpretation.</b> The verified fact is that the IDMC recommended continuation at 60 events. HR ≈0.547 is the model’s proportional-hazards translation of an assumed O’Brien–Fleming efficacy boundary; the actual interim HR and detailed stopping implementation are not public. Binding mode conditions on continuation; informational mode applies no continuation/futility selection.</p>';
  const endpoint='<p><b>REGAL endpoint implementation.</b> REGAL is an open-label, 126-patient randomized, event-driven OS trial with final analysis at 80 deaths and expected allocation 63/arm. The published primary method is a Cox model stratified by CR1 duration, poor-vs-other cytogenetics, CR2/CRp2 and MRD. Poor cytogenetics is not equivalent to ELN adverse. Because patient-level factors are unavailable, the app computes an unstratified score from marginal BAT/GPS curves; ELN groups construct those curves but do not define score strata. HR 0.636 is the design alternative, not a second formal win rule.</p>';
  const posterior='<p><b>Model-sensitivity summary.</b> The app reports reproducible, pseudo-likelihood-weighted sensitivity results with sampled T80 paths and explicit efficacy-family averaging. ELN draws construct marginal curves only; efficacy remains pooled because actual SAP strata are unavailable. These are model intervals, not Bayesian posteriors or credible intervals.</p>';
  const likelihood='<p><b>Likelihood and timing.</b> A separate timing nuisance model receives one fixed-126 multinomial pseudo-likelihood from confirmed 60/72/78/80 cumulative deaths. The 80th death was announced Oct 28, 2026; T80 is that public timing bound. Efficacy-family priors are not updated by those pooled anchors. Arm-level HR/Z remain undisclosed. Every final score is normalized to exactly 80 deaths.</p>';
  html=html
    .replace(/<p><b>SLS-009[^<]*?<\/b>[\s\S]*?<\/p>/g,sls)
    .replace(/<p><b>(?:The key number — hazard ratio \(HR\)\.|Survival curves &amp; the hazard ratio\.|REGAL design &amp; estimand\.|REGAL — trial architecture\.)<\/b>[\s\S]*?<\/p>/g,endpoint)
    .replace(/<p><b>(?:How much is the company worth\?|Money \/ valuation\.|Valuation\.|Valuation framework\.|Valuation — comps &amp; caveats\.|Valuation — epistemic limits\.)<\/b>[\s\S]*?<\/p>/g,valuation)
    .replace(/<p><b>(?:Interim analysis &amp; what it implies\.|Interim inference &amp; power arithmetic\.)<\/b>[\s\S]*?<\/p>/g,interim)
    .replace(/<p><b>(?:Posterior &amp; sensitivity\.|Posterior summary &amp; calibration\.)<\/b>[\s\S]*?<\/p>/g,posterior)
    .replace(/<p><b>(?:Monte Carlo \/ likelihood\.|Likelihood, ABC, &amp; interim\.)<\/b>[\s\S]*?<\/p>/g,likelihood);
  return ('<div class="callout-note"><b>Nov 17, 2026 topline:</b> REGAL met its primary endpoint. Locked HR '+TOPLINE.hr.toFixed(2)+', two-sided p='+TOPLINE.pTwoSided.toFixed(3)+', median OS '+TOPLINE.mosGps.toFixed(1)+' vs '+TOPLINE.mosBat.toFixed(1)+' months, at the pre-specified 80 deaths. The 95% CI and Kaplan–Meier curves were not released. The essays below describe the pre-readout model. Curve families and the reconstructed interval are on <a href="#km" onclick="document.querySelector(\'.tabbtn[data-tab=km]\').click();return false;">KM &amp; 95% CI</a>.</div>'+html)
    .replace(/approximate-Bayesian posterior/gi,'pseudo-likelihood-weighted model interval')
    .replace(/posterior over HR under declared generative models/gi,'model interval over HR under declared generative families')
    .replace(/Why posterior, not point estimate/gi,'Why a model interval, not a point estimate')
    .replace(/78 recorded as of May 2026/g,'78 announced in May 2026; 80 announced Oct 28, 2026')
    .replace(/78 as of 11 May 2026/g,'78 announced 11 May 2026; 80 announced 28 Oct 2026')
    .replace(/t ∈ \{m46, m58, m63, m65\}/g,'t ∈ {m46, m58, m63, m68}')
    .replace(/t∈\{m46,m58,m63,m65\}/g,'t∈{m46,m58,m63,m68}')
    .replace(/P\(Δ≤1 at m65\)/g,'optional historical P(Δ≤1 @ m66 wording)')
    .replace(/m65 term uses/g,'optional historical m66 wording term uses')
    .replace(/P\(Δ≤1 at m66\)/g,'optional historical P(Δ≤1 @ m66 wording)')
    .replace(/weight each draw by Poisson likelihood on event increments \(60, \+12, \+6, P\(Δ≤1 at m66\)\)/g,'weight each draw by a fixed-126 multinomial on event increments (60, +12, +6, +2 @ m68)')
    .replace(/marginal-arm readout HR ~0\.50 and Z ~3\.09/g,'exact-80 durable-family point HR ~0.75 and Z ~1.31')
    .replace(/marginal-arm readout HR≈0\.50 and Z≈3\.09/g,'exact-80 durable-family point HR≈0.75 and Z≈1.31')
    .replace(/Tab 1 neutral-prior MC P\(win\) \(~50–78%\)/g,'Tab 1 five-family-averaged P(significant) (~22%)')
    .replace(/from Tab 1 neutral-prior MC P\(win\) \(~50–78%\)/g,'from Tab 1 five-family-averaged P(significant) (~22%)')
    .replace(/still “approaching” 80 on Aug 11/g,'80 announced Oct 28, 2026')
    .replace(/~\$107\.1M cash Mar 2026/g,'$138.3M cash Jun 2026')
    .replace(/~\$107M cash \(Mar 2026/g,'$138.3M cash (Jun 2026')
    .replace(/~\$107M cash in March 2026/g,'$138.3M cash at Jun 30, 2026')
    .replace(/Cash ~\$107M \(Mar 2026\)/g,'Cash $138.3M (Jun 2026)')
    .replace(/basic shares ~181\.3M/g,'basic shares ~201.9M')
    .replace(/basic outstanding ~181\.3M/g,'basic outstanding ~201.9M')
    .replace(/basic outstanding ~181\.3M \(Q1 2026\)/g,'basic outstanding ~201.9M (Q2 2026)')
    .replace(/model uses fully diluted ~222M/g,'model uses fully diluted ~217.6M')
    .replace(/FD modeled ~222M/g,'FD modeled ~217.6M')
    .replace(/127 patients were randomly split/g,'126 patients were randomized')
    .replace(/127 patients with AML/g,'126 randomized patients with AML')
    .replace(/N=127 actual; ~63\/arm/g,'N=126 randomized; 63/arm expected')
    .replace(/N=127, 1:1/g,'N=126 randomized, 1:1')
    .replace(/N=127 by Apr 2024/g,'126 randomized after enrollment completed in Apr 2024')
    .replace(/63\.5\/arm/g,'63/arm')
    .replace(/selection\/immortal time/g,'selection and responder association')
    .replace(/selection, immortal time, and historical-control drift/g,'selection, responder association, and historical-control drift');
}
function showLevel(l){curLvl=l;tabsRendered.explain=true;document.querySelectorAll(".lvlb").forEach(b=>b.classList.toggle("active",b.dataset.lvl===l));const body=$("explbody");if(body)body.innerHTML=refreshExplainFacts(EXPL[l]||"");if(!restoringState)updateHashQuiet();}
document.querySelectorAll(".lvlb").forEach(b=>b.onclick=()=>showLevel(b.dataset.lvl));
