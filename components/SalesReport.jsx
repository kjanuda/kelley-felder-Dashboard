'use client';
import ReportPage from './ReportPage';
import Kpis from './Kpis';
import ChartPanel, { filterSummary, leadCategory } from './ChartPanel';
import { TablePanel, tableReport } from './Panel';
import Performance from './Performance';
import { filterData, groups, sum } from '../lib/insights.mjs';
import { kpis, performanceBy, change } from '../lib/analytics.mjs';
import {dateText,salesRangeHeaders} from '../lib/sales-range.mjs';
import { monthLabel } from '../lib/report-model.mjs';

const short = (m) => monthLabel(m).replace(' 20', ' ’');
const list = (rows) => rows.map(([label, v]) => ({ label: String(label), values: [v] }));

function breakdown(data, m, key, title, suffix) {
  const result = performanceBy(data, m.allSales, m.months, key, true);
  const { rows, latest, before, fullPrior } = result;
  const total = (field) => rows.reduce((n, r) => n + (r[field] ?? 0), 0);
  const monthTotal = (month) => sum(m.allSales.filter((r) => r.month === month));
  const hasUnits = rows.every((r) => r.units !== null);
  const totals = [
    hasUnits ? total('units') : null,
    total('amount') > 0 ? 100 : null,
    rows.some((r) => r.average !== null) ? total('average') : null,
    latest ? total('latest') : null,
    before ? change(monthTotal(latest), monthTotal(before)) : null,
    fullPrior ? total('previous') : null,
    fullPrior ? change(total('amount'), total('previous')) : null,
  ];
  return tableReport({
    title: title + (suffix ? ' - ' + suffix : ''),
    subtitle: fullPrior
      ? 'Previous period is the ' + m.months.length + ' months before the selection.'
      : 'Previous-period columns need complete data for the ' + m.months.length + ' earlier months.',
    headers: [
      'Sold units',
      'Share %',
      'Monthly average qty',
      latest ? monthLabel(latest) + ' qty' : 'Latest month qty',
      'Month-on-month %',
      'Previous period qty',
      'Period change %',
    ],
    formats: ['units', 'percentage', 'average', 'units', 'percentage', 'units', 'percentage'],
    noSum: [...(hasUnits ? [] : [0]), ...(latest ? [] : [3]), ...(fullPrior ? [] : [5])],
    totals,
    rows: rows.map((r) => ({
      label: r.label,
      values: [r.units, r.share, r.average, r.latest, r.latestChange, r.previous, r.change],
    })),
  });
}

function Body({ data, m, f, apply, toggle }) {
  const range=data.sales?.selectedRange;
  const rangeTitle=range?dateText(range.from)+' - '+dateText(range.to):monthLabel(m.from)+' - '+monthLabel(m.to);
  const suffix = [rangeTitle, filterSummary(f)].filter(Boolean).join(' - ');
  if (!data.sales?.rows?.length)
    return (
      <section className="bi-box emptystate">
        <h2>No sales data published</h2>
        <p>Upload the Sales report in the admin upload center.</p>
      </section>
    );
  const availableCards = kpis(data, m, f, true);
  const cards = ['units','avgUnits','growth'].map(id => availableCards.find(c => c.id === id)).map(c => ({...c, label: ({units:'Sold quantity',avgUnits:'Monthly average qty',growth:'Monthly growth'})[c.id], note: c.id === 'units' ? '' : c.note}));
  const coverage = new Map(data.sales.coverage.map(c => [c.month,c]));
  const focus = (f.month ? m.sales.filter((r) => r.month === f.month) : m.sales).filter(r => coverage.get(r.month)?.hasQty);
  const period = f.month ? monthLabel(f.month) : rangeTitle;
  const quantity = (key) => groups(focus, key);
  const byDepartment = quantity('dept'),
    byCategory = quantity('report'),
    byLocation = quantity('location');
  const labels = range?salesRangeHeaders(m.months,range):m.series.map((x) => short(x.month));
  const selected = f.month ? [labels[m.months.indexOf(f.month)]] : undefined;
  const month = (_, __, i) => toggle('month', m.months[i]);
  const rank = (title, key, rows, field) => (
    <ChartPanel
      title={title}
      note={'Net sold units · ' + period}
      suffix={suffix}
      table={{ headers: ['Sold units'], rows: list(rows) }}
      chart={{ kind: 'rank', names: ['Sold units'], colors: ['--s1'], rows: rows.slice(0, 12), select: (n) => toggle(field, n), height: 300 }}
    />
  );
  const filtered = filterData(data, f);
  return (
    <>
      <Kpis cards={cards} variant="compact" />
      <Performance data={filtered} initialMode="sales" fixed compact categoryDownloads period={{ from: m.from, to: m.to }} filterNote={filterSummary(f)} lead={leadCategory(f)} />
      <div className="bi-pair">
        <ChartPanel
          title="Monthly sold quantity"
          note="Net units"
          suffix={suffix}
          table={{ headers: ['Sold units'], rows: m.series.map((x,i) => ({ label: labels[i], values: [x.qty] })) }}
          chart={{ kind: 'column', names: ['Sold units'], colors: ['--s1'], rows: m.series.map((x, i) => [labels[i], x.qty]), select: month, selected }}
        />
        {rank('Sales by department', 'dept', byDepartment, 'department')}
        {rank('Sales by category', 'report', byCategory, 'report')}
      </div>
      {rank('Sales by location', 'location', byLocation, 'location')}
      <TablePanel title="Location performance" report={breakdown(data, m, 'location', 'Sales by location', suffix)} onPick={(n) => toggle('location', n)} note="Compared over the same months for every location" />
      <TablePanel title="Department performance" report={breakdown(data, m, 'dept', 'Sales by department', suffix)} onPick={(n) => toggle('department', n)} note="Previous-period comparison" />
      <TablePanel title="Category performance" report={breakdown(data, m, 'report', 'Sales by category', suffix)} onPick={(n) => toggle('report', n)} note="Previous-period comparison" />
    </>
  );
}

export default function SalesReport() {
  return (
    <ReportPage section="SALES" title="Sales analysis" className="sales-compact" last12Sales>
      {(props) => <Body {...props} />}
    </ReportPage>
  );
}
