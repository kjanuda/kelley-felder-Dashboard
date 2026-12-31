'use client';
import {useMemo,useState} from 'react';
import {dateText} from '../lib/sales-range.mjs';
import {CATEGORIES,monthLabel} from '../lib/report-model.mjs';
import {MANAGEMENT,SOURCE,ALL_LOCATIONS} from '../lib/grn-summary.mjs';
import {buildGrnPerformance,buildSalesPerformance,buildGrnSalesComparison,defaultEndMonth,periodStart,perfLocations,formatPerformance,PERIOD_LAST12,PERIOD_YTD} from '../lib/performance-model.mjs';
import {downloadReport} from '../lib/report-export.mjs';
import {useRef} from 'react';
import {Count} from './Motion';
import InsightChart from './InsightChart';
import Panel,{tableReport} from './Panel';
import GrnSelection from './GrnSelection';
import MonthlyComparisonTables from './MonthlyComparisonTables';
const labels={sales:'Sales • quantities',grn:'GRN • quantities',comparison:'GRN vs Sales • quantities'};
const fmt=formatPerformance;
function Location({label,options,value,set}){return <label className="filter">{label}<select aria-label={label} value={value} onChange={e=>set(e.target.value)}><option value={ALL_LOCATIONS}>{ALL_LOCATIONS}</option>{options.map(l=><option key={l}>{l}</option>)}</select></label>}
function Stat({label,value,kind,detail,tone}){return <div className={'stat '+(tone||'')}><div className="stat-label">{label}</div><strong><Count value={value} format={v=>fmt(v,kind)}/></strong><small>{detail}</small></div>}
export default function Performance({data,initialMode='grn',fixed=false,compact=false,period,dateRange,dateControls,filterNote='',lead='',categoryDownloads=false,monthlyComparisons=false}){
 const [mode,setMode]=useState(initialMode),[preset,setPreset]=useState(PERIOD_LAST12),[end,setEnd]=useState(''),[grnLoc,setGrnLoc]=useState(''),[saleLoc,setSaleLoc]=useState(ALL_LOCATIONS),[layout,setLayout]=useState(MANAGEMENT),[expanded,setExpanded]=useState(['01 LADIES WEAR','LADIES WEAR']),[category,setCategory]=useState('All categories'),[compView,setCompView]=useState('category'),[busy,setBusy]=useState(''),[status,setStatus]=useState('');
 const to=period?.to||end||defaultEndMonth(data),from=period?.from||periodStart(to,preset);
 const [matchScope,setMatchScope]=useState(false);
 const salesQty=mode==='sales';
 const compactSales=compact&&fixed&&salesQty&&!!period;
 const chartRef=useRef(null),ratioRef=useRef(null);
 const grnLocations=useMemo(()=>perfLocations(data.grn),[data]),saleLocations=useMemo(()=>perfLocations(data.sales),[data]);
 const grnLocation=grnLoc===ALL_LOCATIONS||grnLocations.includes(grnLoc)?grnLoc:grnLocations.includes('13 GRN LOCATION')?'13 GRN LOCATION':ALL_LOCATIONS;
 const salesLocation=saleLocations.includes(saleLoc)?saleLoc:ALL_LOCATIONS;
 // Name exports after the active dashboard filters.
 const named=r=>{if(!filterNote||!r)return r;const rest=lead&&filterNote!==lead?filterNote.replace(lead,'').replace(/^ - | - $/g,''):lead?'':filterNote;
  return {...r,filename:(lead?lead+' - ':'')+r.title+(rest?' - '+rest:''),warnings:[...r.warnings,'Filters: '+filterNote]};};
 const {report,error}=useMemo(()=>{try{
   if(mode==='grn')return {report:buildGrnPerformance(data,{from,to,location:grnLocation,layout,expanded})};
   if(mode==='sales')return {report:buildSalesPerformance(data,{from,to,location:salesLocation,expanded,measure:'qty'})};
   return {report:buildGrnSalesComparison(data,{from,to,grnLocation,salesLocation,category,view:compView,matchScope,dateRange})};
 }catch(e){return {error:e.message};}},[data,mode,from,to,grnLocation,salesLocation,layout,expanded,category,compView,matchScope,dateRange?.from,dateRange?.to]);
 function changeMode(m){setMode(m);setExpanded(['01 LADIES WEAR','LADIES WEAR']);setStatus('');}
 async function exportCurrent(f){if(!report?.canExport||busy)return;setBusy(f);setStatus('Preparing '+f.toUpperCase()+'…');try{await downloadReport(named(report),f);setStatus('Download prepared.');}catch(e){setStatus(e.message);}finally{setBusy('');}}
 const kind='units',averageKind='average';
 const formatCell=(v,i)=>fmt(v,report?.columnFormats?.[i]||kind);
 const comparisonCharts=report&&<>
    {mode==='comparison'&&report.matchedCount>0&&<Panel title="Monthly GRN vs Sales" note="Net units · matched dates only" chartRef={chartRef}
      report={tableReport({title:'Monthly GRN vs Sales'+(filterNote?' - '+filterNote:''),headers:['GRN units','Sold units'],rows:report.monthly.map(m=>({label:m.label||monthLabel(m.month),values:[m.grn,m.sales]}))})}>
      <InsightChart chartRef={chartRef} kind="column" label="Monthly GRN vs sales quantity" names={['GRN units','Sold units']} colors={['--s2','--s1']} rows={report.monthly.map(m=>[m.label||monthLabel(m.month),m.grn,m.sales])}/>
    </Panel>}
    {mode==='comparison'&&report.matchedCount>0&&<Panel title="Sold as a share of GRN" note="Sold ÷ GRN quantity by month. Over 100% means more was sold than received." chartRef={ratioRef}
      report={tableReport({title:'Sales to GRN percentage'+(filterNote?' - '+filterNote:''),headers:['Sold / GRN %'],formats:['percentage'],totals:false,rows:report.monthly.map(m=>({label:m.label||monthLabel(m.month),values:[m.grn>0?Math.round(m.sales/m.grn*10000)/100:null]}))})}>
      <InsightChart chartRef={ratioRef} kind="line" label="Sales to GRN percentage" names={['Sold / GRN %']} unit="percent" rows={report.monthly.map(m=>[m.label||monthLabel(m.month),m.grn>0?Math.round(m.sales/m.grn*10000)/100:null])}/>
    </Panel>}
 </>;
 return <div className="performance">
  {!compactSales&&<section className="panel">{!fixed&&<><div className="panelhead"><div><h2>Sales & GRN performance</h2><p>Compare completed months, sold quantities and stock receipts.</p></div></div>
    <div className="buttonrow perf-modes" role="group" aria-label="Analytics report">{Object.entries(labels).map(([m,label])=><button key={m} className={mode===m?'primary':'secondary'} aria-pressed={mode===m} onClick={()=>changeMode(m)}>{label}</button>)}</div></>}
    {dateControls}
    <div className="filters grn-summary-filters">
      {!period&&<><label className="filter">Period<select aria-label="Period" value={preset} onChange={e=>setPreset(e.target.value)}><option value={PERIOD_LAST12}>Last 12 months</option><option value={PERIOD_YTD}>Year to selected month</option></select></label>
      <label className="filter">End month<input aria-label="End month" type="month" value={to} onChange={e=>setEnd(e.target.value)}/></label></>}
      {mode!=='sales'&&<Location label="GRN location" options={grnLocations} value={grnLocation} set={setGrnLoc}/>}
      {mode!=='grn'&&!(fixed&&mode==='sales')&&<Location label="Sales location" options={saleLocations} value={salesLocation} set={setSaleLoc}/>}
      {mode==='grn'&&<label className="filter">Layout<select aria-label="Layout" value={layout} onChange={e=>setLayout(e.target.value)}><option value={MANAGEMENT}>Management report</option><option value={SOURCE}>All source departments</option></select></label>}
      {mode==='comparison'&&<><label className="check"><input type="checkbox" checked={matchScope} onChange={e=>setMatchScope(e.target.checked)}/>Exclude 50% Off departments from sales too</label><label className="filter">Category<select aria-label="Category" value={category} onChange={e=>setCategory(e.target.value)}>{['All categories',...CATEGORIES,'Other'].map(c=><option key={c}>{c}</option>)}</select></label><label className="filter">Comparison view<select aria-label="Comparison view" value={compView} onChange={e=>setCompView(e.target.value)}><option value="category">By category</option><option value="month">By month</option></select></label></>}
    </div>{!dateControls&&<p className="helper">Period: <strong>{mode==='sales'&&data.sales?.selectedRange ? dateText(data.sales.selectedRange.from)+' – '+dateText(data.sales.selectedRange.to) : monthLabel(from)+' – '+monthLabel(to)}</strong>. Monthly averages exclude missing and partial months. GRN vs Sales uses only matched complete months with quantity data.</p>}
  </section>}
  {error?<section className="panel"><div className="alert" role="alert">{error}</div></section>:report&&<>
    {!compactSales&&<div className="stats">
    {mode==='comparison'?<>
      <Stat label="GRN quantity" value={report.grnTotal} detail={report.completeCount+' complete matched months'+(report.partialMatched?' + partial dates':'')}/>
      <Stat label="Sold quantity" value={report.salesTotal} detail="Net sold units" tone="blue"/>
      <Stat label="GRN − Sales" value={report.grnTotal===null?null:report.grnTotal-report.salesTotal} detail="Net flow difference, not stock balance" tone="orange"/>
    </>:<>
      <Stat label={mode==='sales'?'Net sold quantity':'Net GRN quantity'} value={report.canExport?report.grandTotal:null} kind={kind} detail={report.canExport?'Available source months':'No matching data'}/>
      <Stat label={'Monthly average (units)'} value={report.canExport?report.monthlyAverage:null} kind={averageKind} detail={report.averageCount+' complete months'} tone="blue"/>
      <Stat label="Complete months" value={report.averageCount} detail={'of '+report.columns.length+' selected'} tone="orange"/>
    </>}
    </div>}
    {!dateControls&&comparisonCharts}
    <section className="panel grn-summary-panel">
     <div className="panelhead grn-summary-head"><div><h2>{compactSales?'Sales quantities':report.title}</h2>{!compactSales&&<p>{report.subtitle}</p>}</div><div className="buttonrow">{['png','jpg','pdf','xlsx'].map(f=><button key={f} className="primary" disabled={!report.canExport||!!busy} onClick={()=>exportCurrent(f)}>↓ {f==='xlsx'?'Excel (.xlsx)':f.toUpperCase()}</button>)}</div></div>
     {report.hierarchy&&<div className="grn-summary-toolbar"><div className="buttonrow"><button className="secondary" disabled={!report.canExport} onClick={()=>setExpanded(report.departments.map(g=>g.label))}>Expand all</button><button className="secondary" disabled={!report.canExport} onClick={()=>setExpanded([])}>Collapse all</button><button className="secondary" disabled={!report.canExport} onClick={()=>setExpanded(['01 LADIES WEAR','LADIES WEAR'])}>Reset view</button></div>{!compactSales&&<small>Export matches current layout. Grand totals include parent rows only.</small>}</div>}
     {!report.canExport&&<div className="alert" role="status">{mode==='sales'?'Upload a Sales Excel in Admin to populate this report.':mode==='comparison'?'Matching GRN and sales quantity data are required.':'Upload a Purchase Excel for this period.'}</div>}
     {dateControls&&report.warnings.filter(w=>w.startsWith('Excluded from comparison:')||w.startsWith('Exact daily detail missing.')).map(w=><p className="datanote" key={w}>{w}</p>)}
     {compactSales&&report.warnings.filter(w=>!w.startsWith('All source departments,')&&!w.startsWith('Monthly average uses ')).map(w=><p className="datanote" key={w}>{w}</p>)}
     <div className={'tablewrap grn-summary-table perf-table '+(mode==='comparison'?'perf-comparison':salesQty?'perf-sales-qty':'')}>
      <table aria-label={salesQty?'Monthly sales quantities':labels[mode]}>{salesQty&&<caption>{report.title}</caption>}<thead><tr><th scope="col">{mode==='comparison'&&compView==='month'?'Month':'Row Labels'}</th>{report.headers.map((h,i)=><th scope="col" key={i}>{h}</th>)}{!report.staticGrid&&<th scope="col">{report.missing.length?'Available total':'Grand Total'}</th>}{report.showAverage&&<th scope="col">{salesQty?'Monthly Avg Qty':'Monthly Avg'}</th>}</tr></thead><tbody>
      {report.rows.map(r=><tr key={(r.parent||'')+'/'+r.label} className={r.isSubtotal?'grn-parent':r.depth===1?'grn-child':''}><th scope="row">{r.isSubtotal?<button className="grn-toggle" aria-expanded={r.expanded} aria-label={(r.expanded?'Collapse ':'Expand ')+r.label} onClick={()=>setExpanded(x=>x.includes(r.label)?x.filter(y=>y!==r.label):[...x,r.label])}><span aria-hidden="true">{r.expanded?'−':'+'}</span>{r.label}</button>:r.label}</th>{r.values.map((v,i)=><td key={i}>{formatCell(v,i)}</td>)}{!report.staticGrid&&<td className="row-total">{fmt(r.total,kind)}</td>}{report.showAverage&&<td className="row-total">{fmt(r.average,averageKind)}</td>}</tr>)}
      </tbody><tfoot><tr><th scope="row">{report.missing.length?'Available period total':'Grand Total'}</th>{report.totals.map((v,i)=><td key={i}>{formatCell(v,i)}</td>)}{!report.staticGrid&&<td>{fmt(report.grandTotal,kind)}</td>}{report.showAverage&&<td>{fmt(report.monthlyAverage,averageKind)}</td>}</tr></tfoot></table>
     </div>
     {!compactSales&&<div className="grn-summary-notes">{report.warnings.filter(w=>!dateControls||(!w.startsWith('Excluded from comparison:')&&!w.startsWith('Exact daily detail missing.'))).map(w=><p key={w}>{w}</p>)}</div>}{status&&<p role="status" className="helper">{status}</p>}
    </section>
    {categoryDownloads&&(mode==='grn'||salesQty)&&<GrnSelection report={report} filterNote={filterNote}/>}
    {monthlyComparisons&&mode==='comparison'&&<MonthlyComparisonTables data={data} defaultMonth={dateRange?.to?.slice(0,7)||to} grnLocation={grnLocation} salesLocation={salesLocation} category={category} matchScope={matchScope} filterNote={filterNote}/>}
    {dateControls&&comparisonCharts}
  </>}
 </div>;
}
