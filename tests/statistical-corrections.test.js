import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  analyzeAtEventIndex, anchorLogLikelihood, timingEventsAt, t80Quantile,
  sBAT, sGPS, armStatus, passesVerdict, eventsAt, T1, T2, T3, Phi, ZFINAL
} from "../js/math/survival.js";
import { truncatedNormal, truncatedNormalMoments } from "../js/math/stats.js";
import { paramsFromPreset } from "../js/ui/state.js";
import { REGAL_PRESETS, EFFICACY_FAMILIES, DEFAULT_ELN, EVIDENCE_METADATA } from "../js/data/model-config.js";

const root=path.join(path.dirname(fileURLToPath(import.meta.url)),"..");
const worker=readFileSync(path.join(root,"js/workers/regal-mc-worker.js"),"utf8");
const mainSrc=readFileSync(path.join(root,"js/main.js"),"utf8");
const central=paramsFromPreset("best",REGAL_PRESETS.best,"forward");

test("every final path is scored at exactly the 80th death",()=>{
  for(const family of Object.keys(EFFICACY_FAMILIES)){
    const p={...central,efficacyFamily:family,efficacyHr:.72};
    for(const t of [63.01,66,72,90]){
      const score=analyzeAtEventIndex(t,p,80);
      assert.ok(Math.abs(score.events-80)<1e-10,`${family} at ${t}`);
      assert.equal(score.eventIndex,80);
      assert.ok(Number.isFinite(score.hr)&&Number.isFinite(score.z));
    }
  }
});

test("exact-80 score is not raw calendar-time expected deaths",()=>{
  const late=90,raw=eventsAt(late,central),score=analyzeAtEventIndex(late,central,80);
  assert.ok(raw>80);
  assert.equal(score.events,80);
  assert.notEqual(raw.toFixed(6),score.events.toFixed(6));
});

test("pooled timing likelihood and T80 are invariant to efficacy assumptions",()=>{
  const a={...central,efficacyFamily:"null",gpsc:0,gpsu:8};
  const b={...central,efficacyFamily:"durable",gpsc:.75,gpsu:55,elnGpsDurable:{fav:.8,int:.7,adv:.4}};
  assert.equal(anchorLogLikelihood(a),anchorLogLikelihood(b));
  assert.equal(t80Quantile(a,.5),t80Quantile(b,.5));
  for(const t of [T1,T2,T3])assert.equal(timingEventsAt(t,a),timingEventsAt(t,b));
});

test("null/shared-tail family has meaningful mass and no forced benefit",()=>{
  assert.ok(EFFICACY_FAMILIES.null.weight>=.1);
  assert.ok(Object.values(EFFICACY_FAMILIES).every(x=>x.weight>0));
  const sum=Object.values(EFFICACY_FAMILIES).reduce((s,x)=>s+x.weight,0);
  assert.ok(Math.abs(sum-1)<1e-12);
  const p={...central,efficacyFamily:"null",batXtx:.12,gpsXtx:.12};
  for(const t of [6,12,24,36])assert.ok(Math.abs(sBAT(t,p)-sGPS(t,p))<1e-12);
});

test("August wording sensitivity is off in canonical defaults",()=>{
  assert.equal(central.assumeStatus,false);
  assert.equal(EVIDENCE_METADATA.augustWording.defaultEnabled,false);
  assert.equal(EVIDENCE_METADATA.augustWording.numericCount,null);
  assert.equal(EVIDENCE_METADATA.event80Announcement.events,80);
  assert.equal(EVIDENCE_METADATA.event80Announcement.armLevelHrDisclosed,false);
  assert.equal(EVIDENCE_METADATA.confirmedEventAnchors.at(-1).events,80);
  assert.equal(t80Quantile(central,.5),68);
  assert.equal(t80Quantile({...central,assumeStatus:true},.5),68);
});

test("finite-process anchors are monotone and bounded by 126",()=>{
  const values=[T1,T2,T3,72].map(t=>timingEventsAt(t,central));
  for(let i=1;i<values.length;i++)assert.ok(values[i]>=values[i-1]);
  assert.ok(values.every(x=>x>=0&&x<=126));
  assert.ok(Number.isFinite(anchorLogLikelihood(central)));
});

test("interior truncated-normal declarations honor their sampled mean",()=>{
  let state=123456789;
  const uniform=()=>((state=Math.imul(state,1664525)+1013904223>>>0)+.5)/4294967296;
  const normal=()=>{let u=uniform(),v=uniform();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
  const draws=Array.from({length:30000},()=>truncatedNormal(.2,.15,0,1,normal,uniform));
  const mean=draws.reduce((s,x)=>s+x,0)/draws.length;
  assert.ok(Math.abs(mean-.2)<.004,mean);
  const boundary=truncatedNormalMoments(0,.15,0,1);
  assert.ok(boundary.mean>0,"boundary-centered prior must report its shifted actual mean");
});

test("survival and observation statuses are not conflated",()=>{
  const status=armStatus(t80Quantile(central,.5),central,sGPS);
  assert.ok(status.alive!==status.withoutObservedDeath);
  assert.ok(status.administrativelyCensored!==status.ltfuCensored);
  assert.ok(Math.abs(status.enrolled-status.observedDeaths-status.withoutObservedDeath)<1e-9);
});

test("unsupported pooled-median hard floor is absent",()=>{
  assert.doesNotMatch(passesVerdict.toString(),/13\.5|medianOf|poolS/);
});

test("worker uses exact-80 scoring and explicit family averaging",()=>{
  assert.match(worker,/analyzeAtEventIndex\(t80,p,80\)/);
  assert.match(worker,/chooseFamily\(data,random\)/);
  assert.match(worker,/anchorLogLikelihood\(p,80\)/);
  assert.doesNotMatch(worker,/pm !== null && pm < 13\.5/);
});

test("independent BAG recompute: exact-80 is 80 deaths and calendar leftover is not",()=>{
  const exact=analyzeAtEventIndex(68,central,80);
  const leftover=eventsAt(68,central);
  assert.equal(exact.events,80);
  assert.ok(Math.abs(exact.hr-0.746035)<0.0001);
  assert.ok(Math.abs(exact.z-1.313360)<0.0001);
  assert.ok(Math.abs(Phi(exact.z-ZFINAL)-0.2424)<0.001);
  assert.ok(leftover>88,leftover);
  assert.equal(t80Quantile(central,.5),68);
  assert.equal(central.assumeStatus,false);
});

test("MC headline copy distinguishes family-average from durable BAG",()=>{
  assert.match(mainSrc,/Five-family-averaged P\(significant at exactly 80 deaths\)/);
  assert.match(mainSrc,/not the durable Best Available Guess/);
  assert.equal(EFFICACY_FAMILIES.null.weight,0.2);
  assert.equal(EFFICACY_FAMILIES.durable.weight,0.2);
});

test("official seed 85614317 / 350 draws: family-average ~22%, durable slice ~33%",()=>{
  const raw=execFileSync(process.execPath,[path.join(root,"scripts/run_eln_scenarios.js"),"--central-only","--draws","350","--seed","85614317"],{encoding:"utf8",cwd:root,timeout:20000});
  const report=JSON.parse(raw).results[0];
  assert.ok(Math.abs(report.pSignificant-0.2223)<0.005,report.pSignificant);
  assert.ok(Math.abs(report.byFamily.durable.pSignificant-0.3295)<0.02,report.byFamily.durable.pSignificant);
  assert.ok(report.byFamily.null.pSignificant<0.08,report.byFamily.null.pSignificant);
  assert.ok(report.byFamily.durable.pSignificant>report.pSignificant);
  assert.equal(report.exactScoreEvents,80);
  assert.equal(report.pointT80,68);
  assert.equal(report.augustStatusSensitivityEnabled,false);
});

test("legacy durable centers were removed from canonical efficacy priors",()=>{
  assert.notEqual(DEFAULT_ELN.gpsDurFav,74);
  assert.notEqual(DEFAULT_ELN.gpsDurInt,51);
});
