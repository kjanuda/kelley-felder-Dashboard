import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildGrnSalesComparison} from '../lib/performance-model.mjs';
import {comparisonRange} from '../lib/comparison-range.mjs';
import {createImportAccumulator,suggestMapping} from '../lib/import-model.mjs';
import {validateImport} from '../lib/state.mjs';
const days=(v)=>Array.from({length:31},(_,i)=>v[i+1]||0);
const row=(month,d)=>({month,category:'Denim',department:'01 LADIES WEAR',location:'SHOP',itemCategory:'Unspecified',sourceDepartment:'01 LADIES WEAR',sourceCategory:'0102 DENIM',qty:d.reduce((a,b)=>a+b,0),days:d});
const c=month=>({month,status:'complete',dailyQty:true,hasQty:true});
const data={
  grn:{coverage:[c('2026-10'),c('2026-11')],rows:[row('2026-10',days({1:100,31:20})),row('2026-11',days({1:40,15:20,30:-5}))]},
  sales:{coverage:[c('2026-10'),c('2026-11')],rows:[row('2026-10',days({1:80,31:8})),row('2026-11',days({1:5,15:15,30:10}))]}
};
const report=(d,from,to,opts={})=>buildGrnSalesComparison(d,{from:from.slice(0,7),to:to.slice(0,7),dateRange:{from,to},...opts});
test('comparison applies inclusive daily boundaries to BOTH sides and keeps full-month averages honest',()=>{
  const r=report(data,'2026-10-31','2026-11-30');
  assert.deepEqual(r.totals,[75,38,37,55,30,50.67]);assert.equal(r.completeCount,1);
  assert.equal(r.formulas[3],null);assert.match(r.title,/31 Oct 2026 - 30 Nov 2026/);
  const one=report(data,'2026-11-15','2026-11-15');
  assert.deepEqual(one.totals,[20,15,5,null,null,75]);
  const monthly=report(data,'2026-10-31','2026-11-15',{view:'month'});
  assert.deepEqual(monthly.rows.map(x=>x.values),[[20,8,12,40],[60,20,40,33.33]]);
});
test('legacy monthly upload works for complete months; unavailable daily boundaries are excluded rather than guessed',()=>{
 const legacy={...data,grn:{coverage:data.grn.coverage.map(({dailyQty,...c})=>c),rows:data.grn.rows.map(({days,...r})=>r)}};
 const r=report(legacy,'2026-10-31','2026-11-30');
 assert.deepEqual(r.totals,[55,30,25,55,30,54.55]);
 assert.match(r.warnings.join(' '),/Re-upload.*GRN/);
 const none=report(legacy,'2026-11-15','2026-11-15');assert.equal(none.canExport,false);
 const whole=report(legacy,'2026-11-01','2026-11-30');assert.equal(whole.grnTotal,55);
});
test('partial source is usable only when the whole selected interval is covered on both sides',()=>{
 const d={...data,grn:{coverage:[{month:'2026-11',status:'partial',through:'2026-11-15'}],rows:[row('2026-11',days({1:40,15:20}))]}};
 const p=report(d,'2026-11-01','2026-11-15');assert.deepEqual(p.totals,[60,20,40,null,null,33.33]);
 assert.equal(report(d,'2026-11-01','2026-11-16').canExport,false);
 assert.throws(()=>comparisonRange('2026-11-16','2026-11-15'),/valid/);
});
test('GRN dated net returns survive import and validation',()=>{
 const headers=['Purchase Date','Location','Department','Category','Qty'];
 const a=createImportAccumulator({type:'grn',mapping:suggestMapping(headers,'grn'),headerRow:1,from:'2026-11',to:'2026-11'});
 a.add(['01/11/2026','SHOP','01 LADIES WEAR','0102 DENIM',20],2);
 a.add(['15/11/2026','SHOP','01 LADIES WEAR','0102 DENIM',-20],3);
 const v=a.finish();assert.equal(v.rows.length,1);assert.equal(v.coverage[0].dailyQty,true);
 const validated=validateImport({...v,expectedTotal:0});assert.deepEqual(validated.rows[0].days,days({1:20,15:-20}));
 assert.throws(()=>validateImport({...v,expectedTotal:0,rows:[{...v.rows[0],days:days({1:30,15:-20})}]}),/reconcile/);
});
