'use client';
import ReportPage from './ReportPage';
import CoverTable from './CoverTable';
import ChartPanel, { filterSummary } from './ChartPanel';
import { coverReport, sum } from '../lib/insights.mjs';
import { dateLabel, stockVsSalesFilename } from '../lib/report-model.mjs';

// Optional classification of KF, RB and SZ flat-price departments as Normal stock and sales.
function flatPrice(prepared, f) {
  if (f.flat !== 'normal') return prepared;
  const map = (rows) =>
    rows.map((r) => (/^(KF|RB|SZ) - FLAT PRICE/.test(r.department) ? { ...r, price: 'Normal' } : r));
  return { ...prepared, stock: map(prepared.stock), sold: map(prepared.sold) };
}
const n = (v) => Math.round(v).toLocaleString('en-US');

function Body({ data, m, f, apply }) {
  if (!m.available)
    return (
      <section className="bi-box emptystate">
        <h2>Stock vs Sales is not available yet</h2>
        <p>
          Publish an inventory report and at least 90 days of sales with quantities and a confirmed
          end date to calculate stock cover.
        </p>
      </section>
    );
  const normal = f.flat === 'normal',
    filters = filterSummary(f);
  const table = coverReport(m);
  table.stockDate = m.date;
  table.subtitle =
    'Sales through ' + m.end + ' • ' + (filters || 'All filters') + ' • Branded flat prices as ' + (normal ? 'normal' : '50% Off');
  table.filename =
    stockVsSalesFilename(m.date) + (normal ? ' - Normal flat price' : '') + (filters ? ' - ' + filters : '');
  table.warnings = [table.subtitle];
  const included = sum(m.stock.filter((r) => r.included));
  const cover = m.cover.filter((c) => c.days !== null);
  return (
    <>
      <p className="bi-note">
        Stock as at {dateLabel(m.date)}, sales through {dateLabel(m.end)}. The template includes{' '}
        {n(included)} of {n(sum(m.stock))} stock units. Sold % is net sold divided by current stock.
        Cover days use the 90-day average. A dash means the ratio is unavailable.
      </p>
      <section className="bi-box">
        <label className="check">
          <input type="checkbox" checked={normal} onChange={(e) => apply({ flat: e.target.checked ? 'normal' : '' })} />
          Treat KF, RB and SZ flat-price departments as Normal for both stock and sales
        </label>
        <p className="bi-note">
          Default grouping uses 50% Off for branded flat prices, B1 G1 and sale promotions.
          Unbranded promotions default to KF. This choice applies to this report only.
        </p>
      </section>
      {table.canExport ? (
        <CoverTable report={table} />
      ) : (
        <section className="bi-box">
          <p className="bi-note">No template categories match these filters.</p>
        </section>
      )}
      <ChartPanel
        title="Category stock cover days"
        note="Stock ÷ average daily sales over 90 days"
        suffix={filters}
        table={{ headers: ['Stock units', '90-day sold', 'Cover days'], totals: false, rows: m.cover.map((c) => ({ label: c.category, values: [c.stock, c.sold, c.days === null ? null : Math.round(c.days)] })) }}
        chart={{ kind: 'rank', unit: 'days', names: ['Cover days'], colors: ['--s1'], rows: cover.map((c) => [c.category, Math.round(c.days)]), height: 300 }}
      />
    </>
  );
}

export default function CoverReport() {
  return (
    <ReportPage
      section="STOCK"
      title="Stock vs Sales"
      description="90-day and 30-day sales against current stock, in the original report template."
      period={false}
      transform={flatPrice}
    >
      {(props) => <Body {...props} />}
    </ReportPage>
  );
}
