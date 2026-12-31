import { CATEGORIES, canonicalCategory, ageingBand, mergedDepartment } from './report-model.mjs';
const norm = (v) =>
  String(v ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
const clean = (v) =>
  String(v ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 120);
function sourceLabel(name, code, width) {
  const label = clean(name),
    id = clean(code);
  if (!id || /^\d+[ -]/.test(label)) return label;
  return clean((/^\d+$/.test(id) ? id.padStart(width, '0') : id) + ' ' + label);
}
export function excelDate(value, date1904 = false) {
  if (value === undefined || value === null || String(value).trim() === '')
    throw Error('Date is blank.');
  if (typeof value === 'number' || /^\d{1,6}(\.\d+)?$/.test(String(value).trim())) {
    const n = Math.floor(Number(value));
    if (n < 0 || n > 2958465 || (!date1904 && n === 60)) throw Error('Invalid Excel serial date.');
    const epoch = date1904
      ? Date.UTC(1904, 0, 1)
      : n < 60
        ? Date.UTC(1899, 11, 31)
        : Date.UTC(1899, 11, 30);
    return new Date(epoch + n * 86400000).toISOString().slice(0, 10);
  }
  let s = String(value).trim().split(/[T ]/)[0].replace(/\//g, '-');
  let match = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) s = match[1] + '-' + match[2].padStart(2, '0') + '-' + match[3].padStart(2, '0');
  else {
    match = s.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
    if (match) s = match[3] + '-' + match[2].padStart(2, '0') + '-' + match[1].padStart(2, '0');
  }
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(s) ||
    !Number.isFinite(Date.parse(s)) ||
    new Date(s).toISOString().slice(0, 10) !== s
  )
    throw Error('Invalid date: ' + String(value));
  return s;
}
export const fields = {
  inventory: [
    'qty',
    'department',
    'category',
    'subCategory',
    'supplier',
    'location',
    'sku',
    'product',
    'value',
  ],
  stock: ['qty', 'category', 'department', 'location', 'itemCategory', 'launchDate'],
  stockCombined: ['qty','department','category','location','sku','product','value','launchDate','subCategory','supplier','itemCategory'],
  grn: [
    'qty',
    'returnQty',
    'transactionType',
    'category',
    'department',
    'departmentCode',
    'categoryCode',
    'location',
    'itemCategory',
    'purchaseDate',
  ],
  sales: [
    'sku',
    'product',
    'amount',
    'qty',
    'transactionType',
    'category',
    'department',
    'departmentCode',
    'categoryCode',
    'location',
    'itemCategory',
    'saleDate',
  ],
};
const aliases = {
  subCategory: [
    'subcategory',
    'subcategoryname',
    'subcat',
    'itemsubcategory',
    'productsubcategory',
    'itemsubcategoryname',
    'subcategory1',
    'itemcategory',
    'itemcategoryname',
  ],
  supplier: ['supplier', 'suppliername', 'vendor', 'vendorname', 'mainsupplier', 'suppliers'],
  sku: ['productcode', 'sku', 'itemcode'],
  product: ['product', 'productname', 'itemname'],
  value: ['sellingvalue', 'stockvalue'],
  amount: [
    'netamount',
    'salesamount',
    'saleamount',
    'netsales',
    'netvalue',
    'totalamount',
    'amount',
    'lineamount',
    'grossamount',
  ],
  saleDate: [
    'saledate',
    'salesdate',
    'invoicedate',
    'billdate',
    'transactiondate',
    'documentdate',
    'date',
  ],
  qty: [
    'qty',
    'quantity',
    'stock',
    'stockqty',
    'stockquantity',
    'stockonhand',
    'stockbalance',
    'balanceqty',
    'purchaseqty',
    'grnqty',
    'netqty',
    'saleqty',
    'salesqty',
    'soldqty',
    'soldquantity',
  ],
  returnQty: ['returnqty', 'supplierreturnqty', 'returnquantity'],
  transactionType: [
    'transactiontype',
    'purchasetype',
    'salestype',
    'saletype',
    'documenttype',
    'billtype',
    'trantype',
    'type',
  ],
  departmentCode: ['departmentcode', 'deptcode'],
  categoryCode: ['categorycode', 'itemcategorycode', 'productcategorycode'],
  category: [
    'category',
    'categoryname',
    'itemcategory',
    'productcategory',
    'categorydescription',
    'group',
    'groupname',
  ],
  department: ['department', 'departmentname', 'dept', 'departmentdescription'],
  location: ['location', 'locationname', 'warehousename', 'warehouse', 'branch', 'outlet'],
  itemCategory: [
    'itemcategory',
    'itemcategoryname',
    'subcategory',
    'subcategory1',
    'productsubcategory',
  ],
  launchDate: ['launchdate', 'launchedon', 'productlaunchdate', 'dateoflaunch'],
  purchaseDate: [
    'purchasedate',
    'grndate',
    'transactiondate',
    'documentdate',
    'date',
    'invoicedate',
  ],
};
export function suggestMapping(headers, type) {
  const key = (v) => norm(v).replace(/[^a-z0-9]/g, '');
  const found = Object.fromEntries(
    fields[type].map((f) => {
      const ix =
        f === 'amount'
          ? aliases[f].map((a) => headers.findIndex((h) => key(h) === a)).find((n) => n >= 0)
          : headers.findIndex((h) => aliases[f].includes(key(h)));
      return [f, ix ?? -1];
    }),
  );
  // One column cannot be both the category and the sub category.
  if (found.subCategory >= 0 && found.subCategory === found.category) found.subCategory = -1;
  return found;
}
export function parseCategoryMap(text) {
  const out = new Map();
  for (const line of String(text || '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const split = line.split('|');
    if (split.length !== 2 || !split[0].trim())
      throw Error('Category mappings must be Source | Target, one per line.');
    const c = canonicalCategory(split[1]);
    if (!CATEGORIES.includes(c) && c !== 'Other')
      throw Error('Unknown target category: ' + split[1]);
    out.set(norm(split[0]), c);
  }
  return out;
}
export function toCategory(v, map) {
  const value = clean(v),
    explicit = map.get(norm(value));
  if (explicit) return explicit;
  const withoutCode = value.replace(/^\d{2,8}[\s_-]+/, '');
  const c = canonicalCategory(withoutCode);
  return CATEGORIES.includes(c) ? c : 'Other';
}
// GRN category report templates: 01 product categories, 08 Mens Wear and
// 13 Scylla apparel. The uploaded 2026 purchase data and the reference reports
// use these groups. Preserve other departments in Other (never drop their Qty).
export function toGrnCategory(v, department, map) {
  const explicit = map.get(norm(v));
  if (explicit) return explicit;
  const d = norm(department).replace(/^\d{2,8}[\s_-]+/, '');
  const c = norm(v).replace(/^\d{2,8}[\s_-]+/, '');
  if (d === 'mens wear') return 'RBL Mens Wear';
  if (d === 'scylla zellus') return c === 'sz accessories' ? 'Other' : 'SCY Scylla';
  if (d === 'ladies wear') return toCategory(v, map);
  if (
    /^(50% off|70% off|core products|accessories|kids wear|naked friday|shoes and handbags|b1 g1 promo|sale items|kf - flat price|rb - flat price|sz - flat price)/.test(
      d,
    )
  )
    return 'Other';
  return toCategory(v, map);
}
const int = (v, blankZero = false) => {
  if (v === null || v === undefined || String(v).trim() === '') {
    if (blankZero) return 0;
    throw Error('Quantity is blank.');
  }
  const x = typeof v === 'number' ? v : Number(String(v).trim().replace(/,/g, ''));
  if (!Number.isSafeInteger(x)) throw Error('Quantity must be a whole number.');
  return x;
};
// Store monetary values in integer cents: full line amount, not price * quantity.
export function moneyMinor(v) {
  const raw = String(v ?? '')
    .trim()
    .replace(/,/g, '')
    .replace(/^\((.*)\)$/, '-$1');
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(raw)) throw Error('Full sales amount is blank or invalid.');
  const n = Number(raw),
    c = Math.round(Math.abs(n) * 100 + 1e-7) * Math.sign(n);
  if (!Number.isSafeInteger(c)) throw Error('Sales amount exceeds safe range.');
  return c;
}
const mlabel = (s) => excelDate(s + '-01').slice(0, 7);
function monthList(start, end) {
  start = mlabel(start);
  end = mlabel(end);
  if (start > end) throw Error('Invalid GRN month period.');
  let [y, m] = start.split('-').map(Number);
  const result = [];
  while (true) {
    const x = y + '-' + String(m).padStart(2, '0');
    if (x > end) break;
    result.push(x);
    if (result.length > 36) throw Error('Upload at most 36 months at a time.');
    if (++m === 13) {
      m = 1;
      y++;
    }
  }
  return result;
}
export function createImportAccumulator({
  type,
  mapping,
  headerRow,
  date,
  from,
  to,
  through,
  categoryMap,
  locationFilter,
  excludeDepartments,
  returnTypes,
  date1904 = false,
}) {
  const combined = type === 'stockCombined',
    inventory = type === 'inventory' || combined,
    detail = new Map(),
    productAgeing = new Map(),
    // Source rows by sign, so a stock report can be reconciled with its export.
    rowCounts = { positive: 0, negative: 0, zero: 0 };
  if (inventory) type = 'stock';
  if (combined) {
    const required=['qty','department','category','location','sku','product','value','launchDate'];
    for(const f of required) if(!Number.isInteger(mapping[f])||mapping[f]<0) throw Error('Combined stock report requires: '+f+'. Export a stock report with launch dates and product details.');
    if(new Set(required.map(f=>mapping[f])).size!==required.length) throw Error('Map each required field to a different Excel column.');
  }
  const end =
    type === 'sales'
      ? through || new Date(Date.UTC(+to.slice(0, 4), +to.slice(5), 0)).toISOString().slice(0, 10)
      : null;
  const ago = (n) => new Date(Date.parse(end) - 86400000 * n).toISOString().slice(0, 10);
  const first = end && ago(89),
    recent = end && ago(29);
  if (!fields[type]) throw Error('Invalid report type.');
  for (const f of [
    type === 'sales' ? 'amount' : 'qty',
    'category',
    'department',
    inventory
      ? 'qty'
      : type === 'stock'
        ? 'launchDate'
        : type === 'sales'
          ? 'saleDate'
          : 'purchaseDate',
  ])
    if (!Number.isInteger(mapping[f]) || mapping[f] < 0) throw Error('Map required field: ' + f);
  if (
    type === 'grn' &&
    mapping.returnQty >= 0 &&
    mapping.transactionType >= 0 &&
    returnTypes?.trim()
  )
    throw Error(
      'Choose either return quantity subtraction or transaction-type return signing, not both.',
    );
  const map = parseCategoryMap(categoryMap),
    excluded = new Set(
      String(excludeDepartments || '')
        .split('\n')
        .map(norm)
        .filter(Boolean),
    ),
    returns = new Set(
      String(returnTypes || '')
        .split('\n')
        .map(norm)
        .filter(Boolean),
    );
  const location = norm(locationFilter);
  if (location && !(mapping.location >= 0))
    throw Error('Location filter requires a location column.');
  let coverage = [],
    asOf;
  if (type === 'stock') asOf = excelDate(date);
  else {
    coverage = monthList(from, to).map((month) => ({ month, status: 'complete' }));
    if (through) {
      const d = excelDate(through);
      if (d.slice(0, 7) !== to)
        throw Error('Partial-through date must be in the final selected month.');
      coverage.at(-1).status = 'partial';
      coverage.at(-1).through = d;
    }
  }
  const hasQty = type !== 'sales' || mapping.qty >= 0;
  if (type === 'sales')
    coverage.forEach((c) => {
      c.hasQty = hasQty;
      if (hasQty) c.dailyQty = true;
    });
  if (type === 'grn') coverage.forEach(c => { c.dailyQty = true; });
  const months = new Set(coverage.map((c) => c.month)),
    observedMonths = new Set(),
    rows = new Map(),
    unknown = new Map(),
    errors = [],
    lastDay = {},
    stats = {
      read: 0,
      included: 0,
      skipped: 0,
      total: 0,
      amountMinor: 0,
      hasQty,
      notLaunched: 0,
      unknownQty: 0,
      mergedQty: 0,
      returnQty: 0,
    };
  const pick = (r, f) => (mapping[f] >= 0 ? r[mapping[f]] : undefined);
  return {
    add(row, n) {
      if (n <= headerRow || !row.some((v) => v !== undefined && String(v).trim() !== '')) return;
      stats.read++;
      try {
        const sourceDept = clean(pick(row, 'department'));
        const catRaw = pick(row, 'category');
        // Raysoft exports end with a summary row (A = Total, empty
        // dimensions and transaction/launch date). Never aggregate its Qty.
        // Keep strict validation for ordinary incomplete transaction rows.
        const explicitTotal = /^(total|grand total|sub total|subtotal)$/.test(norm(row[0]));
        const sourceDate = pick(
          row,
          type === 'stock' ? 'launchDate' : type === 'sales' ? 'saleDate' : 'purchaseDate',
        );
        const footerDate =
          !clean(sourceDate) || (type === 'sales' && mapping.saleDate === 0 && explicitTotal);
        if (
          explicitTotal &&
          !sourceDept &&
          !clean(catRaw) &&
          !clean(pick(row, 'location')) &&
          footerDate
        ) {
          stats.skipped++;
          stats.summaryRowsSkipped = (stats.summaryRowsSkipped || 0) + 1;
          return;
        }
        // Ignore repeated header rows only if quantity and date are both column header text.
        if (norm(pick(row, 'qty')) === 'qty' || norm(pick(row, 'qty')) === 'quantity')
          throw Error('Repeated header / invalid quantity; select a clean data sheet.');
        if (
          excluded.has(norm(sourceDept)) ||
          (location && norm(pick(row, 'location')) !== location)
        ) {
          stats.skipped++;
          return;
        }
        if (!sourceDept || !clean(catRaw)) throw Error('Category or department is blank.');
        let qty = hasQty ? int(pick(row, 'qty')) : 0,
          amountMinor = type === 'sales' ? moneyMinor(pick(row, 'amount')) : 0,
          period,
          band,
          day,
          returned = 0;
        if (type === 'stock') {
          band = inventory && !combined ? null : ageingBand(excelDate(pick(row, 'launchDate'), date1904), asOf);
        } else {
          const d = excelDate(pick(row, type === 'sales' ? 'saleDate' : 'purchaseDate'), date1904);
          day = d;
          period = d.slice(0, 7);
          if (!months.has(period) || (through && period === to && d > excelDate(through))) {
            stats.skipped++;
            return;
          }
          // Supplier returns (GRN only): a return column, return transaction
          // types, or negative lines in an already-net quantity column.
          if (type === 'grn' && mapping.returnQty >= 0) {
            const column = Math.abs(int(pick(row, 'returnQty'), true));
            returned = column + Math.max(0, -qty);
            qty -= column;
          } else if (
            mapping.transactionType >= 0 &&
            returns.has(norm(pick(row, 'transactionType')))
          ) {
            qty = -Math.abs(qty);
            amountMinor = -Math.abs(amountMinor);
            if (type === 'grn') returned = -qty;
          } else if (type === 'grn') returned = Math.max(0, -qty);
        }
        if (type !== 'stock') {
          observedMonths.add(period);
          if (!(lastDay[period] >= day)) lastDay[period] = day;
        }
        const category =
            type !== 'stock'
              ? toGrnCategory(catRaw, sourceDept, map)
              : stockCategory(catRaw, sourceDept, map),
          department = mergedDepartment(sourceDept),
          loc = clean(pick(row, 'location')) || 'Unspecified',
          itemCategory = clean(pick(row, combined&&mapping.subCategory>=0?'subCategory':'itemCategory')) || 'Unspecified';
        if (combined && qty!==0 && ['sku','product','location'].some(f=>!clean(pick(row,f)))) throw Error('Product code, name and location are required for nonzero stock.');
        if (inventory || (type === 'sales' && hasQty && day >= first)) {
          const dim = [
            sourceDept,
            clean(catRaw),
            loc,
            clean(pick(row, 'sku')),
            clean(pick(row, 'product')),
          ];
          const extraDim = inventory
            ? [clean(pick(row, 'subCategory')), clean(pick(row, 'supplier'))]
            : [];
          const id = JSON.stringify([...dim, ...extraDim]);
          const val = inventory
            ? mapping.value >= 0
              ? moneyMinor(pick(row, 'value'))
              : 0
            : day >= recent
              ? qty
              : 0;
          // 8th element: product category, resolved the same way for stock and
          // sales so that cover days compare like with like.
          // Inventory only, from the 9th: sub category, supplier, total of the negative
          // rows, number of negative rows, number of positive rows.
          const entry = detail.get(id) || [
            ...dim,
            0,
            0,
            stockCategory(catRaw, sourceDept, map),
            ...(inventory ? [...extraDim, 0, 0, 0] : []),
          ];
          entry[5] += qty;
          entry[6] += val;
          if (inventory) {
            if (qty < 0) {
              entry[10] += qty;
              entry[11] += 1;
              rowCounts.negative++;
            } else if (qty > 0) {
              entry[12] += 1;
              rowCounts.positive++;
            } else rowCounts.zero++;
          }
          detail.set(id, entry);
        }
        const out = {
          category,
          department,
          location: loc,
          itemCategory,
          ...(type === 'stock'
            ? { ageBand: band, sourceCategory: clean(catRaw) }
            : {
                month: period,
                sourceDepartment: sourceLabel(sourceDept, pick(row, 'departmentCode'), 2),
                sourceCategory: sourceLabel(catRaw, pick(row, 'categoryCode'), 4),
              }),
        };
        if(combined&&qty!==0){
          const productKey=[category,department,loc,itemCategory,clean(catRaw),band,clean(pick(row,'sku')),clean(pick(row,'product'))];
          const k=JSON.stringify(productKey);
          const entry=productAgeing.get(k)||[...productKey,0];
          entry[8]+=qty;
          productAgeing.set(k,entry);
        }
        const key = JSON.stringify(out);
        if (!rows.has(key))
          rows.set(key, { ...out, qty: 0, ...(type === 'sales' ? { amountMinor: 0 } : {}), ...((type === 'grn' || (type === 'sales' && hasQty)) ? { days: Array(31).fill(0) } : {}) });
        rows.get(key).qty += qty;
        if (type === 'grn' || (type === 'sales' && hasQty)) rows.get(key).days[Number(day.slice(-2))-1] += qty;
        if (returned) {
          rows.get(key).returnQty = (rows.get(key).returnQty || 0) + returned;
          stats.returnQty += returned;
        }
        if (type === 'sales') {
          rows.get(key).amountMinor += amountMinor;
          stats.amountMinor += amountMinor;
        }
        stats.included++;
        stats.total += qty;
        if (band === 'Not Launched') stats.notLaunched += qty;
        if (category === 'Other') {
          stats.unknownQty += qty;
          const k = clean(catRaw);
          if (unknown.has(k) || unknown.size < 1000)
            unknown.set(k, (unknown.get(k) || 0) + (type === 'sales' ? amountMinor : qty));
        }
        if (department === '50% OFF' && norm(sourceDept) !== '50% off') stats.mergedQty += qty;
      } catch (e) {
        if (errors.length < 30) errors.push('Row ' + n + ': ' + e.message);
        stats.invalid = (stats.invalid || 0) + 1;
      }
    },
    finish() {
      if (stats.invalid)
        throw Error(stats.invalid + ' invalid row(s). ' + errors.slice(0, 5).join(' • '));
      if (!stats.included)
        throw Error(
          'No matching data rows. Check worksheet, date range, column mapping and filters.',
        );
      if (rows.size > 200000 || productAgeing.size > 200000)
        throw Error(
          'Too many distinct report groups; use a summarized source or reduce optional dimensions.',
        );
      if (type !== 'stock') {
        stats.unobservedMonths = coverage
          .filter((c) => !observedMonths.has(c.month))
          .map((c) => c.month);
        coverage = coverage.filter((c) => observedMonths.has(c.month));
        if (type === 'grn') coverage = coverage.map((c) => ({ ...c, returns: true }));
        stats.lastDay = lastDay;
      }
      const rolling =
        end &&
        hasQty &&
        from + '-01' <= first &&
        coverage.some((c) => c.month === to) &&
        !stats.unobservedMonths.some((m) => m >= first.slice(0, 7));
      const extra =
        inventory || rolling
          ? {
              end: end || asOf,
              sku: mapping.sku >= 0,
              value: inventory && mapping.value >= 0,
              // Rows that net to zero are kept when they hide a negative balance.
              items: [...detail.values()].filter((x) => x[5] || x[6] || (inventory && x[10])),
              ...(inventory ? { rowCounts } : {}),
            }
          : undefined;
      return {
        type: combined ? 'stockCombined' : inventory ? 'inventory' : type,
        extra,
        ...(combined?{productAgeing:[...productAgeing.values()].filter(x=>x[8]!==0)}:{}),
        date: asOf,
        coverage,
        rows: [...rows.values()].filter(
          (r) =>
            r.qty !== 0 || r.returnQty || (r.amountMinor !== undefined && r.amountMinor !== 0) || r.days?.some(q=>q!==0),
        ),
        stats,
        unknown: [...unknown].sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 30),
      };
    },
  };
}

// The launch-date workbook has no department or category codes.
export function stockCategory(raw, dept, map = new Map()) {
  const override = map.get(norm(raw));
  if (override) return override;
  const d = norm(dept).replace(/^\d+ /, ''),
    c = norm(raw).replace(/^\d+ /, '');
  if (c === 'shirts' && d === 'b2 g2 promo') return 'RBL Mens Wear';
  if (c === 'evening seperates' || c === 'evening separates') return 'Evening Wear';
  if (/^(mens wear|rb - flat price)$| - rbl$/.test(d) || /^rbl (bags|accessories)$/.test(c))
    return 'RBL Mens Wear';
  if (/^(scylla zellus|sz - flat price)$| - (scylla|sz)$/.test(d) || c === 'scylla accessories')
    return 'SCY Scylla';
  return toCategory(c.replace(/^core /, ''), map);
}
