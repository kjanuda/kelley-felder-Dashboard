'use client';
import {useState,useMemo} from 'react';
import {buildGrnPerformance,buildSalesPerformance,perfLocations,formatPerformance as fmt,previousMonth,currentCompleteMonth} from '../lib/performance-model.mjs';
import {monthLabel,dateLabel} from '../lib/report-model.mjs';
import {ALL_LOCATIONS} from '../lib/grn-summary.mjs';
import {downloadReport} from '../lib/report-export.mjs';
function Grid({data,sales,from,to,average}){
 const store=sales?data.sales:data.grn;
 const locations=useMemo(()=>perfLocations(store),[store]);
 const [choice,choose]=useState(''),[expanded,expand]=useState(['01 LADIES WEAR','LADIES WEAR']),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const location=choice===ALL_LOCATIONS||locations.includes(choice)?choice:!sales&&locations.includes('13 GRN LOCATION')?'13 GRN LOCATION':ALL_LOCATIONS;
 const result=useMemo(()=>{try{
 const report=(sales?buildSalesPerformance:buildGrnPerformance)(data,{from,to,location,expanded,measure:'qty'});
 const partial=(store?.coverage||[]).filter(c=>report.columns.includes(c.month)&&c.status==='partial').map(c=>monthLabel(c.month)+' through '+dateLabel(c.through));
 const subtitle=location+' / '+(sales?'Net sold units, all departments':'Net GRN units after supplier returns, management layout')+(partial.length?' • '+partial.join(', '):'');
 const headers=from.slice(0,4)===to.slice(0,4)?report.columns.map(m=>new Date(m+'-01T00:00Z').toLocaleString('en-GB',{month:'long',timeZone:'UTC'})):report.headers;
 return {...report,subtitle,headers,showAverage:average,warnings:report.warnings.filter(w=>average||!w.startsWith('Monthly average uses'))};
 }catch(e){return {problem:e.message}}},[data,from,to,sales,location,expanded,average,store]);
 const r=result,kind='units';
 async function save(f){setBusy(true);setError('');try{await downloadReport(r,f)}catch(e){setError(e.message)}finally{setBusy(false)}}
 function cells(values,total,avg){return <>{values.map((v,i)=><td key={i}>{fmt(v,kind)}</td>)}<td className="row-total">{fmt(total,kind)}</td>{average&&<td>{fmt(avg,'average')}</td>}</>}
 return <section className="panel paired"><div className="panelhead"><div><h2>{sales?'Sales quantities · units':'GRN quantities · units'}</h2><p>{r.subtitle}</p></div>
 <div className="buttonrow">{['png','jpg','pdf','xlsx'].map(f=><button className="secondary" key={f} disabled={busy||!r.canExport} onClick={()=>save(f)}>{f==='xlsx'?'Excel':f.toUpperCase()}</button>)}</div></div>
 <div className="buttonrow"><select aria-label={sales?'Sales location':'GRN location'} value={location} onChange={e=>choose(e.target.value)}>{[ALL_LOCATIONS,...locations].map(l=><option key={l}>{l}</option>)}</select>
 <button className="textbutton" disabled={!r.canExport} onClick={()=>expand(r.departments.map(g=>g.label))}>Expand all</button><button className="textbutton" onClick={()=>expand([])}>Collapse all</button></div>
 {r.problem||!r.canExport?<p className="alert">{r.problem||'No matching rows. Import the '+(sales?'Sales':'Purchase')+' workbook for this period.'}</p>:<>
 <div className="tablewrap grn-summary-table"><table aria-label={sales?'Monthly sales quantities':'Monthly GRN quantities'}><thead><tr><th>Row Labels</th>{r.headers.map(h=><th key={h}>{h}</th>)}<th>{r.missing.length?'Available total':'Grand Total'}</th>{average&&<th>Monthly Avg</th>}</tr></thead>
 <tbody>{r.rows.map(row=><tr key={JSON.stringify([row.parent,row.label])} className={row.isSubtotal?'grn-parent':'grn-child'}><th scope="row">{row.isSubtotal?<button className="grn-toggle" aria-expanded={row.expanded} onClick={()=>expand(x=>x.includes(row.label)?x.filter(l=>l!==row.label):[...x,row.label])}><span>{row.expanded?'−':'+'}</span>{row.label}</button>:row.label}</th>{cells(row.values,row.total,row.average)}</tr>)}</tbody>
 <tfoot><tr><th>{r.missing.length?'Available total':'Grand Total'}</th>{cells(r.totals,r.grandTotal,r.monthlyAverage)}</tr></tfoot></table></div>
 <div className="grn-summary-notes">{r.warnings.filter(w=>!w.startsWith('Location:')&&!w.startsWith('Net quantities after')).map(w=><p key={w}>{w}</p>)}</div></>}
 {error&&<p role="alert">{error}</p>}</section>
}
export default function PairedReports({data}){
 const [end,setEnd]=useState(''),[average,setAverage]=useState(true);
 const max=currentCompleteMonth(),to=end&&end<max?end:max,from=previousMonth(to,11);
 return <><section className="panel paired"><div className="panelhead"><div><h2>{monthLabel(from)} – {monthLabel(to)}</h2><p>Both grids use the same 12 months. Totals include available partial months.</p></div><label className="filter">End month<input type="month" max={max} value={to} onChange={e=>setEnd(e.target.value)}/></label><label><input type="checkbox" checked={average} onChange={e=>setAverage(e.target.checked)}/> Monthly average · complete months only</label></div></section>
 {[true,false].map(sales=><Grid key={String(sales)} {...{sales,data,from,to,average}}/>)}</>
}
