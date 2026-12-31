import { managementGroup } from './grn-summary.mjs';
import { previousMonth, defaultEndMonth } from './performance-model.mjs';
import { monthRange, BANDS, CATEGORIES, mergedDepartment } from './report-model.mjs';
import { stockCategory } from './import-model.mjs';
import { DEFAULT_SETTINGS } from './state.mjs';
const clean = (s) =>
  String(s ?? '')
    .replace(/^\d{2,4}\s+/, '')
    .trim()
    .toUpperCase();
export const sum = (rows, key = 'qty') => rows.reduce((v, r) => v + (r[key] ?? 0), 0);
export function groups(rows, k, metric = 'qty') {
  const values = new Map();
  for (const r of rows) values.set(r[k], (values.get(r[k]) || 0) + r[metric]);
  return [...values].sort((a, b) => b[1] - a[1]);
}
const labels = {
  KF: [
    'DENIM',
    'NON DENIM',
    'WORK WEAR',
    'LINEN',
    'BASICS',
    'CASUAL WEAR',
    'EVENING WEAR',
    'FLAT PRICE',
  ],
  RBL: ['SHIRTS', 'T-SHIRTS', 'PANTS', 'SHORTS', 'JEANS', 'UNDERWEAR', 'POLO', 'FLAT PRICE'],
  SCY: [
    'SCYLLA LADIES',
    'SCYLLA MENS',
    'SCYLLA UNISEX',
    'SZ- SEAMLESS LADIES WEAR',
    'BASICS',
    'FLAT PRICE',
  ],
};
function dimensions(dept, cat, loc) {
  const department = clean(dept),
    location = clean(loc),
    category = clean(cat)
      .replace(/^NON DENIM-TWILLS$/, 'NON DENIM')
      .replace(/^CASUALS$/, 'CASUAL WEAR');
  const promo = /^(50% OFF|B1 G1 PROMO|SALE ITEMS - FLAT PRICES|[A-Z]{2} - FLAT PRICE)/.test(
    department,
  );
  const brand = /RBL|^RB |^MENS WEAR/.test(department)
    ? 'RBL'
    : /SCYLLA|SZ/.test(department)
      ? 'SCY'
      : promo || department === 'LADIES WEAR'
        ? 'KF'
        : 'Other';
  const line =
    /^[A-Z]{2} - FLAT PRICE/.test(department) || /SALE/.test(category) ? 'FLAT PRICE' : category;
  return {
    department,
    category,
    location,
    brand,
    line,
    price: promo ? '50% Off' : 'Normal',
    included: !!labels[brand]?.includes(line),
  };
}
// One category rule for stock, sales and GRN on the dashboard. A stored
// category (including custom admin mappings) wins; "Other" rows, mostly
// promotional departments, are classified by their product category.
export function reportCategory(category, sourceCategory, sourceDepartment) {
  return category && category !== 'Other' && CATEGORIES.includes(category)
    ? category
    : stockCategory(sourceCategory || category, sourceDepartment);
}
export function enrichRow(r) {
  const department = r.sourceDepartment || r.department;
  const d = dimensions(department, r.sourceCategory || r.category, r.location);
  return {
    ...r,
    ...d,
    dept: mergedDepartment(d.department),
    report: reportCategory(r.category, r.sourceCategory, department),
  };
}
export function product([d, c, l, sku, name, qty, other, category]) {
  const dim = dimensions(d, c, l);
  return {
    ...dim,
    dept: mergedDepartment(dim.department),
    report: category && category !== 'Other' ? category : stockCategory(c, d),
    sku,
    name,
    qty,
    other,
  };
}
export function prepare(data) {
  const age = data.stockSnapshots?.[0];
  const ageing = (age?.rows || []).map(enrichRow);
  return {
    ageing,
    // Rows that net to zero are only there for the negative balance report.
    stock: data.inventory
      ? data.inventory.items.filter((x) => x[5] || x[6]).map(product)
      : ageing,
    sold: (data.rolling?.items || []).map(product),
    sales: (data.sales?.rows || []).map(enrichRow),
    grn: (data.grn?.rows || [])
      .filter((r) => !r.sourceDepartment || managementGroup(r))
      .map(enrichRow),
    date: data.inventory?.end || age?.date,
    ageDate: age?.date,
    end: data.rolling?.end,
  };
}
export const keys = ['report', 'department', 'brand', 'category', 'location', 'price'];
export function matches(value, selected) {
  if (!selected || !selected.length) return true;
  return Array.isArray(selected) ? selected.includes(value) : selected === value;
}
export const makeMatcher = (f) => (r) =>
  keys.every((k) =>
    k === 'department'
      ? matches(r.dept, f[k]) || matches(r.department, f[k])
      : matches(r[k], f[k]),
  );
export const isFiltered = (f) => keys.some((k) => f[k]?.length);
// Applies the global filters to the stored rows, keeping coverage unchanged so
// the template builders work exactly as before.
export function filterData(data, f) {
  if (!data || !isFiltered(f)) return data;
  const ok = makeMatcher(f),
    keep = (rows) => (rows || []).filter((r) => ok(enrichRow(r)));
  return {
    ...data,
    sales: data.sales && { ...data.sales, rows: keep(data.sales.rows) },
    grn: data.grn && { ...data.grn, rows: keep(data.grn.rows) },
    stockSnapshots: (data.stockSnapshots || []).map((s) => ({ ...s, rows: keep(s.rows) })),
  };
}
export function coverValues(stock, sold) {
  const split = (arr, k) => [
    sum(
      arr.filter((r) => r.price === 'Normal'),
      k,
    ),
    sum(
      arr.filter((r) => r.price === '50% Off'),
      k,
    ),
    sum(arr, k),
  ];
  const a = split(sold, 'qty'),
    b = split(sold, 'other'),
    c = split(stock, 'qty');
  return [
    ...a,
    c[2] > 0 ? (a[2] * 100) / c[2] : null,
    ...b,
    c[2] > 0 ? (b[2] * 100) / c[2] : null,
    ...c,
    a[0] > 0 ? (c[0] * 90) / a[0] : null,
    a[2] > 0 ? (c[2] * 90) / a[2] : null,
  ];
}
export function coverReport(m) {
  const headers = [
    '90d normal',
    '90d offer',
    '90d sold',
    '90d sold %',
    '30d normal',
    '30d offer',
    '30d sold',
    '30d sold %',
    'Normal stock',
    'Offer stock',
    'Total stock',
    'Normal days',
    'Total days',
  ];
  const stock = m.stock.filter((r) => r.included),
    sold = m.sold.filter((r) => r.included),
    rows = [];
  for (const [brand, list] of Object.entries(labels)) {
    const a = stock.filter((r) => r.brand === brand),
      b = sold.filter((r) => r.brand === brand);
    if (!a.length && !b.length) continue;
    for (const line of list) {
      const x = a.filter((r) => r.line === line),
        y = b.filter((r) => r.line === line);
      if (x.length || y.length)
        rows.push({ label: brand + ' / ' + line, values: coverValues(x, y) });
    }
    rows.push({ label: brand + ' total', values: coverValues(a, b), isSubtotal: true });
  }
  return grid(
    'Stock vs Sales ' + m.date,
    headers,
    rows,
    coverValues(stock, sold),
    [
      'Sales through ' +
        m.end +
        '. Template categories only. Offer includes B1 G1 and brand flat-price departments.',
    ],
    [3, 7],
  );
}
export function grid(title, headers, rows, totals, warnings = [], pct = [], formulas) {
  return {
    title,
    canExport: rows.length > 0,
    subtitle: warnings.join(' '),
    headers,
    columns: headers,
    type: 'comparison',
    group: 'hierarchy',
    staticGrid: true,
    rows,
    totals,
    missing: [],
    warnings,
    columnFormats: headers.map((_, i) => (pct.includes(i) ? 'percentage' : 'units')),
    // Per column: 'sum' totals the rows; (row, col) => formula is live on every line.
    formulas,
  };
}
export function calculate(data, base, f = {}) {
  const to = f.to || defaultEndMonth(data),
    from = f.from || previousMonth(to, 11),
    months = monthRange(from, to, 36);
  const ok = makeMatcher(f);
  const stock = base.stock.filter(ok),
    sold = base.sold.filter(ok),
    ageing = base.ageing.filter((r) => ok(r) && matches(r.ageBand, f.band));
  const allSales = base.sales.filter(ok),
    allGrn = base.grn.filter(ok),
    sales = allSales.filter((r) => months.includes(r.month)),
    grn = allGrn.filter((r) => months.includes(r.month));
  const point = (month) => {
    const sc = data.sales?.coverage.find((c) => c.month === month),
      gc = data.grn?.coverage.find((c) => c.month === month);
    const sr = allSales.filter((r) => r.month === month);
    const matched = sc?.hasQty && gc && sc.status === 'complete' && gc.status === 'complete';
    return {
      month,
      amount: sc ? sum(sr, 'amountMinor') / 100 : null,
      qty: sc?.hasQty ? sum(sr) : null,
      received: gc ? sum(allGrn.filter((r) => r.month === month)) : null,
      matched: !!matched,
      partial: [sc, gc].some((c) => c?.status === 'partial'),
    };
  };
  const series = months.map(point),
    last = series.at(-1),
    prev = point(previousMonth(to));
  const growthMetric = data.sales?.quantityOnly ? 'qty' : 'amount';
  const growth =
    data.sales?.coverage.find((c) => c.month === to)?.status === 'complete' &&
    data.sales?.coverage.find((c) => c.month === prev.month)?.status === 'complete' &&
    last[growthMetric] !== null &&
    prev[growthMetric] > 0
      ? (last[growthMetric] / prev[growthMetric] - 1) * 100
      : null;
  const settings = { ...DEFAULT_SETTINGS, ...data.settings };
  const products = new Map();
  for (const [list, k] of [
    [stock, 'stock'],
    [sold, 'sold'],
  ])
    for (const r of list) {
      if (!r.sku) continue;
      const p = products.get(r.sku) || {
        name: r.name || r.sku,
        sku: r.sku,
        stock: 0,
        sold: 0,
        report: r.report,
        dept: r.dept,
      };
      p[k] += r.qty;
      products.set(r.sku, p);
    }
  const available = !!base.date && !!base.end,
    values = coverValues(stock, sold);
  const top = [...products.values()]
    .filter((x) => x.sold > 0)
    .sort((a, b) => b.sold - a.sold)
    .slice(0, 10);
  const skus = !!(available && data.inventory?.sku && data.rolling?.sku);
  const slow = skus
    ? [...products.values()]
        .filter((x) => x.stock > 0 && x.sold <= 0)
        .sort((a, b) => b.stock - a.stock)
    : [];
  const cover = [];
  if (available)
    for (const [category, q] of groups(stock, 'report')) {
      if (q <= 0) continue;
      const n = sum(sold.filter((r) => r.report === category));
      cover.push({ category, stock: q, sold: n, days: n > 0 ? (q * 90) / n : null });
    }
  const bands = BANDS.map((k) => sum(ageing.filter((r) => r.ageBand === k)));
  return {
    ...base,
    from,
    to,
    months,
    stock,
    sold,
    ageing,
    sales,
    grn,
    allSales,
    allGrn,
    series,
    growth,
    bands,
    available,
    values,
    top,
    slow,
    skus,
    settings,
    products: [...products.values()],
    cover: cover.sort((a, b) => (b.days ?? -1) - (a.days ?? -1)),
  };
}
