'use client';
import {subcategoryAgeingReport,ALL_AGEING_DEPARTMENTS} from '../lib/department-category-share.mjs';
import {filterSummary} from './ChartPanel';
import {Exports} from './InsightTable';
const fmt=n=>n===0?'-':n.toLocaleString('en-US');

export default function DepartmentCategoryAgeing({date,rows,filters,category,linked,selectDepartment}) {
  const department=linked.allDepartments?'All Departments':linked.departmentSelection;
  const scope=filterSummary(filters);
  const report=subcategoryAgeingReport(rows,{date,category,combine:linked.combined,selectedRows:linked.selectedRows,allDepartments:linked.allDepartments,scope});
  return <section className="panel department-category-ageing" aria-label="Stock ageing by selected sub category">
    <div className="panelhead"><h2>Sub Category stock ageing</h2><Exports report={report}/></div>
    <div className="department-ageing-controls">
      <label>Department<select value={linked.departmentSelection||ALL_AGEING_DEPARTMENTS} onChange={e=>selectDepartment(e.target.value)} disabled={!linked.report.rows.length}>
        <option value={ALL_AGEING_DEPARTMENTS}>All Departments</option>
        {linked.report.rows.map(r=><option key={r.label} value={r.label}>{r.label}</option>)}
      </select></label>
      {!!linked.selectedRows.length&&<span className="ageing-linked-context" aria-live="polite"><strong>{category} / {department}: {fmt(linked.selectedTotal)} units</strong></span>}
    </div>
    {report.status==='mismatch'?<p className="alert">Sub category ageing does not reconcile with the selected summary.</p>:report.canExport?<><div className="ageing-linked-preview subcategory-ageing-preview">
      <table className="ageing-linked-grid subcategory-ageing-grid" aria-label={report.title}>
        <colgroup><col className="ageing-department-col"/>{report.headers.map(h=><col key={h}/>)}<col/></colgroup>
        <thead><tr><th colSpan={report.headers.length+2} className="ageing-link-title">{report.title}</th></tr>
          <tr><th scope="col">Sub Category</th>{report.headers.map(h=><th scope="col" key={h}>{h}</th>)}<th scope="col">Grand Total</th></tr>
        </thead>
        <tbody>{report.rows.map(r=><tr key={r.label}><th scope="row">{r.label}</th>{r.values.map((v,i)=><td key={i}>{fmt(v)}</td>)}<td>{fmt(r.total)}</td></tr>)}</tbody>
        <tfoot><tr><th scope="row">Selected total</th>{report.totals.map((v,i)=><td key={i}>{fmt(v)}</td>)}<td>{fmt(report.grandTotal)}</td></tr></tfoot>
      </table>
    </div>{report.warnings.filter(w=>w.startsWith('Unspecified:')).map(w=><p key={w} className="helper">{w}</p>)}</>:<p className="helper">No sub categories match this selection.</p>}
  </section>;
}
