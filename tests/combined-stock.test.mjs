import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createImportAccumulator,suggestMapping} from '../lib/import-model.mjs';
import {validateImport,mergeState,emptyState,assertCombinedStockDate} from '../lib/state.mjs';
const headers=['Product Code','Product','Launch Date','Supplier','Location','Department','Category','Sub Category 1','Qty','Selling Value'];
const date='2026-12-31';
const mapping=suggestMapping(headers,'stockCombined');
function prepare(rows,overrides={}){
 const a=createImportAccumulator({type:'stockCombined',mapping,headerRow:1,date,...overrides});
 rows.forEach((row,i)=>a.add(row,i+2));return a.finish();
}
const rows=[
 ['001','Denim A','2026-12-15','Vendor','SHOP','LADIES WEAR','DENIM','JEANS',10,1000],
 ['001','Denim A','2026-12-15','Vendor','SHOP','LADIES WEAR','DENIM','JEANS',-2,-200],
 ['002','Denim B','1900-01-01','Vendor','SHOP','B1 G1 PROMO','DENIM','JEANS',5,500],
];
test('single stock input publishes both reports atomically, preserves history and reconciles units',()=>{
 const result=prepare(rows),validated=validateImport({...result,expectedTotal:result.stats.total});
 assert.equal(validated.total,13);assert.equal(result.stats.notLaunched,5);
 const before={...emptyState(),stockSnapshots:[{date:'2026-12-22',rows:[]}],inventory:{end:'2026-12-30',items:[]}};
 const saved=mergeState(before,validated);
 assert.equal(saved.version,1);assert.equal(saved.history.length,1);assert.equal(saved.history[0].type,'stockCombined');assert.equal(saved.history[0].period,date);
 assert.equal(saved.inventory.end,date);assert.equal(saved.stockSnapshots[0].date,date);
 assert.equal(saved.inventory.items.reduce((n,x)=>n+x[5],0),13);assert.equal(saved.stockSnapshots[0].rows.reduce((n,x)=>n+x.qty,0),13);
 assert.equal(saved.inventory.items[0][10],-2);assert.equal(saved.inventoryHistory.length,2);assert.equal(saved.stockSnapshots.length,2);assert.equal(saved.sales,before.sales);assert.equal(saved.grn,before.grn);
 const replace=mergeState(saved,validated);assert.equal(replace.stockSnapshots.length,2);assert.equal(replace.inventoryHistory.length,2);assert.equal(replace.version,2);
 assert.throws(()=>assertCombinedStockDate({...validated,date:'2026-12-30'},saved),/older/);
});
test('combined upload rejects missing fields, invalid launch dates and mismatched dimensions',()=>{
 assert.throws(()=>prepare(rows,{mapping:{...mapping,launchDate:-1}}),/requires/);
 assert.throws(()=>prepare(rows,{mapping:{...mapping,launchDate:mapping.qty}}),/different Excel column/);
 assert.throws(()=>prepare([[...rows[0].slice(0,2),'',...rows[0].slice(3)]]),/Date is blank/);
 const r=prepare(rows);assert.throws(()=>validateImport({...r,expectedTotal:r.stats.total,rows:r.rows.map((x,i)=>i?x:{...x,location:'WRONG'})}),/do not reconcile/);
});

test('product ageing records retain per-product age bands, and cannot disagree with either report',()=>{
 const p=prepare(rows),v=validateImport({...p,expectedTotal:p.stats.total});
 assert.equal(v.productAgeing.length,2);
 assert.deepEqual(v.productAgeing[0].slice(5),['0–30 days','001','Denim A',8]);
 const state=mergeState(emptyState(),v);assert.deepEqual(state.stockSnapshots[0].productAgeing,v.productAgeing);
 assert.throws(()=>validateImport({...p,expectedTotal:p.stats.total,productAgeing:p.productAgeing.map((r,i)=>i?[...r]:[...r.slice(0,8),r[8]+1])}),/Product ageing quantities/);
 assert.throws(()=>validateImport({...p,expectedTotal:p.stats.total,productAgeing:p.productAgeing.map((r,i)=>i?[...r]:[...r.slice(0,6),'999',r[7],r[8]])}),/Product ageing quantities/);
});
