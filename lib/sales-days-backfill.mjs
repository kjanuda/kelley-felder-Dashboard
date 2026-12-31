import {createHash} from 'node:crypto';
import {validateImport} from './state.mjs';
export const dayKey=r=>JSON.stringify([r.month,r.sourceDepartment,r.sourceCategory,r.location,r.itemCategory]);
const signature=r=>JSON.stringify([dayKey(r),r.category,r.department,r.qty,r.amountMinor]);
export const monthFingerprint=rows=>createHash('sha256').update(rows.map(signature).sort().join('\n')).digest('hex');

// Backfill only matching existing months. A newer upload always wins.
export function applySalesDays(state, seed) {
  const sales=state.sales;
  if(!sales?.coverage?.length) return {state,applied:[],skipped:[]};
  const applied=[],skipped=[], replacements=new Map();
  for(const item of seed.months) {
    const c=sales.coverage.find(x=>x.month===item.month);
    const prior=sales.rows.filter(r=>r.month===item.month);
    if(!c||c.dailyQty||!c.hasQty||c.status!==item.status||(c.through||null)!==(item.through||null)||monthFingerprint(prior)!==item.fingerprint) {
      skipped.push(item.month);continue;
    }
    const map=new Map(prior.map(r=>[dayKey(r),r]));
    const rows=item.rows.map(r=>{
      const existing=map.get(dayKey(r));
      if(existing) {map.delete(dayKey(r));return {...existing,days:r.days};}
      if(r.qty!==0) throw Error('Backfill cannot add new monthly quantities.');
      return {...r,amountMinor:0};
    });
    if(map.size)throw Error('Backfill is missing source groups for '+item.month);
    const imported=validateImport({type:'sales',coverage:[{...c,dailyQty:true}],rows,expectedTotal:prior.reduce((n,r)=>n+r.qty,0),expectedAmountMinor:prior.reduce((n,r)=>n+r.amountMinor,0)});
    replacements.set(item.month,imported.rows);
    applied.push(item.month);
  }
  if(!applied.length)return {state,applied,skipped};
  const updatedAt=new Date().toISOString();
  return {applied,skipped,state:{...state,version:state.version+1,updatedAt,sales:{...sales,updatedAt,coverage:sales.coverage.map(c=>replacements.has(c.month)?{...c,dailyQty:true}:c),rows:[...sales.rows.filter(r=>!replacements.has(r.month)),...Array.from(replacements.values()).flat()]}}};
}
