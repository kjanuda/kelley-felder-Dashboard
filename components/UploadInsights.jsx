'use client';
import { monthLabel, dateLabel } from '../lib/report-model.mjs';

const fmt = (n) => (n === null || n === undefined ? '—' : n.toLocaleString('en-US'));
const money = (minor) =>
  minor === null || minor === undefined
    ? '—'
    : 'LKR ' + (minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const total = (rows, key = 'qty') => rows.reduce((n, r) => n + (r[key] ?? 0), 0);
const TYPES = { inventory: 'Inventory', stock: 'Stock ageing', stockCombined:'Inventory + Stock ageing', grn: 'Purchase / GRN', sales: 'Sales', settings: 'Alert settings' };

// SHA-256 spots a re-uploaded file. It is unavailable on plain-http network
// addresses, in which case the duplicate warning is simply skipped.
export async function fileHash(file) {
  try {
    if (!crypto?.subtle) return '';
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return '';
  }
}

// What is published now against what this upload will replace it with.
export function ReplaceSummary({ preview, data }) {
  if (!data) return null;
  const { type } = preview;
  let rows = [];
  const show = type === 'sales' ? money : fmt;
  if (type === 'grn' || type === 'sales') {
    const store = data[type] || { coverage: [], rows: [] };
    const key = type === 'sales' ? 'amountMinor' : 'qty';
    rows = preview.coverage.map((c) => {
      const old = store.coverage.find((x) => x.month === c.month);
      return {
        label: monthLabel(c.month),
        current: old ? total(store.rows.filter((r) => r.month === c.month), key) : null,
        next: total(preview.rows.filter((r) => r.month === c.month), key),
        note: !old
          ? 'New month'
          : old.status === 'complete' && c.status === 'partial'
            ? 'Replaces a complete month with a partial one'
            : 'Replaces published month',
      };
    });
  } else if (['stock','stockCombined'].includes(type)) {
    const old = (data.stockSnapshots || []).find((s) => s.date === preview.date);
    rows = [{
      label: (type==='stockCombined'?'Stock ageing · ':'')+dateLabel(preview.date),
      current: old ? total(old.rows) : null,
      next: preview.stats.total,
      note: old ? 'Replaces the snapshot of the same date' : 'New snapshot; earlier dates are kept',
    }];
    if(type==='stockCombined'){
      const inventory=data.inventory;
      rows.unshift({label:'Inventory · '+dateLabel(preview.date),current:inventory?inventory.items.reduce((n,x)=>n+x[5],0):null,next:preview.stats.total,note:inventory?'Replaces inventory as at '+dateLabel(inventory.end):'First inventory upload'});
    }
  } else {
    const old = data.inventory;
    rows = [{
      label: 'Current inventory',
      current: old ? old.items.reduce((n, x) => n + x[5], 0) : null,
      next: preview.stats.total,
      note: old
        ? 'Replaces inventory as at ' + dateLabel(old.end) + (old.end > preview.date ? ' with an OLDER date' : '')
        : 'First inventory upload',
    }];
  }
  // An export of one category would silently empty every other category.
  const categories = (items) => new Set(items.map((x) => x[7]).filter((c) => c && c !== 'Other'));
  const missing =
    ['inventory','stockCombined'].includes(type) && data.inventory && preview.extra
      ? [...categories(data.inventory.items)].filter((c) => !categories(preview.extra.items).has(c))
      : [];
  const locations=items=>new Set(items.map(x=>x[2]));
  const missingLocations=type==='stockCombined'&&data.inventory&&preview.extra?[...locations(data.inventory.items)].filter(x=>!locations(preview.extra.items).has(x)):[];
  return (
    <>
    {!!missingLocations.length&&<div className="alert" role="alert">This file has no inventory for previously published locations: {missingLocations.join(', ')}. Check that you exported all locations before publishing.</div>}
    {!!missing.length && (
      <div className="alert" role="alert">
        This file has no stock for: {missing.join(', ')}. Publishing replaces <b>all</b> current
        stock, so these will show none. To update everything, export all categories.
      </div>
    )}
    <div className="tablewrap">
      <table aria-label="What this upload replaces">
        <thead>
          <tr>
            <th scope="col">Period</th>
            <th scope="col">Published now</th>
            <th scope="col">After publishing</th>
            <th scope="col">Effect</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label}>
              <th scope="row">{r.label}</th>
              <td>{show(r.current)}</td>
              <td>{show(r.next)}</td>
              <td>{r.note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

export function UploadHistory({ history }) {
  return (
    <details className="panel">
      <summary>Upload history ({history.length})</summary>
      {history.length ? (
        <div className="tablewrap">
          <table aria-label="Upload history">
            <thead>
              <tr>
                {['Published (SLST)', 'Report', 'Period', 'File', 'Units', 'Amount', 'Rows', 'Skipped'].map((h) => (
                  <th scope="col" key={h}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {history.map((h) => (
                <tr key={h.version}>
                  <th scope="row">{new Date(h.at).toLocaleString('en-GB', { timeZone: 'Asia/Colombo' })}</th>
                  <td>{TYPES[h.type] || h.type}</td>
                  <td>{h.period || '—'}</td>
                  <td>{h.fileName || '—'}</td>
                  <td>{fmt(h.total)}</td>
                  <td>{h.amountMinor === undefined ? '—' : money(h.amountMinor)}</td>
                  <td>{fmt(h.rows)}</td>
                  <td>{fmt(h.skipped)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="helper">Uploads made from now on are listed here.</p>
      )}
    </details>
  );
}
