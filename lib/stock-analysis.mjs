// Figures for the Stock analysis report. Everything here is calculated from the published
// Inventory, 90-day sales and Stock-with-Launch-Date uploads; nothing is estimated.
import { product, enrichRow, makeMatcher, matches, sum } from './insights.mjs';
import { BANDS } from './report-model.mjs';

const tidy = (s) =>
  String(s ?? '')
    .replace(/^\d{2,4}\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

export const COVER_BANDS = [
  ['d30', 'Up to 30 days'],
  ['d90', '31–90 days'],
  ['d180', '91–180 days'],
  ['over', 'Over 180 days'],
  ['none', 'No sales in 90 days'],
];

// Rows of the current inventory with the optional sub category, supplier and negative totals.
export function stockRows(inventory) {
  const hasSub = inventory.items.some((x) => x[8]);
  return inventory.items.map((x) => {
    const row = product(x);
    return {
      ...row,
      location: row.location || 'UNSPECIFIED',
      dept: row.dept || 'UNSPECIFIED',
      sub: tidy(hasSub ? x[8] : row.category) || 'UNSPECIFIED',
      supplier: tidy(x[9]),
      neg: x.length === 13 ? x[10] : Math.min(x[5], 0),
      negRows: x.length === 13 ? x[11] : x[5] < 0 ? 1 : 0,
    };
  });
}

// Reading the categories of thousands of rows is the slow part, so do it once per upload.
const cache = new WeakMap();
const once = (key, make) => cache.get(key) || (cache.set(key, make()), cache.get(key));
const inventoryRows = (inventory) => once(inventory.items, () => stockRows(inventory));
const soldRows = (rolling) => once(rolling.items, () => rolling.items.map(product));

// Totals per value of `key`, largest first. Shares use the positive totals only, so
// a group in negative balance cannot push another group above 100%.
export function ranked(rows, key) {
  const map = new Map();
  for (const r of rows) {
    const name = r[key] || 'UNSPECIFIED';
    const g = map.get(name) || { name, units: 0, neg: 0, negRows: 0 };
    g.units += r.qty;
    g.neg += r.neg;
    g.negRows += r.negRows;
    map.set(name, g);
  }
  const list = [...map.values()].sort((a, b) => b.units - a.units || a.name.localeCompare(b.name));
  const positive = list.reduce((n, g) => n + Math.max(g.units, 0), 0);
  for (const g of list) g.share = positive > 0 ? (Math.max(g.units, 0) * 100) / positive : 0;
  return list;
}

// The largest `limit` groups, with the rest added together.
export function topWithRest(list, limit, rest = 'All others') {
  const positive = list.filter((g) => g.units > 0);
  if (positive.length <= limit + 1) return positive;
  const tail = positive.slice(limit);
  return [
    ...positive.slice(0, limit),
    {
      name: rest,
      rest: true,
      units: tail.reduce((n, g) => n + g.units, 0),
      share: tail.reduce((n, g) => n + g.share, 0),
    },
  ];
}

// Sub category × location grid for the heat map.
export function heatGrid(rows, maxRows = 10, maxColumns = 8) {
  const subs = ranked(rows, 'sub').filter((g) => g.units > 0),
    places = ranked(rows, 'location').filter((g) => g.units > 0);
  const columns = places.slice(0, maxColumns).map((g) => g.name),
    other = places.length > maxColumns;
  const cells = new Map();
  for (const r of rows) {
    const col = columns.includes(r.location) ? r.location : 'OTHER';
    const key = r.sub + '\u0000' + col;
    cells.set(key, (cells.get(key) || 0) + r.qty);
  }
  const names = other ? [...columns, 'OTHER'] : columns;
  const lines = subs.slice(0, maxRows).map((g) => ({
    name: g.name,
    total: g.units,
    values: names.map((c) => cells.get(g.name + '\u0000' + c) || 0),
  }));
  return {
    columns: names,
    rows: lines,
    max: Math.max(0, ...lines.flatMap((l) => l.values)),
    hidden: Math.max(0, subs.length - maxRows),
  };
}

// How fast the products now in stock have been selling. Sales are matched by product code.
function movementOf(rows, rolling, location) {
  const sold = new Map();
  for (const r of soldRows(rolling)) {
    if (r.sku && matches(r.location, location)) sold.set(r.sku, (sold.get(r.sku) || 0) + r.qty);
  }
  const stock = new Map();
  let uncoded = 0;
  for (const r of rows)
    if (r.sku) stock.set(r.sku, (stock.get(r.sku) || 0) + r.qty);
    else uncoded += Math.max(r.qty, 0);
  const bands = Object.fromEntries(COVER_BANDS.map(([k]) => [k, { units: 0, styles: 0 }]));
  const band = new Map();
  let units = 0,
    soldUnits = 0;
  for (const [sku, qty] of stock) {
    if (qty <= 0) continue;
    const n = sold.get(sku) || 0;
    const days = n > 0 ? (qty * 90) / n : null;
    const key =
      days === null ? 'none' : days <= 30 ? 'd30' : days <= 90 ? 'd90' : days <= 180 ? 'd180' : 'over';
    bands[key].units += qty;
    bands[key].styles += 1;
    band.set(sku, key);
    units += qty;
    soldUnits += Math.max(n, 0);
  }
  // Share of each sub category's stock that sits in products with no sales.
  const subs = new Map();
  for (const r of rows) {
    if (!band.has(r.sku)) continue;
    const g = subs.get(r.sub) || { name: r.sub, units: 0, idle: 0 };
    g.units += r.qty;
    if (band.get(r.sku) === 'none') g.idle += r.qty;
    subs.set(r.sub, g);
  }
  return {
    sold,
    units,
    soldUnits,
    uncoded,
    bands,
    cover: soldUnits > 0 ? (units * 90) / soldUnits : null,
    sellThrough: units + soldUnits > 0 ? (soldUnits * 100) / (units + soldUnits) : null,
    bySub: [...subs.values()]
      .filter((g) => g.units > 0 && g.idle > 0)
      .map((g) => ({ ...g, share: Math.min(100, (g.idle * 100) / g.units) }))
      .sort((a, b) => b.idle - a.idle),
  };
}

function topStyles(rows, sold, limit = 10) {
  const map = new Map();
  for (const r of rows) {
    const key = r.sku || r.name;
    if (!key) continue;
    const s = map.get(key) || {
      code: r.sku,
      name: r.name || r.sku,
      sub: r.sub,
      units: 0,
      places: new Map(),
    };
    s.units += r.qty;
    s.places.set(r.location, (s.places.get(r.location) || 0) + r.qty);
    map.set(key, s);
  }
  return [...map.values()]
    .filter((s) => s.units > 0)
    .sort((a, b) => b.units - a.units || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ places, ...s }) => {
      const n = sold && s.code ? sold.get(s.code) || 0 : null;
      return {
        ...s,
        locations: [...places.values()].filter((v) => v > 0).length,
        sold: n,
        cover: n > 0 ? (s.units * 90) / n : null,
      };
    });
}

// Categories that are selling but have no line at all in the stock file.
export function missingCategories(data) {
  if (!data.inventory || !data.rolling?.items?.length) return [];
  const stock = new Set(inventoryRows(data.inventory).map((r) => r.report));
  const sold = new Map();
  for (const r of soldRows(data.rolling)) {
    if (r.report && r.report !== 'Other') sold.set(r.report, (sold.get(r.report) || 0) + r.qty);
  }
  return [...sold].filter(([c, q]) => q > 0 && !stock.has(c)).map(([c]) => c);
}

const count = (n) => Math.round(n).toLocaleString('en-US');
const pct = (n) => (n > 0 && n < 0.05 ? '<0.1' : n.toFixed(1)) + '%';

// Plain sentences, each one a direct reading of a figure above.
function findings(a) {
  const out = [];
  const add = (tone, title, text) => out.push({ tone, title, text });
  const [sub] = a.subs;
  if (sub && sub.units > 0) {
    add(
      'info',
      'Largest ' + a.subLabel.toLowerCase(),
      sub.name + ' holds ' + count(sub.units) + ' units, ' + pct(sub.share) + ' of the stock.',
    );
    const stocked = a.subs.filter((g) => g.units > 0);
    if (stocked.length > 4) {
      const top = stocked.slice(0, 4).reduce((n, g) => n + g.share, 0);
      add('info', 'Concentration', 'The four largest hold ' + pct(top) + ' of the stock.');
    }
  }
  const [place] = a.locations;
  if (place && place.units > 0) {
    let running = 0,
      needed = 0;
    for (const g of a.locations) {
      if (running >= 80) break;
      running += g.share;
      needed++;
    }
    const stocked = a.locations.filter((g) => g.units > 0).length;
    add(
      'info',
      'Where it sits',
      place.name +
        ' has the most, ' +
        count(place.units) +
        ' units (' +
        pct(place.share) +
        ').' +
        (stocked > 2 ? ' ' + needed + ' of ' + stocked + ' locations hold 80%.' : ''),
    );
  }
  const offer = a.price.find((g) => g.name === '50% Off');
  if (offer && offer.units > 0)
    add(
      'warning',
      'Discounted stock',
      count(offer.units) + ' units (' + pct(offer.share) + ') are in discounted departments.',
    );
  const idle = a.movement?.bands.none;
  if (idle && a.movement.units > 0)
    add(
      idle.units > a.movement.units * 0.25 ? 'serious' : 'warning',
      'Not selling',
      count(idle.units) +
        ' units (' +
        pct((idle.units * 100) / a.movement.units) +
        ') are in ' +
        count(idle.styles) +
        ' products with no sales in 90 days.',
    );
  if (a.kpis.negative < 0) {
    const worst = a.negative.locations[0];
    add(
      'critical',
      'Negative balances',
      count(-a.kpis.negative) +
        ' units below zero. Largest at ' +
        worst.name +
        ' (−' +
        count(-worst.neg) +
        '). Check these counts.',
    );
  }
  if (a.styles.length >= 10 && a.shareBase > 0) {
    const top = a.styles.reduce((n, s) => n + s.units, 0);
    add(
      'info',
      'Top 10 products',
      'They hold ' + count(top) + ' units, ' + pct((top * 100) / a.shareBase) + ' of the stock.',
    );
  }
  return out;
}

// `focus` narrows the report to one sub category or supplier; `f` are the dashboard filters.
export function analyseStock(data, f = {}, focus = {}) {
  if (!data?.inventory) return null;
  const inventory = data.inventory;
  const ok = makeMatcher(f);
  const all = inventoryRows(inventory);
  const rows = all.filter(
    (r) =>
      ok(r) && (!focus.sub || r.sub === focus.sub) && (!focus.supplier || r.supplier === focus.supplier),
  );
  const hasSub = inventory.items.some((x) => x[8]),
    hasSupplier = all.some((r) => r.supplier);
  const net = sum(rows),
    negative = sum(rows, 'neg');
  const subs = ranked(rows, 'sub'),
    locations = ranked(rows, 'location');
  const movement =
    inventory.sku && data.rolling?.sku && data.rolling.items?.length
      ? movementOf(rows, data.rolling, f.location)
      : null;
  const styles = topStyles(rows, movement?.sold);
  const products = new Set(rows.filter((r) => r.qty > 0).map((r) => r.sku || r.name).filter(Boolean));

  const negRows = rows.filter((r) => r.neg < 0);
  const negative_ = {
    locations: ranked(negRows, 'location')
      .filter((g) => g.neg < 0)
      .sort((a, b) => a.neg - b.neg),
    lines: [...negRows].sort((a, b) => a.neg - b.neg),
    rows: sum(rows, 'negRows'),
    units: negative,
  };

  // Ageing comes from its own upload, so only the categories in this stock file are used.
  let ageing = null;
  const snapshot = data.stockSnapshots?.[0];
  if (snapshot && !focus.sub && !focus.supplier) {
    const categories = new Set(all.map((r) => r.report));
    const list = (snapshot.rows || [])
      .map(enrichRow)
      .filter((r) => categories.has(r.report) && ok(r) && matches(r.ageBand, f.band));
    const total = sum(list);
    if (total > 0)
      ageing = {
        date: snapshot.date,
        total,
        bands: BANDS.map((name) => {
          const units = sum(list.filter((r) => r.ageBand === name));
          return { name, units, share: (Math.max(units, 0) * 100) / total };
        }),
      };
  }

  const out = {
    date: inventory.end,
    salesEnd: movement ? data.rolling.end : null,
    detailed: inventory.items.some((x) => x.length === 13),
    hasSub,
    hasSupplier,
    subLabel: hasSub ? 'Sub category' : 'Source category',
    empty: !rows.length,
    kpis: {
      net,
      positive: net - negative,
      negative,
      negativeRows: negative_.rows,
      subs: subs.filter((g) => g.units > 0).length,
      products: products.size,
      locations: locations.filter((g) => g.units > 0).length,
    },
    subs,
    locations,
    shareBase: subs.reduce((n, g) => n + Math.max(g.units, 0), 0),
    departments: ranked(rows, 'dept'),
    price: ranked(rows, 'price'),
    suppliers: hasSupplier ? ranked(rows, 'supplier') : [],
    heat: heatGrid(rows),
    styles,
    negative: negative_,
    movement,
    ageing,
    missing: missingCategories(data),
    rowCounts: inventory.rowCounts || null,
  };
  out.findings = findings(out);
  return out;
}
