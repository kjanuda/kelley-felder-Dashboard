'use client';
import {useState} from 'react';
import {buildGrnSelection,buildSalesSelection,grnSelectionOptions,QUICK_GRN_ROWS} from '../lib/grn-selection.mjs';
import {formatPerformance} from '../lib/performance-model.mjs';
import {downloadReport} from '../lib/report-export.mjs';

export default function GrnSelection({report,filterNote='' }){
 const [selection,setSelection]=useState(''),[busy,setBusy]=useState(''),[status,setStatus]=useState('');
 const sales=report.type==='sales',kind=sales?'Sales':'GRN';
 const options=grnSelectionOptions(report);
 const quick=QUICK_GRN_ROWS.map(([label,key])=>({label,option:options.find(o=>o.label===key&&(key.startsWith('01')?o.row.parent==='01 LADIES WEAR':!o.row.parent))}));
 const selected=options.find(o=>o.id===selection)||quick[0].option||options[0];
 const detail=selected&&(sales?buildSalesSelection:buildGrnSelection)(report,selected.id);
 function choose(id){setSelection(id);setStatus('');}
 async function download(format){
  if(!detail?.canExport||busy)return;
  setBusy(format);setStatus('');
  try{await downloadReport(filterNote?{...detail,warnings:[...detail.warnings,'Filters: '+filterNote]}:detail,format);setStatus('Download prepared.');}
  catch(e){setStatus(e.message);}finally{setBusy('');}
 }
 return <section className="panel grn-selection-panel">
  <div className="panelhead grn-summary-head">
   <h2>Download {kind} by category</h2>
   <div className="buttonrow">{['png','xlsx','jpg'].map(format=><button key={format} className="primary" disabled={!detail?.canExport||!!busy} onClick={()=>download(format)}>↓ {format==='xlsx'?'Excel (.xlsx)':format.toUpperCase()}</button>)}</div>
  </div>
  <div className="buttonrow grn-selection-options" role="group" aria-label={kind+' category shortcuts'}>{quick.map(({label,option})=><button key={label} className={selected?.id===option?.id&&option?'primary':'secondary'} disabled={!option} aria-pressed={!!option&&selected?.id===option.id} onClick={()=>choose(option.id)}>{label}</button>)}</div>
  <label className="filter grn-selection-filter">Department / category<select aria-label={kind+' department or category'} value={selected?.id||''} disabled={!options.length} onChange={e=>choose(e.target.value)}>{!options.length&&<option value="">No matching rows</option>}{options.map(o=><option key={o.id} value={o.id}>{o.display}</option>)}</select></label>
  {detail?<><div className="tablewrap grn-selection-table"><table aria-label={'Selected '+kind+' quantities'}>
   <caption>{detail.title}</caption>
   <thead><tr><th scope="col">Row Labels</th>{detail.headers.map((h,i)=><th key={i} scope="col">{h}</th>)}<th scope="col">{detail.missing.length?'Available total':'Grand Total'}</th></tr></thead>
   <tbody>{detail.rows.map(r=><tr key={r.label}><th scope="row">{r.label}</th>{r.values.map((v,i)=><td key={i}>{formatPerformance(v)}</td>)}<td>{formatPerformance(r.total)}</td></tr>)}</tbody>
  </table></div>{detail.missing.length>0&&<p className="datanote">N/A: source months unavailable. Total includes available months only.</p>}</>:<p className="datanote">No matching {kind} data for the current filters.</p>}
  {sales&&detail?.warnings.filter(w=>w.startsWith('Exact daily ')||w.startsWith('Sales incomplete months:')||w.startsWith('Quantity unavailable for:')).map(w=><p key={w} className="datanote">{w}</p>)}
  {status&&<p role="status" className="helper">{status}</p>}
 </section>;
}
