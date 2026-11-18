function normalPdf(x){return Math.exp(-x*x/2)/Math.sqrt(2*Math.PI);}
function normalCdf(x){
  const s=x<0?-1:1,z=Math.abs(x)/Math.SQRT2,t=1/(1+.3275911*z);
  const erf=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-.284496736)*t+.254829592)*t*Math.exp(-z*z);
  return .5*(1+s*erf);
}
export function truncatedNormalMoments(mu,sd,lo,hi){
  if(sd===0)return{mean:Math.max(lo,Math.min(hi,mu)),sd:0,latentMean:mu};
  const a=(lo-mu)/sd,b=(hi-mu)/sd,z=Math.max(1e-15,normalCdf(b)-normalCdf(a));
  const shift=(normalPdf(a)-normalPdf(b))/z;
  const mean=mu+sd*shift;
  const variance=sd*sd*Math.max(0,1+(a*normalPdf(a)-b*normalPdf(b))/z-shift*shift);
  return{mean,sd:Math.sqrt(variance),latentMean:mu};
}
const CENTERED_CACHE=new Map();
function latentMeanForTarget(target,sd,lo,hi){
  if(target<=lo||target>=hi)return target;
  const key=[target,sd,lo,hi].join("|");
  if(CENTERED_CACHE.has(key))return CENTERED_CACHE.get(key);
  let a=lo-12*sd,b=hi+12*sd;
  for(let i=0;i<48;i++){const m=(a+b)/2,actual=truncatedNormalMoments(m,sd,lo,hi).mean;if(actual<target)a=m;else b=m;}
  const latent=(a+b)/2;CENTERED_CACHE.set(key,latent);return latent;
}
export function truncatedNormal(mu, sd, lo, hi, normalFn, uniformFn, maxAttempts = 100) {
  if (!(hi > lo) || !(sd >= 0)) throw new RangeError("invalid truncated-normal bounds");
  if (sd === 0) return Math.max(lo, Math.min(hi, mu));
  const latent=latentMeanForTarget(mu,sd,lo,hi);
  for (let i = 0; i < maxAttempts; i++) {
    const value = latent + sd * normalFn();
    if (value >= lo && value <= hi) return value;
  }
  return lo + (hi - lo) * uniformFn();
}

export function weightedQuantile(rows, field, q, weightField = "w") {
  const sorted = rows
    .filter((row) => Number.isFinite(row[field]) && Number.isFinite(row[weightField]) && row[weightField] > 0)
    .slice()
    .sort((a, b) => a[field] - b[field]);
  if (!sorted.length) return NaN;
  const total = sorted.reduce((sum, row) => sum + row[weightField], 0);
  const target = Math.max(0, Math.min(1, q)) * total;
  let cumulative = 0;
  for (const row of sorted) {
    cumulative += row[weightField];
    if (cumulative >= target) return row[field];
  }
  return sorted[sorted.length - 1][field];
}
