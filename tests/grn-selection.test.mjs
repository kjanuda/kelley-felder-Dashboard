import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildGrnPerformance} from '../lib/performance-model.mjs';
import {buildGrnSelection,grnSelectionOptions} from '../lib/grn-selection.mjs';
import {reportWorkbook} from '../lib/report-xlsx.mjs';
const row=(month,qty,sourceCategory,sourceDepartment='01 LADIES WEAR',location='13 GRN LOCATION')=>({month,qty,sourceDepartment,sourceCategory,location});
const data={grn:{coverage:[{month:'2026-01',status:'complete'},{month:'2026-02',status:'complete'}],rows:[
 row('2026-01',2362,'0102 DENIM'),row('2026-02',-44,'0102 DENIM'),row('2026-01',12,'0106 WORK WEAR'),
 row('2026-01',20,'0801 SHIRTS','08 MENS WEAR'),row('2026-02',30,'0802 T-SHIRTS','08 MENS WEAR'),
 row('2026-01',100,'0102 DENIM','50% OFF'),row('2026-01',999,'0102 DENIM','01 LADIES WEAR','OTHER')
]}};
const base=()=>buildGrnPerformance(data,{from:'2025-12',to:'2026-02',location:'13 GRN LOCATION',expanded:[]});
test('selected category includes exact monthly signed values even when collapsed',async()=>{
 const r=base(),option=grnSelectionOptions(r).find(o=>o.label==='0102 DENIM'),detail=buildGrnSelection(r,option.id);
 assert.equal(r.rows.length,2);
 assert.deepEqual(detail.rows,[{label:'0102 DENIM',values:[null,2362,-44],total:2318}]);
 assert.equal(detail.grandTotal,2318);
 assert.equal(detail.noTotal,true);
 assert.equal(detail.hierarchy,false);
 assert.equal(detail.showAverage,false);
 assert.match(detail.filename,/0102 DENIM/);
 const x=new TextDecoder().decode(await reportWorkbook(detail).arrayBuffer());
 assert.match(x,/GRN QUANTITIES/);
 assert.match(x,/Available total/);
 assert.match(x,/N\/A/);
 assert.match(x,/<f>SUM\(B4:D4\)<\/f><v>2318<\/v>/);
 assert.doesNotMatch(x,/0801 SHIRTS|Monthly Avg|<row r="5"/);
});
test('selected department contains its total only, not children or other departments',()=>{
 const r=base(),opts=grnSelectionOptions(r),parent=opts.find(o=>o.label==='08 MENS WEAR');
 const detail=buildGrnSelection(r,parent.id);
 assert.deepEqual(detail.rows,[{label:'08 MENS WEAR',values:[null,20,30],total:50}]);
 assert.equal(buildGrnSelection(r,'missing'),null);
 assert.equal(r.grandTotal,2380);
});
