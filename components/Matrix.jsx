'use client';
import { useState } from 'react';
import { Exports } from './InsightTable';
import { matrixReport } from '../lib/analytics.mjs';
import { formatPerformance } from '../lib/performance-model.mjs';

// Expandable two-level matrix with optional heatmap shading.
export default function Matrix({ title, note, result, columns, headers, first = 'Row labels', valueFormat = 'units', filename, warnings, initiallyExpanded = false, initialHeat = true, ageingLayout = false }) {
  const [expanded, setExpanded] = useState(initiallyExpanded ? result.departments.map(g=>g.label) : []),
    [heat, setHeat] = useState(initialHeat);
  const report = matrixReport(result, {
    title, subtitle: note, columns, headers, expanded, valueFormat, filename,
    warnings: warnings || (note ? [note] : []),
  });
  if(ageingLayout){report.ageingMatrix=true;report.firstHeader=first;}
  const max = Math.max(
    1,
    ...result.departments.flatMap((g) => g.children.flatMap((c) => c.values.map((v) => Math.abs(v ?? 0)))),
  );
  const shade = (v, parent) =>
    heat && !parent && v
      ? { background: 'rgba(var(--heat),' + (0.06 + Math.min(1, Math.abs(v) / max) * 0.5).toFixed(3) + ')' }
      : undefined;
  const toggle = (label) =>
    setExpanded((list) => (list.includes(label) ? list.filter((x) => x !== label) : [...list, label]));
  return (
    <section className="bi-box">
      <div className="bi-head">
        <div>
          <h2>{title}</h2>
          {note && <small>{note}</small>}
        </div>
        <Exports report={report} />
      </div>
      <div className="matrix-tools">
        <button className="textbutton" onClick={() => setExpanded(result.departments.map((g) => g.label))}>
          Expand all
        </button>
        <button className="textbutton" onClick={() => setExpanded([])}>
          Collapse all
        </button>
        <label>
          <input type="checkbox" checked={heat} onChange={(e) => setHeat(e.target.checked)} /> Heatmap
        </label>
      </div>
      {report.rows.length ? (
        <div className="tablewrap matrix">
          <table aria-label={title}>
            <thead>
              <tr>
                <th scope="col">{first}</th>
                {report.headers.map((h) => (
                  <th scope="col" key={h}>
                    {h}
                  </th>
                ))}
                <th scope="col">Grand Total</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((r) => (
                <tr key={(r.parent || '') + '/' + r.label} className={r.isSubtotal ? 'parent' : 'child'}>
                  <th scope="row">
                    {r.isSubtotal ? (
                      <button className="grn-toggle" aria-expanded={r.expanded} onClick={() => toggle(r.label)}>
                        <span aria-hidden="true">{r.expanded ? '−' : '+'}</span>
                        {r.label}
                      </button>
                    ) : (
                      r.label
                    )}
                  </th>
                  {r.values.map((v, i) => (
                    <td key={i} style={shade(v, r.isSubtotal)}>
                      {formatPerformance(v, valueFormat)}
                    </td>
                  ))}
                  <td className="row-total">{formatPerformance(r.total, valueFormat)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>Grand Total</th>
                {report.totals.map((v, i) => (
                  <td key={i}>{formatPerformance(v, valueFormat)}</td>
                ))}
                <td>{formatPerformance(report.grandTotal, valueFormat)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="bi-empty short">No data for this selection</div>
      )}
    </section>
  );
}
