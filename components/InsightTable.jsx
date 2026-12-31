'use client';
import { useState } from 'react';
import { downloadReport } from '../lib/report-export.mjs';
import { formatPerformance } from '../lib/performance-model.mjs';
export function Exports({ report, imageReport, pageImages=false }) {
  const [error, set] = useState('');
  return (
    <div className="bi-actions">
      {['xlsx', 'pdf', 'png', 'jpg'].map((f) => (
        <button
          disabled={!report.canExport}
          className="secondary"
          key={f}
          onClick={async () => {
            try {
              set('');
              await downloadReport((f==='png'||f==='jpg')&&imageReport?imageReport:report, f);
            } catch (e) {
              set(e.message);
            }
          }}
        >
          {f === 'xlsx' ? 'Excel' : f.toUpperCase()+(pageImages&&['png','jpg'].includes(f)?' (page)':'')}
        </button>
      ))}
      {error}
    </div>
  );
}
export default function InsightTable({ report, choose }) {
  return (
    <section className="bi-box">
      <div className="bi-head">
        <div>
          <h2>{report.title}</h2>
          <small>{report.subtitle}</small>
        </div>
        <Exports report={report} />
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Row labels</th>
              {report.headers.map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[
              ...report.rows,
              { label: 'Grand total', values: report.totals, isSubtotal: true },
            ].map((r, i) => (
              <tr key={i} className={r.isSubtotal ? 'bi-total' : ''}>
                <th>
                  {choose && !r.isSubtotal ? (
                    <button className="textbutton" onClick={() => choose(r.label)}>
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
        </table>
      </div>
    </section>
  );
}
