import {test} from 'node:test';
import assert from 'node:assert/strict';
import {departmentCategoryAgeing,departmentCategoryAgeingReport,linkedAgeingSummary} from '../lib/department-category-share.mjs';
import {reportWorkbook} from '../lib/report-xlsx.mjs';
import {openWorkbook,previewSheet} from '../lib/xlsx.mjs';
import {createImportAccumulator,suggestMapping} from '../lib/import-model.mjs';
import {emptyState,mergeState,validateImport} from '../lib/state.mjs';
const row=(department,category,sourceCategory,qty,ageBand='350+ days')=>({department,category,sourceCategory,qty,location:'SHOP',itemCategory:'Unspecified',ageBand});
const rows=[row('LADIES WEAR','Denim','DENIM',60),row('LADIES WEAR','Linen','LINEN',40),row('MENS WEAR','RBL Mens Wear','SHIRTS',30),row('MENS WEAR','RBL Mens Wear','T-SHIRTS',10),row('B1 G1 PROMO','Denim','DENIM',3),row('SALE ITEMS - FLAT PRICES','Linen','LINEN',2)];
test('department category ageing reconciles all quantities and each age band',()=>{
 const source=[...rows,row('MENS WEAR','RBL Mens Wear','SHIRTS',7,'Not Launched'),row('MENS WEAR','RBL Mens Wear','SHIRTS',4,'0–30 days')];
 const groups=departmentCategoryAgeing(source);
 const g=groups.find(x=>x.department==='Mens Wear');
 assert.deepEqual(g.rows,[{label:'SHIRTS',values:[4,0,0,0,0,0,30,7],total:41},{label:'T-SHIRTS',values:[0,0,0,0,0,0,10,0],total:10}]);
 assert.deepEqual(g.totals,[4,0,0,0,0,0,40,7]);
 assert.equal(groups.find(x=>x.department==='50% OFF').grandTotal,5);
 assert.equal(groups.reduce((n,g)=>n+g.grandTotal,0),156);
});
test('template export preserves category rows, ageing buckets and department total',async()=>{
 const groups=departmentCategoryAgeing(rows),r=departmentCategoryAgeingReport(groups,'2026-12-22','Mens Wear');
 assert.ok(r.template);assert.equal(r.grandTotal,40);
 assert.equal(r.rows.length,2);
 const book=await openWorkbook(reportWorkbook(r)),sheet=await previewSheet(book,0,30);
 const header=sheet.find(r=>r.cells[0]==='Category');
 assert.equal(header.cells[7],'350+ days');assert.equal(header.cells[8],'Not launched');
 const total=sheet.find(r=>r.cells[0]==='Department total');assert.equal(total.cells[9],40);
 assert.ok(sheet.some(r=>r.cells[0]==='SHIRTS'&&r.cells[7]===30&&r.cells[9]===30));
 assert.equal(departmentCategoryAgeingReport(groups,'2026-12-22','Missing').canExport,false);
});
test('stock upload returns to standard ageing buckets; existing archives are preserved',()=>{
 const headers=['Location','Department','Category','Launch Date','Qty'];
 const a=createImportAccumulator({type:'stock',mapping:suggestMapping(headers,'stock'),date:'2026-12-22',headerRow:1});
 a.add(['SHOP','LADIES WEAR','DENIM','01/01/1900',9],2);
 const v=a.finish();assert.equal(v.rows[0].launchMonth,undefined);assert.equal(v.rows[0].ageBand,'Not Launched');
 const archive=[{date:'2026-01-01',rows:[]}];
 const state=mergeState({...emptyState(),stockMonthlySnapshots:archive},validateImport({...v,expectedTotal:9}));
 assert.deepEqual(state.stockMonthlySnapshots,archive);assert.equal(state.stockSnapshots[0].rows[0].qty,9);
});

test('summary department selection stays linked to detail and falls back after category change',()=>{
 const get=(category,requestedDepartment)=>linkedAgeingSummary(rows,{date:'2026-12-22',category,requestedDepartment});
 const d=get('Denim','50% OFF');
 assert.equal(d.selectedRow.label,'50% OFF');
 assert.equal(d.selectedRow.total,3);
 const detail=departmentCategoryAgeingReport(departmentCategoryAgeing(rows),'2026-12-22',d.selectedRow.label);
 assert.equal(detail.grandTotal,5);
 assert.equal(detail.rows.find(r=>r.label==='DENIM').total,d.selectedRow.total);
 const mens=get('RBL Mens Wear','50% OFF');
 assert.equal(mens.selectedRow.label,'Mens Wear');
 assert.equal(mens.selectedRow.total,40);
 assert.equal(get('Basic','50% OFF').selectedRow,null);
});
test('combined offer selection shows the same 50% and 70% rows in both tables',()=>{
 const input=[...rows,row('DISCOUNTED - 70% OFF','Denim','DENIM',8)];
 const date='2026-12-22';
 const linked=linkedAgeingSummary(input,{date,category:'Denim',requestedDepartment:'50% OFF',combine:true});
 assert.equal(linked.combined,true);
 assert.equal(linked.selectedRow.total,11);
 assert.equal(linked.report.rows.some(r=>r.label==='70% OFF'),false);
 const detail=departmentCategoryAgeingReport(departmentCategoryAgeing(input,{date,combine:linked.combined}),date,linked.selectedRow.label);
 assert.equal(detail.rows.find(r=>r.label==='DENIM').total,11);
 assert.equal(detail.grandTotal,13);
});

test('product detail follows the selected category, department and ageing filters',async()=>{
 const {productAgeingReport}=await import('../lib/department-category-share.mjs');
 const date='2026-12-22';
 const details=[
  ['Denim','LADIES WEAR','SHOP','JEANS','DENIM','350+ days','001','Denim A',20],
  ['Denim','LADIES WEAR','SHOP','JEANS','DENIM','Not Launched','001','Denim A',3],
  ['Linen','LADIES WEAR','SHOP','LINE','LINEN','350+ days','002','Linen B',40],
  ['Denim','50% OFF','SHOP','JEANS','DENIM','350+ days','003','Denim C',5],
  ['Denim','LADIES WEAR','OTHER','JEANS','DENIM','350+ days','004','Denim D',10],
 ];
 const category='Denim',department='Ladies Wear',selectedRow={values:[0,0,0,0,0,0,20,3],total:23};
 const r=productAgeingReport(details,{date,category,department,filters:{location:['SHOP']},selectedRow});
 assert.equal(r.status,'ready');assert.equal(r.rows.length,1);assert.equal(r.rows[0].sku,'001');assert.equal(r.grandTotal,23);
 assert.equal(productAgeingReport(undefined,{date,category,department,selectedRow}).status,'unavailable');
 assert.equal(productAgeingReport(details,{date,category,department,selectedRow}).status,'mismatch');
 const book=await openWorkbook(reportWorkbook(r)),sheet=await previewSheet(book,0,10);
 assert.equal(sheet.find(x=>x.cells[0]==='Selected total').cells[9],23);
});
