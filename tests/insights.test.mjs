import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, calculate, coverReport, coverValues } from '../lib/insights.mjs';
import { suggestMapping, createImportAccumulator } from '../lib/import-model.mjs';
import { validateImport, mergeState, emptyState } from '../lib/state.mjs';
function parse(type, headers, rows) {
  const a = createImportAccumulator({
    type,
    mapping: suggestMapping(headers, type),
    date: '2026-12-28',
    from: '2026-09',
    to: '2026-12',
    through: '2026-12-27',
    headerRow: 1,
  });
  rows.forEach((r, i) => a.add(r, i + 2));
  const x = a.finish();
  return validateImport({
    ...x,
    expectedTotal: x.stats.total,
    expectedAmountMinor: x.stats.amountMinor,
  });
}
test('rolling dates include the boundary, returns, normalised inventory and template scope', () => {
  const sales = parse(
    'sales',
    ['Date', 'Department', 'Category', 'Qty', 'Net Amount', 'Product Code'],
    ['28/09', '29/09', '01/10', '27/11', '28/11', '27/12', '28/12'].map((d, i) => [
      d + '/2026',
      '01 LADIES WEAR',
      '0102 DENIM',
      i === 5 ? -1 : 2,
      1.25,
      '001',
    ]),
  );
  const inventory = parse(
    'inventory',
    ['Department', 'Category', 'Qty', 'Selling Value', 'Product Code'],
    [
      ['LADIES WEAR', 'DENIM', 20, 200, '001'],
      ['B1 G1 PROMO', 'DENIM', 1, 20, '005'],
      ['BOOKS', 'MAGAZINES', 4, 12, '2'],
      ['Total', '', 25, 232, ''],
    ].slice(0, 3),
  );
  let d = mergeState(mergeState(emptyState(), sales), inventory);
  const m = calculate(d, prepare(d), { to: '2026-12' });
  assert.equal(m.values[2], 7);
  assert.equal(m.values[6], 1);
  assert.equal(m.values[10], 25);
  assert.equal(m.series.at(-1).matched, false);
  assert.equal(coverReport(m).totals[10], 21);
  assert.equal(m.slow.length, 2);
  assert.equal(calculate(d, prepare(d), { price: '50% Off' }).values[10], 1);
  assert.equal(mergeState(d, inventory).inventory.items.length, 3);
  assert.equal(coverValues([], [])[12], null);
});
test('invalid setting and unbalanced inventory cannot publish', () => {
  assert.throws(() => validateImport({ type: 'settings', low: 20, high: 10, drop: 10 }));
  assert.throws(() =>
    validateImport({
      type: 'inventory',
      extra: { end: '2026-12-28', items: [] },
      date: '2026-12-28',
      expectedTotal: 2,
    }),
  );
});
import { stockCategory } from '../lib/import-model.mjs';
test('ageing workbook maps core and branded departments without source codes', () => {
  assert.equal(stockCategory('CORE BASICS', 'CORE PRODUCTS'), 'Basic');
  assert.equal(stockCategory('SHIRTS', 'MENS WEAR'), 'RBL Mens Wear');
  assert.equal(stockCategory('BASICS', '50% OFF - SCYLLA'), 'SCY Scylla');
  assert.equal(stockCategory('EVENING SEPERATES', 'LADIES WEAR'), 'Evening Wear');
});
