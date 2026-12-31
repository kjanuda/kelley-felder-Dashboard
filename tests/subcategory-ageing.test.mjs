import {test} from 'node:test';
import assert from 'node:assert/strict';
import {subcategoryAgeingReport,linkedAgeingSummary,ALL_AGEING_DEPARTMENTS} from '../lib/department-category-share.mjs';
import {reportWorkbook} from '../lib/report-xlsx.mjs';
import {openWorkbook,previewSheet} from '../lib/xlsx.mjs';
import {createImportAccumulator,suggestMapping} from '../lib/import-model.mjs';
import {validateImport} from '../lib/state.mjs';
const date='2026-12-31';
const row=(department,category,itemCategory,qty,ageBand='350+ days')=>({department,category,itemCategory,sourceCategory:category,qty,ageBand,location:'SHOP'});
test('subcategory detail replaces product rows and exactly reconciles the selected department and category',async()=>{
 const rows=[row('LADIES WEAR','Denim','DENIM PANTS',5),row('LADIES WEAR','Denim','DENIM PANTS',2,'0–30 days'),row('LADIES WEAR','Denim','DENIM SKIRTS',-1),row('LADIES WEAR','Linen','LINEN PANTS',80),row('50% OFF','Denim','DENIM PANTS',4)];
 const linked=linkedAgeingSummary(rows,{date,category:'Denim',requestedDepartment:'Ladies Wear'});
 const r=subcategoryAgeingReport(rows,{date,category:'Denim',department:'Ladies Wear',selectedRow:linked.selectedRow});
 assert.deepEqual(r.rows.map(x=>[x.label,x.total]),[['DENIM PANTS',7],['DENIM SKIRTS',-1]]);
 assert.deepEqual(r.totals,linked.selectedRow.values);assert.equal(r.grandTotal,6);
 const book=await openWorkbook(reportWorkbook(r)),sheet=await previewSheet(book,0,12);
 assert.equal(sheet.find(x=>x.cells[0]==='Sub Category').cells[9],'Grand Total');
 assert.equal(sheet.find(x=>x.cells[0]==='DENIM SKIRTS').cells[9],-1);
 assert.equal(sheet.find(x=>x.cells[0]==='Selected total').cells[9],6);
});
test('combined promo rows keep their exact subcategories and missing subcategory is not fabricated',()=>{
 const rows=[row('50% OFF','Denim','JEANS',5),row('DISCOUNTED - 70% OFF','Denim','SHORTS',2),row('50% OFF','Denim','',3)];
 const linked=linkedAgeingSummary(rows,{date,category:'Denim',requestedDepartment:'50% OFF',combine:true});
 const r=subcategoryAgeingReport(rows,{date,category:'Denim',department:'50% OFF',combine:true,selectedRow:linked.selectedRow});
 assert.equal(r.grandTotal,10);assert.equal(r.rows.find(r=>r.label==='Unspecified').total,3);
 assert.equal(subcategoryAgeingReport(rows.slice(0,1),{date,category:'Denim',department:'50% OFF',combine:true,selectedRow:linked.selectedRow}).status,'mismatch');
});
test('Stock Combined retains mapped Sub Category 1 for ageing even when itemCategory was not mapped separately',()=>{
 const headers=['Product Code','Product','Launch Date','Location','Department','Category','Sub Category 1','Qty','Selling Value'];
 const mapping=suggestMapping(headers,'stockCombined');mapping.itemCategory=-1;
 const a=createImportAccumulator({type:'stockCombined',mapping,headerRow:1,date});
 a.add(['001','Product','2026-11-01','SHOP','LADIES WEAR','DENIM','DENIM PANTS',7,1000],2);
 const r=a.finish(),v=validateImport({...r,expectedTotal:7});
 assert.equal(v.rows[0].itemCategory,'DENIM PANTS');
});

test('multi-department selection sums shared subcategories and matches every selected summary band',async()=>{
 const rows=[row('LADIES WEAR','Denim','DENIM PANTS',5),row('50% OFF','Denim','DENIM PANTS',-2),row('50% OFF','Denim','DENIM SKIRTS',3,'0–30 days'),row('KF FLAT PRICE','Denim','DENIM SKIRTS',9),row('50% OFF','Linen','LINEN PANTS',80)];
 const inputs=['Ladies Wear','50% OFF','50% OFF','Missing department'];
 const linked=linkedAgeingSummary(rows,{date,category:'Denim',requestedDepartments:inputs});
 assert.deepEqual(linked.selectedDepartments,['Ladies Wear','50% OFF']);
 const detail=subcategoryAgeingReport(rows,{date,category:'Denim',selectedRows:linked.selectedRows});
 assert.equal(detail.status,'ready');
 assert.deepEqual(detail.rows.map(x=>[x.label,x.total]),[['DENIM PANTS',3],['DENIM SKIRTS',3]]);
 assert.deepEqual(detail.totals,linked.selectedTotals);
 assert.equal(detail.grandTotal,6);
 assert.equal(detail.grandTotal,linked.selectedTotal);
 assert.equal(subcategoryAgeingReport(rows.slice(1),{date,category:'Denim',selectedRows:linked.selectedRows}).status,'mismatch');
 const sheet=await previewSheet(await openWorkbook(reportWorkbook(detail)),0,12);
 assert.equal(sheet.find(x=>x.cells[0]==='Selected total').cells[9],6);
 const all=linkedAgeingSummary(rows,{date,category:'Denim',requestedDepartments:linked.report.rows.map(r=>r.label)});
 const allDetail=subcategoryAgeingReport(rows,{date,category:'Denim',selectedRows:all.selectedRows});
 assert.deepEqual(allDetail.totals,all.report.totals);
 assert.equal(allDetail.grandTotal,all.report.grandTotal);
});
test('multi-selection keeps only visible rows, supports legacy links, and combines offers once',()=>{
 const rows=[row('LADIES WEAR','Denim','DENIM PANTS',5),row('50% OFF','Denim','DENIM PANTS',3),row('DISCOUNTED - 70% OFF','Denim','DENIM PANTS',2),row('LADIES WEAR','Linen','LINEN PANTS',7)];
 const linked=linkedAgeingSummary(rows,{date,category:'Denim',requestedDepartments:['Ladies Wear','50% OFF','70% OFF'],combine:true});
 assert.deepEqual(linked.selectedDepartments,['Ladies Wear','50% OFF']);
 const detail=subcategoryAgeingReport(rows,{date,category:'Denim',selectedRows:linked.selectedRows,combine:linked.combined});
 assert.equal(detail.grandTotal,10);
 assert.deepEqual(detail.totals,linked.report.totals);
 assert.deepEqual(linkedAgeingSummary(rows,{date,category:'Linen',requestedDepartments:['50% OFF','70% OFF']}).selectedDepartments,['Ladies Wear']);
 assert.deepEqual(linkedAgeingSummary(rows,{date,category:'Denim',requestedDepartments:['50% OFF']}).selectedDepartments,['50% OFF']);
 const empty=linkedAgeingSummary(rows,{date,category:'Basic',requestedDepartments:['50% OFF']});
 assert.equal(subcategoryAgeingReport(rows,{date,category:'Basic',selectedRows:empty.selectedRows}).status,'empty');
});
test('department selection round trips in the URL and supports old single links',async()=>{
 const {parseFilters,toQuery}=await import('../components/useFilters.js');
 const old=parseFilters('ageShareDept=Ladies+Wear');
 assert.equal(old.ageShareDept,'Ladies Wear');
 const chosen={ageShareDept:ALL_AGEING_DEPARTMENTS,department:['LADIES WEAR']};
 assert.deepEqual(parseFilters(toQuery(chosen)),chosen);
 assert.equal(parseFilters("ageShareDept=Ladies+Wear&ageShareDept=50%25+OFF").ageShareDept,"Ladies Wear");
});

test('All Departments is a persistent single option, covers every visible department and matches category total',async()=>{
 const rows=[row('LADIES WEAR','Denim','DENIM PANTS',5),row('50% OFF','Denim','DENIM PANTS',3),row('DISCOUNTED - 70% OFF','Denim','DENIM PANTS',2),row('LADIES WEAR','Linen','LINEN PANTS',7),row('KF FLAT PRICE','Linen','LINEN PANTS',4)];
 const request={date,requestedDepartment:ALL_AGEING_DEPARTMENTS,combine:true};
 for(const category of ['Denim','Linen']){
   const linked=linkedAgeingSummary(rows,{...request,category});
   assert.equal(linked.departmentSelection,ALL_AGEING_DEPARTMENTS);
   assert.deepEqual(linked.selectedRows,linked.report.rows);
   const detail=subcategoryAgeingReport(rows,{date,category,selectedRows:linked.selectedRows,allDepartments:linked.allDepartments,combine:linked.combined});
   assert.match(detail.title,/All Departments/);
   assert.deepEqual(detail.totals,linked.report.totals);
   assert.equal(detail.grandTotal,linked.report.grandTotal);
   const sheet=await previewSheet(await openWorkbook(reportWorkbook(detail)),0,12);
   assert.equal(sheet.find(x=>x.cells[0]==='Selected total').cells[9],linked.report.grandTotal);
 }
 const single=linkedAgeingSummary(rows,{date,category:'Denim',requestedDepartment:'Ladies Wear'});
 assert.equal(single.departmentSelection,'Ladies Wear');
 assert.equal(single.allDepartments,false);
 assert.equal(single.selectedTotal,5);
});
