'use client';
import {useMemo,useState} from 'react';
import {Count} from './Motion';
import {buildGrnSummary,summaryLocations,ALL_LOCATIONS,MANAGEMENT,SOURCE} from '../lib/grn-summary.mjs';
import {downloadReport} from '../lib/report-export.mjs';
const format=v=>v===null?'N/A':v===0?'–':v<0?'('+Math.abs(v).toLocaleString('en-US')+')':v.toLocaleString('en-US');
const monthBack=(s,n)=>{const [y,m]=s.split('-').map(Number);return new Date(Date.UTC(y,m-1-n,1)).toISOString().slice(0,7);};
export default function GrnSummary({data}){
  const coverage=(data.grn?.coverage||[]).map(c=>c.month).sort();
  const latest=coverage.at(-1)||'';
  const [from,setFrom]=useState(''),[to,setTo]=useState(''),[location,setLocation]=useState(''),[layout,setLayout]=useState(MANAGEMENT),[expanded,setExpanded]=useState(['01 LADIES WEAR']),[busy,setBusy]=useState(''),[status,setStatus]=useState('');
  const locations=useMemo(()=>summaryLocations(data),[data]);
  const selectedLocation=locations.includes(location)||location===ALL_LOCATIONS?location:locations.includes('13 GRN LOCATION')?'13 GRN LOCATION':ALL_LOCATIONS;
  const actualTo=to||latest,actualFrom=from||(latest?monthBack(latest,11):'');
  const {report,error}=useMemo(()=>{if(!actualFrom||!actualTo)return {error:'No published GRN months. Upload a Purchase workbook or open the historical GRN summary reference.'};try{return {report:buildGrnSummary(data,{from:actualFrom,to:actualTo,location:selectedLocation,layout,expanded})};}catch(e){return {error:e.message};}},[data,actualFrom,actualTo,selectedLocation,layout,expanded]);
  function toggle(label){setExpanded(v=>v.includes(label)?v.filter(x=>x!==label):[...v,label]);}
  function selectLayout(value){setLayout(value);setExpanded(['01 LADIES WEAR']);setStatus('');}
  async function exportCurrent(format){if(!report?.canExport||busy)return;setBusy(format);setStatus('Preparing '+format.toUpperCase()+'…');try{await downloadReport(report,format);setStatus('Download prepared.');}catch(e){setStatus(e.message);}finally{setBusy('');}}
  return <div className="grn-summary">
    <section className="panel">
      <div className="panelhead"><div><h2>GRN summary</h2><p>Monthly department totals with expandable product categories.</p></div></div>
      <div className="filters grn-summary-filters">
        <label className="filter">Layout<select aria-label="Layout" value={layout} onChange={e=>selectLayout(e.target.value)}><option value={MANAGEMENT}>Management report</option><option value={SOURCE}>All source departments</option></select></label>
        <label className="filter">Location<select aria-label="Location" value={selectedLocation} onChange={e=>setLocation(e.target.value)}><option>{ALL_LOCATIONS}</option>{locations.map(l=><option key={l}>{l}</option>)}</select></label>
        <label className="filter">From month<input type="month" aria-label="From month" value={actualFrom} onChange={e=>setFrom(e.target.value)}/></label>
        <label className="filter">To month<input type="month" aria-label="To month" value={actualTo} onChange={e=>setTo(e.target.value)}/></label>
      </div>
      <p className="helper">Management report follows the reference grid. All source departments retains the original groups and promotional departments.</p>
    </section>
    {error?<section className="panel"><div role="alert" className="alert">{error}</div></section>:<>
      <div className="stats">
        <div className="stat"><div className="stat-label">Reported net quantity</div><strong><Count value={report.grandTotal} format={format}/></strong><small>{report.missing.length?'Available months only':'Selected report period'}</small></div>
        <div className="stat"><div className="stat-label">Source net quantity</div><strong><Count value={report.sourceTotal} format={format}/></strong><small>Before management exclusions</small></div>
        <div className="stat orange"><div className="stat-label">Excluded promo quantity</div><strong><Count value={report.excludedTotal} format={format}/></strong><small>{layout===SOURCE?'No management exclusions':report.excluded.length?report.excluded.length+' source departments':'No promo quantities excluded'}</small></div>
      </div>
      <section className="panel grn-summary-panel">
        <div className="panelhead grn-summary-head"><div><h2>{report.title}</h2><p>{report.subtitle}</p></div><div className="buttonrow">{['png','jpg','pdf','xlsx'].map(f=><button key={f} className="primary" disabled={!report.canExport||!!busy} onClick={()=>exportCurrent(f)}>↓ {f==='xlsx'?'Excel (.xlsx)':f.toUpperCase()}</button>)}</div></div>
        <div className="grn-summary-toolbar"><div className="buttonrow"><button className="secondary" disabled={!report.rows.length} onClick={()=>setExpanded(report.departments.map(g=>g.label))}>Expand all</button><button className="secondary" disabled={!report.rows.length} onClick={()=>setExpanded([])}>Collapse all</button><button className="secondary" disabled={!report.rows.length} onClick={()=>setExpanded(['01 LADIES WEAR'])}>Reset view</button></div><small>Downloads follow the expanded/collapsed view; totals always include all departments in the selected layout.</small></div>
        <div className="tablewrap grn-summary-table"><table aria-label="GRN department hierarchy"><thead><tr><th scope="col">Row Labels</th>{report.headers.map(h=><th key={h} scope="col">{h}</th>)}<th scope="col">Grand Total</th></tr></thead><tbody>{report.rows.map(r=><tr key={(r.parent||'')+'/'+r.label} className={r.isSubtotal?'grn-parent':'grn-child'}><th scope="row">{r.isSubtotal?<button className="grn-toggle" onClick={()=>toggle(r.label)} aria-expanded={r.expanded} aria-label={(r.expanded?'Collapse ':'Expand ')+r.label}><span aria-hidden="true">{r.expanded?'−':'+'}</span>{r.label}</button>:r.label}</th>{r.values.map((v,i)=><td key={i}>{format(v)}</td>)}<td className="row-total">{format(r.total)}</td></tr>)}</tbody><tfoot><tr><th scope="row">{report.missing.length?'Available period total':'Grand Total'}</th>{report.totals.map((v,i)=><td key={i}>{format(v)}</td>)}<td>{format(report.grandTotal)}</td></tr></tfoot></table></div>
        <div className="grn-summary-notes">{report.warnings.map(w=><p key={w}>{w}</p>)}</div>{status&&<p role="status" className="helper">{status}</p>}
      </section>
    </>}
  </div>;
}
