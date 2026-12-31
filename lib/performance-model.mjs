import {comparisonWindows} from './comparison-range.mjs';
import {dateText,salesRangeHeaders} from './sales-range.mjs';
import { CATEGORIES, GRN_LABELS, monthRange, monthLabel, dateLabel } from './report-model.mjs';
import {
  managementGroup,
  buildGrnSummary,
  MANAGEMENT,
  SOURCE,
  ALL_LOCATIONS,
} from './grn-summary.mjs';
const sum = (xs) => xs.reduce((n, v) => n + (v ?? 0), 0);
const sorted = (xs) => [...xs].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
const round2 = (v) => (Math.round((Math.abs(v) + Number.EPSILON) * 100) / 100) * Math.sign(v);
const avg = (values, ids) =>
  ids.length ? round2(sum(ids.map((i) => values[i])) / ids.length) : null;
export const PERIOD_LAST12 = 'last12',
  PERIOD_YTD = 'ytd';
export function previousMonth(month, n = 1) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7);
}
export function currentCompleteMonth(now = new Date()) {
  const local = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
  }).format(now);
  return previousMonth(local);
}
export function defaultEndMonth(data, now = new Date()) {
  const calendar = currentCompleteMonth(now);
  const completed = [...(data.grn?.coverage || []), ...(data.sales?.coverage || [])]
    .filter((c) => c.status === 'complete' && c.month <= calendar)
    .map((c) => c.month)
    .sort();
  return completed.at(-1) || calendar;
}
export function salesLast12Period(data, selectedEnd, now = new Date()) {
  const calendarEnd = currentCompleteMonth(now);
  const to = selectedEnd ? (selectedEnd > calendarEnd ? calendarEnd : selectedEnd) : calendarEnd;
  return { from: previousMonth(to, 11), to };
}
export function periodStart(end, preset) {
  return preset === PERIOD_YTD ? end.slice(0, 4) + '-01' : previousMonth(end, 11);
}
const monthsMap = (store) => new Map((store?.coverage || []).map((c) => [c.month, c]));
const eligible = (c, qty = false) => c?.status === 'complete' && (!qty || c.hasQty === true);
const filterLoc = (r, location) => location === ALL_LOCATIONS || r.location === location;
export const perfLocations = (store) =>
  sorted(new Set((store?.rows || []).map((r) => r.location).filter(Boolean)));
export function formatPerformance(value, kind = 'units') {
  if (value === null || value === undefined) return 'N/A';
  if (value === 0) return '–';
  if (kind === 'percentage')
    return (
      value.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'
    );
  const str = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: kind === 'money' ? 2 : 0,
    maximumFractionDigits: kind === 'money' || kind === 'average' ? 2 : 0,
  });
  return value < 0 ? '(' + str + ')' : str;
}
function monthlyWarnings(coverage, columns, label) {
  const warnings = [];
  const missing = columns.filter((m) => !coverage.has(m)),
    partial = columns.filter((m) => coverage.get(m)?.status === 'partial');
  if (missing.length)
    warnings.push(
      label +
        ' months unavailable: ' +
        missing.map(monthLabel).join(', ') +
        '. Dashes marked N/A are not zero.',
    );
  if (partial.length)
    warnings.push(
      label +
        ' incomplete months: ' +
        partial
          .map(
            (m) =>
              monthLabel(m) +
              (coverage.get(m).through
                ? ' (through ' + dateLabel(coverage.get(m).through) + ')'
                : ''),
          )
          .join(', ') +
        '. Excluded from monthly average.',
    );
  return warnings;
}
function withAverage(report, coverage, requireQty = false) {
  const completeIndexes = report.columns
    .map((m, i) => (eligible(coverage.get(m), requireQty) ? i : -1))
    .filter((i) => i >= 0);
  return {
    ...report,
    showAverage: true,
    averageIndexes: completeIndexes,
    averageCount: completeIndexes.length,
    rows: report.rows.map((r) => ({ ...r, average: avg(r.values, completeIndexes) })),
    monthlyAverage: report.canExport ? avg(report.totals, completeIndexes) : null,
    warnings: [
      ...report.warnings,
      'Monthly average uses ' +
        completeIndexes.length +
        ' complete month(s); missing and partial months are not included in the denominator.',
    ],
  };
}
export function buildGrnPerformance(data, options) {
  const base = buildGrnSummary(data, options);
  return withAverage(
    {
      ...base,
      title:
        'GRN Quantities (' +
        monthLabel(options.from) +
        ' - ' +
        monthLabel(options.to) +
        ') - ' +
        options.location,
      valueFormat: 'units',
    },
    monthsMap(data.grn),
  );
}
export function buildSalesPerformance(
  data,
  { from, to, location = ALL_LOCATIONS, expanded, measure = 'amount' },
) {
  const byQty = measure === 'qty';
  const range = byQty ? data.sales?.selectedRange : null;
  const columns = monthRange(from, to, 36),
    coverage = monthsMap(data.sales),
    // Months imported without sold quantities are unavailable, not zero.
    missing = columns.filter((m) => !coverage.has(m) || (byQty && !coverage.get(m).hasQty)),
    missingSet = new Set(missing),
    groups = new Map();
  const totalsMinor = columns.map((m) => (missingSet.has(m) ? null : 0));
  for (const r of data.sales?.rows || []) {
    const i = columns.indexOf(r.month);
    if (i < 0 || missingSet.has(r.month) || !filterLoc(r, location)) continue;
    if (!Number.isSafeInteger(byQty ? r.qty : r.amountMinor))
      throw Error((byQty ? 'Sales quantity' : 'Sales amount') + ' is unavailable. Re-import the Sales workbook.');
    const value = byQty ? r.qty : r.amountMinor;
    const parent = r.sourceDepartment || r.department || 'Unspecified',
      child = r.sourceCategory || r.category || 'Unspecified';
    if (!groups.has(parent))
      groups.set(parent, {
        values: columns.map((m) => (missingSet.has(m) ? null : 0)),
        children: new Map(),
      });
    const g = groups.get(parent);
    if (!g.children.has(child))
      g.children.set(
        child,
        columns.map((m) => (missingSet.has(m) ? null : 0)),
      );
    g.values[i] += value;
    g.children.get(child)[i] += value;
    totalsMinor[i] += value;
  }
  const unit = byQty ? 1 : 100;
  const convert = (arr) => arr.map((v) => (v === null ? null : v / unit)),
    open = new Set(expanded ?? ['01 LADIES WEAR', 'LADIES WEAR']);
  const departments = sorted(groups.keys()).map((label) => {
    const g = groups.get(label);
    return {
      label,
      values: convert(g.values),
      total: sum(g.values) / unit,
      children: sorted(g.children.keys()).map((c) => {
        const v = g.children.get(c);
        return { label: c, values: convert(v), total: sum(v) / unit, depth: 1, parent: label };
      }),
    };
  });
  const rows = departments.flatMap((g) => [
    {
      label: g.label,
      values: g.values,
      total: g.total,
      isSubtotal: true,
      depth: 0,
      hasChildren: true,
      expanded: expanded === 'all' || open.has(g.label),
    },
    ...(expanded === 'all' || open.has(g.label) ? g.children : []),
  ]);
  const warnings = [
    byQty
      ? 'All source departments, including promotions. Net sold units; signed returns reduce quantities.'
      : 'All source departments, including promotions. Amounts are full net line sales in LKR; signed returns reduce sales.',
    ...monthlyWarnings(coverage, columns, 'Sales'),
    ...(byQty && columns.some(m => coverage.has(m) && !coverage.get(m).hasQty)
      ? ['Quantity unavailable for: ' + columns.filter(m => coverage.has(m) && !coverage.get(m).hasQty).map(monthLabel).join(', ') + '. Excluded from monthly average.'] : []),
  ];
  if(range?.warning) warnings.unshift(range.warning);
  if (data.reference) warnings.unshift('Historical reference only; not published data.');
  if (!rows.length) warnings.push('No matching sales records. Upload a Sales workbook in Admin.');
  return withAverage(
    {
      title:
        (byQty ? 'Sales Quantities (' : 'Sales Amounts (') +
        (range ? dateText(range.from) + ' - ' + dateText(range.to) : monthLabel(from) + ' - ' + monthLabel(to)) + ') - ' + location,
      subtitle: location + (byQty ? ' / Net sold units' : ' / Full sales amounts (LKR)'),
      type: 'sales',
      group: 'hierarchy',
      hierarchy: true,
      valueFormat: byQty ? 'units' : 'money',
      columns,
      headers: range ? salesRangeHeaders(columns,range) : columns.map(monthLabel),
      selectedRange:range||null,
      rows,
      departments,
      totals: convert(totalsMinor),
      grandTotal: rows.length ? sum(totalsMinor) / unit : null,
      missing,
      warnings,
      reference: !!data.reference,
      canExport: rows.length > 0,
    },
    coverage,
    byQty,
  );
}
export function buildGrnSalesComparison(
  data,
  {
    from,
    to,
    grnLocation = ALL_LOCATIONS,
    salesLocation = ALL_LOCATIONS,
    category = 'All categories',
    view = 'category',
    matchScope = false,
    dateRange,
  },
) {
  const windows = dateRange ? comparisonWindows(data,dateRange.from,dateRange.to) : null;
  const months = windows?.months || monthRange(from, to,36),
    gCov = monthsMap(data.grn),
    sCov = monthsMap(data.sales),
    matched = months.filter((m) => windows ? windows.plans.has(m) : eligible(gCov.get(m)) && eligible(sCov.get(m), true)),
    show = matched.length > 0,
    matchSet = new Set(matched),
    complete = matched.filter(m=>!windows||windows.plans.get(m).full),
    completeSet = new Set(complete),
    partialMatched = matched.length!==complete.length;
  const categories = category === 'All categories' ? [...CATEGORIES, 'Other'] : [category];
  const values = new Map(categories.map((c) => [c, months.map(() => ({ grn: 0, sales: 0 }))]));
  for (const [side, store, location] of [
    ['grn', data.grn, grnLocation],
    ['sales', data.sales, salesLocation],
  ]) {
    for (const r of store?.rows || []) {
      if ((side === 'grn' || matchScope) && r.sourceDepartment && !managementGroup(r)) continue;
      if (!matchSet.has(r.month) || !filterLoc(r, location) || !values.has(r.category)) continue;
      const plan=windows?.plans.get(r.month);
      const cut=plan&&(side==='grn'?plan.grnCut:plan.salesCut);
      const qty=cut ? sum(r.days.slice(Number(plan.a.slice(-2))-1,Number(plan.b.slice(-2)))) : r.qty;
      values.get(r.category)[months.indexOf(r.month)][side] += qty;
    }
  }
  const monthly = months.map((m, i) => ({
    month: m,
    label: windows ? salesRangeHeaders([m],dateRange)[0] : monthLabel(m),
    grn: matchSet.has(m) ? sum([...values.values()].map((v) => v[i].grn)) : null,
    sales: matchSet.has(m) ? sum([...values.values()].map((v) => v[i].sales)) : null,
  }));
  const calc = (g, s, ga, sa) => [
    g,
    s,
    g === null || s === null ? null : g - s,
    complete.length ? round2(ga / complete.length) : null,
    complete.length ? round2(sa / complete.length) : null,
    g > 0 ? round2((s / g) * 100) : null,
  ];
  const byCategory = categories.map((c) => {
    const arr = values.get(c),
      g = show ? sum(arr.map((x) => x.grn)) : null,
      s = show ? sum(arr.map((x) => x.sales)) : null;
    return { label: GRN_LABELS[c] || c, values: calc(g, s, sum(arr.map((x,i)=>completeSet.has(months[i])?x.grn:0)), sum(arr.map((x,i)=>completeSet.has(months[i])?x.sales:0))) };
  });
  const g = show ? sum(monthly.map((x) => x.grn)) : null,
    s = show ? sum(monthly.map((x) => x.sales)) : null;
  const byMonth = monthly.map((x) => ({
    label: x.label,
    values: [
      x.grn,
      x.sales,
      x.grn === null ? null : x.grn - x.sales,
      x.grn > 0 ? round2((x.sales / x.grn) * 100) : null,
    ],
  }));
  const isMonth = view === 'month',
    headers = isMonth
      ? ['GRN Qty', 'Sold Qty', 'GRN − Sales', 'Sold / GRN %']
      : [
          'GRN Qty',
          'Sold Qty',
          'GRN − Sales',
          'GRN monthly avg',
          'Sales monthly avg',
          'Sold / GRN %',
        ];
  const totals = isMonth
    ? [g, s, g === null ? null : g - s, g > 0 ? round2((s / g) * 100) : null]
    : calc(g, s, sum(monthly.filter(x=>completeSet.has(x.month)).map(x=>x.grn)), sum(monthly.filter(x=>completeSet.has(x.month)).map(x=>x.sales)));
  const warnings = [
    'Comparison uses net received and net sold quantities (units), not LKR.',
    'GRN excludes 50% Off departments under the management layout. ' +
      (matchScope ? 'Sales exclude the same departments.' : 'Sales include all departments.') +
      ' GRN location: ' +
      grnLocation +
      '; sales location: ' +
      salesLocation +
      '.',
    windows ? matched.length+' matched month(s) or selected partial month(s); monthly averages use '+complete.length+' complete matched month(s) only. Sales/GRN % is a flow ratio.' : 'Only '+matched.length+' matched, complete months with sales quantity mapped are included. Sales/GRN % is a flow ratio, not stock sell-through.',
  ];
  if (matched.length < months.length)
    warnings.push(
      'Excluded from comparison: ' +
        months
          .filter((m) => !matchSet.has(m))
          .map(monthLabel)
          .join(', ') +
        '. No missing months are treated as zero.',
    );
  if(windows?.reimport.length) warnings.push('Exact daily detail missing. Re-upload the original dated '+windows.reimport.join(' and ')+' Excel for excluded boundary months.');
  if (!show)
    warnings.push(
      windows?'No matching date coverage. Upload Sales and Purchase data for the selected dates.':'No matched complete months. Upload Sales with sold quantity and Purchase data for the same period.',
    );
  if (data.reference) warnings.unshift('Historical reference only; not published data.');
  return {
    title:
      'GRN vs Sales - ' +
      (category === 'All categories' ? 'All Categories' : category) +
      ' (' +
      (windows?dateText(dateRange.from):monthLabel(from)) +
      ' - ' +
      (windows?dateText(dateRange.to):monthLabel(to)) +
      ') - ' +
      (isMonth ? 'By Month' : 'By Category'),
    subtitle: 'Net quantities • matched dates • ' + grnLocation + ' / ' + salesLocation,
    type: 'comparison',
    group: 'hierarchy',
    staticGrid: true,
    columns: headers,
    headers,
    rows: isMonth ? byMonth : byCategory,
    totals,
    grandTotal: null,
    missing: [],
    warnings,
    monthly,
    // Live Excel formulas for every derived column.
    formulas: [
      'sum',
      'sum',
      (n) => 'B' + n + '-C' + n,
      ...(isMonth
        ? []
        : [
            partialMatched || !complete.length ? null : (n) => 'ROUND(B' + n + '/' + complete.length + ',2)',
            partialMatched || !complete.length ? null : (n) => 'ROUND(C' + n + '/' + complete.length + ',2)',
          ]),
      (n) => 'IF(B' + n + '>0,ROUND(C' + n + '/B' + n + '*100,2),"")',
    ],
    matchedCount: matched.length,
    completeCount: complete.length,
    partialMatched,
    grnTotal: g,
    salesTotal: s,
    canExport: show,
    columnFormats: isMonth
      ? ['units', 'units', 'units', 'percentage']
      : ['units', 'units', 'units', 'average', 'average', 'percentage'],
    reference: !!data.reference,
  };
}
