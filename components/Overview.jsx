'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import ReportPage, { PartialNote } from './ReportPage';
import Kpis from './Kpis';
import Alerts from './Alerts';
import ChartPanel, { filterSummary } from './ChartPanel';
import ProductTable from './ProductTable';
import CategoryTable from './CategoryTable';
import { toQuery, CARRY } from './useFilters';
import { groups, sum } from '../lib/insights.mjs';
import { kpis, buildAlerts, productRows } from '../lib/analytics.mjs';
import { BANDS, monthLabel, dateLabel } from '../lib/report-model.mjs';

const short = (m) => monthLabel(m).replace(' 20', ' ’');
const AGE_COLORS = ['--a1', '--a2', '--a3', '--a4', '--a5', '--a6', '--a7', '--s7'];
const rows2 = (list) => list.map(([label, value]) => ({ label: String(label), values: [value] }));
const clip = (s) => (s.length > 34 ? s.slice(0, 33) + '…' : s);

function Body({ data, m, f, apply, toggle }) {
  const router = useRouter();
  const [status, setStatus] = useState('attention');
  const carried = toQuery(f, CARRY);
  const to = (path) => path + (carried ? '?' + carried : '');
  const suffix = [monthLabel(m.from) + ' - ' + monthLabel(m.to), filterSummary(f)].filter(Boolean).join(' - ');
  const current = filterSummary(f);
  // A clicked month narrows the breakdowns; trend charts keep all months.
  const focus = (list) => (f.month ? list.filter((r) => r.month === f.month) : list);
  const sales = focus(m.sales).filter(r => data.sales?.coverage?.some(c => c.month === r.month && c.hasQty));
  const periodText = f.month ? monthLabel(f.month) : monthLabel(m.from) + ' – ' + monthLabel(m.to);
  const stockNote = m.date ? 'Units as at ' + dateLabel(m.date) : 'No stock published';
  const salesWindow = m.end ? '90 days to ' + dateLabel(m.end) : 'Needs 90 days of sales';
  const salesAsAt = m.end ? 'Sales data to ' + dateLabel(m.end) : 'No sales published';
  const grnCover = data.grn?.coverage?.at(-1);
  const grnAsAt = !grnCover
    ? 'No GRN published'
    : grnCover.status === 'partial' && grnCover.through
      ? 'GRN data to ' + dateLabel(grnCover.through)
      : 'GRN data to ' + monthLabel(grnCover.month);
  const bothAsAt = grnAsAt + ' · ' + salesAsAt.replace('Sales data', 'sales');
  const stockAsAt = m.date ? 'Stock as at ' + dateLabel(m.date) : 'No stock published';
  const ageAsAt = m.ageDate ? 'Ageing as at ' + dateLabel(m.ageDate) : 'No ageing report';
  const series = m.series,
    labels = series.map((x) => short(x.month));
  const pickMonth = (_, __, i) => toggle('month', m.months[i]);
  const selectedMonth = f.month ? [short(f.month)] : undefined;

  const cards = kpis(data, m, f, true);
  const links = {
    units: to('/sales'), avgUnits: to('/sales'), growth: to('/sales'),
    stock: to('/inventory'), grn: to('/grn'), avgGrn: to('/grn'), cover: to('/cover'),
    aged: to('/stock'), unlaunched: to('/stock'),
  };
  const alerts = buildAlerts(data, m);
  const showAlert = (a, item) => {
    if (item) return apply({ report: [item.label] });
    if (a.href) return router.push(to(a.href));
    if (a.band) return router.push('/stock?' + toQuery({ ...f, band: [a.band] }, [...CARRY, 'band']));
    setStatus(a.status);
    document.getElementById('products')?.scrollIntoView({ behavior: 'smooth' });
  };

  const drillCategory = f.report?.length === 1,
    drillDepartment = f.department?.length === 1;
  const stockByCategory = groups(m.stock, drillCategory ? 'category' : 'report');
  const salesByDepartment = groups(sales, drillDepartment ? 'category' : 'dept');
  const salesByLocation = groups(sales, 'location');
  const stockByLocation = groups(m.stock, 'location');
  const price = groups(m.stock, 'price');
  const ageCategories = groups(m.ageing, 'report').map(([name]) => name);
  const ageRows = ageCategories.map((c) => [
    c,
    ...BANDS.map((b) => sum(m.ageing.filter((r) => r.report === c && r.ageBand === b))),
  ]);
  const cover = m.cover.filter((c) => c.days !== null);
  const crumb = (show, label, patch) =>
    show && (
      <button className="crumb" onClick={() => apply(patch)}>
        ‹ {label}
      </button>
    );

  return (
    <>
      <Kpis cards={cards} links={links} variant="tile" />
      <PartialNote data={data} months={m.months} />
      <p className="bi-note">
        Click any chart to cross-filter; click again to clear. Sales and GRN follow the month range
        {f.month ? ' (breakdowns show ' + monthLabel(f.month) + ')' : ''}. Stock and ageing use their
        own snapshot dates.
        {m.date && m.ageDate && sum(m.stock) !== sum(m.ageing)
          ? ' The ageing file totals ' + sum(m.ageing).toLocaleString('en-US') + ' units, which differs from current stock.'
          : ''}
      </p>
      <div className="ov-three">
        <ChartPanel
          title="Last 12 months GRN"
          note="Net received units, excl. 50% Off departments"
          href={to('/grn')}
          footer={grnAsAt}
          suffix={suffix}
          table={{ headers: ['Net GRN units'], rows: series.map((x) => ({ label: monthLabel(x.month) + (x.partial ? ' (partial)' : ''), values: [x.received] })) }}
          chart={{ kind: 'column', names: ['Net GRN'], colors: ['--s1'], shortMonths: true, select: pickMonth, selected: selectedMonth, rows: series.map((x, i) => [labels[i], x.received]) }}
        />
        <ChartPanel
          title="Last 12 months sales"
          note="Net sold units"
          href={to('/sales')}
          footer={salesAsAt}
          suffix={suffix}
          table={{ headers: ['Sold units'], rows: series.map((x) => ({ label: monthLabel(x.month) + (x.partial ? ' (partial)' : ''), values: [x.qty] })) }}
          chart={{ kind: 'line', names: ['Sold units'], colors: ['--s1'], shortMonths: true, select: pickMonth, selected: selectedMonth, rows: series.map((x, i) => [labels[i], x.qty]) }}
        />
        <ChartPanel
          title="Monthly sales and GRN trends"
          note="GRN columns with sold-quantity line, one unit scale"
          href={to('/comparison')}
          footer={bothAsAt}
          suffix={suffix}
          table={{ headers: ['GRN units', 'Sold units'], rows: series.map((x) => ({ label: monthLabel(x.month) + (x.partial ? ' (partial)' : ''), values: [x.received, x.qty] })) }}
          chart={{ kind: 'combo', names: ['GRN units', 'Sold units'], colors: ['--s2', '--s1'], shortMonths: true, select: pickMonth, selected: selectedMonth, rows: series.map((x, i) => [labels[i], x.received, x.qty]) }}
        />
      </div>
      <div className="ov-split">
        <CategoryTable
          rows={m.cover}
          available={m.available}
          period={m.end ? 'Stock and sales for the 90 days to ' + dateLabel(m.end) : 'Needs 90 days of sales'}
          suffix={current}
          onPick={(name) => toggle('report', name)}
        />
        <Alerts result={alerts} onShow={showAlert} />
      </div>
      <div className="ov-three">
        <ChartPanel
          title="GRN vs Sales quantity"
          note="Matched complete months only"
          href={to('/comparison')}
          footer={bothAsAt}
          suffix={suffix}
          table={{ headers: ['GRN units', 'Sold units'], rows: series.map((x) => ({ label: monthLabel(x.month), values: x.matched ? [x.received, x.qty] : [null, null] })) }}
          chart={{ kind: 'column', names: ['GRN units', 'Sold units'], colors: ['--s2', '--s1'], shortMonths: true, select: pickMonth, selected: selectedMonth, rows: series.map((x, i) => [labels[i], ...(x.matched ? [x.received, x.qty] : [null, null])]) }}
        />
        <ChartPanel
          title={drillCategory ? 'Stock in ' + f.report[0] : 'Stock by category'}
          note={drillCategory ? 'Source categories · ' + stockNote : stockNote}
          href={to('/inventory')}
          footer={stockAsAt}
          suffix={current}
          actions={crumb(drillCategory, 'All categories', { report: '', category: '' })}
          table={{ headers: ['Stock units'], rows: rows2(stockByCategory) }}
          chart={{ kind: 'rank', names: ['Units'], colors: ['--s1'], rows: stockByCategory.slice(0, 10), select: (n) => toggle(drillCategory ? 'category' : 'report', n) }}
        />
        <ChartPanel
          title="Stock ageing distribution"
          note={m.ageDate ? 'By category as at ' + dateLabel(m.ageDate) : 'No ageing report'}
          href={to('/stock')}
          footer={ageAsAt}
          suffix={current}
          table={{ headers: BANDS, rows: ageRows.map(([label, ...values]) => ({ label, values })) }}
          chart={{ kind: 'hstack', names: BANDS, colors: AGE_COLORS, rows: ageRows, select: (n, band) => apply({ report: [n], band: [band] }), height: 320 }}
        />
        <ChartPanel
          title="Normal vs discounted stock"
          note="Positive balances by price group"
          href={to('/inventory')}
          footer={stockAsAt}
          suffix={current}
          table={{ headers: ['Stock units'], rows: rows2(price) }}
          chart={{ kind: 'pie', names: ['Units'], colors: price.map(([k]) => (k === 'Normal' ? '--s1' : '--s2')), rows: [...price].sort((a, b) => b[1] - a[1]), select: (n) => toggle('price', n), selected: f.price }}
        />
        <ChartPanel
          title="Stock by location"
          note={stockNote}
          href={to('/inventory')}
          footer={stockAsAt}
          suffix={current}
          table={{ headers: ['Stock units'], rows: rows2(stockByLocation) }}
          chart={{ kind: 'pie', names: ['Units'], rows: stockByLocation, select: (n) => toggle('location', n), selected: f.location }}
        />
        <ChartPanel
          title="Category stock cover days"
          note={'Stock ÷ average daily sales · ' + salesWindow}
          href={to('/cover')}
          footer={salesAsAt}
          suffix={current}
          table={{ headers: ['Stock units', '90-day sold', 'Cover days'], totals: false, rows: m.cover.map((c) => ({ label: c.category, values: [c.stock, c.sold, c.days === null ? null : Math.round(c.days)] })) }}
          chart={{ kind: 'rank', unit: 'days', names: ['Cover days'], colors: ['--s1'], rows: cover.map((c) => [c.category, Math.round(c.days)]), select: (n) => toggle('report', n) }}
        />
        <ChartPanel
          title={drillDepartment ? 'Sales in ' + f.department[0] : 'Sales by department'}
          note={(drillDepartment ? 'Source categories · ' : 'Top 10 · ') + 'Units · ' + periodText}
          href={to('/sales')}
          footer={salesAsAt}
          suffix={suffix}
          actions={crumb(drillDepartment, 'All departments', { department: '', category: '' })}
          table={{ headers: ['Sold units'], rows: rows2(salesByDepartment) }}
          chart={{ kind: 'rank', names: ['Sold units'], colors: ['--s1'], rows: salesByDepartment.slice(0, 10), select: (n) => toggle(drillDepartment ? 'category' : 'department', n) }}
        />
        <ChartPanel
          title="Sales by location"
          note={'Units · ' + periodText}
          href={to('/sales')}
          footer={salesAsAt}
          suffix={suffix}
          table={{ headers: ['Sold units'], rows: rows2(salesByLocation) }}
          chart={{ kind: 'rank', names: ['Sold units'], colors: ['--s1'], rows: salesByLocation.slice(0, 12), select: (n) => toggle('location', n) }}
        />
        <ChartPanel
          title="Top 10 selling products"
          note={data.rolling?.sku ? 'Units · ' + salesWindow + ' · click to open product' : 'Map product codes in Sales to rank products'}
          href={to('/inventory')}
          footer={salesAsAt}
          suffix={current}
          table={{ headers: ['90-day sold', 'Stock units'], totals: false, rows: m.top.map((p) => ({ label: p.name + ' (' + p.sku + ')', values: [p.sold, p.stock] })) }}
          chart={{ kind: 'rank', names: ['Units sold'], colors: ['--s1'], height: 320, rows: m.top.map((p) => [clip(p.name), p.sold]), select: (_, __, i) => router.push('/inventory?' + toQuery({ ...f, q: m.top[i].sku }, [...CARRY, 'q'])) }}
        />
      </div>
      <div id="products">
        {m.skus ? (
          <ProductTable
            title="Slow-moving and at-risk products"
            note={salesWindow + ' · slow moving means over ' + m.settings.slowDays + ' days of cover'}
            rows={productRows(m)}
            status={status}
            onStatus={setStatus}
            suffix={current}
            filename={'Slow-moving and at-risk products as at ' + dateLabel(m.date)}
          />
        ) : (
          <section className="bi-box">
            <h2>Slow-moving products</h2>
            <p className="bi-note">
              Needs an inventory report and at least 90 days of sales, both with product codes.
            </p>
          </section>
        )}
      </div>
    </>
  );
}

export default function Overview() {
  return (
    <ReportPage
      className="ov"
      title="Executive overview"
      description="Sales, goods received and stock health on one page."
    >
      {(props) => <Body {...props} />}
    </ReportPage>
  );
}
