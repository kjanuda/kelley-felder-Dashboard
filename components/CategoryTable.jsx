'use client';
import { ExportMenu, tableReport } from './Panel';

const units = (n) => Math.round(n).toLocaleString('en-US');

// Stock, 90-day sales and cover for each report category. Rows cross-filter the dashboard.
export default function CategoryTable({ rows, available, period, suffix, onPick }) {
  const list = [...rows].sort((a, b) => b.stock - a.stock);
  const soldPct = (r) => (r.stock > 0 ? (r.sold / r.stock) * 100 : null);
  const report = tableReport({
    title: 'Category performance' + (suffix ? ' - ' + suffix : ''),
    subtitle: period,
    headers: ['Stock units', '90-day sold', 'Cover days', 'Sold % of stock'],
    formats: [undefined, undefined, undefined, 'percentage'],
    noSum: [2, 3],
    rows: list.map((r) => ({
      label: r.category,
      values: [r.stock, r.sold, r.days === null ? null : Math.round(r.days), soldPct(r)],
    })),
  });
  return (
    <section className="bi-box cattable">
      <div className="bi-head">
        <div>
          <h2>Category performance</h2>
          <small>{period}</small>
        </div>
        {available && !!list.length && (
          <div className="bi-actions">
            <ExportMenu report={report} />
          </div>
        )}
      </div>
      {available && list.length ? (
        <div className="panel-table">
          <table aria-label="Category performance">
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col">Stock</th>
                <th scope="col">Sold (90 days)</th>
                <th scope="col">Cover days</th>
                <th scope="col">Sold % of stock</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const pct = soldPct(r);
                return (
                  <tr key={r.category}>
                    <th scope="row">
                      <button className="catname" onClick={() => onPick(r.category)}>
                        <i aria-hidden="true">{r.category.slice(0, 2).toUpperCase()}</i>
                        {r.category}
                      </button>
                    </th>
                    <td>{units(r.stock)}</td>
                    <td>{units(r.sold)}</td>
                    <td>{r.days === null ? 'N/A' : units(r.days)}</td>
                    <td className="progress">
                      <span>{pct === null ? 'N/A' : pct.toFixed(1) + '%'}</span>
                      <i aria-hidden="true">
                        <b style={{ width: Math.max(0, Math.min(100, pct ?? 0)) + '%' }} />
                      </i>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="bi-note">Needs stock plus 90 days of sales with quantities.</p>
      )}
    </section>
  );
}
