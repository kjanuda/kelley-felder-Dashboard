import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {openWorkbook,previewSheet,readRows} from '../lib/xlsx.mjs';
import {createImportAccumulator,suggestMapping,excelDate} from '../lib/import-model.mjs';
import {buildReport,reportFilename} from '../lib/report-model.mjs';
import {emptyState,validateImport,mergeState} from '../lib/state.mjs';
import {issueSession,verifySession,validPassword} from '../lib/auth.mjs';
import {readState,updateState,ConflictError} from '../lib/storage.mjs';
async function processFixture(filename,type,options){
 const file=new File([await readFile(new URL('./fixtures/'+filename,import.meta.url))],filename);
 const book=await openWorkbook(file),sample=await previewSheet(book,0);const mapping=suggestMapping(sample[0].cells,type);
 const acc=createImportAccumulator({type,mapping,headerRow:1,date1904:book.date1904,...options});await readRows(book,0,(r,n)=>acc.add(r,n));return acc.finish();
}
const asValidated=p=>validateImport({type:p.type,date:p.date,coverage:p.coverage,rows:p.rows,expectedTotal:p.stats.total});
test('Excel serial 1 is exact 1900-01-01 and dates remain stable',()=>{assert.equal(excelDate(1),'1900-01-01');assert.equal(excelDate('1900/01/01'),'1900-01-01');assert.equal(excelDate('22/12/2026'),'2026-12-22');assert.throws(()=>excelDate(''));});
test('real XLSX stock parsing: sentinel, categories, 50% OFF merge and total',async()=>{const p=await processFixture('DEMO_Stock.xlsx','stock',{date:'2026-12-22'});assert.equal(p.stats.total,28);assert.equal(p.stats.notLaunched,5);assert.equal(p.stats.mergedQty,8);assert.equal(p.stats.unknownQty,2);const state=mergeState(emptyState(),asValidated(p));const report=buildReport(state,{type:'stock',category:'Work Wear',date:'2026-12-22'});assert.equal(report.grandTotal,15);assert.equal(report.totals.at(-1),5);assert.equal(reportFilename(report,'png'),'Work Wear Stock as at 22nd December 2026.png');});
test('real XLSX GRN: selected 12 months and net supplier returns',async()=>{const p=await processFixture('DEMO_Purchase.xlsx','grn',{from:'2025-12',to:'2026-11',locationFilter:'13 GRN LOCATION'});assert.equal(p.stats.total,240);assert.equal(p.stats.skipped,1);const state=mergeState(emptyState(),asValidated(p));const report=buildReport(state,{type:'grn',category:'RBL Mens Wear',from:'2025-12',to:'2026-11'});assert.equal(report.grandTotal,95);assert.equal(reportFilename(report,'pdf'),'RBL - GRN Quantities (Dec 2025 - Nov 2026).pdf');assert.equal(report.headers.length,12);});
test('re-upload replaces only matching date or GRN months, not doubles',async()=>{const stock=asValidated(await processFixture('DEMO_Stock.xlsx','stock',{date:'2026-12-22'})),grn=asValidated(await processFixture('DEMO_Purchase.xlsx','grn',{from:'2025-12',to:'2026-11'}));let s=mergeState(emptyState(),stock);s=mergeState(s,grn);s=mergeState(s,stock);s=mergeState(s,grn);assert.equal(s.stockSnapshots.length,1);assert.equal(s.grn.rows.reduce((a,b)=>a+b.qty,0),240);assert.equal(s.stockSnapshots[0].rows.reduce((a,b)=>a+b.qty,0),28);});
test('missing months explicitly null, mismatched totals rejected',()=>{const data={stockSnapshots:[],grn:{coverage:[{month:'2026-01',status:'complete'}],rows:[{category:'Denim',month:'2026-01',department:'Normal',qty:7}]}};const r=buildReport(data,{type:'grn',category:'Denim',from:'2025-12',to:'2026-01'});assert.deepEqual(r.totals,[null,7]);assert.throws(()=>validateImport({type:'stock',date:'2026-12-22',rows:[],expectedTotal:1}));});
test('admin signed session rejects forged token and password rotation',()=>{process.env.ADMIN_PASSWORD='test-strong-password-1234';process.env.SESSION_SECRET='test-secret-01234567890123456789012345';const token=issueSession();assert.ok(verifySession(token));assert.ok(!verifySession(token+'x'));assert.ok(validPassword(process.env.ADMIN_PASSWORD));process.env.ADMIN_PASSWORD='rotated-strong-password-1234';assert.ok(!verifySession(token));});
test('local persistent store and optimistic version checks',async()=>{const dir=await mkdtemp(path.join(os.tmpdir(),'kf-test-'));delete process.env.DATABASE_URL;delete process.env.BLOB_READ_WRITE_TOKEN;delete process.env.BLOB_STORE_ID;process.env.KF_DATA_DIR=dir;try{assert.equal((await readState()).state.version,0);await updateState(0,s=>({...s,version:1}));assert.equal((await readState()).state.version,1);await assert.rejects(updateState(0,s=>s),ConflictError);}finally{await rm(dir,{recursive:true,force:true});delete process.env.KF_DATA_DIR;}});
test('Raysoft footer total is skipped; an incomplete real transaction is rejected',()=>{
 const mapping={qty:4,category:1,department:2,purchaseDate:3};
 const make=()=>createImportAccumulator({type:'grn',mapping,headerRow:1,from:'2026-01',to:'2026-12'});
 let acc=make();
 acc.add(['SKU-123','Work Wear','LADIES WEAR','21/12/2026',12],2);
 acc.add(['Total','','','',489898],172547);
 let result=acc.finish();
 assert.equal(result.stats.total,12);
 assert.equal(result.stats.summaryRowsSkipped,1);
 assert.equal(result.stats.skipped,1);
 acc=make();
 acc.add(['SKU-123','','LADIES WEAR','21/12/2026',12],2);
 assert.throws(()=>acc.finish(),/Category or department is blank/);
});
test('GRN template labels and department-aware mapped categories',async()=>{
 const {toGrnCategory}=await import('../lib/import-model.mjs');
 assert.equal(toGrnCategory('SHIRTS','MENS WEAR',new Map()),'RBL Mens Wear');
 assert.equal(toGrnCategory('SCYLLA UNISEX','SCYLLA ZELLUS',new Map()),'SCY Scylla');
 assert.equal(toGrnCategory('SZ ACCESSORIES','SCYLLA ZELLUS',new Map()),'Other');
 assert.equal(toGrnCategory('CASUALS','LADIES WEAR',new Map()),'Casual');
 assert.equal(toGrnCategory('CASUAL WEAR','50% OFF',new Map()),'Other');
 const r=buildReport({grn:{coverage:[{month:'2026-01',status:'complete'}],rows:[{category:'Work Wear',department:'LADIES WEAR',month:'2026-01',qty:35}]}},{type:'grn',category:'Work Wear',from:'2026-01',to:'2026-01',group:'category'});
 assert.equal(r.rows[0].label,'0106 WORK WEAR');
 assert.equal(reportFilename(r,'xlsx'),'Workwear - GRN Quantities (Jan 2026 - Jan 2026).xlsx');
});
test('Excel workbook export produces a valid XLSX report ZIP with formulas',async()=>{
 const {reportWorkbook}=await import('../lib/report-xlsx.mjs');
 const report=buildReport({grn:{coverage:[{month:'2026-01',status:'complete'}],rows:[{category:'Non Denim',department:'LADIES WEAR',month:'2026-01',qty:-44}]}},{type:'grn',category:'Non Denim',from:'2025-12',to:'2026-01',group:'category'});
 const workbook=reportWorkbook(report);
 const book=await openWorkbook(new File([await workbook.arrayBuffer()],'report.xlsx'));
 const sample=await previewSheet(book,0);
 assert.equal(sample[3].cells[1],'');
 assert.equal(sample[3].cells[2],-44);
 assert.equal(sample[3].cells[3],-44);
});

test('GRN source hierarchy is retained by import and publish validation',()=>{
 const headers=['Department Code','Department','Category Code','Category','Location','Qty','Date','Purchase Type'];
 const mapping=suggestMapping(headers,'grn');
 assert.equal(mapping.departmentCode,0);assert.equal(mapping.categoryCode,2);
 const acc=createImportAccumulator({type:'grn',mapping,headerRow:1,from:'2026-08',to:'2026-08',returnTypes:'Supplier Return'});
 acc.add(['01','LADIES WEAR','0111','NON DENIM-TWILLS','13 GRN LOCATION',-44,'15/08/2026','Supplier Return'],2);
 const p=acc.finish(),row=asValidated(p).rows[0];
 assert.equal(row.sourceDepartment,'01 LADIES WEAR');assert.equal(row.sourceCategory,'0111 NON DENIM-TWILLS');assert.equal(row.qty,-44);
});
const summaryFixture=()=>{
 const base={location:'13 GRN LOCATION',department:'LADIES WEAR',category:'Other',month:'2026-01',itemCategory:'Unspecified'};
 const make=(sourceDepartment,sourceCategory,qty,more={})=>({...base,sourceDepartment,sourceCategory,qty,...more});
 return {grn:{coverage:[{month:'2026-01',status:'complete'},{month:'2026-02',status:'partial',through:'2026-02-21'}],rows:[
 make('01 LADIES WEAR','0101 CASUALS',10),make('01 LADIES WEAR','0116 CASUAL WEAR',20),make('01 LADIES WEAR','0111 NON DENIM-TWILLS',-44),make('01 LADIES WEAR','0105 NON DENIM',50),make('01 LADIES WEAR','0114 ACCESSORIES',5),
 make('02 BOOKS','0201 MAGAZINES',1),make('13 SCYLLA ZELLUS','1306 SZ ACCESSORIES',2),make('01 LADIES WEAR','2203 CORE LINEN',-3),make('22 CORE PRODUCTS','2203 CORE LINEN',10),make('14 50% OFF','0116 CASUAL WEAR',7),
 make('08 MENS WEAR','0801 SHIRTS',100,{month:'2026-02'}),make('01 LADIES WEAR','0102 DENIM',999,{location:'Other location'})
 ]}};
};
test('management GRN summary reconciles aliases, accessories, books, core, promotions and locations',async()=>{
 const {buildGrnSummary}=await import('../lib/grn-summary.mjs'),data=summaryFixture(),opts={from:'2026-01',to:'2026-03',location:'13 GRN LOCATION'};
 const report=buildGrnSummary(data,opts);
 assert.equal(report.grandTotal,151);assert.equal(report.sourceTotal,158);assert.equal(report.excludedTotal,7);
 assert.deepEqual(report.totals,[51,100,null]);
 assert.equal(report.rows.find(r=>r.label==='0116 CASUAL WEAR').total,30);
 assert.equal(report.rows.find(r=>r.label==='0105 NON DENIM').total,6);
 assert.equal(report.rows.find(r=>r.label==='21 ACCESSORIES').total,8);
 assert.equal(report.rows.find(r=>r.label==='22 CORE PRODUCTS').total,7);
 assert.equal(report.rows.find(r=>r.label==='01 LADIES WEAR').total,36);
 assert.ok(report.warnings.some(w=>w.includes('partial')));
 assert.equal(buildGrnSummary(data,{...opts,expanded:[]}).grandTotal,report.grandTotal);
 assert.equal(buildGrnSummary(data,{...opts,expanded:'all'}).grandTotal,report.grandTotal);
 const source=buildGrnSummary(data,{...opts,layout:'source',expanded:'all'});assert.equal(source.grandTotal,158);assert.equal(source.excludedTotal,0);assert.ok(source.rows.some(r=>r.label==='14 50% OFF'));
 const legacy=summaryFixture();delete legacy.grn.rows[0].sourceCategory;assert.throws(()=>buildGrnSummary(legacy,opts),/Re-upload/);
});
test('hierarchical Excel export grand formula sums parent subtotals, not expanded children',async()=>{
 const {buildGrnSummary}=await import('../lib/grn-summary.mjs'),{reportWorkbook}=await import('../lib/report-xlsx.mjs');
 const report=buildGrnSummary(summaryFixture(),{from:'2026-01',to:'2026-02',location:'13 GRN LOCATION',expanded:'all'});
 const file=new File([await reportWorkbook(report).arrayBuffer()],'summary.xlsx');
 const book=await openWorkbook(file);const rows=[];
 await readRows(book,0,(r,n)=>rows.push(r));
 const total=rows.find(r=>r[0]==='Grand Total');assert.equal(total[3],151);
 assert.equal(report.rows.filter(r=>r.isSubtotal).reduce((s,r)=>s+r.total,0),151);
 assert.ok(report.rows.reduce((s,r)=>s+r.total,0)>151);
});

test('Sales import maps full net amount before gross, retains cents and sold quantity and omits unobserved months',async()=>{
 const {moneyMinor}=await import('../lib/import-model.mjs');
 assert.equal(moneyMinor('1,234.56'),123456);assert.equal(moneyMinor('(5.25)'),-525);assert.throws(()=>moneyMinor(''));
 const headers=['Department Code','Department','Category Code','Category','Location','Qty','Date','Sale Type','Gross Amount','Net Amount'];
 const mapping=suggestMapping(headers,'sales');assert.equal(mapping.amount,9);assert.equal(mapping.qty,5);assert.equal(mapping.saleDate,6);
 const acc=createImportAccumulator({type:'sales',mapping,headerRow:1,from:'2026-01',to:'2026-03',through:'2026-03-20',returnTypes:'Return'});
 acc.add(['01','LADIES WEAR','0102','DENIM','STORE A',2,'15/01/2026','Sale',1100,'1,000.50'],2);
 acc.add(['01','LADIES WEAR','0102','DENIM','STORE A',1,'18/01/2026','Return',600,'500.25'],3);
 acc.add(['01','LADIES WEAR','0102','DENIM','STORE A',0,'20/03/2026','Sale',30,'20.10'],4);
 const p=acc.finish();assert.equal(p.stats.total,1);assert.equal(p.stats.amountMinor,52035);assert.deepEqual(p.stats.unobservedMonths,['2026-02']);assert.equal(p.rows.length,2);
 const payload={type:p.type,coverage:p.coverage,rows:p.rows,expectedTotal:p.stats.total,expectedAmountMinor:p.stats.amountMinor};
 const validated=validateImport(payload);assert.equal(validated.amountMinor,52035);assert.throws(()=>validateImport({...payload,expectedAmountMinor:52036}),/sales amount/);
 let state=mergeState(emptyState(),validated);state=mergeState(state,validated);
 assert.equal(state.sales.rows.reduce((s,r)=>s+r.amountMinor,0),52035);assert.equal(state.grn.rows.length,0);
 const {buildSalesPerformance,buildGrnSalesComparison}=await import('../lib/performance-model.mjs');
 const r=buildSalesPerformance(state,{from:'2026-01',to:'2026-03'});
 assert.deepEqual(r.totals,[500.25,null,20.1]);assert.equal(r.grandTotal,520.35);assert.equal(r.monthlyAverage,500.25);assert.equal(r.averageCount,1);
 assert.equal(buildGrnSalesComparison(state,{from:'2026-01',to:'2026-03'}).canExport,false);
});
test('amount-only sales import never fabricates sold quantities or comparable periods',async()=>{
 const headers=['Department','Category','Date','Net Amount'],mapping=suggestMapping(headers,'sales');
 const acc=createImportAccumulator({type:'sales',mapping,headerRow:1,from:'2026-01',to:'2026-01'});
 acc.add(['LADIES WEAR','DENIM','2026-01-02',100.99],2);const p=acc.finish();assert.equal(p.coverage[0].hasQty,false);assert.equal(p.rows[0].qty,0);
 const validated=validateImport({type:p.type,coverage:p.coverage,rows:p.rows,expectedTotal:p.stats.total,expectedAmountMinor:p.stats.amountMinor});
 const state=mergeState(emptyState(),validated);state.grn={coverage:[{month:'2026-01',status:'complete'}],rows:[{category:'Denim',month:'2026-01',qty:20}]};
 const {buildGrnSalesComparison}=await import('../lib/performance-model.mjs');
 const r=buildGrnSalesComparison(state,{from:'2026-01',to:'2026-01'});assert.equal(r.matchedCount,0);assert.equal(r.grnTotal,null);assert.equal(r.salesTotal,null);assert.equal(r.canExport,false);
});
test('last 12 completed months, matched quantity comparisons and ratios use consistent periods',async()=>{
 const {defaultEndMonth,periodStart,buildGrnSalesComparison}=await import('../lib/performance-model.mjs');
 const g={category:'Denim',department:'LADIES WEAR',location:'13 GRN LOCATION',itemCategory:'Denim',sourceDepartment:'01 LADIES WEAR',sourceCategory:'0102 DENIM'};
 const state={grn:{coverage:[{month:'2026-01',status:'complete'},{month:'2026-02',status:'complete'},{month:'2026-12',status:'partial',through:'2026-12-21'}],rows:[{...g,month:'2026-01',qty:100},{...g,month:'2026-02',qty:500}]},sales:{coverage:[{month:'2026-01',status:'complete',hasQty:true},{month:'2026-02',status:'partial',hasQty:true,through:'2026-02-15'}],rows:[{...g,location:'STORE A',month:'2026-01',qty:40,amountMinor:123456},{...g,location:'STORE A',month:'2026-02',qty:50,amountMinor:250000}]}};
 assert.equal(defaultEndMonth(state,new Date('2026-12-28T09:00Z')),'2026-02');assert.equal(periodStart('2026-11','last12'),'2025-12');
 const r=buildGrnSalesComparison(state,{from:'2026-01',to:'2026-02',grnLocation:'13 GRN LOCATION',salesLocation:'STORE A'});
 assert.equal(r.matchedCount,1);assert.equal(r.grnTotal,100);assert.equal(r.salesTotal,40);assert.deepEqual(r.totals,[100,40,60,100,40,40]);assert.equal(r.monthly[1].grn,null);
 const m=buildGrnSalesComparison(state,{from:'2026-01',to:'2026-02',view:'month'});assert.deepEqual(m.rows[0].values,[100,40,60,40]);assert.deepEqual(m.rows[1].values,[null,null,null,null]);
});
test('GRN averages exclude missing and partial months and Excel cells preserve decimals',async()=>{
 const {buildGrnPerformance}=await import('../lib/performance-model.mjs'),{reportWorkbook}=await import('../lib/report-xlsx.mjs');
 const state=summaryFixture(),report=buildGrnPerformance(state,{from:'2026-01',to:'2026-03',location:'13 GRN LOCATION'});
 assert.equal(report.grandTotal,151);assert.equal(report.monthlyAverage,51);assert.equal(report.averageCount,1);assert.deepEqual(report.averageIndexes,[0]);
 const book=await openWorkbook(new File([await reportWorkbook(report).arrayBuffer()],'grn-average.xlsx'));let total;
 await readRows(book,0,r=>{if(r[0]==='Available period total')total=r;});assert.equal(total[4],151);assert.equal(total[5],51);
});

test('Sales ERP Total row in mapped Date column is skipped without double-counting',()=>{
 const headers=['Date','Location','Product Code','Product','Department','Category','Qty','Gross Amount','Discount Amount','Net Amount'];
 const mapping=suggestMapping(headers,'sales');
 const acc=createImportAccumulator({type:'sales',mapping,headerRow:1,from:'2026-01',to:'2026-01'});
 acc.add(['01/01/2026','17 CCC','SKU','Product','01 LADIES WEAR','0102 DENIM',1,6390,0,6390],2);
 acc.add(['Total','','','','','',1,6390,0,6390],3);
 const p=acc.finish();assert.equal(p.stats.summaryRowsSkipped,1);assert.equal(p.stats.total,1);assert.equal(p.stats.amountMinor,639000);
 const invalid=createImportAccumulator({type:'sales',mapping,headerRow:1,from:'2026-01',to:'2026-01'});
 invalid.add(['01/01/2026','17 CCC','SKU','Product','','',1,6390,0,6390],2);
 assert.throws(()=>invalid.finish(),/Category or department is blank/);
});
