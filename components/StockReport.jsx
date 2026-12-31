'use client';
import { useState } from 'react';
import ReportPage from './ReportPage';
import { Count } from './Motion';
import ChartPanel, { filterSummary } from './ChartPanel';
import ProductTable from './ProductTable';
import InsightTable from './InsightTable';
import Matrix from './Matrix';
import StockAnalysis from './StockAnalysis';
import StockHistory from './StockHistory';
import { groups, grid, sum } from '../lib/insights.mjs';
import { pivot, productRows } from '../lib/analytics.mjs';
import { dateLabel } from '../lib/report-model.mjs';

const GROUPS = [['brand', 'Brand'], ['dept', 'Department'], ['report', 'Category'], ['category', 'Source category'], ['location', 'Location']];
const num = (n) => (n === null ? 'N/A' : Math.round(n).toLocaleString('en-US'));

function Body({ data, m, f, apply, toggle }) {
  const [group, setGroup] = useState('report');
  const suffix = filterSummary(f);
  const hasValue = !!data.inventory?.value;
  const groupLabel = GROUPS.find((g) => g[0] === group)[1];
  const stockDate = m.date ? dateLabel(m.date) : 'not published';
  const rows = groups(m.stock, group).map(([label, total]) => {
    const list = m.stock.filter((x) => x[group] === label);
    const normal = sum(list.filter((x) => x.price === 'Normal'));
    return { label, values: [normal, total - normal, total, hasValue ? sum(list, 'other') / 100 : null] };
  });
  const table = grid(
    'Stock by ' + groupLabel.toLowerCase() + ' as at ' + stockDate,
    ['Normal', 'Discounted', 'Total units', 'Selling value LKR'],
    rows,
    [...m.values.slice(8, 11), hasValue ? sum(m.stock, 'other') / 100 : null],
    [suffix || 'All stock units'],
    [],
    ['sum', 'sum', (n) => 'B' + n + '+C' + n, hasValue ? 'sum' : null],
  );
  table.columnFormats[3] = 'money';
  table.valueFormat = 'money';
  table.filename = table.title + (suffix ? ' - ' + suffix : '');

  const locations = [...new Set(m.stock.map((r) => r.location))].sort();
  const matrix = pivot(m.stock, ['dept', 'report'], locations, { column: 'location', value: 'qty' });
  const products = m.skus
    ? productRows(m)
    : [...m.stock.reduce((map, r) => {
        if (!r.sku) return map;
        const p = map.get(r.sku) || { sku: r.sku, name: r.name || r.sku, report: r.report, dept: r.dept, stock: 0, sold: null, days: null, status: '' };
        p.stock += r.qty;
        return map.set(r.sku, p);
      }, new Map()).values()];
  const price = groups(m.stock, 'price').sort((a, b) => b[1] - a[1]);
  const byLocation = groups(m.stock, 'location');
  const byCategory = groups(m.stock, 'report');
  const byBrand = groups(m.stock, 'brand');
  const chartTable = (list) => ({ headers: ['Stock units'], rows: list.map(([label, v]) => ({ label, values: [v] })) });
  return (
    <>
      <div className="stats">
        <div className="stat"><div className="stat-label">Total stock units</div><strong><Count value={m.date ? m.values[10] === null ? 0 : sum(m.stock) : null} format={num} /></strong><small>As at {stockDate}</small></div>
        <div className="stat"><div className="stat-label">Normal stock</div><strong><Count value={sum(m.stock.filter((r) => r.price === 'Normal'))} format={num} /></strong><small>Full-price departments</small></div>
        <div className="stat orange"><div className="stat-label">Discounted stock</div><strong><Count value={sum(m.stock.filter((r) => r.price === '50% Off'))} format={num} /></strong><small>50% Off, B1 G1 and flat-price departments</small></div>
        <div className="stat blue"><div className="stat-label">Selling value · LKR</div><strong>{hasValue ? <Count value={sum(m.stock, 'other') / 100} format={num} /> : 'N/A'}</strong><small>{hasValue ? 'From mapped selling value' : 'Selling value not mapped'}</small></div>
      </div>
      <div className="bi-pair">
        <ChartPanel title="Normal vs discounted stock" suffix={suffix} table={chartTable(price)}
          chart={{ kind: 'pie', names: ['Units'], colors: price.map(([k]) => (k === 'Normal' ? '--s1' : '--s2')), rows: price, select: (n) => toggle('price', n) }} />
        <ChartPanel title="Stock by location" suffix={suffix} table={chartTable(byLocation)}
          chart={{ kind: 'pie', names: ['Units'], rows: byLocation, select: (n) => toggle('location', n) }} />
        <ChartPanel title="Stock by category" suffix={suffix} table={chartTable(byCategory)}
          chart={{ kind: 'rank', names: ['Units'], colors: ['--s1'], rows: byCategory, select: (n) => toggle('report', n) }} />
        <ChartPanel title="Stock by brand" suffix={suffix} table={chartTable(byBrand)}
          chart={{ kind: 'rank', names: ['Units'], colors: ['--s1'], rows: byBrand, select: (n) => toggle('brand', n) }} />
      </div>
      <div className="segmented" role="group" aria-label="Group stock by">
        <span>Group by</span>
        {GROUPS.map(([k, label]) => (
          <button className={k === group ? 'on' : ''} aria-pressed={k === group} key={k} onClick={() => setGroup(k)}>{label}</button>
        ))}
      </div>
      <InsightTable report={table} choose={(v) => toggle(group === 'dept' ? 'department' : group, v)} />
      <Matrix title="Stock by department and location" note={'Units as at ' + stockDate} result={matrix} columns={locations} first="Department / category" filename={'Stock by location as at ' + stockDate + (suffix ? ' - ' + suffix : '')} />
      {data.inventory?.sku ? (
        <ProductTable title="Products" note={'Stock as at ' + stockDate + (m.end ? ' · sales for 90 days to ' + dateLabel(m.end) : '')} rows={products} search={f.q || ''} suffix={suffix} filename={'Products in stock as at ' + stockDate} />
      ) : (
        <section className="bi-box"><p className="bi-note">Map product codes in the Inventory upload to list products.</p></section>
      )}
    </>
  );
}

function Views(props) {
  const [view, setView] = useState('analysis');
  return (
    <>
      <div className="segmented sa-tabs" role="group" aria-label="Stock report view">
        {[['analysis', 'Analysis report'], ['tables', 'Charts and tables'], ['history','Stock history']].map(([key, label]) => (
          <button key={key} className={view === key ? 'on' : ''} aria-pressed={view === key} onClick={() => setView(key)}>
            {label}
          </button>
        ))}
      </div>
      {view==='history'?<StockHistory kind="inventory" version={props.data.version}>{archived=><StockAnalysis key={archived.date} data={archived} f={props.f} toggle={props.toggle}/>}</StockHistory>:view === 'analysis' ? <StockAnalysis {...props} /> : <Body {...props} />}
    </>
  );
}

export default function StockReport() {
  return (
    <ReportPage section="STOCK" title="Stock report" description="Current stock analysis by category, location, supplier and product." period={false}>
      {(props) => <Views {...props} />}
    </ReportPage>
  );
}
