'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight, Download, Maximize2, Minimize2, Table2, Clock3 } from 'lucide-react';
import { downloadReport } from '../lib/report-export.mjs';
import { formatPerformance } from '../lib/performance-model.mjs';
import { grid } from '../lib/insights.mjs';

// Builds an exportable report from the rows behind a chart.
export function tableReport({ title, subtitle, headers, rows, totals, formats, filename, noSum = [] }) {
  const summable = (i) => formats?.[i] !== 'percentage' && !noSum.includes(i);
  const sums = headers.map((_, i) =>
    summable(i) ? rows.reduce((n, r) => n + (r.values[i] ?? 0), 0) : null,
  );
  const report = grid(
    title,
    headers,
    rows,
    totals || sums,
    subtitle ? [subtitle] : [],
    [],
    totals === false ? undefined : headers.map((_, i) => (summable(i) ? 'sum' : null)),
  );
  report.columnFormats = formats || headers.map(() => 'units');
  report.valueFormat = report.columnFormats.includes('money') ? 'money' : 'units';
  report.filename = filename || title;
  report.noTotal = totals === false;
  if (report.noTotal) report.totals = headers.map(() => null);
  return report;
}

export function ExportMenu({ report, chartRef }) {
  const [error, setError] = useState('');
  return (
    <details className="menu">
      <summary title="Download" aria-label={'Download ' + report.title}>
        <Download size={16} />
      </summary>
      <div className="menu-pop">
        {['xlsx', 'pdf', 'png', 'jpg'].map((format) => (
          <button
            key={format}
            disabled={!report.canExport}
            onClick={async (e) => {
              const menu = e.currentTarget.closest('details');
              try {
                setError('');
                await downloadReport(report, format);
                menu.open = false;
              } catch (ex) {
                setError(ex.message);
              }
            }}
          >
            Table · {format === 'xlsx' ? 'Excel' : format.toUpperCase()}
          </button>
        ))}
        {chartRef && (
          <button
            onClick={(e) => {
              const chart = chartRef.current;
              if (!chart) return setError('Chart is not ready.');
              const a = document.createElement('a');
              a.href = chart.getDataURL({
                type: 'png',
                pixelRatio: 2,
                backgroundColor: getComputedStyle(document.documentElement)
                  .getPropertyValue('--chart-surface')
                  .trim(),
              });
              a.download = report.filename.replace(/[<>:"/\\|?*]/g, '-') + ' chart.png';
              a.click();
              e.currentTarget.closest('details').open = false;
            }}
          >
            Chart picture · PNG
          </button>
        )}
        {error && <small role="alert">{error}</small>}
      </div>
    </details>
  );
}

export function SimpleTable({ report, onPick }) {
  return (
    <div className="tablewrap panel-table">
      <table aria-label={report.title}>
        <thead>
          <tr>
            <th scope="col">Item</th>
            {report.headers.map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.rows.map((r, i) => (
            <tr key={i}>
              <th scope="row">
                {onPick ? (
                  <button className="textbutton" onClick={() => onPick(r.label)}>
                    {r.label}
                  </button>
                ) : (
                  r.label
                )}
              </th>
              {r.values.map((v, j) => (
                <td key={j}>{formatPerformance(v, report.columnFormats[j])}</td>
              ))}
            </tr>
          ))}
        </tbody>
        {!report.noTotal && (
          <tfoot>
            <tr>
              <th>Grand total</th>
              {report.totals.map((v, j) => (
                <td key={j}>{formatPerformance(v, report.columnFormats[j])}</td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

export function TablePanel({ title, note, report, onPick, actions }) {
  return (
    <section className="bi-box">
      <div className="bi-head">
        <div>
          <h2>{title}</h2>
          {note && <small>{note}</small>}
        </div>
        <div className="bi-actions">
          {actions}
          <ExportMenu report={report} />
        </div>
      </div>
      {report.rows.length ? (
        <SimpleTable report={report} onPick={onPick} />
      ) : (
        <div className="bi-empty short">No data for this selection</div>
      )}
    </section>
  );
}

export default function Panel({ title, note, href, report, chartRef, wide, onPick, actions, footer, children }) {
  const [full, setFull] = useState(false),
    [table, setTable] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    if (!full) return;
    const escape = (e) => e.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', escape);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', escape);
      document.body.style.overflow = '';
    };
  }, [full]);
  return (
    <section ref={root} className={'bi-box' + (full ? ' enlarged' : '') + (wide ? ' wide' : '')}>
      <div className="bi-head">
        <div>
          <h2>{title}</h2>
          {note && <small>{note}</small>}
        </div>
        <div className="bi-actions">
          {actions}
          {report && (
            <>
              <button
                title={table ? 'Show chart' : 'Show data table'}
                aria-label={(table ? 'Show chart for ' : 'Show data table for ') + title}
                aria-pressed={table}
                onClick={() => setTable(!table)}
              >
                <Table2 size={16} />
              </button>
              <ExportMenu report={report} chartRef={table ? null : chartRef} />
            </>
          )}
          {href && (
            <Link aria-label={'Open the ' + title + ' report'} title="Open report" href={href}>
              <ArrowUpRight size={17} />
            </Link>
          )}
          <button
            title={full ? 'Close full screen' : 'Full screen'}
            aria-label={(full ? 'Close full screen ' : 'Full screen ') + title}
            onClick={() => setFull(!full)}
          >
            {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>
      {table && report ? <SimpleTable report={report} onPick={onPick} /> : children}
      {footer && (
        <p className="panel-foot">
          <Clock3 size={14} aria-hidden="true" /> {footer}
        </p>
      )}
    </section>
  );
}
