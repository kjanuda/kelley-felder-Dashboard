import {test} from 'node:test';
import assert from 'node:assert/strict';
import {File} from 'node:buffer';
import {readCsvRows,previewCsv} from '../lib/csv.mjs';
import {openImportFile,previewImport,readImportRows} from '../lib/import-reader.mjs';
import {createImportAccumulator,suggestMapping} from '../lib/import-model.mjs';
import {validateImport,emptyState,mergeState} from '../lib/state.mjs';
import {buildGrnPerformance} from '../lib/performance-model.mjs';

function chunks(text){
 const bytes=new TextEncoder().encode(text);
 return {size:bytes.length,stream(){let i=0;return new ReadableStream({pull(c){if(i===bytes.length)c.close();else c.enqueue(bytes.slice(i,++i));}});}};
}
test('CSV preserves leading zeros, BOM, quoted commas, escaped quotes, multilingual and multiline fields across chunks',async()=>{
 const r=[];
 await readCsvRows(chunks('\uFEFF"Code","Name","Qty"\r\n"0102","සිංහල, ""blue""\r\nlarge","2"\r\n0001,red,-1\n'),(cells,n)=>r.push([n,cells]));
 assert.deepEqual(r,[[1,['Code','Name','Qty']],[2,['0102','සිංහල, "blue"\r\nlarge','2']],[3,['0001','red','-1']]]);
 assert.equal((await previewCsv(chunks('a,b\r\nc,d\r\n"bad'),2)).length,2);
});
test('CSV rejects malformed quoted records and unsupported upload types',async()=>{
 for(const csv of ['a,"unclosed','"a"x,b','a"b,c']){
  await assert.rejects(readCsvRows(chunks(csv),()=>{}),/CSV record 1/);
 }
 const file=new File(['a,b'],'report.csv');
 for(const type of ['stockCombined','inventory','stock'])await assert.rejects(openImportFile(file,type),/Purchase and Sales reports only/);
 await assert.rejects(openImportFile(new File(['a,b'],'report.txt'),'grn'),/csv or .xlsx/);
});
test('CSV purchase uses existing GRN validation, return signing, summaries, daily detail and safe month replacement',async()=>{
 const data=['Product Code,Department Code,Department,Category Code,Category,Location,Date,Qty,Purchase Type',
 '001,01,LADIES WEAR,0102,DENIM,13 GRN LOCATION,02/12/2025,20,Purchase',
 '002,01,LADIES WEAR,0102,DENIM,13 GRN LOCATION,03/12/2025,-3,Supplier Return',
 '003,01,LADIES WEAR,0102,DENIM,13 GRN LOCATION,04/12/2025,2,Supplier Return',
 '004,01,LADIES WEAR,0102,DENIM,13 GRN LOCATION,03/01/2026,40,Purchase',
 'Total,,,,,,,55,'].join('\r\n');
 const book=await openImportFile(new File([data],'purchase.csv'),'grn');
 const sample=await previewImport(book,0),mapping=suggestMapping(sample[0].cells,'grn');
 assert.equal(mapping.departmentCode,1);assert.equal(mapping.categoryCode,3);
 const acc=createImportAccumulator({type:'grn',mapping,headerRow:1,from:'2025-12',to:'2026-01',returnTypes:'Supplier Return'});
 await readImportRows(book,0,(r,n)=>acc.add(r,n));
 const result=acc.finish();
 assert.equal(result.stats.total,55);
 assert.equal(result.stats.returnQty,5);
 assert.equal(result.stats.summaryRowsSkipped,1);
 assert.equal(result.rows[0].sourceCategory,'0102 DENIM');
 assert.deepEqual(result.rows[0].days.slice(0,4),[0,20,-3,-2]);
 const validated=validateImport({...result,expectedTotal:55});
 const state=mergeState(emptyState(),validated);
 const report=buildGrnPerformance(state,{from:'2025-12',to:'2026-01',location:'13 GRN LOCATION'});
 assert.deepEqual(report.totals,[15,40]);
 assert.equal(mergeState(state,validated).grn.rows.length,2);
});
