import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSalesPerformance, salesLast12Period } from '../lib/performance-model.mjs';
import { reportWorkbook } from '../lib/report-xlsx.mjs';

const now = new Date('2026-12-31T06:00:00Z');
const period = { from: '2025-12', to: '2026-11' };
const columns = ['2025-12', ...Array.from({ length: 11 }, (_, i) => '2026-'+String(i+1).padStart(2,'0'))];
const row = (month, qty, category='0102 DENIM') =>
  ({ month, qty, amountMinor: qty*12500, sourceDepartment:'01 LADIES WEAR',sourceCategory:category,location:'STORE' });
function data() {
  return { sales: { coverage: [...columns.map(month=>({month,status:'complete',hasQty:true})),{month:'2026-12',status:'partial',hasQty:true}],
    rows:[...columns.map(m=>row(m,10)),row('2026-11',-3),row('2026-11',6,'0106 WORK WEAR'),row('2026-12',999)] } };
}
test('sales page uses last twelve completed calendar months including prior December',()=>{
  assert.deepEqual(salesLast12Period(data(),undefined,now),period);
  assert.deepEqual(salesLast12Period(data(),'2026-12',now),period);
  assert.deepEqual(salesLast12Period(data(),'2026-10',now),{from:'2025-11',to:'2026-10'});
});
test('sales quantities preserve signed units, department totals and monthly averages',async()=>{
  const r=buildSalesPerformance(data(),{...period,measure:'qty'});
  assert.deepEqual(r.columns,columns);
  assert.equal(r.grandTotal,123);
  assert.equal(r.monthlyAverage,10.25);
  assert.equal(r.averageCount,12);
  assert.equal(r.rows[1].total,117);
  assert.equal(r.rows[1].average,9.75);
  assert.equal(r.rows[2].average,0.5);
  const x = new TextDecoder().decode(await reportWorkbook(r).arrayBuffer());
  assert.match(x,/Monthly Avg Qty/);
  assert.match(x,/<f>ROUND\(AVERAGE\(B4,C4,D4,E4,F4,G4,H4,I4,J4,K4,L4,M4\),2\)<\/f>/);
  assert.equal(buildSalesPerformance(data(),period).grandTotal,15375);
});
test('missing quantities and partial months do not dilute the average',()=>{
  const d=data();
  d.sales.coverage[0].hasQty=false;
  d.sales.coverage[1].status='partial';
  const r=buildSalesPerformance(d,{...period,measure:'qty'});
  assert.equal(r.totals[0],null);
  assert.equal(r.averageCount,10);
  assert.equal(r.monthlyAverage,10.3);
  assert.match(r.warnings.join(' '),/Quantity unavailable for: Dec 2025/);
});

test('public report projection preserves private sales, hides amounts and keeps quantity analytics', async () => {
  const {publicReports}=await import('../lib/public-reports.mjs');
  const {prepare,calculate}=await import('../lib/insights.mjs');
  const {kpis,performanceBy}=await import('../lib/analytics.mjs');
  const {drivers,forecast}=await import('../lib/advanced.mjs');
  const privateData={...data(),history:[{amountMinor:999}],grn:{rows:[],coverage:[]},stockSnapshots:[]};
  const pub=publicReports(privateData);
  assert.equal(pub.history,undefined);
  assert.ok(pub.sales.rows.every(r=>!('amountMinor' in r)));
  assert.ok(privateData.sales.rows.every(r=>Number.isSafeInteger(r.amountMinor)));
  const m=calculate(pub,prepare(pub),period);
  const cards=kpis(pub,m,{},true);
  assert.ok(cards.every(c=>c.format!=='money'));
  assert.equal(cards.find(c=>c.id==='units').value,123);
  assert.equal(cards.find(c=>c.id==='avgUnits').value,10.25);
  assert.ok(Math.abs(cards.find(c=>c.id==='growth').value-30)<1e-8);
  assert.ok(Math.abs(m.growth-30)<1e-8);
  const split=performanceBy(pub,m.allSales,m.months,'location',true);
  assert.equal(split.rows[0].units,123);
  assert.equal(split.rows[0].average,10.25);
  assert.equal(drivers(pub,m.allSales,{to:period.to,quantityOnly:true}).change,3);
  assert.ok(forecast(pub,m.allSales,3,true).future.every(x=>Number.isFinite(x.value)));
  assert.equal(buildSalesPerformance(pub,{...period,measure:'qty'}).grandTotal,123);
});
