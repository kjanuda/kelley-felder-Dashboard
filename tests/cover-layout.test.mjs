import test from 'node:test';
import assert from 'node:assert/strict';
import {layout} from '../lib/cover-layout.mjs';
import {coverReport} from '../lib/insights.mjs';
import {reportWorkbook} from '../lib/report-xlsx.mjs';
test('Stock vs sales groups and grand total use source quantities only',async()=>{
 const a={included:true,brand:'KF',line:'DENIM',price:'Normal',qty:12};
 const b={...a,brand:'RBL',line:'POLO',qty:8};
 const report={...coverReport({stock:[a,b],sold:[{...a,qty:10,other:2}],date:'2026-11-28',end:'2026-11-27'}),stockDate:'2026-11-28'};
 const rows=layout(report);
 assert.equal(rows[4].cells[0].text,'0102 DENIM');
 assert.equal(rows.at(-1).cells[4].text,'50%');
 assert.equal(rows.at(-1).cells[13].text,'180');
 assert.equal(rows.find(r=>r.cells[0].text==='0809 POLO').cells[13].text,'–');
 const file=await reportWorkbook(report).text();
 assert.ok(file.includes('B2:E2')&&file.includes('F2:I2')&&file.includes('J2:L2'));
 assert.ok(file.includes('SUM(J6,J10)'));
});
