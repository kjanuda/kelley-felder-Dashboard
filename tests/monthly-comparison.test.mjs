import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildMonthlyComparisonReports} from '../lib/monthly-comparison.mjs';
import {buildGrnSalesComparison} from '../lib/performance-model.mjs';
import {reportWorkbook} from '../lib/report-xlsx.mjs';
const row=(month,category,qty,location='SHOP',sourceDepartment='01 LADIES WEAR')=>({month,category,qty,location,sourceDepartment,sourceCategory:category==='Denim'?'0102 DENIM':'0107 LINEN'});
const months=['2026-01','2026-02','2026-03','2026-04','2026-05'];
const coverage=months.map(month=>({month,status:'complete',hasQty:true}));
const data={grn:{coverage,rows:months.flatMap((m,i)=>[row(m,'Denim',100+i),row(m,'Linen',20),row(m,'Denim',-3),row(m,'Denim',900,'OTHER'),row(m,'Denim',80,'SHOP','14 50% OFF')])},sales:{coverage,rows:months.flatMap((m,i)=>[row(m,'Denim',50+i),row(m,'Linen',10),row(m,'Denim',-2),row(m,'Denim',901,'OTHER'),row(m,'Denim',6,'SHOP','14 50% OFF')])}};
const options={from:'2026-01',to:'2026-05',grnLocation:'SHOP',salesLocation:'SHOP'};
test('Jan to May creates five independent category tables with the exact main template and reconciles period totals',()=>{
 const reports=buildMonthlyComparisonReports(data,options);
 const main=buildGrnSalesComparison(data,options);
 assert.equal(reports.length,5);
 assert.deepEqual(reports.map(r=>r.month),months);
 assert.equal(new Set(reports.map(r=>r.title)).size,5);
 for(const report of reports){
  const one=buildGrnSalesComparison(data,{...options,from:report.month,to:report.month});
  assert.deepEqual(report.rows,one.rows);
  assert.deepEqual(report.totals,one.totals);
  assert.deepEqual(report.headers,main.headers);
  assert.deepEqual(report.columnFormats,main.columnFormats);
  assert.equal(report.totals[0],report.totals[3]);
  assert.equal(report.totals[1],report.totals[4]);
 }
 for(let i=0;i<3;i++)assert.equal(reports.reduce((sum,r)=>sum+r.totals[i],0),main.totals[i]);
});
test('month cards honor explicit category, location and shared management scope',async()=>{
 const report=buildMonthlyComparisonReports(data,{...options,to:'2026-01',category:'Denim',matchScope:true})[0];
 assert.equal(report.rows.length,1);
 assert.deepEqual(report.rows[0].values,[97,48,49,97,48,49.48]);
 assert.match(report.title,/Jan 2026/);
 const xml=new TextDecoder().decode(await reportWorkbook(report).arrayBuffer());
 assert.match(xml,/Jan 2026/);assert.match(xml,/GRN monthly avg/);assert.match(xml,/Sold \/ GRN %/);
 assert.doesNotMatch(xml,/0107 LINEN/);
});
test('unavailable and partial months remain N/A cards, not zero or silently omitted',()=>{
 const missing={...data,sales:{...data.sales,coverage:coverage.filter(c=>c.month!=='2026-02').map(c=>c.month==='2026-03'?{...c,status:'partial',through:'2026-03-15'}:c)}};
 const reports=buildMonthlyComparisonReports(missing,options);
 assert.equal(reports.length,5);
 for(const i of [1,2]){
  assert.equal(reports[i].canExport,false);
  assert.deepEqual(reports[i].totals,[null,null,null,null,null,null]);
 }
 assert.equal(reports[0].canExport,true);
 assert.throws(()=>buildMonthlyComparisonReports(data,{...options,from:'2026-05',to:'2026-01'}));
 assert.throws(()=>buildMonthlyComparisonReports(data,{...options,from:'2020-01',to:'2026-05'}));
});
