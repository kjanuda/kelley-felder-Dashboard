import {validDate,endOfMonth,dateText} from './sales-range.mjs';
import {monthRange,monthLabel} from './report-model.mjs';

export function comparisonRange(from,to) {
  if(!validDate(from)||!validDate(to)||from>to) throw Error('Select valid From and To dates.');
  const months=monthRange(from.slice(0,7),to.slice(0,7),36);
  return {from,to,months};
}

export function comparisonWindows(data, from, to) {
  const range=comparisonRange(from,to);
  const plans=new Map(), excluded=[], reimport=new Set();
  const coverage = [new Map((data.grn?.coverage||[]).map(c=>[c.month,c])), new Map((data.sales?.coverage||[]).map(c=>[c.month,c]))];
  for(const month of range.months) {
    const start=month+'-01',end=endOfMonth(month);
    const a=from>start?from:start,b=to<end?to:end;
    const sides=coverage.map((map,i)=>{
      const c=map.get(month);
      if(!c||(i===1&&!c.hasQty)) return {ok:false};
      const through=c.status==='partial'?c.through:end;
      if(!through||b>through) return {ok:false};
      const cut=a>start||b<through;
      if(cut&&!c.dailyQty) {reimport.add(i===0?'GRN (Purchase)':'Sales');return {ok:false};}
      return {ok:true,cut};
    });
    if(!sides.every(s=>s.ok)) {excluded.push(month);continue;}
    plans.set(month,{a,b,full:a===start&&b===end,grnCut:sides[0].cut,salesCut:sides[1].cut});
  }
  return {...range,plans,excluded,reimport:[...reimport]};
}

export const comparisonWindowLabel=(m,plan)=>!plan||plan.full?monthLabel(m):dateText(plan.a)+' – '+dateText(plan.b);
