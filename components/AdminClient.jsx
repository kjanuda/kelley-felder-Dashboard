'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Icon } from './Shell';
import { useReports } from './useReports';
import { assertAutoReplacement } from '../lib/auto-import.mjs';
import { suggestMapping, fields } from '../lib/import-model.mjs';
import { CATEGORIES } from '../lib/report-model.mjs';
import { assertMonthsEnded, assertCombinedStockDate, DEFAULT_SETTINGS } from '../lib/state.mjs';
import { ReplaceSummary, UploadHistory, fileHash } from './UploadInsights';
const label = {
  sku: 'Product code',
  product: 'Product name',
  value: 'Selling value (line total)',
  amount: 'Full line sales amount (LKR)',
  saleDate: 'Sales / invoice date',
  qty: 'Quantity / Net quantity',
  returnQty: 'Supplier return quantity (optional)',
  transactionType: 'Document / transaction type (optional)',
  category: 'Category or category code',
  subCategory: 'Sub category (optional)',
  supplier: 'Supplier (optional, visible on the dashboard)',
  department: 'Department',
  departmentCode: 'Department code (optional)',
  categoryCode: 'Category code (optional)',
  location: 'Location (optional)',
  itemCategory: 'Item subcategory (optional)',
  launchDate: 'Launch date',
  purchaseDate: 'Transaction / GRN date',
};
const required = [
  'qty',
  'category',
  'department',
  'launchDate',
  'purchaseDate',
  'amount',
  'saleDate',
];
const today = () =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Colombo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
const fmt = (n) => (n ?? 0).toLocaleString('en-US');
const money = (n) =>
  'LKR ' +
  ((n ?? 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const maxTransfer = 3 * 1024 * 1024;
async function jsonResponse(r) {
  const b = await r.json();
  if (!r.ok) throw Error(b.error || 'Request failed.');
  return b;
}
function Login({ configured }) {
  const [password, setPassword] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const router = useRouter();
  return (
    <div className="loginbox">
      <div className="brandmark">KF</div>
      <p className="eyebrow">PRIVATE WORKSPACE</p>
      <h1>Admin sign in</h1>
      <p>Publish inventory reports to the management dashboard.</p>
      {!configured && (
        <div className="alert">
          Admin key is not configured. Run <code>npm run setup</code> locally or set the Vercel
          environment variables.
        </div>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError('');
          try {
            await jsonResponse(
              await fetch('/api/admin/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password }),
              }),
            );
            router.refresh();
          } catch (e) {
            setError(e.message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="filter">
          Admin key
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <div className="alert">{error}</div>}
        <button className="primary" disabled={!configured || busy}>
          {busy ? 'Signing in…' : 'Sign in'} <Icon name="arrow" size={18} />
        </button>
      </form>
      <Link href="/" className="textbutton">
        Return to public dashboard
      </Link>
    </div>
  );
}
function Field({ label, children }) {
  return (
    <label className="filter">
      {label}
      {children}
    </label>
  );
}
function AdminWorkspace() {
  const router = useRouter(),
    { data, error: storageError, refresh } = useReports();
  const [type, setType] = useState('stockCombined'),
    [fileName, setFileName] = useState(''),
    [sheets, setSheets] = useState([]),
    [sheet, setSheet] = useState(0),
    [sample, setSample] = useState([]),
    [headerRow, setHeaderRow] = useState(1),
    [mapping, setMapping] = useState({}),
    [date, setDate] = useState(today),
    [locationFilter, setLocationFilter] = useState(''),
    [excludeDepartments, setExcludeDepartments] = useState(''),
    [categoryMap, setCategoryMap] = useState(''),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState(''),
    [preview, setPreview] = useState(null),
    [confirmed, setConfirmed] = useState(false),
    [sha, setSha] = useState(''),
    [history, setHistory] = useState([]);
  const loadHistory = async () => {
    try {
      const b = await jsonResponse(await fetch('/api/admin/history', { cache: 'no-store' }));
      setHistory(b.history);
    } catch {
      setHistory([]);
    }
  };
  useEffect(() => {
    loadHistory();
  }, [data?.version]);
  const worker = useRef(null),
    sequence = useRef(0),
    pending = useRef(new Map());
  useEffect(() => {
    const w = new Worker(new URL('../lib/import-worker.mjs', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e) => {
      const { id, result, error, progress, phase } = e.data;
      if (progress !== undefined) {
        setMessage((phase==='detect'?'Detecting dates · ':'Processed ') + fmt(progress) + ' rows…');
        return;
      }
      const p = pending.current.get(id);
      if (p) {
        pending.current.delete(id);
        error ? p.reject(Error(error)) : p.resolve(result);
      }
    };
    w.onerror = () => {
      for (const p of pending.current.values())
        p.reject(Error('File reader stopped. Refresh the page and retry.'));
      pending.current.clear();
    };
    return () => {
      w.terminate();
      worker.current = null;
      for (const p of pending.current.values()) p.reject(Error('File reader closed.'));
      pending.current.clear();
    };
  }, []);
  function ask(action, params = {}) {
    return new Promise((resolve, reject) => {
      if (!worker.current) return reject(Error('File reader not ready. Try again.'));
      const id = ++sequence.current;
      pending.current.set(id, { resolve, reject });
      worker.current.postMessage({ id, action, ...params });
    });
  }
  const invalidate = () => {
    setPreview(null);
    setConfirmed(false);
    setError('');
    setMessage('');
  };
  function pickHeader(rows, n, kind = type) {
    setHeaderRow(n);
    setMapping(suggestMapping(rows.find((r) => r.row === n)?.cells || [], kind));
    invalidate();
  }
  function setSheetSample(rows, kind = type) {
    setSample(rows);
    const best = [...rows].sort(
      (a, b) =>
        Object.values(suggestMapping(b.cells, kind)).filter((i) => i >= 0).length -
        Object.values(suggestMapping(a.cells, kind)).filter((i) => i >= 0).length,
    )[0];
    pickHeader(rows, best?.row || 1, kind);
  }
  async function openFile(file) {
    if (!file) return;
    invalidate();
    setSample([]);
    setSheets([]);
    setFileName(file.name);
    setSha('');
    if(!(['grn','sales'].includes(type)&&file.name.toLowerCase().endsWith('.csv')&&file.size>64*1024*1024)) fileHash(file).then(setSha);
    setBusy(true);
    setMessage('Reading file columns…');
    try {
      const name=file.name.toLowerCase();
      if (!name.endsWith('.xlsx') && !(['grn','sales'].includes(type)&&name.endsWith('.csv')))
        throw Error(['grn','sales'].includes(type)?'Please select a .csv or .xlsx file.':'Please select an .xlsx workbook.');
      const result = await ask('open', { file, type });
      setSheets(result.sheets);
      setSheet(0);
      setSheetSample(result.sample);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      setMessage('');
    }
  }
  async function changeSheet(n) {
    invalidate();
    setSheet(n);
    setBusy(true);
    setMessage('Reading sheet preview…');
    try {
      setSheetSample(await ask('preview', { sheet: n }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      setMessage('');
    }
  }
  function switchType(t) {
    if (busy) return;
    setType(t);
    setFileName('');
    setSha('');
    setSheets([]);
    setSample([]);
    setMapping({});
    setLocationFilter('');
    setExcludeDepartments('');
    setCategoryMap('');
    invalidate();
  }
  async function process() {
    invalidate();
    setBusy(true);
    setMessage('Reading and aggregating file rows in your browser…');
    try {
      const result = await ask('process', {
        sheet,
        options: {
          type,
          mapping,
          headerRow,
          date,
          categoryMap,
          locationFilter,
          excludeDepartments,
        },
      });
      setPreview({ ...result, expectedVersion: data?.version ?? null });
      setMessage('Preview ready. Review the totals and coverage before publishing.');
    } catch (e) {
      setError(e.message);
      setMessage('');
    } finally {
      setBusy(false);
    }
  }
  async function publish() {
    if (!preview || !confirmed || !data || busy) return;
    setBusy(true);
    setError('');
    setMessage('Publishing validated report summary…');
    try {
      const imported = {
        type: preview.type,
        extra: preview.extra,
        date: preview.date,
        coverage: preview.coverage,
        // Inventory is published as a product summary only.
        ...(preview.type === 'inventory' ? {} : { rows: preview.rows }),
        ...(preview.productAgeing!==undefined?{productAgeing:preview.productAgeing}:{}),
        expectedTotal: preview.stats.total,
        ...(preview.type === 'sales' ? { expectedAmountMinor: preview.stats.amountMinor } : {}),
      };
      const json = new TextEncoder().encode(
        JSON.stringify({
          expectedVersion: preview.expectedVersion,
          imported,
          meta: {
            fileName,
            sha256: sha,
            rows: preview.stats.included,
            skipped: preview.stats.skipped,
          },
        }),
      );
      let body = json,
        compression = 'none';
      if (typeof CompressionStream !== 'undefined') {
        body = new Uint8Array(
          await new Response(
            new Blob([json]).stream().pipeThrough(new CompressionStream('gzip')),
          ).arrayBuffer(),
        );
        compression = 'gzip';
      }
      if (body.byteLength > maxTransfer)
        throw Error(
          'Summary exceeds upload limit. Remove optional item category mapping or reduce the date range.',
        );
      const result = await jsonResponse(
        await fetch('/api/admin/publish', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-Report-Compression': compression,
          },
          body,
        }),
      );
      setPreview(null);
      setConfirmed(false);
      // Tell open dashboard tabs to reload now instead of at the next check.
      try {
        const channel = new BroadcastChannel('kf-reports');
        channel.postMessage('published');
        channel.close();
      } catch {}
      setMessage(
        'Published successfully · ' +
          (preview.type === 'sales'
            ? money(preview.stats.amountMinor) + ' sales amount'
            : fmt(result.total) + ' units') +
          (preview.type==='stockCombined'?'. Inventory and Stock ageing updated together.':'. Public dashboard updated.'),
      );
      await refresh();
      await loadHistory();
    } catch (e) {
      setError(e.message);
      setMessage('');
    } finally {
      setBusy(false);
    }
  }
  const headers = sample.find((r) => r.row === headerRow)?.cells || [];
  const duplicate = sha && history.find((h) => h.sha256 === sha && h.type === type);
  let timing = '';
  if (preview) {
    try {
      assertMonthsEnded(preview);
      assertAutoReplacement(preview,data);
      assertCombinedStockDate(preview,data);
    } catch (e) {
      timing = e.message;
    }
  }
  const update = (setter, value) => {
    setter(value);
    invalidate();
  };
  const newest = data?.stockSnapshots?.[0],
    grn = data?.grn?.coverage || [],
    sales = data?.sales?.coverage || [];
  return (
    <main className="admin-workspace ov">
      <header className="admin-head">
        <div className="brand">
          <span className="brandmark">KF</span>
          <span>
            <strong>KF Insight</strong>
            <small>Private admin panel</small>
          </span>
        </div>
        <div className="buttonrow">
          <Link className="secondary" href="/">
            Public dashboard <Icon name="arrow" size={16} />
          </Link>
          <button
            className="secondary"
            onClick={async () => {
              await fetch('/api/admin/logout', { method: 'POST' });
              router.refresh();
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <div className="pagehead">
        <div>
          <p className="eyebrow">DATA MANAGEMENT</p>
          <h1>Upload center</h1>
          <p>Choose the original Excel file, check its data and publish the report.</p>
          <small>
            Inventory {data?.inventory?.end || 'not published'} · Rolling sales through{' '}
            {data?.rolling?.end || 'not published'}
          </small>
        </div>
      </div>
      {storageError && <div className="alert">{storageError}</div>}
      <div className="stats">
        <div className="stat">
          <div className="stat-label">Latest ageing snapshot</div>
          <strong>{newest?.date || '—'}</strong>
          <small>
            {newest
              ? fmt(newest.rows.reduce((n, r) => n + r.qty, 0)) + ' units · up to 7 snapshots kept'
              : 'No stock report published'}
          </small>
        </div>
        <div className="stat">
          <div className="stat-label">GRN coverage</div>
          <strong>{grn.length ? grn.length + ' months' : '—'}</strong>
          <small>
            {grn.length ? grn[0].month + ' to ' + grn.at(-1).month : 'No purchase report published'}
          </small>
        </div>
        <div className="stat">
          <div className="stat-label">Sales coverage</div>
          <strong>{sales.length ? sales.length + ' months' : '—'}</strong>
          <small>
            {sales.length
              ? sales[0].month + ' to ' + sales.at(-1).month
              : 'No sales report published'}
          </small>
        </div>
      </div>
      <AlertSettings key={data?.version} data={data} refresh={refresh} />
      <section className="panel">
        <div className="panelhead">
          <div>
            <h2>1. Choose report and file</h2>
            <p>
              Original file stays inside your browser. Published data is public and includes
              grouped product codes, names and selling values when mapped.
            </p>
          </div>
        </div>
        <div className="typecards">
          <button
            className={type === 'stockCombined' ? 'chosen' : ''}
            onClick={() => switchType('stockCombined')}
            disabled={busy}
          >
            <Icon name="layers" />
            <span>
              <strong>Stock Report with Launch Date</strong>
              <small>Daily · Inventory + Stock ageing</small>
            </span>
          </button>
          <button
            className={type === 'grn' ? 'chosen' : ''}
            onClick={() => switchType('grn')}
            disabled={busy}
          >
            <Icon name="bars" />
            <span>
              <strong>Purchase report</strong>
              <small>Monthly · Net GRN quantities · CSV / Excel</small>
            </span>
          </button>
          <button
            className={type === 'sales' ? 'chosen' : ''}
            onClick={() => switchType('sales')}
            disabled={busy}
          >
            <Icon name="bars" />
            <span>
              <strong>Sales report</strong>
              <small>Monthly · Full amounts & sold quantities · CSV / Excel</small>
            </span>
          </button>
        </div>
        <details className="legacy-stock-uploads" open={['inventory','stock'].includes(type)?true:undefined}>
          <summary>Separate stock files (legacy)</summary>
          <div className="buttonrow">
            <button type="button" className={type==='inventory'?'primary':'secondary'} onClick={()=>switchType('inventory')} disabled={busy}>Inventory only</button>
            <button type="button" className={type==='stock'?'primary':'secondary'} onClick={()=>switchType('stock')} disabled={busy}>Stock ageing only</button>
          </div>
        </details>
        {type==='stockCombined'&&<p className="helper">Use one complete stock Excel with Product Code, Product, Selling Value, Location, Department, Category, Qty and Launch Date. Both stock reports publish together.</p>}
        <label className="dropzone">
          <Icon name="upload" size={26} />
          <strong>{fileName || (['grn','sales'].includes(type)?'Select a CSV or Excel file':'Select an Excel workbook')}</strong>
          <span>{['grn','sales'].includes(type)?'.csv or .xlsx files':'.xlsx files only'}</span>
          <input
            key={type}
            type="file"
            accept={['grn','sales'].includes(type)?'.csv,.xlsx':'.xlsx'}
            disabled={busy}
            onChange={(e) => openFile(e.target.files?.[0])}
          />
        </label>
        {duplicate && (
          <div className="alert" role="alert">
            This exact file was already published on{' '}
            {new Date(duplicate.at).toLocaleString('en-GB', { timeZone: 'Asia/Colombo' })} (
            {duplicate.period}). Publishing it again replaces the same period; totals are not added
            twice.
          </div>
        )}
      </section>
      {sheets.length > 0 && (
        <>
          <section className="panel">
            <div className="panelhead">
              <div>
                <h2>2. Map the file columns</h2>
                <p>Review the detected columns. Select the correct worksheet and header row.</p>
              </div>
            </div>
            <div className="formgrid">
              <Field label="Worksheet">
                <select
                  disabled={busy}
                  value={sheet}
                  onChange={(e) => changeSheet(Number(e.target.value))}
                >
                  {sheets.map((s, i) => (
                    <option key={i} value={i}>
                      {s}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Header row">
                <select
                  disabled={busy}
                  value={headerRow}
                  onChange={(e) => pickHeader(sample, Number(e.target.value))}
                >
                  {sample.map((r) => (
                    <option key={r.row} value={r.row}>
                      Row {r.row} ·{' '}
                      {r.cells
                        .filter((x) => x !== undefined && String(x).trim())
                        .slice(0, 4)
                        .join(' / ')
                        .slice(0, 90)}
                    </option>
                  ))}
                </select>
              </Field>
              {['stock','inventory','stockCombined'].includes(type) ? (
                <Field label="Actual stock snapshot date">
                  <input
                    disabled={busy}
                    type="date"
                    value={date}
                    onChange={(e) => update(setDate, e.target.value)}
                  />
                </Field>
              ) : (
                <div className="helper">Date range and returns are detected automatically from the file. Upload all locations and complete months through the latest transaction date.</div>
              )}
            </div>
            <div className="formgrid fields">
              {fields[type].map((f) => (
                <Field
                  key={f}
                  label={
                    label[f] +
                    ((required.includes(f) || (type==='stockCombined' && ['location','sku','product','value'].includes(f))) && !(type === 'sales' && f === 'qty') ? ' *' : '')
                  }
                >
                  <select
                    disabled={busy}
                    value={mapping[f] ?? -1}
                    onChange={(e) => {
                      setMapping((m) => ({ ...m, [f]: Number(e.target.value) }));
                      invalidate();
                    }}
                  >
                    <option value={-1}>Not mapped</option>
                    {Array.from({ length: headers.length }, (_, i) => (
                      <option value={i} key={i}>
                        {String(headers[i] ?? '(blank column)')} · column {i + 1}
                      </option>
                    ))}
                  </select>
                </Field>
              ))}
            </div>
            <details>
              <summary>View first rows of the selected sheet</summary>
              <div className="tablewrap">
                <table>
                  <tbody>
                    {sample.slice(0, 7).map((r) => (
                      <tr key={r.row}>
                        <th>Row {r.row}</th>
                        {Array.from(
                          { length: Math.min(Math.max(...sample.map((s) => s.cells.length)), 30) },
                          (_, i) => (
                            <td key={i}>{String(r.cells[i] ?? '')}</td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </section>
          <section className="panel">
            <div className="panelhead">
              <div>
                <h2>3. Apply report rules</h2>
                <p>{['sales','grn'].includes(type)?'Automatic import':'Set category mapping and exclusions to match your company report.'}</p>
              </div>
            </div>
            {['sales','grn'].includes(type)?<p className="helper">All transaction months and locations in the file will be imported. Standard return types and signed quantities are handled automatically. Re-upload whole months, not just new transactions.</p>:<>
            <div className="formgrid">
              <Field label="Category mapping (one Source | Target per line)">
                <textarea
                  disabled={busy}
                  rows={5}
                  placeholder={'0106 WORK WEAR | Work Wear\nRBL | RBL Mens Wear'}
                  value={categoryMap}
                  onChange={(e) => update(setCategoryMap, e.target.value)}
                />
              </Field>
              <Field label="Only include location (optional, exact name)">
                <input
                  disabled={busy}
                  placeholder="e.g. 13 GRN LOCATION"
                  value={locationFilter}
                  onChange={(e) => update(setLocationFilter, e.target.value)}
                />
              </Field>
              <Field label="Exclude departments (optional, one exact name per line)">
                <textarea
                  disabled={busy}
                  rows={5}
                  placeholder="Enter only approved exclusions"
                  value={excludeDepartments}
                  onChange={(e) => update(setExcludeDepartments, e.target.value)}
                />
              </Field>
            </div>
            <div className="helper">Not Launched = launch date 1900-01-01. Unrecognized categories are kept in Other.</div>
            </>}
            <button className="primary" disabled={busy} onClick={process}>
              {busy ? 'Working…' : 'Validate & preview'} <Icon name="arrow" size={17} />
            </button>
          </section>
        </>
      )}
      {error && (
        <div role="alert" className="alert">
          {error}
        </div>
      )}
      {message && (
        <div role="status" className="notice">
          {message}
        </div>
      )}
      {preview && (
        <section className="panel">
          <div className="panelhead">
            <div>
              <h2>4. Review and publish</h2>
              {preview.type === 'sales' && !preview.extra && (
                <div className="alert">
                  No complete 90-day window. Publishing recent months will disable current cover
                  metrics. Include at least four months with quantities.
                </div>
              )}
              <p>{preview.type==='stockCombined'?'Check the shared stock quantity and snapshot date. Inventory and Stock ageing will publish together.':'Check the source total, excluded rows and unknown categories.'}</p>
            </div>
          </div>
          <div className="stats">
            <div className="stat">
              <div className="stat-label">
                {preview.type === 'sales' ? 'Included full sales amount' : 'Included quantity'}
              </div>
              <strong>
                {preview.type === 'sales'
                  ? money(preview.stats.amountMinor)
                  : fmt(preview.stats.total)}
              </strong>
              <small>
                {fmt(preview.stats.included)} rows included
                {preview.type === 'sales' && preview.stats.hasQty
                  ? ' · ' + fmt(preview.stats.total) + ' units'
                  : ''}
              </small>
            </div>
            <div className="stat">
              <div className="stat-label">Rows skipped</div>
              <strong>{fmt(preview.stats.skipped)}</strong>
              <small>Outside period or selected filters</small>
            </div>
            <div className="stat">
              <div className="stat-label">
                Other category{preview.type === 'sales' ? ' (amount)' : ''}
              </div>
              <strong>
                {preview.type === 'sales'
                  ? money(
                      preview.rows
                        .filter((r) => r.category === 'Other')
                        .reduce((s, r) => s + (r.amountMinor || 0), 0),
                    )
                  : fmt(preview.stats.unknownQty)}
              </strong>
              <small>Review unmapped source categories</small>
            </div>
            {['stock','stockCombined'].includes(type) && (
              <div className="stat">
                <div className="stat-label">Not launched</div>
                <strong>{fmt(preview.stats.notLaunched)}</strong>
                <small>1900-01-01</small>
              </div>
            )}
          </div>
          <p className="helper">
            {['stock', 'inventory', 'stockCombined'].includes(preview.type)
              ? 'Stock as at ' + preview.date
              : (preview.type === 'sales' ? 'Sales months ' : 'GRN months ') +
                preview.coverage
                  .map(
                    (c) =>
                      c.month +
                      (c.status === 'partial' ? ' (partial through ' + c.through + ')' : ''),
                  )
                  .join(', ')}{' '}
            · 50% OFF merged promo units: {fmt(preview.stats.mergedQty)}.
          </p>
          {preview.detectedPeriod&&<div className="notice">Detected transactions: <b>{preview.detectedPeriod.first} – {preview.detectedPeriod.last}</b>. {preview.detectedPeriod.through?'Final month treated as partial. ':''}Confirm the file contains every transaction from the start of each included month; publishing replaces those months.</div>}
          {preview.stats.unobservedMonths?.length > 0 && (
            <div className="alert">
              No matching source rows for {preview.stats.unobservedMonths.join(', ')}. These months
              are not published as zero and existing coverage for them is not replaced.
            </div>
          )}
          {preview.unknown.length > 0 && (
            <details open>
              <summary>Unmapped source categories</summary>
              <div className="tablewrap">
                <table>
                  <thead>
                    <tr>
                      <th>Source category</th>
                      <th>{preview.type === 'sales' ? 'Amount (LKR)' : 'Quantity'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.unknown.map(([c, q]) => (
                      <tr key={c}>
                        <th>{c}</th>
                        <td>{preview.type === 'sales' ? money(q) : fmt(q)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
          <div className="tablewrap smalltable">
            <table>
              <thead>
                <tr>
                  <th>Category</th>
                  <th>
                    {preview.type === 'sales' ? 'Preview full amount (LKR)' : 'Preview quantity'}
                  </th>
                </tr>
              </thead>
              <tbody>
                {[...CATEGORIES, 'Other'].map((c) => (
                  <tr key={c}>
                    <th>{c}</th>
                    <td>
                      {preview.type === 'sales'
                        ? money(
                            preview.rows
                              .filter((r) => r.category === c)
                              .reduce((s, r) => s + (r.amountMinor || 0), 0),
                          )
                        : fmt(
                            preview.rows
                              .filter((r) => r.category === c)
                              .reduce((s, r) => s + r.qty, 0),
                          )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ReplaceSummary preview={preview} data={data} />
          {timing && (
            <div className="alert" role="alert">
              {timing}
            </div>
          )}
          {preview.expectedVersion !== data?.version && (
            <div className="alert">
              Published data changed while you were preparing the file. Re-run preview before
              publishing.
            </div>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />{' '}
            {preview.detectedPeriod&&'This export contains all transactions for the included months, through the detected end date. '}I checked the source quantities, category mapping and dates, and understand these
            stock and sales quantities will be visible on the public dashboard. Sales amounts remain in the private import data.
          </label>
          <button
            className="primary"
            disabled={!confirmed || busy || !data || !!timing || preview.expectedVersion !== data.version}
            onClick={publish}
          >
            {preview.type==='stockCombined'?'Publish both stock reports':'Publish report'} <Icon name="arrow" size={17} />
          </button>
        </section>
      )}
      <UploadHistory history={history} />
    </main>
  );
}
export default function AdminClient({ authenticated, configured }) {
  return authenticated ? (
    <AdminWorkspace />
  ) : (
    <div className="loginscreen">
      <Login configured={configured} />
    </div>
  );
}
const THRESHOLDS = [
  ['low', 'Low stock cover: category under (days)', 1],
  ['high', 'Overstock: category over (days)', 2],
  ['drop', 'Sales decline: month-on-month drop of at least (%)', 1],
  ['lowStock', 'Low stock: selling product with this many units or fewer', 0],
  ['slowDays', 'Slow moving: product cover over (days)', 1],
  ['agedUnits', 'Over 350 days: alert when units exceed', 0],
  ['notLaunchedUnits', 'Not launched: alert when units exceed', 0],
];
function AlertSettings({ data, refresh }) {
  const [err, set] = useState('');
  if (!data) return null;
  return (
    <details className="panel">
      <summary>Stock and sales alert thresholds</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const imported = { type: 'settings' };
          for (const [k, v] of new FormData(e.currentTarget)) imported[k] = Number(v);
          try {
            await jsonResponse(
              await fetch('/api/admin/publish', {
                method: 'POST',
                body: JSON.stringify({ expectedVersion: data.version, imported }),
              }),
            );
            await refresh();
          } catch (ex) {
            set(ex.message);
          }
        }}
      >
        <div className="formgrid">
          {THRESHOLDS.map(([k, t, min]) => (
            <Field label={t} key={k}>
              <input
                name={k}
                type="number"
                min={min}
                step="1"
                required
                defaultValue={data.settings?.[k] ?? DEFAULT_SETTINGS[k]}
              />
            </Field>
          ))}
        </div>
        <button className="primary">Save thresholds</button>
        {err}
      </form>
    </details>
  );
}
