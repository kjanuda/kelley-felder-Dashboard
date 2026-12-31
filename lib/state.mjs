import { CATEGORIES, BANDS, ageingBand, mergedDepartment } from './report-model.mjs';
export const STOCK_HISTORY_DAYS = 7,
  GRN_HISTORY_MONTHS = 36,
  SALES_HISTORY_MONTHS = 36,
  INVENTORY_HISTORY_POINTS = 36,
  UPLOAD_HISTORY_ENTRIES = 200,
  MAX_JSON = 24 * 1024 * 1024,
  MAX_TRANSFER = 3 * 1024 * 1024;
const emptyMonthly = () => ({ coverage: [], rows: [], updatedAt: null });
export const emptyState = () => ({
  version: 0,
  updatedAt: null,
  stockSnapshots: [],
  grn: emptyMonthly(),
  sales: emptyMonthly(),
});
const date = (s) =>
  typeof s === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(Date.parse(s)) &&
  new Date(s).toISOString().slice(0, 10) === s;
const month = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
const string = (v, k) => {
  if (typeof v !== 'string' || !v.trim() || v.length > 120) throw Error('Invalid ' + k);
  return v.trim();
};
export const DEFAULT_SETTINGS = {
  low: 15,
  high: 180,
  drop: 20,
  lowStock: 5,
  slowDays: 180,
  agedUnits: 0,
  notLaunchedUnits: 0,
};
const OPTIONAL_SETTINGS = { lowStock: 0, slowDays: 1, agedUnits: 0, notLaunchedUnits: 0 };
export function validateImport(input) {
  if (input?.type === 'stockCombined') {
    const inventory = validateImport({...input,type:'inventory'});
    const ageing = validateImport({...input,type:'stock',extra:undefined});
    if (!inventory.extra.sku || !inventory.extra.value) throw Error('Combined stock requires product codes and selling value.');
    // Verify not just the grand total, but the same report category, source
    // department/category and location after applying existing promo grouping.
    const tally=new Map();
    const add=(key,qty)=>{const id=JSON.stringify(key);const n=(tally.get(id)||0)+qty;if(!Number.isSafeInteger(n))throw Error('Stock total exceeds safe integer range.');tally.set(id,n);};
    for(const x of inventory.extra.items){
      if(x[5]!==0&&(!x[3].trim()||!x[4].trim()||!x[2].trim()))throw Error('Combined stock requires product details and location.');
      add([x[7],mergedDepartment(x[0]),x[1],x[2]],x[5]);
    }
    for(const r of ageing.rows)add([r.category,r.department,r.sourceCategory,r.location],-r.qty);
    if([...tally.values()].some(n=>n!==0))throw Error('Inventory and stock ageing quantities do not reconcile by department, category and location.');
    // Older clients may publish aggregate-only stock. New combined imports
    // retain compact product ageing records, independently reconciled to both summaries.
    let productAgeing;
    if(input.productAgeing!==undefined){
      if(!Array.isArray(input.productAgeing)||input.productAgeing.length>200000)throw Error('Invalid product ageing summary.');
      const bands=new Map(),products=new Map(),detail=new Map();
      const count=(map,key,qty)=>{const k=JSON.stringify(key),n=(map.get(k)||0)+qty;if(!Number.isSafeInteger(n))throw Error('Product ageing total exceeds safe integer range.');map.set(k,n);};
      for(const r of ageing.rows)count(bands,[r.category,r.department,r.location,r.itemCategory,r.sourceCategory,r.ageBand],r.qty);
      for(const x of inventory.extra.items)count(products,[x[7],mergedDepartment(x[0]),x[2],x[1],x[3],x[4]],x[5]);
      for(const x of input.productAgeing){
        if(!Array.isArray(x)||x.length!==9||!Number.isSafeInteger(x[8]))throw Error('Invalid product ageing row.');
        const row=x.slice(0,8).map((v,i)=>string(v,'product ageing field '+i));
        if(![...CATEGORIES,'Other'].includes(row[0])||!BANDS.includes(row[5]))throw Error('Invalid product ageing category or period.');
        count(bands,row.slice(0,6),-x[8]);
        count(products,[row[0],row[1],row[2],row[4],row[6],row[7]],-x[8]);
        count(detail,row,x[8]);
      }
      if([...bands.values(),...products.values()].some(n=>n!==0))throw Error('Product ageing quantities do not reconcile with stock and inventory.');
      productAgeing=[...detail].filter(([,q])=>q!==0).map(([k,q])=>[...JSON.parse(k),q]);
    }
    return {...ageing,type:'stockCombined',extra:inventory.extra,...(productAgeing!==undefined?{productAgeing}:{})};
  }

  if (input?.type === 'settings') {
    const { low, high, drop } = input;
    if (
      ![low, high, drop].every(Number.isSafeInteger) ||
      low <= 0 ||
      high <= low ||
      high > 5000 ||
      drop < 1 ||
      drop > 100
    )
      throw Error('Invalid alert thresholds.');
    const optional = {};
    for (const [key, min] of Object.entries(OPTIONAL_SETTINGS)) {
      if (input[key] === undefined) continue;
      if (!Number.isSafeInteger(input[key]) || input[key] < min || input[key] > 10_000_000)
        throw Error('Invalid alert thresholds.');
      optional[key] = input[key];
    }
    return { type: 'settings', low, high, drop, ...optional };
  }
  let extra;
  if (input?.extra) {
    const { end, items, sku, value, rowCounts } = input.extra;
    if (
      !date(end) ||
      !Array.isArray(items) ||
      items.length > 200000 ||
      !['sales', 'inventory'].includes(input.type)
    )
      throw Error('Invalid product summary.');
    let sum = 0;
    for (const x of items) {
      if (
        !Array.isArray(x) ||
        (x.length !== 7 && x.length !== 8 && x.length !== 13) ||
        x.slice(0, 5).some((v) => typeof v !== 'string' || v.length > 120) ||
        !x.slice(5, 7).every(Number.isSafeInteger) ||
        (x.length >= 8 && (typeof x[7] !== 'string' || x[7].length > 120)) ||
        (x.length === 13 &&
          (x.slice(8, 10).some((v) => typeof v !== 'string' || v.length > 120) ||
            !x.slice(10, 13).every(Number.isSafeInteger) ||
            x[10] > 0 ||
            x[11] < 0 ||
            x[12] < 0))
      )
        throw Error('Invalid product data.');
      sum += x[5];
    }
    extra = { end, items, sku: !!sku, value: !!value };
    if (rowCounts) {
      const counts = ['positive', 'negative', 'zero'].map((k) => rowCounts[k]);
      if (!counts.every((n) => Number.isSafeInteger(n) && n >= 0))
        throw Error('Invalid product summary.');
      extra.rowCounts = { positive: counts[0], negative: counts[1], zero: counts[2] };
    }
    if (input.type === 'inventory') {
      if (input.date !== end || sum !== input.expectedTotal || !Number.isSafeInteger(sum))
        throw Error('Inventory quantity mismatch.');
      return { type: 'inventory', extra, total: sum };
    }
  }
  if (
    !input ||
    !['stock', 'grn', 'sales'].includes(input.type) ||
    !Array.isArray(input.rows) ||
    input.rows.length > 200000
  )
    throw Error('Invalid report payload.');
  if (input.type === 'stock' && !date(input.date)) throw Error('Invalid stock date.');
  const isMonthly = input.type !== 'stock',
    isSales = input.type === 'sales',
    coverage = isMonthly ? input.coverage : null;
  if (isMonthly && (!Array.isArray(coverage) || coverage.length < 1 || coverage.length > 36))
    throw Error('Invalid monthly coverage.');
  const seenMonths = new Map(),
    verifiedCoverage = [];
  for (const c of coverage || []) {
    if (!month(c.month) || seenMonths.has(c.month) || !['complete', 'partial'].includes(c.status))
      throw Error('Invalid or duplicate month coverage.');
    const item = { month: c.month, status: c.status };
    if (c.status === 'partial') {
      if (!date(c.through) || c.through.slice(0, 7) !== c.month)
        throw Error('Invalid partial month date.');
      item.through = c.through;
    }
    if (isSales) {
      if (typeof c.hasQty !== 'boolean') throw Error('Sales quantity mapping must be confirmed.');
      item.hasQty = c.hasQty;
      if (c.dailyQty === true && c.hasQty) item.dailyQty = true;
    }
    if (input.type === 'grn') {
      if (c.returns === true) item.returns = true;
      if (c.dailyQty === true) item.dailyQty = true;
    }
    seenMonths.set(c.month, item);
    verifiedCoverage.push(item);
  }
  const keys = new Map();
  let total = 0,
    amountMinor = 0;
  for (const r of input.rows) {
    const category = string(r.category, 'category');
    if (!CATEGORIES.includes(category) && category !== 'Other') throw Error('Unknown category.');
    const row = {
      category,
      department: string(r.department, 'department'),
      location: string(r.location, 'location'),
      itemCategory: string(r.itemCategory, 'item category'),
    };
    if (input.type === 'stock') {
      if (!BANDS.includes(r.ageBand)) throw Error('Invalid ageing band.');
      row.ageBand = r.ageBand;
      if(r.launchMonth!==undefined) {
        if (r.launchMonth==='not-launched') {
          if(r.ageBand!=='Not Launched') throw Error('Invalid not-launched group.');
        } else {
          if(!month(r.launchMonth)||r.launchMonth>input.date.slice(0,7)||r.ageBand==='Not Launched') throw Error('Invalid launch month.');
          const [y,m]=r.launchMonth.split('-').map(Number);
          const last=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);
          const oldest=BANDS.indexOf(ageingBand(r.launchMonth+'-01',input.date));
          const youngest=BANDS.indexOf(ageingBand(last>input.date?input.date:last,input.date));
          const bandIndex=BANDS.indexOf(r.ageBand);
          if(bandIndex<youngest||bandIndex>oldest) throw Error('Launch month does not match ageing band.');
        }
        row.launchMonth=r.launchMonth;
      }
      if (r.sourceCategory) row.sourceCategory = string(r.sourceCategory, 'source category');
    } else {
      if (!seenMonths.has(r.month)) throw Error('Row falls outside selected coverage.');
      row.month = r.month;
      if (r.sourceDepartment !== undefined || r.sourceCategory !== undefined) {
        row.sourceDepartment = string(r.sourceDepartment, 'source department');
        row.sourceCategory = string(r.sourceCategory, 'source category');
      }
    }
    if (!Number.isSafeInteger(r.qty)) throw Error('Invalid quantity.');
    if (
      isSales &&
      (!Number.isSafeInteger(r.amountMinor) || (!seenMonths.get(r.month).hasQty && r.qty !== 0))
    )
      throw Error('Invalid sales amount or quantity.');
    const k = JSON.stringify(row);
    if (!keys.has(k)) keys.set(k, { ...row, qty: 0, ...(isSales ? { amountMinor: 0 } : {}) });
    const aggregate = keys.get(k);
    if (isMonthly && seenMonths.get(r.month).dailyQty) {
      const c = seenMonths.get(r.month);
      const last = c.status === 'partial' ? Number(c.through.slice(-2)) : new Date(Date.UTC(+r.month.slice(0,4),+r.month.slice(5),0)).getUTCDate();
      if (!Array.isArray(r.days) || r.days.length !== 31 || r.days.some((q,i)=>!Number.isSafeInteger(q) || (i>=last && q!==0)) || r.days.reduce((a,b)=>a+b,0)!==r.qty)
        throw Error('Daily quantities do not reconcile with monthly quantity.');
      aggregate.days ||= Array(31).fill(0);
      for (let i=0;i<31;i++) {
        aggregate.days[i] += r.days[i];
        if (!Number.isSafeInteger(aggregate.days[i])) throw Error('Daily quantity exceeds safe integer range.');
      }
    }
    aggregate.qty += r.qty;
    if (input.type === 'grn' && r.returnQty !== undefined) {
      if (!Number.isSafeInteger(r.returnQty) || r.returnQty < 0)
        throw Error('Invalid supplier return quantity.');
      if (r.returnQty) aggregate.returnQty = (aggregate.returnQty || 0) + r.returnQty;
    }
    total += r.qty;
    if (isSales) {
      aggregate.amountMinor += r.amountMinor;
      amountMinor += r.amountMinor;
    }
    if (
      ![total, aggregate.qty, amountMinor, aggregate.amountMinor ?? 0].every(Number.isSafeInteger)
    )
      throw Error('Report total exceeds safe integer range.');
  }
  if (!Number.isSafeInteger(input.expectedTotal) || total !== input.expectedTotal)
    throw Error('Preview total does not match submitted data.');
  if (
    isSales &&
    (!Number.isSafeInteger(input.expectedAmountMinor) || amountMinor !== input.expectedAmountMinor)
  )
    throw Error('Preview sales amount does not match submitted data.');
  return {
    type: input.type,
    extra,
    date: input.date,
    coverage: verifiedCoverage,
    rows: [...keys.values()].filter(
      (r) => r.qty !== 0 || r.returnQty || (r.amountMinor !== undefined && r.amountMinor !== 0) || r.days?.some(q=>q!==0),
    ),
    total,
    ...(isSales ? { amountMinor } : {}),
  };
}
// A month that has not ended yet cannot be published as complete: averages,
// growth and cover calculations would all be wrong.
export function assertMonthsEnded(imported, now = new Date()) {
  if (!['sales', 'grn'].includes(imported?.type)) return;
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  const thisMonth = today.slice(0, 7);
  const lastDay = new Date(Date.UTC(+today.slice(0, 4), +today.slice(5, 7), 0))
    .toISOString()
    .slice(0, 10);
  for (const c of imported.coverage) {
    if (c.month > thisMonth) throw Error(c.month + ' is in the future. Check the month range.');
    if (c.month === thisMonth && c.status === 'complete' && today < lastDay)
      throw Error(
        c.month + ' has not ended yet. Set "Partial final month through" to the last date in the file.',
      );
    if (c.through && c.through > today)
      throw Error('The partial-through date ' + c.through + ' is in the future.');
  }
}
// Upload-log details supplied by the admin browser. Never required.
export function validateMeta(meta) {
  if (!meta || typeof meta !== 'object') return null;
  const text = (v) => (typeof v === 'string' ? v.replace(/[\x00-\x1f]/g, '').slice(0, 160) : '');
  const count = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
  return {
    fileName: text(meta.fileName),
    sha256: /^[a-f0-9]{64}$/.test(meta.sha256) ? meta.sha256 : '',
    rows: count(meta.rows),
    skipped: count(meta.skipped),
  };
}
function logEntry(imported, meta, now, version) {
  const months = (imported.coverage || []).map((c) => c.month).sort();
  return {
    at: now,
    version,
    type: imported.type,
    period:
      imported.type === 'inventory'
        ? imported.extra.end
        : ['stock','stockCombined'].includes(imported.type)
          ? imported.date
          : months.length
            ? months[0] + (months.length > 1 ? ' to ' + months.at(-1) : '')
            : '',
    ...(imported.type === 'settings' ? {} : { total: imported.total }),
    ...(imported.type === 'sales' ? { amountMinor: imported.amountMinor } : {}),
    ...(meta || {}),
  };
}
const inventoryPoint = (inventory) => ({
  date: inventory.end,
  total: inventory.items.reduce((n, x) => n + x[5], 0),
  ...(inventory.value ? { valueMinor: inventory.items.reduce((n, x) => n + x[6], 0) } : {}),
});
export class StockSnapshotDateError extends Error {}
export function assertCombinedStockDate(imported,state) {
  if(imported?.type!=='stockCombined')return;
  const newest=[state?.inventory?.end,...(state?.stockSnapshots||[]).map(s=>s.date)].filter(Boolean).sort().at(-1);
  if(newest&&imported.date<newest)throw new StockSnapshotDateError('Combined stock snapshot is older than the latest published stock ('+newest+'). Select a current source file and actual snapshot date.');
}
export function mergeState(state, imported, now = new Date().toISOString(), meta = null) {
  assertCombinedStockDate(imported,state);
  const next = { ...state, version: state.version + 1, updatedAt: now };
  next.history = [
    logEntry(imported, meta, now, next.version),
    ...(state.history || []),
  ].slice(0, UPLOAD_HISTORY_ENTRIES);
  if (imported.type === 'settings') return { ...next, settings: imported };
  if (['inventory','stockCombined'].includes(imported.type)) {
    const points = new Map((state.inventoryHistory || []).map((p) => [p.date, p]));
    for (const inventory of [state.inventory, imported.extra])
      if (inventory) points.set(inventory.end, inventoryPoint(inventory));
    next.inventory = imported.extra;
    next.inventoryHistory = [...points.values()]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-INVENTORY_HISTORY_POINTS);
    if(imported.type==='inventory')return next;
  }
  if (imported.type === 'sales') {
    const last = state.rolling?.end?.slice(0, 7);
    if (!last || imported.coverage.some((c) => c.month >= last))
      next.rolling = imported.extra || null;
    else if (
      imported.coverage.some(
        (c) =>
          c.month >=
          new Date(Date.parse(state.rolling.end) - 89 * 86400000).toISOString().slice(0, 7),
      )
    )
      next.rolling = null;
  }
  if (['stock','stockCombined'].includes(imported.type)) {
    next.stockSnapshots = [
      ...state.stockSnapshots.filter((s) => s.date !== imported.date),
      { date: imported.date, rows: imported.rows, updatedAt: now, ...(imported.productAgeing!==undefined?{productAgeing:imported.productAgeing}:{}) },
    ]
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, STOCK_HISTORY_DAYS);
    // Previously published archives are left untouched; no new monthly history is created.
  } else {
    const key = imported.type === 'sales' ? 'sales' : 'grn',
      prior = state[key] || emptyMonthly(),
      selected = new Set(imported.coverage.map((c) => c.month));
    next[key] = {
      coverage: [...prior.coverage.filter((c) => !selected.has(c.month)), ...imported.coverage]
        .sort((a, b) => a.month.localeCompare(b.month))
        .slice(-(key === 'sales' ? SALES_HISTORY_MONTHS : GRN_HISTORY_MONTHS)),
      rows: [],
      updatedAt: now,
    };
    const retained = new Set(next[key].coverage.map((c) => c.month));
    next[key].rows = [...prior.rows.filter((r) => !selected.has(r.month)), ...imported.rows].filter(
      (r) => retained.has(r.month),
    );
  }
  return next;
}
