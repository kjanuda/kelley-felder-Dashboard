import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseStock, stockRows, ranked, topWithRest, missingCategories } from '../lib/stock-analysis.mjs';
import { createImportAccumulator, suggestMapping, fields } from '../lib/import-model.mjs';
import { validateImport } from '../lib/state.mjs';
import { prepare } from '../lib/insights.mjs';

// department, category, location, code, name, net, value, stock category, sub category,
// supplier, negative total, negative rows, positive rows
const item = (loc, sku, qty, more = {}) => {
  const {
    dept = 'LADIES WEAR', cat = '0113 BASICS', category = 'Basic', sub = 'BASIC TOP',
    supplier = 'Maker A', neg = 0, negRows = 0, posRows = qty > 0 ? 1 : 0,
  } = more;
  return [dept, cat, loc, sku, 'Item ' + sku, qty, 0, category, sub, supplier, neg, negRows, posRows];
};
const data = (items, rolling = []) => ({
  inventory: { end: '2026-12-28', sku: true, value: false, items },
  rolling: {
    end: '2026-12-28',
    sku: true,
    items: rolling.map(([sku, qty, cat = '0113 BASICS', category = 'Basic', loc = 'KF KANDY']) => [
      'LADIES WEAR', cat, loc, sku, 'Item ' + sku, qty, 0, category,
    ]),
  },
});
const sample = () =>
  data(
    [
      item('KF KANDY', 'A', 60),
      item('KF GALLE', 'A', 30, { neg: -5, negRows: 2 }),
      item('KF KANDY', 'B', 10, { sub: 'BASIC PANT', supplier: 'Maker B', dept: '50% OFF' }),
      item('KF GALLE', 'C', -4, { sub: 'BASIC PANT', supplier: 'Maker B', neg: -4, negRows: 1, posRows: 0 }),
      item('KF GALLE', 'D', 0, { neg: -2, negRows: 1, posRows: 1 }),
    ],
    [['A', 90], ['B', 0]],
  );

test('stock analysis totals reconcile positive, negative and net', () => {
  const a = analyseStock(sample());
  assert.equal(a.kpis.net, 96);
  assert.equal(a.kpis.negative, -11);
  assert.equal(a.kpis.negativeRows, 4);
  assert.equal(a.kpis.positive, 107);
  assert.equal(a.kpis.positive + a.kpis.negative, a.kpis.net);
  assert.equal(a.kpis.products, 2);
  assert.deepEqual(a.subs.map((g) => [g.name, g.units]), [['BASIC TOP', 90], ['BASIC PANT', 6]]);
  assert.deepEqual(a.negative.locations.map((g) => [g.name, g.neg]), [['KF GALLE', -11]]);
  assert.equal(a.negative.lines.length, 3);
});

test('stock analysis works out cover and unsold stock from product codes', () => {
  const a = analyseStock(sample());
  // A: 90 units, sold 90 in 90 days = 90 days of cover. B: 10 units, nothing sold.
  assert.equal(a.movement.bands.d90.units, 90);
  assert.equal(a.movement.bands.none.units, 10);
  assert.equal(a.movement.units, 100);
  assert.equal(a.movement.cover, 100);
  assert.equal(Math.round(a.movement.sellThrough * 10) / 10, 47.4);
  assert.equal(a.styles[0].code, 'A');
  assert.equal(a.styles[0].locations, 2);
  assert.equal(a.styles[0].cover, 90);
});

test('a location filter limits sales to that location', () => {
  const a = analyseStock(sample(), { location: ['KF GALLE'] });
  assert.equal(a.kpis.net, 26);
  assert.equal(a.movement.bands.none.units, 30);
});

test('clicking a sub category or supplier narrows the report and hides ageing', () => {
  const a = analyseStock(sample(), {}, { sub: 'BASIC PANT' });
  assert.equal(a.kpis.net, 6);
  assert.equal(a.ageing, null);
  assert.equal(analyseStock(sample(), {}, { supplier: 'MAKER A' }).kpis.net, 90);
});

test('older uploads without the new columns still produce a report', () => {
  const old = data([
    ['LADIES WEAR', '0113 BASICS', 'KF KANDY', 'A', 'Item A', 12, 0, 'Basic'],
    ['LADIES WEAR', '0113 BASICS', 'KF GALLE', 'B', 'Item B', -3, 0, 'Basic'],
  ]);
  const a = analyseStock(old);
  assert.equal(a.hasSub, false);
  assert.equal(a.subLabel, 'Source category');
  assert.equal(a.hasSupplier, false);
  assert.equal(a.detailed, false);
  assert.equal(a.kpis.net, 9);
  assert.equal(a.kpis.negative, -3);
  assert.equal(analyseStock({}), null);
});

test('categories that sell but are not in the stock file are reported', () => {
  const d = data([item('KF KANDY', 'A', 5)], [['Z', 4, '0102 DENIM', 'Denim']]);
  assert.deepEqual(missingCategories(d), ['Denim']);
  assert.deepEqual(analyseStock(d).missing, ['Denim']);
  assert.deepEqual(missingCategories(sample()), []);
});

test('ranking shares ignore negative groups and the rest is added together', () => {
  const rows = stockRows({ items: [1, 2, 3, 4, 5, 6, 7].map((n) => item('L' + n, 'S' + n, n * 10, { sub: 'SUB ' + n })) });
  const list = ranked(rows, 'sub');
  assert.equal(list[0].name, 'SUB 7');
  assert.ok(Math.abs(list.reduce((n, g) => n + g.share, 0) - 100) < 1e-9);
  const short = topWithRest(list, 4);
  assert.equal(short.length, 5);
  assert.equal(short[4].units, 60);
  const withNegative = ranked([...rows, { sub: 'BAD', qty: -100, neg: -100, negRows: 1 }], 'sub');
  assert.equal(withNegative.at(-1).share, 0);
  assert.equal(withNegative[0].share, (70 * 100) / 280);
});

const headers = ['Product Code', 'Product Name', 'Net Qty', 'Department', 'Category', 'Sub Category', 'Supplier Name', 'Location'];

test('the inventory import keeps sub category, supplier and negative rows', () => {
  const mapping = suggestMapping(headers, 'inventory');
  assert.equal(mapping.category, 4);
  assert.equal(mapping.subCategory, 5);
  assert.equal(mapping.supplier, 6);
  assert.ok(fields.inventory.includes('subCategory'));
  const acc = createImportAccumulator({ type: 'inventory', mapping, date: '2026-12-28' });
  const rows = [
    ['A', 'Item A', 5, 'LADIES WEAR', 'BASICS', 'BASIC TOP', 'Maker A', 'KF KANDY'],
    ['A', 'Item A', -2, 'LADIES WEAR', 'BASICS', 'BASIC TOP', 'Maker A', 'KF KANDY'],
    ['B', 'Item B', 3, 'LADIES WEAR', 'BASICS', 'BASIC TOP', 'Maker A', 'KF KANDY'],
    ['B', 'Item B', -3, 'LADIES WEAR', 'BASICS', 'BASIC TOP', 'Maker A', 'KF KANDY'],
    ['C', 'Item C', 0, 'LADIES WEAR', 'BASICS', 'BASIC TOP', 'Maker A', 'KF KANDY'],
  ];
  rows.forEach((r, i) => acc.add(r, i + 2));
  const out = acc.finish();
  const { items, rowCounts } = out.extra;
  assert.deepEqual(rowCounts, { positive: 2, negative: 2, zero: 1 });
  assert.deepEqual(items.map((x) => [x[3], x[5], x[8], x[9], x[10], x[11], x[12]]), [
    ['A', 3, 'BASIC TOP', 'Maker A', -2, 1, 1],
    // Nets to zero but is kept because it hides a negative balance.
    ['B', 0, 'BASIC TOP', 'Maker A', -3, 1, 1],
  ]);
  // The server accepts the new shape, and the other pages skip the zero line.
  const saved = validateImport({ ...out, expectedTotal: out.stats.total });
  assert.deepEqual(saved.extra.items, items);
  assert.deepEqual(saved.extra.rowCounts, rowCounts);
  assert.equal(prepare({ inventory: saved.extra }).stock.length, 1);
});
