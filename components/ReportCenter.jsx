'use client';
import {useEffect,useRef,useState} from 'react';
import {mountReportCenter} from '../lib/report-center.mjs';
import GrnSummary from './GrnSummary';
import PairedReports from './PairedReports';
import Performance from './Performance';
import {CATEGORIES,BANDS} from '../lib/report-model.mjs';

const empty={stockSnapshots:[],grn:{coverage:[],rows:[]}};
function validateReference(data){
  if(data?.reference!==true||!Array.isArray(data.stockSnapshots)||!Array.isArray(data.grn?.coverage)||!Array.isArray(data.grn?.rows))throw Error('Choose the supplied historical reference JSON file.');
  if(data.stockSnapshots.length>20||data.grn.rows.length>50000)throw Error('Reference data is too large.');
  for(const snapshot of data.stockSnapshots){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(snapshot.date)||!Array.isArray(snapshot.rows)||snapshot.rows.length>50000)throw Error('Invalid stock reference.');
    for(const r of snapshot.rows)if(!CATEGORIES.includes(r.category)||!BANDS.includes(r.ageBand)||typeof r.department!=='string'||!Number.isSafeInteger(r.qty))throw Error('Invalid reference stock row.');
  }
  for(const r of data.grn.rows){
    if(![...CATEGORIES,'Other'].includes(r.category)||!/^\d{4}-\d{2}$/.test(r.month)||typeof r.department!=='string'||!Number.isSafeInteger(r.qty))throw Error('Invalid reference GRN row.');
    if(r.sourceDepartment!==undefined||r.sourceCategory!==undefined){
      if(typeof r.sourceDepartment!=='string'||!r.sourceDepartment.trim()||r.sourceDepartment.length>120||typeof r.sourceCategory!=='string'||!r.sourceCategory.trim()||r.sourceCategory.length>120)throw Error('Invalid source hierarchy in reference.');
    }
  }
  if(data.sales){
    if(!Array.isArray(data.sales.coverage)||!Array.isArray(data.sales.rows)||data.sales.rows.length>50000)throw Error('Invalid sales reference.');
    for(const r of data.sales.rows)if(!Number.isSafeInteger(r.qty)||typeof r.sourceCategory!=='string'||typeof r.sourceDepartment!=='string'||typeof r.location!=='string')throw Error('Invalid sales reference row.');
  }
  return data;
}
export default function ReportCenter({reportData}){
  const root=useRef(null),[reference,setReference]=useState(null),[error,setError]=useState(''),[view,setView]=useState('individual');
  useEffect(()=>{const q=new URLSearchParams(window.location.search).get('view');if(q==='grn-summary')setView('summary');if(q==='paired')setView('paired');if(q==='performance')setView('performance');},[]);
  const selected=reference||reportData||empty;
  useEffect(()=>{if(view==='individual'&&root.current)return mountReportCenter(root.current,selected);},[selected,view]);
  return <><section className="panel" style={{display:'flex',gap:15,alignItems:'center',flexWrap:'wrap'}}><div style={{flex:1,minWidth:190}}><strong>{reference?'Historical report reference':'Published dashboard data'}</strong><p style={{fontSize:12,color:'var(--muted)',marginTop:4}}>{reference?'Read-only original report values, loaded locally; not published.':'Download reports based on the latest uploaded data. You can also open a separate historical reference without changing the dashboard.'}</p></div>{reference?<button className="secondary" onClick={()=>{setReference(null);setError('')}}>Use published data</button>:<label className="secondary" style={{cursor:'pointer'}}>Open historical reference<input type="file" accept=".json,application/json" style={{width:190,fontSize:11}} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{if(file.size>5*1024*1024)throw Error('Reference file is too large.');const next=validateReference(JSON.parse(await file.text()));setReference(next);setView(old=>next.sales?'paired':old==='performance'?'performance':next.grn.rows.some(r=>r.sourceDepartment&&r.sourceCategory)?'summary':'individual');setError('');}catch(err){setError(err.message);}finally{e.target.value='';}}}/></label>}{error&&<p role="alert" style={{color:'#8e3d24',fontSize:13}}>{error}</p>}</section><div className="report-switcher" role="group" aria-label="Report view"><button className={view==='paired'?'primary':'secondary'} aria-pressed={view==='paired'} onClick={()=>setView('paired')}>Sales + GRN grids</button><button className={view==='individual'?'primary':'secondary'} aria-pressed={view==='individual'} onClick={()=>setView('individual')}>Category reports</button><button className={view==='summary'?'primary':'secondary'} aria-pressed={view==='summary'} onClick={()=>setView('summary')}>GRN Summary – All Departments</button><button className={view==='performance'?'primary':'secondary'} aria-pressed={view==='performance'} onClick={()=>setView('performance')}>Last 12 months • Sales & GRN</button></div>{view==='paired'?<PairedReports key={reference?'ref':'live'} data={selected}/>:view==='summary'?<GrnSummary key={reference?'reference':'live'} data={selected}/>:view==='performance'?<Performance key={reference?'reference':'live'} data={selected}/>:<div ref={root}/>}</>;
}
