// Display-only formatting for resource amounts. The simulation retains exact values.
const integer=n=>Number.isFinite(n)?Math.min(Number.MAX_SAFE_INTEGER,Math.max(0,Math.floor(n))):0;
const full=new Intl.NumberFormat('en',{maximumFractionDigits:0});
const units=[[1e15,'Qa'],[1e12,'T'],[1e9,'B'],[1e6,'M'],[1e3,'K']];
export const fullAmount=n=>full.format(integer(n));
export function formatAmount(value){
  const n=integer(value);
  for(const [unit,suffix] of units){
    if(n>=unit){
      const whole=Math.floor(n/unit);
      // Truncate rather than round: 999 must never say 1K, nor 999,999 say 1M.
      const digit=Math.floor((n%unit)/(unit/10));
      return whole+(digit?'.'+digit:'')+suffix;
    }
  }
  return String(n);
}
// Keep the Qi-specific aliases for cultivation call sites, whilst other
// resources use the same compact and full-number formatters.
export const fullQi=fullAmount, formatQi=formatAmount;
