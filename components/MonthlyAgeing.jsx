'use client';
import {useMemo,useState} from 'react';
import Matrix from './Matrix';
import {BANDS,dateLabel,monthLabel} from '../lib/report-model.mjs';
import {launchKey,launchAgeingGroups,snapshotAgeingGroups,monthKeys} from '../lib/monthly-ageing.mjs';
import {monthlyAgeingSnapshots} from '../lib/ageing-history.mjs';
import {filterSummary} from './ChartPanel';
import {toQuery} from './useFilters';

const num=n=>n.toLocaleString('en-US');
const other=['earlier','later','not-launched','unknown'];
export default function MonthlyAgeing({data,date,rows,filters,apply}) {
  const [shareStatus,setShareStatus]=useState('');
  const mode=filters.ageView==='snapshots'?'snapshots':'launch';
  const years=useMemo(()=>[...new Set([date.slice(0,4),...rows.map(launchKey).filter(k=>/^\d{4}-/.test(k)).map(k=>k.slice(0,4)),...monthlyAgeingSnapshots(data).map(x=>x.date.slice(0,4))])].sort().reverse(),[data,date,rows]);
  const year=years.includes(filters.ageYear)?filters.ageYear:date.slice(0,4);
  const detail=filters.ageDetail!=='summary';
  const selected=monthKeys(year).includes(filters.ageMonth)||(mode==='launch'&&other.includes(filters.ageMonth))?filters.ageMonth:'all';
  const groups=useMemo(()=>mode==='launch'?launchAgeingGroups(rows,year,detail):snapshotAgeingGroups(data,year,filters,detail),[mode,data,rows,year,filters,detail]);
  const applicable=mode==='launch'?groups.filter(g=>g.records>0):groups.filter(g=>g.available);
  const shown=selected==='all'?applicable:applicable.filter(g=>g.key===selected);
  const unknown=mode==='launch'&&groups.find(g=>g.key==='unknown')?.records>0;
  const empty=mode==='snapshots'?groups.filter(g=>!g.available):groups.filter(g=>/^\d{4}-/.test(g.key)&&!g.records);
  const suffix=filterSummary(filters);
  return <section id="monthly-ageing" className="monthly-ageing" aria-label="Monthly stock ageing">
    <div className="bi-box monthly-ageing-controls">
      <div className="bi-head"><div><h2>Monthly stock ageing</h2><small>{mode==='launch'?'Stock as at '+dateLabel(date)+' · grouped by launch month':'Latest available stock snapshot in each month'}</small></div><button className="secondary" onClick={async()=>{try{const q=toQuery({...filters,date,ageView:mode,ageYear:year,ageMonth:selected,ageDetail:detail?'source':'summary'});await navigator.clipboard.writeText(location.origin+location.pathname+'?'+q+'#monthly-ageing');setShareStatus('Link copied');}catch{setShareStatus('Copy the dashboard URL using Share at the top.');}}}>Share view</button></div>
      {shareStatus&&<small role="status">{shareStatus}</small>}
      <div className="monthly-ageing-filter">
        <div className="segmented" role="group" aria-label="Monthly ageing view">
          {[['launch','Launch month'],['snapshots','Snapshot month']].map(([k,label])=><button key={k} className={mode===k?'on':''} aria-pressed={mode===k} onClick={()=>apply({ageView:k,ageMonth:'',ageYear:''})}>{label}</button>)}
        </div>
        <label>Year<select aria-label="Ageing year" value={year} onChange={e=>apply({ageYear:e.target.value,ageMonth:''})}>{years.map(y=><option key={y}>{y}</option>)}</select></label>
        <label>Month<select aria-label="Ageing month" value={selected} onChange={e=>apply({ageMonth:e.target.value})}><option value="all">All months</option>{groups.filter(g=>/^\d{4}-/.test(g.key)||g.records>0).map(g=><option key={g.key} value={g.key}>{g.label}</option>)}</select></label>
        <label>Category detail<select aria-label="Ageing category detail" value={detail?'source':'summary'} onChange={e=>apply({ageDetail:e.target.value})}><option value="source">Department + source category</option><option value="summary">Department + report category</option></select></label>
      </div>
      {mode==='launch'&&<small>Launch groups are exclusive. All groups together reconcile to the selected stock snapshot ({num(rows.reduce((n,r)=>n+r.qty,0))} units).</small>}
      {unknown&&<p className="datanote">Launch month was not saved for some stock. Re-upload the original Stock with Launch Date Excel for {dateLabel(date)} to enable the monthly breakdown. No dates are estimated.</p>}
      {mode==='snapshots'&&empty.length>0&&<small>Missing snapshots: {empty.map(g=>g.label).join(', ')}. No stock is estimated for missing months.</small>}
      {mode==='launch'&&!unknown&&empty.length>0&&<small>No launched stock in: {empty.map(g=>g.label).join(', ')}.</small>}
    </div>
    {shown.map(g=>{
      const actual=mode==='launch'?date:g.date;
      const title=(mode==='launch'?g.label+' · Launch stock ageing':'Stock ageing · '+g.label)+' as at '+dateLabel(actual);
      return <Matrix key={[mode,date,year,g.key,detail].join('/')} title={title}
        note={mode==='launch'?'Launch month grouping · Units':'Latest uploaded snapshot · Units'}
        result={g.result} columns={BANDS} headers={BANDS} first="Department / category" initiallyExpanded initialHeat={false} ageingLayout
        filename={title+(suffix?' - '+suffix:'')} warnings={mode==='snapshots'?['Snapshot date: '+dateLabel(actual)+'. Stock balances must not be summed across months.']:['Launch group: '+g.label+'. Snapshot as at '+dateLabel(actual)+'.']}/>;
    })}
    {!shown.length&&<div className="bi-box"><p className="bi-note">{mode==='snapshots'?'No snapshot was uploaded for this selection.':'No stock matches the selected launch month and filters.'}</p></div>}
  </section>;
}
