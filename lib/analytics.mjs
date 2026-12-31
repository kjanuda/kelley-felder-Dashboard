// Dashboard analytics built on the same filtered rows as the report templates.
// Rule used throughout: a month that is missing is "no data" (null), never zero,
// and partial months never take part in averages or comparisons.
import { monthLabel, dateLabel } from './report-model.mjs';
import { previousMonth } from './performance-model.mjs';
import { sum, enrichRow, makeMatcher, isFiltered } from './insights.mjs';

export const change = (current, previous) =>
  current == null || previous == null || previous <= 0 ? null : (current / previous - 1) * 100;
export const priorMonths = (months) => months.map((m) => previousMonth(m, months.length));
const coverageOf = (store) => new Map((store?.coverage || []).map((c) => [c.month, c]));

function measure(store, rows, key, { needQty = false, scale = 1 } = {}) {
  const coverage = coverageOf(store),
    byMonth = new Map();
  for (const r of rows) byMonth.set(r.month, (byMonth.get(r.month) || 0) + (r[key] ?? 0));
  const has = (m) => coverage.has(m) && (!needQty || coverage.get(m).hasQty === true);
  const complete = (m) => has(m) && coverage.get(m).status === 'complete';
  const total = (list) => (list.reduce((n, m) => n + (byMonth.get(m) || 0), 0) * scale);
  return { has, complete, total };
}

function periodCompare(x, months) {
  const prior = priorMonths(months);
  if (months.every(x.complete) && prior.every(x.complete))
    return {
      pct: change(x.total(months), x.total(prior)),
      label: months.length === 1 ? 'vs ' + monthLabel(prior[0]) : 'vs previous ' + months.length + ' months',
    };
  const last = [...months].reverse().find(x.complete);
  if (last && x.complete(previousMonth(last)))
    return {
      pct: change(x.total([last]), x.total([previousMonth(last)])),
      label: monthLabel(last) + ' vs ' + monthLabel(previousMonth(last)),
    };
  return { pct: null, label: 'No earlier complete month to compare' };
}
function averageCompare(x, months) {
  const complete = months.filter(x.complete);
  const average = (list) => x.total(list) / list.length;
  const prior = priorMonths(months);
  if (complete.length === months.length && prior.every(x.complete))
    return {
      pct: change(average(months), average(prior)),
      label: 'vs previous ' + months.length + '-month average',
    };
  const recent = complete.slice(-3),
    before = recent.map((m) => previousMonth(m, 3));
  if (recent.length === 3 && before.every(x.complete))
    return { pct: change(average(recent), average(before)), label: 'Last 3 months vs the 3 before' };
  return { pct: null, label: 'Not enough history to compare' };
}
function flow(store, rows, key, months, options) {
  const x = measure(store, rows, key, options);
  const available = months.filter(x.has),
    complete = months.filter(x.complete);
  return {
    value: available.length ? x.total(available) : null,
    average: complete.length ? x.total(complete) / complete.length : null,
    completeCount: complete.length,
    availableCount: available.length,
    spark: months.map((m) => (x.complete(m) ? x.total([m]) : null)),
    compare: periodCompare(x, months),
    averageCompare: averageCompare(x, months),
    x,
  };
}

// Ageing snapshots (up to seven are retained) give stock history for age KPIs.
function snapshotSeries(data, filters, band) {
  const ok = makeMatcher(filters);
  return [...(data.stockSnapshots || [])]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((s) => ({
      date: s.date,
      value: sum(s.rows.filter((r) => r.ageBand === band && ok(enrichRow(r)))),
    }));
}
function pointCompare(series) {
  if (series.length < 2) return { pct: null, label: 'No earlier snapshot yet' };
  const [previous, current] = series.slice(-2);
  return { pct: change(current.value, previous.value), label: 'vs ' + dateLabel(previous.date) };
}

export function kpis(data, m, filters = {}, quantityOnly = false) {
  const months = filters.month ? [filters.month] : m.months;
  const sales = flow(data.sales, m.allSales, 'amountMinor', months, { scale: 0.01 });
  const units = flow(data.sales, m.allSales, 'qty', months, { needQty: true });
  const grn = flow(data.grn, m.allGrn, 'qty', months);
  // A shop location filter removes every GRN row (goods arrive at the receiving
  // location), so GRN is "not available" for that selection rather than zero.
  const noGrnHere = !!filters.location?.length && !m.allGrn.length && !!data.grn?.rows?.length;
  if (noGrnHere) {
    Object.assign(grn, {
      value: null,
      average: null,
      spark: [],
      compare: { pct: null, label: 'No GRN is recorded at the selected location' },
      averageCompare: { pct: null, label: 'No GRN is recorded at the selected location' },
    });
  }
  const periodNote = (f) =>
    f.availableCount === months.length
      ? months.length === 1
        ? monthLabel(months[0])
        : monthLabel(months[0]) + ' – ' + monthLabel(months.at(-1))
      : f.availableCount + ' of ' + months.length + ' months have data';

  const basis = quantityOnly ? units : sales;
  const growthMonth = months.at(-1),
    growth = basis.x.complete(growthMonth) && basis.x.complete(previousMonth(growthMonth))
      ? change(basis.x.total([growthMonth]), basis.x.total([previousMonth(growthMonth)]))
      : null;

  const stockValue = m.date ? sum(m.stock) : null;
  // Inventory totals are retained only unfiltered, so no comparison when filtered.
  const history = isFiltered(filters)
    ? []
    : (data.inventoryHistory || [])
        .filter((p) => p.date <= (m.date || ''))
        .map((p) => ({ date: p.date, value: p.total }));
  const aged = snapshotSeries(data, filters, '350+ days'),
    unlaunched = snapshotSeries(data, filters, 'Not Launched');
  const cover = m.available ? m.values[12] : null;
  return [
    { id: 'sales', label: 'Total net sales', unit: 'LKR', format: 'money', value: sales.value,
      note: periodNote(sales), compare: sales.compare, spark: sales.spark, better: 'up' },
    { id: 'units', label: 'Total sold quantity', unit: 'units', value: units.value,
      note: periodNote(units), compare: units.compare, spark: units.spark, better: 'up' },
    { id: 'stock', label: 'Current stock quantity', unit: 'units', value: stockValue,
      note: m.date ? 'As at ' + dateLabel(m.date) : 'No stock published',
      compare: isFiltered(filters)
        ? { pct: null, label: 'History not kept for filtered views' }
        : pointCompare(history),
      spark: history.map((p) => p.value) },
    { id: 'grn', label: 'Total net GRN quantity', unit: 'units', value: grn.value,
      note: periodNote(grn) + ' · excl. 50% Off depts', compare: grn.compare, spark: grn.spark },
    { id: 'growth', label: quantityOnly ? 'Sold quantity growth' : 'Sales growth', unit: '%', format: 'percent', value: growth,
      note: growth === null
        ? 'Needs two complete months in a row'
        : monthLabel(growthMonth) + ' vs ' + monthLabel(previousMonth(growthMonth)),
      spark: basis.spark, better: 'up' },
    { id: 'cover', label: 'Stock cover days', unit: 'days', value: cover,
      note: m.end ? '90-day average to ' + dateLabel(m.end) : 'Needs 90 days of sales',
      compare: { pct: null, label: 'No cover history is stored' }, spark: [] },
    { id: 'aged', label: 'Stock older than 350 days', unit: 'units',
      value: m.ageDate ? m.bands[6] : null,
      note: m.ageDate ? 'As at ' + dateLabel(m.ageDate) : 'No ageing report',
      compare: pointCompare(aged), spark: aged.map((p) => p.value), better: 'down' },
    { id: 'unlaunched', label: 'Not launched stock', unit: 'units',
      value: m.ageDate ? m.bands[7] : null,
      note: m.ageDate ? 'As at ' + dateLabel(m.ageDate) : 'No ageing report',
      compare: pointCompare(unlaunched), spark: unlaunched.map((p) => p.value), better: 'down' },
    { id: 'avgSales', label: 'Average monthly sales', unit: 'LKR', format: 'money',
      value: sales.average, note: sales.completeCount + ' complete month(s)',
      compare: sales.averageCompare, spark: sales.spark, better: 'up' },
    ...(quantityOnly ? [{ id: 'avgUnits', label: 'Average monthly sold quantity', unit: 'units', format: 'average', value: units.average, note: units.completeCount + ' complete month(s)', compare: units.averageCompare, spark: units.spark }] : []),
    { id: 'avgGrn', label: 'Average monthly GRN', unit: 'units', value: grn.average,
      note: grn.completeCount + ' complete month(s)', compare: grn.averageCompare, spark: grn.spark },
  ].filter(c => !quantityOnly || c.format !== 'money');
}

export function productRows(m) {
  if (!m.skus) return [];
  const cfg = m.settings;
  return m.products
    .map((p) => {
      const days = p.sold > 0 && p.stock > 0 ? (p.stock * 90) / p.sold : null;
      let status = 'Healthy';
      if (p.stock > 0 && p.sold <= 0) status = 'Dead stock';
      else if (p.sold > 0 && p.stock <= cfg.lowStock) status = 'Low stock';
      else if (days !== null && days > cfg.slowDays) status = 'Slow moving';
      else if (p.stock <= 0 && p.sold <= 0) status = 'No activity';
      return { ...p, days, status };
    })
    .filter((p) => p.status !== 'No activity');
}

const daysBetween = (a, b) => Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / 86400000);
const units = (n) => n.toLocaleString('en-US') + ' units';

export function buildAlerts(data, m) {
  const cfg = m.settings,
    alerts = [],
    notEvaluated = [];
  const dateGap =
    m.date && m.end && daysBetween(m.date, m.end) > 3
      ? 'Stock is as at ' + dateLabel(m.date) + ' but sales end ' + dateLabel(m.end) + '.'
      : '';
  const add = (type, severity, count, detail, extra = {}) =>
    alerts.push({ type, severity, count, detail, ...extra });

  if (!m.available) {
    for (const type of ['Low cover days', 'Overstock'])
      notEvaluated.push({ type, reason: 'Needs stock plus 90 days of sales with quantities.' });
  } else {
    const low = m.cover.filter((c) => c.days !== null && c.days < cfg.low),
      high = m.cover.filter((c) => c.days !== null && c.days > cfg.high),
      none = m.cover.filter((c) => c.days === null);
    const list = (rows) => rows.map((c) => ({ label: c.category, value: Math.round(c.days) + ' days' }));
    if (low.length)
      add('Low cover days', 'serious', low.length, 'Categories under ' + cfg.low + ' days', {
        items: list(low), filterKey: 'report', limitation: dateGap,
      });
    if (high.length)
      add('Overstock', 'warning', high.length, 'Categories over ' + cfg.high + ' days of cover', {
        items: list(high), filterKey: 'report', limitation: dateGap,
      });
    if (none.length)
      add('Stock without sales', 'warning', none.length, 'Categories with no net sales in 90 days', {
        items: none.map((c) => ({ label: c.category, value: units(c.stock) })),
        filterKey: 'report', limitation: dateGap,
      });
  }

  if (!m.skus) {
    const reason = m.available
      ? 'Map product codes in both the Inventory and Sales uploads.'
      : 'Needs inventory and 90 days of sales, both with product codes.';
    for (const type of ['Low stock', 'Slow-moving stock', 'Dead stock'])
      notEvaluated.push({ type, reason });
  } else {
    const rows = productRows(m);
    const uncoded = sum(m.stock.filter((r) => !r.sku));
    const missing = uncoded ? units(uncoded) + ' have no product code and are not checked.' : '';
    for (const [status, type, severity, detail, extra] of [
      ['Low stock', 'Low stock', 'serious', 'Selling products with ' + cfg.lowStock + ' units or fewer', ''],
      ['Slow moving', 'Slow-moving stock', 'warning', 'Products with over ' + cfg.slowDays + ' days of cover', ''],
      ['Dead stock', 'Dead stock', 'critical', 'Products in stock with no net sales in 90 days',
        'May include new items: the inventory file has no launch date.'],
    ]) {
      const hit = rows.filter((r) => r.status === status);
      if (hit.length)
        add(type, severity, hit.length, detail, {
          status, limitation: [dateGap, missing, extra].filter(Boolean).join(' '),
        });
    }
  }

  if (!m.ageDate) {
    for (const type of ['Stock over 350 days', 'Not launched stock'])
      notEvaluated.push({ type, reason: 'Needs the stock report with launch dates.' });
  } else {
    const limitation =
      m.date && m.date !== m.ageDate
        ? 'From the launch-date file as at ' + dateLabel(m.ageDate) + ', which may cover different stock.'
        : '';
    if (m.bands[6] > cfg.agedUnits)
      add('Stock over 350 days', 'critical', m.bands[6], units(m.bands[6]), {
        band: '350+ days', limitation,
      });
    if (m.bands[7] > cfg.notLaunchedUnits)
      add('Not launched stock', 'warning', m.bands[7], units(m.bands[7]), {
        band: 'Not Launched', limitation,
      });
  }

  if (m.growth === null)
    notEvaluated.push({
      type: 'Sales decline',
      reason: 'Needs complete sales for ' + monthLabel(previousMonth(m.to)) + ' and ' + monthLabel(m.to) + '.',
    });
  else if (m.growth <= -cfg.drop)
    add('Sales decline', 'critical', 1,
      monthLabel(m.to) + ' sales down ' + Math.abs(m.growth).toFixed(1) + '% on the month before',
      { href: '/sales' });

  const rank = { critical: 0, serious: 1, warning: 2 };
  alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);
  return { alerts, notEvaluated };
}

// Two-level matrix. Columns that are unavailable stay null.
export function pivot(rows, levels, columns, { column = 'month', value = 'qty', scale = 1, available = () => true } = {}) {
  const blank = () => columns.map((c) => (available(c) ? 0 : null));
  const tree = new Map(),
    totals = blank();
  for (const r of rows) {
    const i = columns.indexOf(r[column]);
    if (i < 0 || totals[i] === null) continue;
    const parent = r[levels[0]] || 'Unspecified',
      child = r[levels[1]] || 'Unspecified',
      v = r[value] ?? 0;
    if (!tree.has(parent)) tree.set(parent, { values: blank(), children: new Map() });
    const node = tree.get(parent);
    if (!node.children.has(child)) node.children.set(child, blank());
    node.values[i] += v;
    node.children.get(child)[i] += v;
    totals[i] += v;
  }
  const scaled = (arr) => arr.map((v) => (v === null ? null : v * scale));
  const total = (arr) => arr.reduce((a, b) => a + (b ?? 0), 0) * scale;
  const order = (a, b) => a[0].localeCompare(b[0], 'en', { numeric: true });
  const departments = [...tree].sort(order).map(([label, node]) => ({
    label,
    values: scaled(node.values),
    total: total(node.values),
    children: [...node.children].sort(order).map(([child, arr]) => ({
      label: child, values: scaled(arr), total: total(arr), depth: 1, parent: label,
    })),
  }));
  return { departments, totals: scaled(totals), grandTotal: total(totals) };
}

// Turns a pivot into the report shape used by the on-screen matrix and exports.
export function matrixReport(result, { title, subtitle = '', columns, headers, expanded = [], warnings = [], valueFormat = 'units', filename }) {
  const open = expanded === 'all' ? new Set(result.departments.map((g) => g.label)) : new Set(expanded);
  const rows = result.departments.flatMap((g) => [
    { label: g.label, values: g.values, total: g.total, depth: 0, isSubtotal: true, hasChildren: true, expanded: open.has(g.label) },
    ...(open.has(g.label) ? g.children : []),
  ]);
  return {
    title, subtitle, filename, type: 'matrix', group: 'hierarchy', hierarchy: true, valueFormat,
    columns, headers: headers || columns, rows, departments: result.departments,
    totals: result.totals, grandTotal: result.grandTotal, missing: [], warnings,
    canExport: rows.length > 0,
  };
}

// Sales by any dimension with monthly average, share and two honest comparisons.
export function performanceBy(data, rows, months, key, quantityOnly = false) {
  const coverage = coverageOf(data.sales);
  const has = (m) => coverage.has(m) && (!quantityOnly || coverage.get(m).hasQty === true);
  const complete = (m) => has(m) && coverage.get(m)?.status === 'complete';
  const metric = r => quantityOnly ? r.qty : r.amountMinor;
  const scale = quantityOnly ? 1 : 100;
  const prior = priorMonths(months),
    fullPrior = months.every(complete) && prior.every(complete);
  const completeMonths = months.filter(complete);
  const latest = completeMonths.at(-1),
    before = latest && complete(previousMonth(latest)) ? previousMonth(latest) : null;
  const inPeriod = new Set(months.filter(has)),
    done = new Set(completeMonths),
    old = new Set(prior);
  const groups = new Map();
  for (const r of rows) {
    const label = r[key] || 'Unspecified';
    const g = groups.get(label) || { label, amount: 0, units: 0, done: 0, previous: 0, latest: 0, before: 0 };
    if (inPeriod.has(r.month)) {
      g.amount += metric(r);
      g.units += r.qty;
    }
    if (done.has(r.month)) g.done += metric(r);
    if (old.has(r.month) && has(r.month)) g.previous += metric(r);
    if (r.month === latest) g.latest += metric(r);
    if (r.month === before) g.before += metric(r);
    groups.set(label, g);
  }
  const all = [...groups.values()].filter((g) => g.amount || g.units || (fullPrior && g.previous));
  const total = all.reduce((n, g) => n + g.amount, 0);
  const hasUnits = quantityOnly ? months.some(has) : months.filter(has).every((m) => coverage.get(m).hasQty);
  return {
    fullPrior, latest, before,
    rows: all
      .sort((a, b) => b.amount - a.amount)
      .map((g) => ({
        label: g.label,
        amount: g.amount / scale,
        units: hasUnits ? g.units : null,
        share: total > 0 ? (g.amount / total) * 100 : null,
        average: completeMonths.length ? g.done / scale / completeMonths.length : null,
        latest: latest ? g.latest / scale : null,
        latestChange: before ? change(g.latest, g.before) : null,
        previous: fullPrior ? g.previous / scale : null,
        change: fullPrior ? change(g.amount, g.previous) : null,
      })),
  };
}

// Supplier returns exist only for months imported with return tracking.
export function grnReturns(data, rows, months) {
  const coverage = coverageOf(data.grn);
  return months.map((month) => {
    const c = coverage.get(month);
    const list = rows.filter((r) => r.month === month);
    const net = c ? sum(list) : null,
      returns = c?.returns ? sum(list, 'returnQty') : null;
    return {
      month, net, returns,
      gross: returns === null ? null : net + returns,
      partial: c?.status === 'partial',
    };
  });
}
