'use client';
import {useMemo,useState} from 'react';
import {monthRange} from '../lib/report-model.mjs';
import {formatPerformance} from '../lib/performance-model.mjs';
import {buildMonthlyComparisonReports} from '../lib/monthly-comparison.mjs';
import {downloadReport} from '../lib/report-export.mjs';

function MonthlyTable({report,filterNote}){
 const [busy,setBusy]=useState(''),[status,setStatus]=useState('');
 async function exportMonth(format){
  if(!report.canExport||busy)return;
  setBusy(format);setStatus('');
  try{
   const named=filterNote?{...report,filename:report.title+' - '+filterNote,warnings:[...report.warnings,'Filters: '+filterNote]}:report;
   await downloadReport(named,format);
   setStatus('Download prepared.');
  }catch(e){setStatus(e.message);}finally{setBusy('');}
 }
 const cell=(v,i)=>formatPerformance(v,report.columnFormats[i]);
 return <section className="panel grn-summary-panel monthly-comparison-table" aria-label={report.title}>
  <div className="panelhead grn-summary-head">
   <div><h2>{report.title}</h2><p>{report.subtitle}</p></div>
   <div className="buttonrow">{['png','jpg','pdf','xlsx'].map(f=><button key={f} type="button" className="primary" disabled={!report.canExport||!!busy} onClick={()=>exportMonth(f)}>↓ {f==='xlsx'?'Excel (.xlsx)':f.toUpperCase()}</button>)}</div>
  </div>
  {!report.canExport&&<p className="datanote" role="status">N/A: matching complete-month GRN and Sales quantities are unavailable.</p>}
  <div className="tablewrap grn-summary-table perf-table perf-comparison">
   <table aria-label={report.title}>
    <thead><tr><th scope="col">Row Labels</th>{report.headers.map((h,i)=><th scope="col" key={i}>{h}</th>)}</tr></thead>
    <tbody>{report.rows.map(r=><tr key={r.label}><th scope="row">{r.label}</th>{r.values.map((v,i)=><td key={i}>{cell(v,i)}</td>)}</tr>)}</tbody>
    <tfoot><tr><th scope="row">Grand Total</th>{report.totals.map((v,i)=><td key={i}>{cell(v,i)}</td>)}</tr></tfoot>
   </table>
  </div>
  {status&&<p role="status" className="helper">{status}</p>}
 </section>;
}

export default function MonthlyComparisonTables({data,defaultMonth,grnLocation,salesLocation,category,matchScope,filterNote}){
 // Separate controls: applying months never changes the main comparison.
 const [from,setFrom]=useState(defaultMonth),[to,setTo]=useState(defaultMonth);
 const [range,setRange]=useState({from:defaultMonth,to:defaultMonth}),[error,setError]=useState('');
 const result=useMemo(()=>{
  try{return {reports:buildMonthlyComparisonReports(data,{...range,grnLocation,salesLocation,category,matchScope})};}
  catch(e){return {reports:[],error:e.message};}
 },[data,range,grnLocation,salesLocation,category,matchScope]);
 return <div className="monthly-comparison-tables">
  <section className="panel">
   <div className="panelhead"><h2>Monthly GRN vs Sales</h2></div>
   <form className="sales-custom-range comparison-date-control" aria-label="Monthly GRN vs Sales range" onSubmit={e=>{
    e.preventDefault();
    try{monthRange(from,to,36);setRange({from,to});setError('');}catch(e){setError(e.message);}
   }}>
    <label>From month<input type="month" aria-label="Monthly comparison from month" required value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></label>
    <label>To month<input type="month" aria-label="Monthly comparison to month" required value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></label>
    <button type="submit" className="primary">Apply months</button>
    {error&&<p role="alert">{error}</p>}
   </form>
   <p className="helper">Full calendar months · {result.reports.length} {result.reports.length===1?'table':'tables'} · Same category, location and department filters as above.</p>
   {result.error&&<p role="alert" className="datanote">{result.error}</p>}
  </section>
  {result.reports.map(report=><MonthlyTable key={report.month} report={report} filterNote={filterNote}/>)}
 </div>;
}
