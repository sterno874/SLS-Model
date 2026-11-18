#!/usr/bin/env node
import {
  REGAL_PRESETS, LEGACY_REGAL_PRESETS, ELN_PRESETS, ELN_UNCERTAINTY, REGAL_UNCERTAINTY, EFFICACY_FAMILIES
} from "../js/data/model-config.js";
import { paramsFromPreset, withElnRuntime } from "../js/ui/state.js";
import { truncatedNormal, weightedQuantile } from "../js/math/stats.js";
import {
  eventsAt, timingEventsAt, anchorLogLikelihood, analyzeLR, analyzeAtEventIndex, hazardRatio, t80Quantile,
  interimContribution, consistent, fmtCalMonth, T4, armStatus, sBAT, sGPS
} from "../js/math/survival.js";

function randomFactory(seed){
  let state=seed>>>0;
  const random=()=>{state+=0x6D2B79F5;let t=state;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};
  const normal=()=>{let u=0,v=0;while(!u)u=random();while(!v)v=random();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
  return{random,normal};
}
function cliNumber(flag,fallback){
  const i=process.argv.indexOf(flag),value=i>=0?Number(process.argv[i+1]):NaN;
  return Number.isFinite(value)?value:fallback;
}
const REPORT_DRAWS=Math.max(50,Math.floor(cliNumber("--draws",350)));
const REPORT_SEED=Math.floor(cliNumber("--seed",0x51A5EED))>>>0;
const draw=(mu,u,r)=>truncatedNormal(mu,u.sd,u.lo,u.hi,r.normal,r.random);
function runtimeElnToInputs(p){
  return{
    mixFav:p.elnMix.fav*100,mixInt:p.elnMix.int*100,mixAdv:p.elnMix.adv*100,
    batMosFav:p.elnBatMos.fav,batMosInt:p.elnBatMos.int,batMosAdv:p.elnBatMos.adv,
    bat3Fav:p.elnBat3.fav*100,bat3Int:p.elnBat3.int*100,bat3Adv:p.elnBat3.adv*100,
    gpsDurFav:p.elnGpsDurable.fav*100,gpsDurInt:p.elnGpsDurable.int*100,gpsDurAdv:p.elnGpsDurable.adv*100,
    gpsNonDurableGain:p.gpsNonDurableGain,batXtx:p.batXtx*100,gpsXtx:p.gpsXtx*100,
    benefitModel:p.benefitModel,txMonth:p.txMonth,txMedian:p.txMedian,txCure:p.txCure*100
  };
}
function sampleParams(center,r){
  let p={...center};
  for(const field of ["delay","cens","mid","k","timingMedian","timingShape","timingTail","timingCens","timingMid","timingK"]){const u=REGAL_UNCERTAINTY[field];p[field]=draw(center[field]??({timingMedian:15.5,timingShape:.82,timingTail:.16,timingCens:.10,timingMid:28,timingK:.15}[field]),u,r);}
  if(center.modelFamily==="eln"){
    const e=runtimeElnToInputs(center);
    for(const [field,u] of Object.entries(ELN_UNCERTAINTY))e[field]=draw(e[field],u,r);
    p=withElnRuntime(p,e);
  }else{
    for(const field of ["bat","batc","gpsc","gpsu","xtx"]){const u=REGAL_UNCERTAINTY[field];p[field]=draw(center[field],u,r);}
  }
  return p;
}
function chooseFamily(r){
  let u=r.random();
  for(const [id,f] of Object.entries(EFFICACY_FAMILIES)){u-=f.weight;if(u<=0)return id;}
  return"responder";
}
function applyFamily(p,id,r){
  const f=EFFICACY_FAMILIES[id],q={...p,efficacyFamily:id};
  if(id==="ph"||id==="delayed")q.efficacyHr=draw(f.efficacyHr,{sd:id==="ph"?.12:.10,lo:.35,hi:1.15},r);
  if(id==="delayed"){q.delay=draw(f.delay,{sd:1.5,lo:0,hi:8},r);q.waningMonth=draw(18,{sd:5,lo:8,hi:30},r);q.waningSpan=draw(18,{sd:5,lo:8,hi:30},r);}
  if(id==="responder"){q.benefitModel="leaky";q.gpsNonDurableGain=Math.max(1,q.gpsNonDurableGain||1.25);}
  return q;
}
function weightedFraction(rows,pred){let w=0,x=0;for(const row of rows){w+=row.w;if(pred(row))x+=row.w;}return w?x/w:NaN;}
function run(label,center,{draws=350,seed=0x51A5EED,binding=true}={}){
  const r=randomFactory(seed),rows=[];
  for(let i=0;i<draws;i++){
    const p=applyFamily(sampleParams(center,r),chooseFamily(r),r);
    const e46=eventsAt(46,p,60),e58=eventsAt(58,p,60),e63=eventsAt(63,p,60);
    const logL=anchorLogLikelihood(p,60);
    const likelihood=Math.exp(logL);if(!(likelihood>0))continue;
    const t80=t80Quantile(p,r.random(),T4,60,12),ia=analyzeLR(46,p),fin=analyzeAtEventIndex(t80,p,80);
    if(!Number.isFinite(fin.hr))continue;
    const contribution=interimContribution(binding,likelihood,ia.z,fin.z,80,p.zfut);
    rows.push({hr:fin.hr,z:fin.z,scoreEvents:fin.events,family:p.efficacyFamily,t80,w:contribution.w,pw:contribution.pw,fit:consistent(p,60)});
  }
  let W=0,WP=0;for(const row of rows){W+=row.w;WP+=row.w*row.pw;}
  rows.sort((a,b)=>a.hr-b.hr);
  const tRows=[...rows].sort((a,b)=>a.t80-b.t80);
  const pointT=t80Quantile(center,.5,T4,110,20),point=analyzeAtEventIndex(pointT,{...center,efficacyFamily:"durable"},80);
  const pointAnchors={m46:eventsAt(46,center,110),m58:eventsAt(58,center,110),m63:eventsAt(63,center,110),m66:eventsAt(66,center,110),m68:eventsAt(68,center,110)};
  const batStatus=armStatus(pointT,center,sBAT,110),gpsStatus=armStatus(pointT,center,sGPS,110);
  return{
    label,model:center.modelFamily,pointHR:point.hr,pointZ:point.z,pointT80:pointT,
    efficacyRawExpectedAnchors:pointAnchors,timingAnchors:{m46:timingEventsAt(46,center),m58:timingEventsAt(58,center),m63:timingEventsAt(63,center),m68:timingEventsAt(68,center)},censoring36:center.cens,pointExactScoreDeaths:point.events,
    pointStatusAtT80:{bat:batStatus,gps:gpsStatus},
    anchorFit:Math.abs(timingEventsAt(46,center)-60)<=4&&Math.abs(timingEventsAt(58,center)-72)<=3&&Math.abs(timingEventsAt(63,center)-78)<=3&&Math.abs(timingEventsAt(68,center)-80)<=3,
    augustStatusSensitivityEnabled:center.assumeStatus===true,
    pSignificant:WP/W,pFailure:1-WP/W,exactScoreEvents:weightedQuantile(rows,"scoreEvents",.5),
    byFamily:Object.fromEntries(Object.keys(EFFICACY_FAMILIES).map(f=>{const rr=rows.filter(x=>x.family===f),w=rr.reduce((s,x)=>s+x.w,0),pSig=w?rr.reduce((s,x)=>s+x.w*x.pw,0)/w:NaN;return[f,{priorWeight:EFFICACY_FAMILIES[f].weight,continuationConditionedWeight:w/W,pSignificant:pSig,pFailure:1-pSig,hr:[weightedQuantile(rr,"hr",.05),weightedQuantile(rr,"hr",.5),weightedQuantile(rr,"hr",.95)]}]})),
    hr:[weightedQuantile(rows,"hr",.05),weightedQuantile(rows,"hr",.5),weightedQuantile(rows,"hr",.95)],
    t80:[weightedQuantile(tRows,"t80",.05),weightedQuantile(tRows,"t80",.5),weightedQuantile(tRows,"t80",.95)],
    reachBy:{
      [fmtCalMonth(67)]:weightedFraction(rows,x=>x.t80<=67),
      [fmtCalMonth(68)]:weightedFraction(rows,x=>x.t80<=68),
      [fmtCalMonth(72)]:weightedFraction(rows,x=>x.t80<=72)
    },
    strictFitWeight:weightedFraction(rows,x=>x.fit),usable:rows.length,draws
  };
}

const best=paramsFromPreset("best",REGAL_PRESETS.best,"forward");
const leaky=withElnRuntime({...best}, {...ELN_PRESETS.best,benefitModel:"leaky",gpsNonDurableGain:1.25});
const moderate=paramsFromPreset("moderate",REGAL_PRESETS.moderate,"forward");
const critique=paramsFromPreset("critique",REGAL_PRESETS.critique,"forward");
const bear=paramsFromPreset("bear",REGAL_PRESETS.bear,"forward");
const legacy=paramsFromPreset("best",LEGACY_REGAL_PRESETS.best,"forward");
const central=run("Central · explicit five-family average",best,{draws:REPORT_DRAWS,seed:REPORT_SEED});
const results=process.argv.includes("--central-only")?[central]:[
  central,
  run("Leaky-center sensitivity · five-family average",leaky,{draws:REPORT_DRAWS,seed:REPORT_SEED+1}),
  run("ELN moderate",moderate,{draws:REPORT_DRAWS,seed:REPORT_SEED+2}),
  run("ELN critique",critique,{draws:REPORT_DRAWS,seed:REPORT_SEED+3}),
  run("ELN bear",bear,{draws:REPORT_DRAWS,seed:REPORT_SEED+4}),
  run("Legacy pooled best sensitivity",legacy,{draws:REPORT_DRAWS,seed:REPORT_SEED+5})
];
console.log(JSON.stringify({
  generated:new Date().toISOString(),
    method:`${REPORT_DRAWS} deterministic draws (seed ${REPORT_SEED}); fixed-126 multinomial timing pseudo-likelihood including announced 80 @ m68; independent equal-weight efficacy-family average; exact-80 interval-normalized marginal score; ELN-built mixtures; 90% model intervals; T80 pinned to Oct 28 2026 announcement`,
  results
},null,2));
