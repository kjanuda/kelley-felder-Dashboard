'use client';
import {CATEGORIES} from '../lib/report-model.mjs';
import {Exports} from './InsightTable';
const format = n => n===0?'-':n.toLocaleString('en-US');

export default function AgeingDownload({category,select,linked,setCombine,selectDepartment}) {
  const {report,selectedDepartments,has70,combined}=linked;
  return <section className="panel">
    <div className="panelhead"><div><h2>Download stock ageing</h2><p>Select a department row, or All Departments below.</p></div><Exports report={report}/></div>
    <div className="buttonrow">{CATEGORIES.map(c=><button key={c} type="button" className={c===category?'primary':'secondary'} onClick={()=>select(c)}>{c}</button>)}</div>
    {has70&&<label className="check"><input type="checkbox" checked={combined} onChange={e=>setCombine(e.target.checked)}/>Include 70% OFF in the 50% OFF row</label>}
    {report.canExport?<div className="ageing-linked-preview">
      <table className="ageing-linked-grid" aria-label={report.title}>
        <colgroup><col className="ageing-department-col"/>{report.headers.map(h=><col key={h}/>)}<col/></colgroup>
        <thead>
          <tr><th colSpan={report.headers.length+2} className="ageing-link-title">{report.title}</th></tr>
          <tr><th scope="col">Department</th>{report.headers.map(h=><th key={h} scope="col">{h}</th>)}<th scope="col">Grand Total</th></tr>
        </thead>
        <tbody>{report.rows.map(r=><tr key={r.label} className={selectedDepartments.includes(r.label)?'ageing-selected':''} onClick={()=>selectDepartment(r.label)}>
          <th scope="row"><button type="button" aria-pressed={selectedDepartments.includes(r.label)} onClick={e=>{e.stopPropagation();selectDepartment(r.label);}}>{r.label}</button></th>
          {r.values.map((v,i)=><td key={i}>{format(v)}</td>)}<td>{format(r.total)}</td>
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">Category total</th>{report.totals.map((v,i)=><td key={i}>{format(v)}</td>)}<td>{format(report.grandTotal)}</td></tr></tfoot>
      </table>
    </div>:<p className="helper">No stock matches these filters.</p>}
  </section>;
}
