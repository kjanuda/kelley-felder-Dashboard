// Advanced analytics for the Insights page. Every figure is derived from published
// rows; anything that is an estimate (the forecast) is returned with its error.
import { previousMonth } from './performance-model.mjs';
import { monthLabel } from './report-model.mjs';

const total = (rows, key) => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const monthsBefore = (month, count) => {
  let m = month;
  for (let i = 0; i < count; i++) m = previousMonth(m);
  return m;
};
const nextMonth = (month) => {
  const d = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 1));
  return d.toISOString().slice(0, 7);
};
const completeMonths = (data, quantityOnly = false) =>
  new Map(
    (data.sales?.coverage || []).filter((c) => c.status === 'complete' && (!quantityOnly || c.hasQty)).map((c) => [c.month, c]),
  );

// ---------- What changed ----------
export const COMPARISONS = {
  month: { label: 'Previous month', length: 1, back: 1 },
  quarter: { label: 'Previous 3 months', length: 3, back: 3 },
  year: { label: 'Same month last year', length: 1, back: 12 },
};

export function drivers(data, sales, { to, compare = 'month', by = 'report', quantityOnly = false }) {
  const complete = completeMonths(data, quantityOnly);
  const current = [...complete.keys()]
    .filter((m) => !to || m <= to)
    .sort()
    .at(-1);
  if (!current) return { unavailable: 'No complete month of sales has been published.' };
  const { length, back } = COMPARISONS[compare];
  const now = Array.from({ length }, (_, i) => monthsBefore(current, length - 1 - i));
  const before = now.map((m) => monthsBefore(m, back));
  const absent = [...before, ...now].filter((m) => !complete.has(m));
  if (absent.length)
    return {
      unavailable: 'A complete month is missing: ' + absent.map(monthLabel).join(', ') + '.',
      current,
    };

  const nowRows = sales.filter((r) => now.includes(r.month)),
    beforeRows = sales.filter((r) => before.includes(r.month));
  const metric = quantityOnly ? 'qty' : 'amountMinor', scale = quantityOnly ? 1 : 100;
  const amount = total(nowRows, metric) / scale,
    previous = total(beforeRows, metric) / scale;
  const hasQty = [...now, ...before].every((m) => complete.get(m).hasQty);
  const qty = hasQty ? total(nowRows, 'qty') : null,
    previousQty = hasQty ? total(beforeRows, 'qty') : null;

  // Change = effect of selling more or fewer units + effect of a different average price.
  let volume = null,
    price = null;
  if (!quantityOnly && hasQty && qty > 0 && previousQty > 0) {
    volume = (qty - previousQty) * (previous / previousQty);
    price = (amount / qty - previous / previousQty) * qty;
  }

  const groups = new Map();
  for (const [rows, key] of [
    [nowRows, 'now'],
    [beforeRows, 'before'],
  ])
    for (const r of rows) {
      const name = r[by] || 'Unspecified';
      const g = groups.get(name) || { name, now: 0, before: 0 };
      g[key] += (r[metric] ?? 0) / scale;
      groups.set(name, g);
    }
  const all = [...groups.values()]
    .map((g) => ({ ...g, change: g.now - g.before }))
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change));
  const shown = all.slice(0, 8),
    rest = all.slice(8);
  if (rest.length)
    shown.push({
      name: 'All others',
      now: total(rest, 'now'),
      before: total(rest, 'before'),
      change: total(rest, 'change'),
    });
  return {
    current,
    now,
    before,
    amount,
    previous,
    change: amount - previous,
    percent: previous > 0 ? (amount / previous - 1) * 100 : null,
    qty,
    previousQty,
    volume,
    price,
    groups: shown,
    all,
    up: all.filter((g) => g.change > 0).sort((a, b) => b.change - a.change)[0] || null,
    down: all.filter((g) => g.change < 0).sort((a, b) => a.change - b.change)[0] || null,
  };
}

// ---------- Forecast ----------
const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;
// `end` is the index of the last month the method may look at.
export const METHODS = [
  { key: 'last', label: 'Repeat the latest month', need: 1, run: (y, end) => y[end] },
  {
    key: 'average',
    label: 'Average of the latest 3 months',
    need: 3,
    run: (y, end) => average(y.slice(end - 2, end + 1)),
  },
  {
    key: 'season',
    label: 'Same month last year',
    need: 12,
    run: (y, end, h) => y[end + h - 12],
  },
  {
    key: 'seasonTrend',
    label: 'Same month last year, adjusted for recent growth',
    need: 15,
    run: (y, end, h) => {
      const then = average(y.slice(end - 14, end - 11));
      return then > 0 ? (y[end + h - 12] * average(y.slice(end - 2, end + 1))) / then : y[end];
    },
  },
];

// Tests each method on months already known and keeps the one with the smallest error.
export function pickMethod(y, horizon = 3) {
  const n = y.length;
  if (n < 6) return null;
  const eligible = METHODS.filter((m) => n - m.need >= 3);
  const origins = Math.min(6, ...eligible.map((m) => n - m.need));
  const scored = eligible.map((method) => {
    let error = 0,
      actual = 0,
      points = 0;
    for (let end = n - 1 - origins; end <= n - 2; end++)
      for (let h = 1; h <= horizon && end + h <= n - 1; h++) {
        error += Math.abs(method.run(y, end, h) - y[end + h]);
        actual += Math.abs(y[end + h]);
        points++;
      }
    return { method, error: actual > 0 ? error / actual : Infinity, points };
  });
  const best = scored.sort((a, b) => a.error - b.error)[0];
  return Number.isFinite(best.error) ? best : null;
}

export function forecast(data, sales, horizon = 3, quantityOnly = false) {
  const complete = completeMonths(data, quantityOnly);
  const last = [...complete.keys()].sort().at(-1);
  if (!last) return { unavailable: 'No complete month of sales has been published.' };
  // Only an unbroken run of complete months is used.
  const months = [];
  for (let m = last; complete.has(m); m = previousMonth(m)) months.unshift(m);
  const amounts = months.map(
    (m) =>
      total(
        sales.filter((r) => r.month === m),
        quantityOnly ? 'qty' : 'amountMinor',
      ) / (quantityOnly ? 1 : 100),
  );
  const best = pickMethod(amounts, horizon);
  if (!best)
    return {
      unavailable:
        'A forecast needs at least 6 complete months in a row with sales. ' +
        months.length +
        ' available for this selection.',
    };
  let qtyMonths = 0;
  for (let i = months.length - 1; i >= 0 && complete.get(months[i]).hasQty; i--) qtyMonths++;
  const units = months.slice(months.length - qtyMonths).map((m) =>
    total(
      sales.filter((r) => r.month === m),
      'qty',
    ),
  );
  const unitBest = pickMethod(units, horizon);
  const end = amounts.length - 1;
  let month = last;
  const future = Array.from({ length: horizon }, (_, i) => {
    month = nextMonth(month);
    const value = Math.max(0, best.method.run(amounts, end, i + 1));
    return {
      month,
      value,
      low: Math.max(0, value * (1 - best.error)),
      high: value * (1 + best.error),
      qty: unitBest
        ? Math.max(0, unitBest.method.run(units, units.length - 1, i + 1))
        : null,
    };
  });
  return {
    months,
    amounts,
    future,
    method: best.method.label,
    errorPercent: best.error * 100,
    testPoints: best.points,
    unitError: unitBest ? unitBest.error * 100 : null,
  };
}

// ---------- Product health and actions ----------
export const MOMENTUM_MINIMUM = 10;

// One line per product and location, from the stock list and the 90/30-day sales.
function lines(stock, sold) {
  const map = new Map();
  const line = (r) => {
    const key = r.sku + '\u0000' + r.location;
    let x = map.get(key);
    if (!x)
      map.set(
        key,
        (x = {
          sku: r.sku,
          name: r.name || r.sku,
          location: r.location,
          report: r.report,
          stock: 0,
          value: 0,
          s90: 0,
          s30: 0,
        }),
      );
    return x;
  };
  for (const r of stock) {
    if (!r.sku) continue;
    const x = line(r);
    x.stock += r.qty;
    x.value += (r.other || 0) / 100;
  }
  for (const r of sold) {
    if (!r.sku) continue;
    const x = line(r);
    x.s90 += r.qty;
    x.s30 += r.other || 0;
  }
  return [...map.values()];
}

export function productHealth(stock, sold, { target = 30, excess = 180 } = {}) {
  const products = new Map();
  for (const l of lines(stock, sold)) {
    let p = products.get(l.sku);
    if (!p)
      products.set(
        l.sku,
        (p = { sku: l.sku, name: l.name, report: l.report, stock: 0, value: 0, s90: 0, s30: 0 }),
      );
    for (const k of ['stock', 'value', 's90', 's30']) p[k] += l[k];
  }
  const list = [...products.values()].filter((p) => p.stock > 0 || p.s90 > 0);
  const selling = list.filter((p) => p.s90 > 0).sort((a, b) => b.s90 - a.s90);
  const all = total(selling, 's90');
  let running = 0,
    previous = null,
    abc = 'A';
  for (const p of selling) {
    // A = the products making up the first 80% of units sold, B = the next 15%, C = the rest.
    // Products that sold the same number of units always share a class.
    if (p.s90 !== previous) abc = running < all * 0.8 ? 'A' : running < all * 0.95 ? 'B' : 'C';
    p.abc = abc;
    previous = p.s90;
    running += p.s90;
  }
  for (const p of list) {
    p.abc ??= 'N';
    p.cover = p.s90 > 0 ? (Math.max(0, p.stock) * 90) / p.s90 : null;
    p.state =
      p.s90 <= 0
        ? 'idle'
        : p.stock <= 0
          ? 'out'
          : p.cover < target
            ? 'low'
            : p.cover > excess
              ? 'excess'
              : 'healthy';
    const before = (p.s90 - p.s30) / 60,
      recent = p.s30 / 30;
    p.momentum = p.s90 >= MOMENTUM_MINIMUM && before > 0 ? (recent / before - 1) * 100 : null;
  }
  const matrix = {};
  for (const p of list) {
    const key = p.abc + ':' + p.state;
    const cell = matrix[key] || (matrix[key] = { products: 0, units: 0, sold: 0 });
    cell.products++;
    cell.units += Math.max(0, p.stock);
    cell.sold += Math.max(0, p.s90);
  }
  const moving = list.filter((p) => p.momentum !== null);
  return {
    list,
    matrix,
    rising: moving
      .filter((p) => p.momentum >= 25)
      .sort((a, b) => b.momentum - a.momentum)
      .slice(0, 8),
    fading: moving
      .filter((p) => p.momentum <= -25)
      .sort((a, b) => a.momentum - b.momentum)
      .slice(0, 8),
  };
}

// Moves surplus from one location to another that sells the product and is short.
export function transfers(stock, sold, { target = 30 } = {}) {
  const bySku = new Map(),
    stocked = new Set(stock.map((r) => r.location)),
    unknown = new Set();
  for (const l of lines(stock, sold)) {
    if (!stocked.has(l.location)) {
      if (l.s90 > 0) unknown.add(l.location);
      continue;
    }
    if (!bySku.has(l.sku)) bySku.set(l.sku, []);
    bySku.get(l.sku).push(l);
  }
  const moves = [];
  for (const list of bySku.values()) {
    const want = (l) => (Math.max(0, l.s90) * target) / 90;
    const needs = list
      .map((l) => ({ l, qty: Math.ceil(want(l) - Math.max(0, l.stock)) }))
      .filter((x) => x.qty > 0)
      .sort((a, b) => b.l.s90 - a.l.s90);
    if (!needs.length) continue;
    const spare = list
      .map((l) => ({ l, qty: Math.floor(l.stock - want(l)) }))
      .filter((x) => x.qty > 0)
      .sort((a, b) => b.qty - a.qty);
    for (const need of needs)
      for (const give of spare) {
        if (need.qty <= 0) break;
        if (give.qty <= 0 || give.l === need.l) continue;
        const qty = Math.min(need.qty, give.qty);
        need.qty -= qty;
        give.qty -= qty;
        moves.push({
          sku: need.l.sku,
          name: need.l.name,
          report: need.l.report,
          from: give.l.location,
          to: need.l.location,
          qty,
          fromStock: give.l.stock,
          toStock: need.l.stock,
          toSold: need.l.s90,
        });
      }
  }
  moves.sort((a, b) => b.toSold - a.toSold || b.qty - a.qty);
  return { moves, unknown: [...unknown] };
}

export function reorders(products, target = 30) {
  return products
    .filter((p) => p.s90 > 0)
    .map((p) => ({ ...p, order: Math.ceil((p.s90 * target) / 90 - Math.max(0, p.stock)) }))
    .filter((p) => p.order > 0)
    .sort((a, b) => b.s90 - a.s90);
}

export const clearances = (products) =>
  products
    .filter((p) => p.stock > 0 && (p.state === 'idle' || p.state === 'excess'))
    .sort((a, b) => b.value - a.value || b.stock - a.stock);
