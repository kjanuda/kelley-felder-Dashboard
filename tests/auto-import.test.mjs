import {test} from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {openImportFile,previewImport} from '../lib/import-reader.mjs';
import {suggestMapping} from '../lib/import-model.mjs';
import {processImport,assertAutoReplacement} from '../lib/auto-import.mjs';
import {validateImport,mergeState,emptyState} from '../lib/state.mjs';
import {prepare,calculate} from '../lib/insights.mjs';
import {buildGrnPerformance} from '../lib/performance-model.mjs';
const now=new Date('2026-12-31T10:00:00Z');
async function parse(type,text){
 const book=await openImportFile(new File([text],'report.csv'),type);
 const sample=await previewImport(book,0);
 return processImport(book,0,{type,mapping:suggestMapping(sample[0].cells,type),headerRow:1},{now});
}
test('auto GRN reads unsorted transactions, preserves codes, signs returns and marks current month partial',async()=>{
 const p=await parse('grn','Product Code,Department Code,Department,Category Code,Category,Location,Date,Qty,Purchase Type\n001,01,LADIES WEAR,0102,DENIM,STORE,31/12/2026,20,Purchase\n002,01,LADIES WEAR,0102,DENIM,STORE,02/01/2025,10,Purchase\n003,01,LADIES WEAR,0102,DENIM,STORE,03/01/2025,3,Supplier Return\nTotal,,,,,,,27,');
 assert.equal(p.detectedPeriod.from,'2025-01');assert.equal(p.detectedPeriod.to,'2026-12');
 assert.equal(p.detectedPeriod.through,'2026-12-31');assert.equal(p.stats.total,27);assert.equal(p.stats.returnQty,3);
 assert.equal(p.coverage.length,2);assert.equal(p.stats.unobservedMonths.length,22);
 const s=mergeState(emptyState(),validateImport({...p,expectedTotal:27}));
 assert.equal(buildGrnPerformance(s,{from:'2025-01',to:'2026-12',location:'STORE'}).columns.length,24);
 assert.equal(calculate(s,prepare(s),{from:'2025-01',to:'2026-12'}).months.length,24);
});
test('Sales CSV detects dates, ignores ERP Total, retains full amount, signed returns and daily units',async()=>{
 const p=await parse('sales','Date,Location,Product Code,Product,Department,Category,Qty,Net Amount,Sales Type\n01/11/2026,STORE,0001,Shirt,08 MENS WEAR,0801 SHIRTS,10,1000,Sale\n30/11/2026,STORE,0001,Shirt,08 MENS WEAR,0801 SHIRTS,2,200,Sales Return\n02/12/2026,STORE,0001,Shirt,08 MENS WEAR,0801 SHIRTS,1,100,Sale\nTotal,,,,,,9,900,');
 assert.equal(p.stats.total,9);assert.equal(p.stats.amountMinor,90000);
 assert.equal(p.coverage[0].status,'complete');assert.equal(p.coverage[1].through,'2026-12-02');
 assert.equal(p.rows[0].days[29],-2);assert.equal(p.stats.summaryRowsSkipped,1);
 validateImport({...p,expectedTotal:9,expectedAmountMinor:90000});
});
test('auto import protects existing month from a shorter export and rejects future dates',async()=>{
 const p=await parse('grn','Date,Department,Category,Qty\n10/12/2026,LADIES WEAR,DENIM,1');
 assert.throws(()=>assertAutoReplacement(p,{grn:{coverage:[{month:'2026-12',status:'partial',through:'2026-12-20'}],rows:[]}}),/ends before/);
 await assert.rejects(parse('grn','Date,Department,Category,Qty\n01/01/2027,LADIES WEAR,DENIM,1'),/future/);
});
