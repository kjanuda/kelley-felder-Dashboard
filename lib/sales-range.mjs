import { currentCompleteMonth, previousMonth } from './performance-model.mjs';
import { monthRange, monthLabel } from './report-model.mjs';

export const SALES_PRESETS = [12,6,3,2,1];
export const validDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
export const endOfMonth = m => new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).toISOString().slice(0,10);
const maxDate = (a,b) => a > b ? a : b;
const minDate = (a,b) => a < b ? a : b;
export const dateText = d => new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(d+'T00:00:00Z'));
export const latestSalesDate = data => (data.sales?.coverage || []).filter(c=>c.hasQty).map(c=>c.status==='partial'?c.through:endOfMonth(c.month)).sort().at(-1);
export function resolveSalesRange(data, f={}, now=new Date()) {
  const max = latestSalesDate(data) || endOfMonth(currentCompleteMonth(now));
  const completed = currentCompleteMonth(now);
  const preset = SALES_PRESETS.includes(Number(f.salesPreset)) ? Number(f.salesPreset) : 12;
  if (f.salesPreset==='custom' && validDate(f.saleFrom) && validDate(f.saleTo)) {
    if (f.saleFrom>f.saleTo) throw Error('From date must be on or before To date.');
    if (f.saleTo>max) throw Error('To date must not be after the latest published sales date.');
    monthRange(f.saleFrom.slice(0,7),f.saleTo.slice(0,7),36);
    return { from:f.saleFrom.slice(0,7),to:f.saleTo.slice(0,7),saleFrom:f.saleFrom,saleTo:f.saleTo,salesPreset:'custom',salesRange:true };
  }
  const to=f.to && f.to<=completed ? f.to : completed;
  const from=previousMonth(to,preset-1);
  return {from,to,saleFrom:from+'-01',saleTo:endOfMonth(to),salesPreset:String(preset),salesRange:true};
}

// Whole months can use existing monthly summaries. Only a boundary that cuts
// into known coverage requires daily detail. Unknown days must never become zero.
export function sliceSalesDates(data, from, to) {
  const original=data.sales;
  if(!original) return data;
  const columns=monthRange(from.slice(0,7),to.slice(0,7),36);
  const selected=new Set(columns), plans=new Map(), missing=[], dailyMissing=[];
  for(const c of original.coverage || []) {
    if(!selected.has(c.month)) continue;
    const start=c.month+'-01', end=endOfMonth(c.month);
    const knownEnd=c.status==='partial' ? c.through : end;
    const a=maxDate(from,start), b=minDate(to,end), actualEnd=minDate(b,knownEnd);
    if(!c.hasQty || a>actualEnd) { missing.push(c.month); continue; }
    const cuts=a>start || actualEnd<knownEnd;
    if(cuts && !c.dailyQty) {dailyMissing.push(c.month);continue;}
    plans.set(c.month,{a,b,actualEnd,cuts,coverage:{...c,status:a===start&&actualEnd===end?'complete':'partial',...(a!==start||actualEnd!==end?{through:actualEnd,from:a}:{})}});
  }
  for(const m of columns) if(!plans.has(m)&&!dailyMissing.includes(m)&&!missing.includes(m))missing.push(m);
  const rows=(original.rows||[]).flatMap(r=>{
    if(!selected.has(r.month))return [r];
    const plan=plans.get(r.month);
    if(!plan)return [];
    if(!plan.cuts)return [r];
    const q=r.days.slice(Number(plan.a.slice(-2))-1,Number(plan.actualEnd.slice(-2))).reduce((sum,v)=>sum+v,0);
    return [{...r,qty:q}];
  });
  const warning=dailyMissing.length?'Exact daily sales detail is unavailable for '+dailyMissing.map(monthLabel).join(', ')+'. Re-import the original dated Sales Excel for those months. Those columns are N/A.':'';
  return {...data,sales:{...original,rows,coverage:[...(original.coverage||[]).filter(c=>!selected.has(c.month)),...Array.from(plans.values(),p=>p.coverage)].sort((a,b)=>a.month.localeCompare(b.month)),selectedRange:{from,to,warning,missing,dailyMissing}}};
}

export function salesRangeHeaders(columns, range) {
  return columns.map(m=>{
    const a=maxDate(range.from,m+'-01'),b=minDate(range.to,endOfMonth(m));
    return a===m+'-01'&&b===endOfMonth(m)?monthLabel(m):dateText(a)+' – '+dateText(b);
  });
}
