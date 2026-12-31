import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveSalesRange,sliceSalesDates,salesRangeHeaders} from '../lib/sales-range.mjs';
import {buildSalesPerformance} from '../lib/performance-model.mjs';
import {createImportAccumulator,suggestMapping} from '../lib/import-model.mjs';
import {validateImport,emptyState,mergeState} from '../lib/state.mjs';
import {applySalesDays,monthFingerprint} from '../lib/sales-days-backfill.mjs';
const now=new Date('2026-12-31T06:00:00Z');
const dates=['2026-10','2026-11','2026-12'];
const mk=(month,days,status='complete')=>({month,status,hasQty:true,dailyQty:true,...(status==='partial'?{through:month+'-20'}:{})});
const daily=(pairs)=>Array.from({length:31},(_,i)=>pairs[i+1]||0);
const row=(month,days)=>({month,category:'Denim',department:'01 LADIES WEAR',location:'SHOP',itemCategory:'Unspecified',sourceDepartment:'01 LADIES WEAR',sourceCategory:'0102 DENIM',qty:days.reduce((a,b)=>a+b,0),amountMinor:100,days});
const data={...emptyState(),sales:{coverage:[mk(dates[0]),mk(dates[1]),mk(dates[2],null,'partial')],rows:[row(dates[0],daily({1:100,31:7})),row(dates[1],daily({1:10,15:20,30:-5})),row(dates[2],daily({1:4,10:3,20:9}))]}};
test('presets roll across years and custom dates are inclusive',()=>{
 for(const n of [12,6,3,2,1]){
  const r=resolveSalesRange(data,{salesPreset:String(n)},now);
  assert.equal(r.to,'2026-11');
  assert.equal(r.from, n===12?'2025-12':'2026-'+String(12-n).padStart(2,'0'));
 }
 const r=resolveSalesRange(data,{salesPreset:'custom',saleFrom:'2026-10-31',saleTo:'2026-11-15'},now);
 assert.equal(r.from,'2026-10');assert.equal(r.to,'2026-11');
 const sliced=sliceSalesDates(data,r.saleFrom,r.saleTo);
 const report=buildSalesPerformance(sliced,{from:r.from,to:r.to,measure:'qty'});
 assert.deepEqual(report.totals,[7,30]);
 assert.equal(report.grandTotal,37);
 assert.equal(report.monthlyAverage,null); // neither selected window is a complete month
 assert.match(report.title,/31 Oct 2026 - 15 Nov 2026/);
 assert.match(report.headers[1],/15 Nov 2026/);
});
test('single day, whole month, and missing daily details are distinguished',()=>{
 const exact=sliceSalesDates(data,'2026-11-15','2026-11-15');
 assert.equal(buildSalesPerformance(exact,{from:'2026-11',to:'2026-11',measure:'qty'}).grandTotal,20);
 const legacy={...data,sales:{...data.sales,coverage:data.sales.coverage.map(({dailyQty,...c})=>c),rows:data.sales.rows.map(({days,...r})=>r)}};
 const whole=sliceSalesDates(legacy,'2026-11-01','2026-11-30');
 assert.equal(buildSalesPerformance(whole,{from:'2026-11',to:'2026-11',measure:'qty'}).grandTotal,25);
 const unavailable=sliceSalesDates(legacy,'2026-11-15','2026-11-20');
 const r=buildSalesPerformance(unavailable,{from:'2026-11',to:'2026-11',measure:'qty'});
 assert.deepEqual(r.totals,[null]);assert.equal(r.canExport,false);assert.match(r.warnings.join(' '),/Re-import/);
});
test('daily upload preserves a zero-net monthly group with nonzero days and rejects mismatch',()=>{
 const headers=['Date','Location','Department','Category','Qty','Net Amount'];
 const a=createImportAccumulator({type:'sales',mapping:suggestMapping(headers,'sales'),headerRow:1,from:'2026-11',to:'2026-11'});
 a.add(['01/11/2026','SHOP','01 LADIES WEAR','0102 DENIM',5,100],2);
 a.add(['02/11/2026','SHOP','01 LADIES WEAR','0102 DENIM',-5,-100],3);
 const v=a.finish();assert.equal(v.rows.length,1);assert.equal(v.coverage[0].dailyQty,true);
 const payload={...v,expectedTotal:0,expectedAmountMinor:0};
 const imported=validateImport(payload);assert.deepEqual(imported.rows[0].days.slice(0,2),[5,-5]);
 const state=mergeState(emptyState(),imported);
 assert.equal(buildSalesPerformance(sliceSalesDates(state,'2026-11-01','2026-11-01'),{from:'2026-11',to:'2026-11',measure:'qty'}).grandTotal,5);
 assert.throws(()=>validateImport({...payload,rows:[{...v.rows[0],days:daily({1:5})}]}),/reconcile/);
});
test('backfill preserves source amounts and ignores nonmatching or already enabled months',()=>{
 const c={month:'2026-11',status:'complete',hasQty:true};
 const original=row(c.month,daily({1:10,2:-2}));const {days,...legacy}=original;
 const s={...emptyState(),sales:{coverage:[c],rows:[legacy]}};
 const seed={months:[{month:c.month,status:c.status,through:null,fingerprint:monthFingerprint([legacy]),rows:[{...legacy,days}]}]};
 const a=applySalesDays(s,seed);
 assert.deepEqual(a.applied,[c.month]);assert.equal(a.state.sales.rows[0].amountMinor,legacy.amountMinor);
 assert.deepEqual(applySalesDays(a.state,seed).applied,[]);
 const changed={...s,sales:{...s.sales,rows:[{...legacy,qty:99}]}};
 assert.deepEqual(applySalesDays(changed,seed).applied,[]);
});
