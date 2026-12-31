'use client';
import {useEffect,useState} from 'react';
import {dateLabel,monthLabel} from '../lib/report-model.mjs';
import {endOfMonth} from '../lib/sales-range.mjs';
import {historyDates} from '../lib/stock-archive.mjs';

async function fetchHistory(date,signal){
 const response=await fetch('/api/stock-history'+(date?'?date='+encodeURIComponent(date):''),{cache:'no-store',signal});
 let result=await response.json();
 if(!response.ok)throw Error(result.error||'Unable to load stock history.');
 if(result.encoding==='gzip-base64'){
  const raw=Uint8Array.from(atob(result.payload),c=>c.charCodeAt(0));
  result=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
 }
 return result;
}

export default function StockHistory({kind,version,children}){
 const [index,setIndex]=useState(null),[mode,setMode]=useState('daily'),[selected,setSelected]=useState('');
 const [entry,setEntry]=useState(null),[error,setError]=useState(''),[detailError,setDetailError]=useState('');
 useEffect(()=>{
  const c=new AbortController();setError('');
  fetchHistory('',c.signal).then(setIndex).catch(e=>{if(!c.signal.aborted)setError(e.message);});
  return ()=>c.abort();
 },[version]);
 const dates=historyDates(index?.dates||[],kind,mode==='monthly');
 const date=dates.find(e=>e.date===selected)?.date||dates[0]?.date||'';
 useEffect(()=>{
  if(!date)return;
  const c=new AbortController();setEntry(null);setDetailError('');
  fetchHistory(date,c.signal).then(setEntry).catch(e=>{if(!c.signal.aborted)setDetailError(e.message);});
  return ()=>c.abort();
 },[date,version]);
 const active=entry?.date===date?entry:null;
 return <>
  <section className="panel">
   <div className="panelhead"><h2>Stock history</h2></div>
   <div className="filters grn-summary-filters">
    <label className="filter">History view<select value={mode} onChange={e=>{setMode(e.target.value);setSelected('');}}><option value="daily">Daily snapshots</option><option value="monthly">Month-end / latest available</option></select></label>
    <label className="filter">Snapshot<select aria-label="Historical stock snapshot" value={date} disabled={!dates.length} onChange={e=>setSelected(e.target.value)}>
      {!dates.length&&<option value="">No saved snapshots</option>}
      {dates.map(r=><option key={r.date} value={r.date}>{mode==='daily'?dateLabel(r.date):monthLabel(r.date.slice(0,7))+' — '+dateLabel(r.date)+(r.date===endOfMonth(r.date.slice(0,7))?' (month-end)':' (latest available)')}</option>)}
    </select></label>
   </div>
   {mode==='monthly'&&<p className="helper">Last uploaded stock balance for each calendar month. Actual snapshot dates are shown.</p>}
   {index&&!index.persistent&&<p className="datanote">Only retained local snapshots are available. PostgreSQL preserves every published daily snapshot.</p>}
   {error&&<p className="alert" role="alert">{error}</p>}
   {detailError&&<p className="alert" role="alert">{detailError}</p>}
   {!index&&!error&&<p role="status">Loading history…</p>}
   {index&&dates.length===0&&<p className="helper">No saved {kind==='ageing'?'ageing':'inventory'} history is available yet.</p>}
   {!!date&&!active&&!detailError&&<p role="status">Loading {dateLabel(date)}…</p>}
  </section>
  {active&&children({date,inventory:active.inventory,stockSnapshots:active.ageing?[active.ageing]:[],rolling:null})}
 </>;
}
