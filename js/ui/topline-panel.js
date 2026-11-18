import { TOPLINE } from "../data/model-config.js";
import { CLAIM_LINES, analyzeTopline } from "../math/topline.js";

const ANALYSIS = analyzeTopline(TOPLINE);
let activePane = "shapes";
let activeScenario = "ph";

const PANES = [
  ["shapes", "KM shapes"],
  ["ci", "95% interval"],
  ["sap", "80-event final"],
  ["claims", "What holds"]
];

function pct(x) {
  return (100 * x).toFixed(0) + "%";
}
function num(x, d = 2) {
  return Number.isFinite(x) ? x.toFixed(d) : "—";
}

function drawCurves(canvas, series, tmax, band) {
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const W = 920, H = 380;
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.height = H + "px";
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const L = 52, R = 16, Tp = 16, B = 36;
  const X = (t) => L + ((W - L - R) * t) / tmax;
  const Y = (s) => Tp + (H - Tp - B) * (1 - s);
  ctx.font = "11px sans-serif";
  for (let s = 0; s <= 1.001; s += 0.25) {
    ctx.strokeStyle = "#eef0f3";
    ctx.beginPath();
    ctx.moveTo(L, Y(s));
    ctx.lineTo(W - R, Y(s));
    ctx.stroke();
    ctx.fillStyle = "#9aa1ac";
    ctx.textAlign = "right";
    ctx.fillText((s * 100).toFixed(0) + "%", L - 6, Y(s) + 3);
  }
  for (let t = 0; t <= tmax; t += 6) {
    ctx.strokeStyle = "#f3f4f6";
    ctx.beginPath();
    ctx.moveTo(X(t), Tp);
    ctx.lineTo(X(t), H - B);
    ctx.stroke();
    ctx.fillStyle = "#9aa1ac";
    ctx.textAlign = "center";
    ctx.fillText(t + "m", X(t), H - B + 16);
  }
  ctx.strokeStyle = "#c9ccd2";
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.moveTo(L, Y(0.5));
  ctx.lineTo(W - R, Y(0.5));
  ctx.stroke();
  ctx.setLineDash([]);
  if (band) {
    ctx.beginPath();
    for (let t = 0; t <= tmax; t += 0.5) {
      const x = X(t), y = Y(band.hi(t));
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let t = tmax; t >= 0; t -= 0.5) ctx.lineTo(X(t), Y(band.lo(t)));
    ctx.closePath();
    ctx.fillStyle = "rgba(47,111,237,0.13)";
    ctx.fill();
  }
  series.forEach((arm) => {
    ctx.strokeStyle = arm.color;
    ctx.lineWidth = arm.width || 2.4;
    ctx.setLineDash(arm.dash || []);
    ctx.beginPath();
    for (let t = 0; t <= tmax; t += 0.25) {
      const x = X(t), y = Y(arm.s(t));
      if (t === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
  });
  let ly = Tp + 8;
  series.forEach((arm) => {
    ctx.fillStyle = arm.color;
    ctx.fillRect(L + 8, ly, 14, 3);
    ctx.fillStyle = "#243040";
    ctx.font = "12px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(arm.label, L + 28, ly + 4);
    ly += 16;
  });
}

function scenarioTable(rows) {
  const body = rows.map((row) => {
    const mark = row.matchesPoint ? "matches 0.59" : row.insideCi ? "inside reconstructed 95%" : "outside reconstructed 95%";
    return `<tr${row.id === activeScenario ? ' class="km-on"' : ""}>
      <td><button type="button" class="km-pick" data-scenario="${row.id}">${row.label}</button></td>
      <td>${num(row.hr)}</td>
      <td>${num(row.medianGps, 1)}</td>
      <td>${pct(row.s12)}</td>
      <td>${pct(row.s24)}</td>
      <td>${pct(row.s36)}</td>
      <td>${mark}</td>
    </tr>`;
  }).join("");
  return `<table class="km-table">
    <thead><tr><th>Curve family</th><th>Log-rank HR</th><th>GPS median</th><th>GPS alive @12m</th><th>@24m</th><th>@36m</th><th>Vs locked HR</th></tr></thead>
    <tbody>${body}</tbody>
  </table>`;
}

function shapesHtml() {
  const row = ANALYSIS.scenarios.find((item) => item.id === activeScenario) || ANALYSIS.scenarios[0];
  return `<p>Every curve below is forced through the published medians (BAT 14.7 months, GPS 24.0 months) and then scored with an unstratified log-rank on 63 patients per arm followed to month 72. The release did not include the Kaplan–Meier curve, so these are possible shapes, not a reconstruction of the trial plot.</p>
    <p class="field-note">${row.detail}</p>
    <div class="chart-wrap"><canvas id="kmShapeChart" aria-label="Possible overall survival curves consistent with the published medians"></canvas></div>
    ${scenarioTable(ANALYSIS.scenarios)}
    <p class="field-note">A reported GPS median means survival crossed 50%, so any long-term plateau has to sit below 50%. Families that share both medians still disagree at 12 and 36 months. A 35% plateau can sit inside the reconstructed interval without landing on HR 0.59, and its 36-month survival is higher than the near-exponential curve. The medians alone do not establish that tail.</p>`;
}

function ciHtml() {
  const { wald, schoenfeld, gap, curves } = ANALYSIS;
  return `<p>SELLAS reported HR 0.59 and a two-sided p-value of 0.035. It did not report a confidence interval. If those two numbers came from the same Wald test, the standard error of log HR is ${num(wald.se)} and the reconstructed 95% interval is <b>${num(wald.lo)}–${num(wald.hi)}</b>. The upper end is below 1, which is why p is below 0.05, and it is close enough to 1 that a much smaller benefit is still inside the interval.</p>
    <div class="km-statgrid">
      <div><span>Reconstructed 95% CI</span><b>${num(wald.lo)} – ${num(wald.hi)}</b><small>same-test Wald, from HR and p</small></div>
      <div><span>Schoenfeld 95% at 80 events</span><b>${num(schoenfeld.lo)} – ${num(schoenfeld.hi)}</b><small>1:1 formula using the HR only</small></div>
      <div><span>Events implied by HR and p</span><b>${num(gap.eventsImplied, 0)}</b><small>versus 80 disclosed deaths</small></div>
    </div>
    <p>The shaded band is the proportional-hazards family at the two ends of the reconstructed interval. It holds the BAT median at 14.7 months and moves the GPS median (${num(curves.lo.medianGps, 1)} months at the low HR, 24.0 at the point, ${num(curves.hi.medianGps, 1)} at the high HR). This is not a Greenwood pointwise band. Drawing that band needs the Kaplan–Meier steps or the numbers at risk.</p>
    <div class="chart-wrap"><canvas id="kmCiChart" aria-label="Proportional hazards curves at the reconstructed 95 percent hazard ratio bounds"></canvas></div>
    <p class="field-note">HR 0.59 and p=0.035 do not match the simple 1:1 Schoenfeld variance at 80 events. That formula would pair HR 0.59 with a smaller p-value, or p=0.035 with an HR nearer ${num(Math.exp(-2 * gap.zFromP / Math.sqrt(80)))}. Stratification, unequal risk sets, rounding, or a p-value from a different variance estimator can open that gap. The wider, p-based interval is the one used on this tab because it uses both printed numbers. It is still a reconstruction.</p>`;
}

function sapHtml() {
  const plan = ANALYSIS.plan;
  const look = ANALYSIS.interim;
  return `<p>On ${plan.date}, SELLAS changed the REGAL protocol and SAP after a <b>pooled, blinded</b> review. Patients were living about twice as long as the original model, so the study was going to take longer. The company notified FDA through the IND. The release describes a conservative O’Brien–Fleming plan. That is a redesign of the finish line, not an interim halt for efficacy.</p>
    <table class="km-table">
      <thead><tr><th></th><th>Before Nov 14, 2022</th><th>After the amendment</th></tr></thead>
      <tbody>
        <tr><td>Enrollment target</td><td>${plan.enrollmentFrom}</td><td>${plan.enrollmentLow}–${plan.enrollmentHigh} (126 randomized)</td></tr>
        <tr><td>Interim analysis</td><td>${plan.interimFrom} deaths</td><td>${plan.interimTo} deaths</td></tr>
        <tr><td>Final analysis</td><td>${plan.finalFrom} deaths</td><td>${plan.finalTo} deaths</td></tr>
        <tr><td>Design HR example</td><td colspan="2">0.636, illustrated as 12.6 versus 8.0 months</td></tr>
      </tbody>
    </table>
    <p>The IDMC later looked at the new 60-death interim and the trial continued. The Nov 17, 2026 result is the pre-specified <b>final</b> analysis at 80 deaths. Observed HR 0.59 is on the beneficial side of the amended design example 0.636, with two-sided p=0.035.</p>
    <div class="km-statgrid">
      <div><span>Printed result as a Z</span><b>${num(look.zObs)}</b><small>from two-sided p=0.035</small></div>
      <div><span>OBF boundary at 80 of 105</span><b>Z ${num(look.zBound)}</b><small>two-sided p about ${num(look.pBound, 3)}</small></div>
      <div><span>Would that interim have stopped?</span><b>${look.crosses ? "Yes" : "No"}</b><small>information fraction ${(100 * look.information).toFixed(0)}%</small></div>
    </div>
    <p>The same printed p-value, dropped onto the original plan’s 80-death interim (80/105 ≈ ${(100 * look.information).toFixed(0)}% of the information), sits short of a first-look O’Brien–Fleming boundary. Under that plan the IDMC would have been looking at an interim, with a stricter bar than a final analysis. The underlying survival difference would still have been the difference. The amendment spent the study’s alpha at 80 deaths instead of holding most of it for a 105-death final.</p>
    <p class="field-note">If the printed Z simply grew with the square root of events out to 105 deaths, it would be about ${num(look.zIfPrintedPScalesToFinal)}. If HR stayed 0.59 and the 1:1 Schoenfeld formula applied, the Z would be about ${num(look.zIfHrPersistsSchoenfeld)}. Both are illustrations. The next 25 deaths were not observed, and a 116-patient cohort would not have produced the same first 80 deaths as the 126-patient cohort that was actually randomized.</p>
    <p class="field-note">Source: <a href="${plan.src}" target="_blank" rel="noopener">${plan.label}</a></p>`;
}

function claimsHtml() {
  const body = CLAIM_LINES.map((line) => `<tr><td><b>${line.setting}</b></td><td>${line.now}</td><td>${line.wait}</td></tr>`).join("");
  return `<p>HR 0.59 and p=0.035 answer the primary question REGAL asked. They leave the curve shape, the interval, and every other indication open.</p>
    <table class="km-table km-claims">
      <thead><tr><th>Setting</th><th>Supported by the topline</th><th>Still unpublished</th></tr></thead>
      <tbody>${body}</tbody>
    </table>`;
}

function paneHtml() {
  if (activePane === "shapes") return shapesHtml();
  if (activePane === "ci") return ciHtml();
  if (activePane === "sap") return sapHtml();
  return claimsHtml();
}

function paint() {
  if (activePane === "shapes") {
    const row = ANALYSIS.scenarios.find((item) => item.id === activeScenario) || ANALYSIS.scenarios[0];
    drawCurves(document.getElementById("kmShapeChart"), [
      { s: row.sBat, color: "#d64545", label: "BAT · median " + num(row.medianBat, 1) + " mo" },
      { s: row.sGps, color: "#2f6fed", label: row.label + " · HR " + num(row.hr) }
    ], 48);
  }
  if (activePane === "ci") {
    const { point, lo, hi } = ANALYSIS.curves;
    drawCurves(document.getElementById("kmCiChart"), [
      { s: point.sBat, color: "#d64545", label: "BAT median 14.7 mo" },
      { s: point.sGps, color: "#2f6fed", label: "GPS at HR 0.59 · median 24.0" },
      { s: lo.sGps, color: "#1f9d55", dash: [6, 4], label: "GPS at CI low " + num(lo.hr) + " · median " + num(lo.medianGps, 1) },
      { s: hi.sGps, color: "#d98a00", dash: [2, 3], label: "GPS at CI high " + num(hi.hr) + " · median " + num(hi.medianGps, 1) }
    ], 60, { lo: hi.sGps, hi: lo.sGps });
  }
}

function $local(id) {
  return document.getElementById(id);
}

export function renderToplinePanel() {
  const host = $local("kmApp");
  if (!host) return;
  const nav = PANES.map(([id, label]) => `<button type="button" class="km-sub${id === activePane ? " km-sub-on" : ""}" data-km-pane="${id}">${label}</button>`).join("");
  host.innerHTML = `<div class="km-lock">
      <div><span>Locked HR</span><b>0.59</b></div>
      <div><span>Two-sided p</span><b>0.035</b></div>
      <div><span>Median OS</span><b>24.0 vs 14.7 mo</b></div>
      <div><span>Analysis</span><b>80 / 80 deaths</b></div>
    </div>
    <p>REGAL met its primary endpoint on Nov 17, 2026. GPS cut the hazard of death by 41% versus investigator’s choice of best available treatment in transplant-ineligible AML maintenance after a second or later remission. <a href="${TOPLINE.src}" target="_blank" rel="noopener">${TOPLINE.label}</a></p>
    <div class="km-subnav" role="tablist">${nav}</div>
    <div class="km-pane">${paneHtml()}</div>`;
  host.querySelectorAll("[data-km-pane]").forEach((button) => {
    button.onclick = () => {
      activePane = button.dataset.kmPane;
      renderToplinePanel();
    };
  });
  host.querySelectorAll("[data-scenario]").forEach((button) => {
    button.onclick = () => {
      activeScenario = button.dataset.scenario;
      renderToplinePanel();
    };
  });
  paint();
}
