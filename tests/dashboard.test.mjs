import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, calculate, filterData } from '../lib/insights.mjs';
import { kpis, buildAlerts, productRows, pivot, matrixReport, grnReturns, performanceBy, change } from '../lib/analytics.mjs';
import { suggestMapping, createImportAccumulator } from '../lib/import-model.mjs';
import { validateImport, validateMeta, assertMonthsEnded, mergeState, emptyState } from '../lib/state.mjs';
import { mergedDepartment, stockVsSalesFilename, reportFilename } from '../lib/report-model.mjs';
import { buildSalesPerformance, buildGrnSalesComparison } from '../lib/performance-model.mjs';
import { reportWorkbook } from '../lib/report-xlsx.mjs';

// All data below is fictional.
const salesRow = (month, over = {}) => ({
  month, category: 'Denim', department: 'LADIES WEAR', location: 'SHOP A', itemCategory: 'x',
  sourceDepartment: '01 LADIES WEAR', sourceCategory: '0102 DENIM', qty: 10, amountMinor: 100000, ...over,
});
function salesImport(months) {
  return validateImport({
    type: 'sales',
    coverage: months.map((m) => ({ month: m.month, status: m.status || 'complete', hasQty: true, ...(m.status === 'partial' ? { through: m.month + '-10' } : {}) })),
    rows: months.map((m) => salesRow(m.month, { qty: m.qty, amountMinor: m.amount, ...m.over })),
    expectedTotal: months.reduce((n, m) => n + m.qty, 0),
    expectedAmountMinor: months.reduce((n, m) => n + m.amount, 0),
  });
}
const sales = (months) => mergeState(emptyState(), salesImport(months));
const card = (cards, id) => cards.find((c) => c.id === id);
function parseGrn(rows, headers = ['GRN Date', 'Department', 'Category', 'Location', 'Qty', 'Return Qty']) {
  const a = createImportAccumulator({ type: 'grn', mapping: suggestMapping(headers, 'grn'), from: '2026-10', to: '2026-11', headerRow: 1 });
  rows.forEach((r, i) => a.add(r, i + 2));
  const x = a.finish();
  return validateImport({ ...x, expectedTotal: x.stats.total });
}

test('missing months are unavailable, not zero, and partial months stay out of averages', () => {
  const data = sales([
    { month: '2026-09', qty: 10, amount: 100000 },
    { month: '2026-11', qty: 30, amount: 300000 },
    { month: '2026-12', qty: 1, amount: 10000, status: 'partial' },
  ]);
  const m = calculate(data, prepare(data), { from: '2026-09', to: '2026-12' });
  assert.equal(m.series[1].amount, null);
  const cards = kpis(data, m, {});
  assert.equal(card(cards, 'sales').value, 4100);
  assert.equal(card(cards, 'avgSales').value, 2000); // September and November only
  assert.equal(card(cards, 'growth').value, null);
  assert.equal(card(cards, 'grn').value, null);
  assert.equal(card(cards, 'stock').value, null);
});

test('growth and previous-period change use complete months only', () => {
  const data = sales([
    { month: '2026-10', qty: 10, amount: 200000 },
    { month: '2026-11', qty: 5, amount: 150000 },
  ]);
  const m = calculate(data, prepare(data), { from: '2026-11', to: '2026-11' });
  assert.equal(card(kpis(data, m, {}), 'growth').value, -25);
  assert.equal(card(kpis(data, m, {}), 'sales').compare.pct, -25);
  assert.equal(change(5, 0), null);
  const alerts = buildAlerts(data, m);
  assert.equal(alerts.alerts.find((a) => a.type === 'Sales decline').severity, 'critical');
  // Without stock the stock checks are listed as not run rather than passing.
  assert.ok(alerts.notEvaluated.some((n) => n.type === 'Stock over 350 days'));
  assert.ok(alerts.notEvaluated.some((n) => n.type === 'Dead stock'));
  const by = performanceBy(data, m.allSales, m.months, 'location');
  assert.equal(by.rows[0].latestChange, -25);
  assert.equal(by.rows[0].change, -25);
});

test('supplier returns are tracked from the return column and negative lines', () => {
  const imported = parseGrn([
    ['05/10/2026', '01 LADIES WEAR', '0102 DENIM', '13 GRN LOCATION', 100, 8],
    ['07/10/2026', '01 LADIES WEAR', '0102 DENIM', '13 GRN LOCATION', -3, 0],
    ['05/11/2026', '01 LADIES WEAR', '0102 DENIM', '13 GRN LOCATION', 40, ''],
  ]);
  const data = mergeState(emptyState(), imported);
  const rows = grnReturns(data, data.grn.rows, ['2026-09', '2026-10', '2026-11']);
  assert.deepEqual(rows.map((r) => [r.net, r.returns, r.gross]), [
    [null, null, null],
    [89, 11, 100],
    [40, 0, 40],
  ]);
  // Data published before returns were tracked reports them as unknown.
  const old = { ...data, grn: { ...data.grn, coverage: data.grn.coverage.map(({ returns, ...c }) => c) } };
  assert.equal(grnReturns(old, old.grn.rows, ['2026-10'])[0].returns, null);
});

test('a shop location filter shows GRN as not available instead of zero', () => {
  let data = sales([{ month: '2026-10', qty: 10, amount: 100000 }]);
  data = mergeState(data, parseGrn([['05/10/2026', '01 LADIES WEAR', '0102 DENIM', '13 GRN LOCATION', 100, 0]]));
  const f = { location: ['SHOP A'], from: '2026-10', to: '2026-10' };
  const m = calculate(data, prepare(data), f);
  assert.equal(card(kpis(data, m, f), 'grn').value, null);
  assert.equal(card(kpis(data, m, f), 'avgGrn').value, null);
});

test('filters narrow rows but keep month coverage and leave stored data untouched', () => {
  const data = sales([{ month: '2026-10', qty: 10, amount: 100000 }]);
  const filtered = filterData(data, { location: ['NOWHERE'] });
  assert.equal(filtered.sales.rows.length, 0);
  assert.equal(filtered.sales.coverage.length, 1);
  assert.equal(data.sales.rows.length, 1);
  assert.equal(filterData(data, {}), data);
});

test('product status covers dead, low and slow stock', () => {
  const m = {
    skus: true,
    settings: { lowStock: 5, slowDays: 180 },
    products: [
      { sku: 'a', stock: 10, sold: 0 },
      { sku: 'b', stock: 2, sold: 20 },
      { sku: 'c', stock: 100, sold: 10 },
      { sku: 'd', stock: 30, sold: 45 },
      { sku: 'e', stock: 0, sold: 0 },
    ],
  };
  assert.deepEqual(productRows(m).map((p) => p.status), ['Dead stock', 'Low stock', 'Slow moving', 'Healthy']);
});

test('matrix totals add up and unavailable months stay blank', () => {
  const rows = [
    { d: 'A', c: 'x', month: '2026-10', qty: 2 },
    { d: 'A', c: 'y', month: '2026-10', qty: 3 },
    { d: 'B', c: 'x', month: '2026-10', qty: 5 },
  ];
  const result = pivot(rows, ['d', 'c'], ['2026-09', '2026-10'], { available: (m) => m !== '2026-09' });
  assert.deepEqual(result.totals, [null, 10]);
  assert.equal(result.grandTotal, 10);
  const report = matrixReport(result, { title: 'T', columns: ['2026-09', '2026-10'], expanded: 'all' });
  assert.equal(report.rows.length, 5);
});

test('collapsed hierarchy exports still carry every detail row and live formulas', async () => {
  const data = sales([{ month: '2026-10', qty: 10, amount: 100000 }]);
  const report = buildSalesPerformance(data, { from: '2026-10', to: '2026-10', expanded: [] });
  const output = reportWorkbook(report);
  const text = new TextDecoder().decode(output.arrayBuffer ? await output.arrayBuffer() : output);
  assert.match(text, /0102 DENIM/);
  assert.match(text, /<f>SUM\(/);
});

test('sales can be summarised by quantity and compared on matching department scope', () => {
  const data = sales([{ month: '2026-10', qty: 10, amount: 100000 }]);
  const qty = buildSalesPerformance(data, { from: '2026-10', to: '2026-10', measure: 'qty' });
  assert.equal(qty.grandTotal, 10);
  assert.equal(qty.valueFormat, 'units');
  const promo = { ...salesRow('2026-10'), sourceDepartment: '50% OFF', department: '50% OFF', qty: 4 };
  let both = { ...data, sales: { ...data.sales, rows: [...data.sales.rows, promo] } };
  both = mergeState(both, parseGrn([['05/10/2026', '01 LADIES WEAR', '0102 DENIM', '13 GRN LOCATION', 100, 0]]));
  const options = { from: '2026-10', to: '2026-10', grnLocation: '13 GRN LOCATION', salesLocation: 'All locations', category: 'All categories', view: 'month' };
  assert.equal(buildGrnSalesComparison(both, options).salesTotal, 14);
  assert.equal(buildGrnSalesComparison(both, { ...options, matchScope: true }).salesTotal, 10);
});

test('unfinished and future months cannot be published as complete', () => {
  const now = new Date('2026-12-15T06:00:00Z');
  const of = (month, status, through) => ({ type: 'sales', coverage: [{ month, status, through }] });
  assert.throws(() => assertMonthsEnded(of('2026-12', 'complete'), now), /has not ended/);
  assert.throws(() => assertMonthsEnded(of('2027-01', 'complete'), now), /future/);
  assert.throws(() => assertMonthsEnded(of('2026-12', 'partial', '2026-12-20'), now), /future/);
  assert.doesNotThrow(() => assertMonthsEnded(of('2026-12', 'partial', '2026-12-14'), now));
  assert.doesNotThrow(() => assertMonthsEnded(of('2026-11', 'complete'), now));
});

test('publishing records history and inventory totals without double counting', () => {
  const inventory = (date, qty) =>
    validateImport({
      type: 'inventory', date, expectedTotal: qty,
      extra: { end: date, sku: true, value: false, items: [['LADIES WEAR', 'DENIM', 'SHOP A', 's1', 'Item', qty, 0, 'Denim']] },
    });
  const meta = validateMeta({ fileName: 'a\u0001.xlsx', sha256: 'zz', rows: 1, skipped: -1 });
  assert.deepEqual(meta, { fileName: 'a.xlsx', sha256: '', rows: 1, skipped: 0 });
  let state = mergeState(emptyState(), inventory('2026-11-30', 5), '2026-11-30T00:00:00Z', meta);
  state = mergeState(state, inventory('2026-12-28', 7));
  state = mergeState(state, inventory('2026-12-28', 9)); // same date replaces
  assert.deepEqual(state.inventoryHistory.map((p) => [p.date, p.total]), [['2026-11-30', 5], ['2026-12-28', 9]]);
  assert.equal(state.history.length, 3);
  assert.equal(state.history.at(-1).fileName, 'a.xlsx');
  const settings = validateImport({ type: 'settings', low: 10, high: 100, drop: 5, lowStock: 0, slowDays: 90 });
  assert.equal(settings.slowDays, 90);
  assert.throws(() => validateImport({ type: 'settings', low: 10, high: 100, drop: 5, slowDays: 0 }));
});

test('file names and promotional department rules', () => {
  for (const d of ['B1 G1 PROMO', 'B1 G1 PROMO - KF', 'SALE ITEMS - FLAT PRICES', '14 B1 G1 PROMO'])
    assert.equal(mergedDepartment(d), '50% OFF');
  assert.equal(mergedDepartment('LADIES WEAR'), 'LADIES WEAR');
  assert.equal(stockVsSalesFilename('2026-12-28'), 'Stock vs Sales Analysis as at 2026.12.28');
  assert.equal(reportFilename({ title: 'A/B: C' }, 'xlsx'), 'A-B- C.xlsx');
});
