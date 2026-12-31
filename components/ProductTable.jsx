'use client';
import { useEffect, useState } from 'react';
import { ExportMenu, tableReport } from './Panel';

const TONE = { 'Dead stock': 'critical', 'Low stock': 'serious', 'Slow moving': 'warning', Healthy: 'ok' };
const COLUMNS = [
  ['name', 'Product'],
  ['report', 'Category'],
  ['dept', 'Department'],
  ['stock', 'Stock'],
  ['sold', '90-day sold'],
  ['days', 'Cover days'],
  ['status', 'Status'],
];
const fmt = (n) => (n === null || n === undefined ? 'N/A' : Math.round(n).toLocaleString('en-US'));

export default function ProductTable({ title, note, rows, attention = false, status, onStatus, search = '', suffix, filename }) {
  const [term, setTerm] = useState(search),
    [local, setLocal] = useState(attention ? 'attention' : 'all'),
    [sort, setSort] = useState({ key: 'stock', down: true }),
    [limit, setLimit] = useState(50);
  useEffect(() => setTerm(search), [search]);
  const chosen = status || local;
  const choose = (v) => (onStatus ? onStatus(v) : setLocal(v));
  const shown = rows
    .filter((r) =>
      chosen === 'all'
        ? true
        : chosen === 'attention'
          ? ['Dead stock', 'Low stock', 'Slow moving'].includes(r.status)
          : r.status === chosen,
    )
    .filter((r) => (r.name + ' ' + r.sku).toLowerCase().includes(term.trim().toLowerCase()))
    .sort((a, b) => {
      const x = a[sort.key] ?? -Infinity,
        y = b[sort.key] ?? -Infinity;
      const order = typeof x === 'string' ? String(x).localeCompare(String(y)) : x - y;
      return sort.down ? -order : order;
    });
  const report = tableReport({
    title: title + (suffix ? ' - ' + suffix : ''),
    subtitle: note,
    filename: filename && filename + (suffix ? ' - ' + suffix : ''),
    headers: ['Stock', '90-day sold', 'Cover days'],
    noSum: [2],
    rows: shown.map((r) => ({
      label: r.name + ' (' + r.sku + ')' + (r.status ? ' – ' + r.status : ''),
      values: [r.stock, r.sold, r.days === null || r.days === undefined ? null : Math.round(r.days)],
    })),
  });
  return (
    <section className="bi-box">
      <div className="bi-head">
        <div>
          <h2>{title}</h2>
          <small>{note}</small>
        </div>
        <div className="bi-actions">
          <ExportMenu report={report} />
        </div>
      </div>
      <div className="table-tools">
        <input
          type="search"
          className="bi-search"
          placeholder="Find product or code"
          aria-label="Find product or code"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setLimit(50);
          }}
        />
        <select aria-label="Status" value={chosen} onChange={(e) => choose(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="attention">Needs attention</option>
          <option>Slow moving</option>
          <option>Dead stock</option>
          <option>Low stock</option>
          <option>Healthy</option>
        </select>
        <small>{shown.length.toLocaleString('en-US')} products</small>
      </div>
      <div className="tablewrap bi-products">
        <table aria-label={title}>
          <thead>
            <tr>
              {COLUMNS.map(([key, label]) => (
                <th
                  key={key}
                  scope="col"
                  aria-sort={sort.key === key ? (sort.down ? 'descending' : 'ascending') : 'none'}
                >
                  <button
                    className="sort"
                    onClick={() => setSort({ key, down: sort.key === key ? !sort.down : true })}
                  >
                    {label}
                    {sort.key === key ? (sort.down ? ' ↓' : ' ↑') : ''}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map((r) => (
              <tr key={r.sku}>
                <th scope="row">
                  {r.name}
                  <br />
                  <small>{r.sku}</small>
                </th>
                <td>{r.report}</td>
                <td>{r.dept}</td>
                <td>{fmt(r.stock)}</td>
                <td>{fmt(r.sold)}</td>
                <td>{fmt(r.days)}</td>
                <td>{r.status && <span className={'status ' + TONE[r.status]}>{r.status}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!shown.length && <p className="bi-note pad">No matching products.</p>}
      </div>
      {shown.length > limit && (
        <button className="textbutton" onClick={() => setLimit(limit + 100)}>
          Show more ({(shown.length - limit).toLocaleString('en-US')} remaining)
        </button>
      )}
    </section>
  );
}
