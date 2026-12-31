'use client';
import { useMemo } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import Shell, { Icon } from './Shell';
import { useReports } from './useReports';
import { useFilters } from './useFilters';
import FilterBar from './FilterBar';
import { prepare, calculate } from '../lib/insights.mjs';
import { resolveSalesRange, sliceSalesDates, latestSalesDate } from '../lib/sales-range.mjs';
import { dateLabel, monthLabel } from '../lib/report-model.mjs';

const colombo = (value) =>
  new Date(value).toLocaleString('en-GB', {
    timeZone: 'Asia/Colombo',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
const monthEnd = (c) =>
  c.status === 'partial' && c.through
    ? c.through
    : new Date(Date.UTC(+c.month.slice(0, 4), +c.month.slice(5), 0)).toISOString().slice(0, 10);

export function Freshness({ data, checkedAt, salesOnly = false }) {
  const latest = (store) => store?.coverage?.at(-1);
  const items = [
    ['Sales to', data.rolling?.end || (latest(data.sales) && monthEnd(latest(data.sales)))],
    ['GRN to', latest(data.grn) && monthEnd(latest(data.grn))],
    ['Stock as at', data.inventory?.end],
    ['Ageing as at', data.stockSnapshots?.[0]?.date],
  ];
  return (
    <div className="freshbar" aria-label="Data freshness">
      {(salesOnly ? items.slice(0,1) : items).map(([label, value]) => {
        const age = value ? Math.floor((Date.now() - Date.parse(value)) / 86400000) : null;
        return (
          <span key={label} className={!value ? 'none' : age > 7 ? 'stale' : ''}>
            {age > 7 && <AlertTriangle size={12} />}
            {label} <b>{value ? dateLabel(value) : 'not published'}</b>
            {age > 7 && <em>{age} days old</em>}
          </span>
        );
      })}
      <span>
        Published <b>{data.updatedAt ? colombo(data.updatedAt) + ' SLST' : '—'}</b>
        {!salesOnly && checkedAt && <em>checked {checkedAt.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</em>}
      </span>
    </div>
  );
}

export function PartialNote({ data, months }) {
  const notes = [];
  for (const [label, store] of [
    ['Sales', data.sales],
    ['GRN', data.grn],
  ]) {
    const coverage = new Map((store?.coverage || []).map((c) => [c.month, c]));
    const missing = months.filter((m) => !coverage.has(m)),
      partial = months.filter((m) => coverage.get(m)?.status === 'partial');
    if (missing.length === months.length) notes.push(label + ': no data for this period.');
    else {
      if (missing.length)
        notes.push(label + ' missing ' + missing.map(monthLabel).join(', ') + ' (not counted as zero).');
      if (partial.length)
        notes.push(label + ' partial ' + partial.map(monthLabel).join(', ') + ' (in totals, not in averages).');
    }
  }
  return notes.length ? (
    <p className="datanote">
      <AlertTriangle size={14} /> {notes.join(' ')}
    </p>
  ) : null;
}

export default function ReportPage({
  section,
  title,
  description,
  period = true,
  last12Sales = false,
  hide,
  transform,
  className = '',
  children,
}) {
  const { data: publishedData, error, loading, refresh, checkedAt } = useReports();
  const { f: urlFilters, apply, reset, toggle } = useFilters();
  const selection = useMemo(() => {
    if(!last12Sales || !publishedData) return { f:urlFilters, data:publishedData };
    try {
      const f={...urlFilters,...resolveSalesRange(publishedData,urlFilters)};
      if(f.month && (f.month<f.from||f.month>f.to)) f.month='';
      const data=f.salesPreset==='custom'?sliceSalesDates(publishedData,f.saleFrom,f.saleTo):publishedData;
      return {f,data};
    } catch(e) { return {f:urlFilters,data:publishedData,problem:e.message}; }
  },[publishedData,urlFilters,last12Sales]);
  const {f,data}=selection;
  const prepared = useMemo(() => (data ? prepare(data) : null), [data]);
  const base = useMemo(
    () => (prepared && transform ? transform(prepared, f) : prepared),
    [prepared, transform, f],
  );
  const result = useMemo(() => {
    if (selection.problem) return { problem:selection.problem };
    if (!data) return {};
    try {
      return { m: calculate(data, base, f) };
    } catch (e) {
      return { problem: e.message };
    }
  }, [data, base, f, selection.problem]);
  return (
    <Shell>
      <div className={'bi ' + className}>
        <header className="bi-title">
          <div>
            {section && <p className="eyebrow">{section}</p>}
            <h1>{title}</h1>
            {description && <p className="bi-sub">{description}</p>}
          </div>
          <button className="secondary" onClick={refresh}>
            <RefreshCw size={15} /> Refresh
          </button>
        </header>
        {error && (
          <div role="alert" className="alert">
            {error}
            {data ? ' Showing the last data received.' : ''}
          </div>
        )}
        {loading ? (
          <div className="skeleton" role="status" aria-label="Loading reports">
            {Array.from({ length: 8 }, (_, i) => (
              <i key={i} />
            ))}
          </div>
        ) : !data?.updatedAt ? (
          !error && (
            <section className="bi-box emptystate">
              <Icon name="layers" size={34} />
              <h2>No reports published yet</h2>
              <p>
                Upload the Inventory, Stock with Launch Date, Sales and Purchase workbooks in the
                admin upload center. Dashboards update as soon as they are published.
              </p>
              <Link className="primary" href="/admin">
                Open admin upload center <Icon name="arrow" size={17} />
              </Link>
            </section>
          )
        ) : (
          <>
            <Freshness data={publishedData} checkedAt={checkedAt} salesOnly={last12Sales} />
            {result.problem ? (
              <div className="alert">
                {result.problem}{' '}
                <button className="secondary" onClick={reset}>
                  Reset filters
                </button>
              </div>
            ) : (
              <>
                <FilterBar {...{ base, m: result.m, f, apply, reset, period, hide, last12Sales, salesMax:latestSalesDate(publishedData) }} />
                {!!f.location?.length && !result.m.allGrn.length && !!data.grn?.rows?.length && !last12Sales && !hide?.includes('location') && (
                  <p className="datanote">
                    <AlertTriangle size={14} /> GRN is recorded at receiving locations, so the
                    selected location shows no goods received. This is not zero GRN for those shops.
                  </p>
                )}
                {children({ data, base, m: result.m, f, apply, toggle })}
              </>
            )}
          </>
        )}
      </div>
    </Shell>
  );
}
