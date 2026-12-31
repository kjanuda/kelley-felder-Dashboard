import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSalesPerformance} from '../lib/performance-model.mjs';
import {buildSalesSelection,grnSelectionOptions,QUICK_GRN_ROWS} from '../lib/grn-selection.mjs';
import {reportWorkbook} from '../lib/report-xlsx.mjs';
import {sliceSalesDates} from '../lib/sales-range.mjs';
import {filterData} from '../lib/insights.mjs';
const row=(month,qty,sourceCategory,sourceDepartment='01 LADIES WEAR',location='SHOP',days)=>({month,qty,amountMinor:987654321,sourceDepartment,sourceCategory,location,category:'Denim',department:sourceDepartment,...(days?{days}:{})});
const data={sales:{coverage:[{month:'2026-01',status:'complete',hasQty:true},{month:'2026-02',status:'complete',hasQty:true},{month:'2026-03',status:'complete',hasQty:false}],rows:[
 row('2026-01',2362,'0102 DENIM'),row('2026-02',-44,'0102 DENIM'),row('2026-01',12,'0106 WORK WEAR'),
 row('2026-01',20,'0801 SHIRTS','08 MENS WEAR'),row('2026-02',30,'0802 T-SHIRTS','08 MENS WEAR'),
 row('2026-01',100,'0102 DENIM','14 50% OFF'),row('2026-01',999,'0102 DENIM','01 LADIES WEAR','OTHER')
]}};
const base=()=>buildSalesPerformance(filterData(data,{location:['SHOP']}),{from:'2025-12',to:'2026-03',expanded:[],measure:'qty'});
const find=(r,label,parent)=>grnSelectionOptions(r).find(o=>o.label===label&&(!parent||o.row.parent===parent));
test('Sales single selection uses the identical collapsed hierarchy quantities and exports only that row',async()=>{
 const report=base(),selected=find(report,'0102 DENIM','01 LADIES WEAR');
 const detail=buildSalesSelection(report,selected.id);
 assert.equal(report.rows.length,3);
 assert.deepEqual(detail.rows,[{label:'0102 DENIM',values:[null,2362,-44,null],total:2318}]);
 assert.equal(detail.grandTotal,2318);
 assert.equal(detail.noTotal,true);
 assert.equal(detail.showAverage,false);
 assert.match(detail.title,/SALES QUANTITIES — Dec 2025 to Mar 2026/);
 assert.match(detail.filename,/01 LADIES WEAR \/ 0102 DENIM/);
 const xml=new TextDecoder().decode(await reportWorkbook(detail).arrayBuffer());
 assert.match(xml,/N\/A/);
 assert.match(xml,/Available total/);
 assert.match(xml,/<f>SUM\(B4:E4\)<\/f><v>2318<\/v>/);
 assert.doesNotMatch(xml,/0801 SHIRTS|Monthly Avg|987654321|<row r="5"/);
 assert.equal(buildSalesSelection(report,'invalid'),null);
});
test('department options include each parent total and separately named promotion categories',()=>{
 const report=base(),opts=grnSelectionOptions(report);
 const parent=buildSalesSelection(report,find(report,'08 MENS WEAR').id);
 assert.deepEqual(parent.rows,[{label:'08 MENS WEAR',values:[null,20,30,null],total:50}]);
 const promo=buildSalesSelection(report,find(report,'0102 DENIM','14 50% OFF').id);
 assert.equal(promo.grandTotal,100);
 assert.notEqual(find(report,'0102 DENIM','14 50% OFF').id,find(report,'0102 DENIM','01 LADIES WEAR').id);
 assert.equal(opts.length,8);
 assert.equal(QUICK_GRN_ROWS.length,9);
 const amountReport=buildSalesPerformance(data,{from:'2026-01',to:'2026-02',measure:'amount'});
 assert.equal(buildSalesSelection(amountReport,find(amountReport,'08 MENS WEAR').id),null);
});
test('custom date range uses exact daily slices, retains partial headers and warns when unavailable',()=>{
 const a=Array(31).fill(0);a[0]=100;a[9]=5;a[10]=-1;a[30]=10;
 const fixture={sales:{coverage:[{month:'2026-01',status:'complete',hasQty:true,dailyQty:true},{month:'2026-02',status:'complete',hasQty:true}],rows:[row('2026-01',114,'0102 DENIM','01 LADIES WEAR','SHOP',a),row('2026-02',99,'0102 DENIM')]}};
 const clipped=sliceSalesDates(fixture,'2026-01-10','2026-02-10');
 const report=buildSalesPerformance(clipped,{from:'2026-01',to:'2026-02',measure:'qty'});
 const selected=buildSalesSelection(report,find(report,'0102 DENIM').id);
 assert.deepEqual(selected.rows[0].values,[14,null]);
 assert.deepEqual(selected.headers,['10 Jan 2026 – 31 Jan 2026','1 Feb 2026 – 10 Feb 2026']);
 assert.match(selected.title,/10 Jan 2026 to 10 Feb 2026/);
 assert.equal(selected.grandTotal,14);
 assert.ok(selected.warnings.some(w=>w.includes('Exact daily sales detail is unavailable')));
});
