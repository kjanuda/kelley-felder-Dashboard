import test from 'node:test';
import assert from 'node:assert/strict';
import {
  drivers, forecast, pickMethod, productHealth, transfers, reorders, clearances,
} from '../lib/advanced.mjs';

const month = (i) => new Date(Date.UTC(2025, i, 1)).toISOString().slice(0, 7);
const coverage = (n) => ({ sales: { coverage: Array.from({ length: n }, (_, i) => ({ month: month(i), status: 'complete', hasQty: true })) } });
const sale = (m, amount, qty, report = 'Denim') => ({ month: m, amountMinor: amount * 100, qty, report });

test('drivers split the change into volume and price exactly, and by group', () => {
  const data = coverage(2);
  const rows = [sale(month(0), 1000, 10), sale(month(0), 500, 5, 'Linen'), sale(month(1), 1800, 12), sale(month(1), 200, 2, 'Linen')];
  const d = drivers(data, rows, { compare: 'month' });
  assert.equal(d.change, 500);
  assert.equal(Math.round(d.volume + d.price), 500);
  assert.equal(Math.round(d.volume), -100);
  assert.equal(d.up.name, 'Denim');
  assert.equal(d.up.change, 800);
  assert.equal(d.down.change, -300);
  assert.equal(d.groups.reduce((n, g) => n + g.change, 0), 500);
});

test('drivers refuse to compare against a missing or partial month', () => {
  const data = coverage(2);
  assert.match(drivers(data, [], { compare: 'year' }).unavailable, /missing/);
  data.sales.coverage[0].status = 'partial';
  assert.ok(drivers(data, [], { compare: 'month' }).unavailable);
});

test('forecast picks the seasonal method for a seasonal series and reports its error', () => {
  const season = [10, 12, 30, 14, 11, 9, 8, 13, 15, 18, 25, 40];
  const y = [...season, ...season];
  const best = pickMethod(y, 3);
  assert.equal(best.method.key, 'season');
  assert.equal(best.error, 0);
  const rows = y.map((v, i) => sale(month(i), v, v));
  const f = forecast(coverage(24), rows);
  assert.deepEqual(f.future.map((x) => x.value), [10, 12, 30]);
  assert.equal(f.future[0].month, '2027-01');
  assert.equal(f.errorPercent, 0);
});

test('forecast needs six complete months in a row', () => {
  const rows = [0, 1, 2, 3, 4].map((i) => sale(month(i), 100, 1));
  assert.ok(forecast(coverage(5), rows).unavailable);
  const gap = coverage(12);
  gap.sales.coverage.splice(8, 1);
  assert.ok(forecast(gap, rows).unavailable);
});

const item = (sku, location, qty, other = 0) => ({ sku, name: sku, location, report: 'Denim', qty, other });

test('transfers move only surplus, to a location that sells the product', () => {
  const stock = [item('P1', 'A', 100), item('P1', 'B', 1), item('P2', 'A', 4)];
  const sold = [item('P1', 'A', 9), item('P1', 'B', 90), item('P2', 'A', 90), item('P1', 'ONLINE', 30)];
  const { moves, unknown } = transfers(stock, sold, { target: 30 });
  assert.equal(moves.length, 1);
  assert.deepEqual([moves[0].from, moves[0].to, moves[0].qty], ['A', 'B', 29]);
  assert.deepEqual(unknown, ['ONLINE']);
});

test('product health classes, reorder and clearance lists', () => {
  const stock = [item('FAST', 'A', 5), item('SLOW', 'A', 500, 500000), item('IDLE', 'A', 20, 900000), item('OK', 'A', 60)];
  const sold = [item('FAST', 'A', 900, 450), item('OK', 'A', 90, 10), item('SLOW', 'A', 10, 2)];
  const h = productHealth(stock, sold, { target: 30, excess: 180 });
  const by = Object.fromEntries(h.list.map((p) => [p.sku, p]));
  assert.deepEqual([by.FAST.abc, by.OK.abc, by.SLOW.abc, by.IDLE.abc], ['A', 'B', 'C', 'N']);
  assert.deepEqual([by.FAST.state, by.OK.state, by.SLOW.state, by.IDLE.state], ['low', 'healthy', 'excess', 'idle']);
  assert.equal(by.FAST.momentum, 100);
  assert.equal(by.OK.momentum, -75);
  assert.equal(reorders(h.list, 30)[0].order, 295);
  assert.deepEqual(clearances(h.list).map((p) => p.sku), ['IDLE', 'SLOW']);
});

test('products that sold the same number of units share a sales class', () => {
  const stock = [],
    sold = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].map((sku) => ({
      sku,
      name: sku,
      location: 'L',
      report: 'Denim',
      qty: 10,
      other: 0,
    }));
  const classes = productHealth(stock, sold).list.map((p) => p.abc);
  assert.equal(new Set(classes).size, 1);
});
