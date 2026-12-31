import {departmentLabel,departmentOrder} from './ageing-layout.mjs';
export const CATEGORIES = ['Denim','Non Denim','Basic','Work Wear','Linen','Casual','Evening Wear','RBL Mens Wear','SCY Scylla'];
export const BANDS = ['0–30 days','31–60 days','61–90 days','91–120 days','121–200 days','201–350 days','350+ days','Not Launched'];
const alias = {'workwear':'Work Wear','workl wear':'Work Wear','rbl':'RBL Mens Wear','rbl mens wear products':'RBL Mens Wear','scy':'SCY Scylla','scylla':'SCY Scylla','scy scylla products':'SCY Scylla','non-denim':'Non Denim','basics':'Basic','casual wear':'Casual','casuals':'Casual','non denim-twills':'Non Denim','mens wear':'RBL Mens Wear','scylla zellus':'SCY Scylla'};
export function canonicalCategory(v) { const s=String(v??'').trim().replace(/^\d{2,8}[\s_-]+/,'').replace(/\s+/g,' ').toLowerCase(); return alias[s] || CATEGORIES.find(c=>c.toLowerCase()===s) || String(v??'').trim(); }
export const GRN_LABELS={'Denim':'0102 DENIM','Non Denim':'0105 NON DENIM','Basic':'0113 BASICS','Work Wear':'0106 WORK WEAR','Linen':'0107 LINEN','Casual':'0116 CASUAL WEAR','Evening Wear':'0117 EVENING WEAR','RBL Mens Wear':'08 MENS WEAR','SCY Scylla':'13 SCYLLA ZELLUS'};
export const GROUP_LABELS={hierarchy:'Row Labels',department:'Department',location:'Location',itemCategory:'Item category',category:'GRN group'};
const categoryShort = c => ({'RBL Mens Wear':'RBL','SCY Scylla':'SCY Scylla'}[c]||c);
function isoDate(s) { return typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s; }
export function monthLabel(s) { if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) throw Error('Invalid month: '+s); return new Intl.DateTimeFormat('en-GB',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(s+'-01T00:00:00Z')); }
export function dateLabel(s) { if(!isoDate(s)) throw Error('Invalid stock date'); const [y,m,d]=s.split('-').map(Number); const suffix=d%100>=11&&d%100<=13?'th':({1:'st',2:'nd',3:'rd'}[d%10]||'th'); const month=new Intl.DateTimeFormat('en-GB',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(y,m-1,d))); return d+suffix+' '+month+' '+y; }
export function monthRange(from,to,limit=12) {
  monthLabel(from); monthLabel(to);
  if(from>to) throw Error('From month must not be after To month.');
  const a=[]; let [y,m]=from.split('-').map(Number);
  while(true){ const s=y+'-'+String(m).padStart(2,'0'); if(s>to) break; a.push(s); if(a.length>limit) throw Error('Select up to '+limit+' months per report.'); if(++m===13){m=1;y++;} }
  return a;
}
export function ageingBand(launchDate,asOf) {
  if (!isoDate(asOf)||!isoDate(launchDate)) throw Error('Launch and stock dates must be valid ISO dates.');
  if(launchDate==='1900-01-01') return 'Not Launched';
  const days=(Date.parse(asOf)-Date.parse(launchDate))/86400000;
  if(days<0) throw Error('Launch date is after stock date.');
  return BANDS[days<=30?0:days<=60?1:days<=90?2:days<=120?3:days<=200?4:days<=350?5:6];
}
export const OFFER_DEPARTMENTS = ['B1 G1 PROMO','B1 G1 PROMO - KF','SALE ITEMS - FLAT PRICES'];
// Some exports prefix a department code ("14 B1 G1 PROMO"), so ignore it when matching.
export function mergedDepartment(v){ const s=String(v??'').trim().replace(/\s+/g,' '); return OFFER_DEPARTMENTS.includes(s.replace(/^\d{1,4}[ _-]+/,'').toUpperCase())?'50% OFF':s; }
function qty(q){if(typeof q!=='number'||!Number.isSafeInteger(q))throw Error('All quantities must be integer numbers.');return q;}
function groupName(row,group){ const key=group==='location'?'location':group==='itemCategory'?'itemCategory':'department'; const s=key==='department'?mergedDepartment(row[key]):String(row[key]??'').trim(); return s||'Unspecified'; }
export function buildReport(data,{type,category,date,from,to,group='department',combine=false,scope=''}){
  category=canonicalCategory(category);
  if(!CATEGORIES.includes(category))throw Error('Choose a valid category.');
  if(!['department','location','itemCategory','category'].includes(group)||type==='stock'&&group==='category')throw Error('Choose a valid grouping.');
  let columns, records, title, subtitle, sourceDates, warnings=[], unavailable=new Set();
  if(type==='stock'){
    const snapshot=(data.stockSnapshots||[]).find(s=>s.date===date);
    if(!snapshot)throw Error('No stock snapshot is available for the selected date.');
    columns=[...BANDS]; records=(snapshot.rows||[]).filter(r=>canonicalCategory(r.category)===category);
    title=categoryShort(category)+' Stock as at '+dateLabel(date);
    subtitle='Stock ageing • Quantities in units'; sourceDates={date};
  }else if(type==='grn'){
    columns=monthRange(from,to,36);
    const coverage=new Map((data.grn?.coverage||[]).map(c=>[c.month,c]));
    for(const m of columns){const c=coverage.get(m);if(!c||!['complete','partial'].includes(c.status))unavailable.add(m);else if(c.status==='partial')warnings.push(monthLabel(m)+' is partial'+(c.through?' (through '+dateLabel(c.through)+')':'')+'.');}
    if(unavailable.size)warnings.push('Missing source months: '+[...unavailable].map(monthLabel).join(', ')+'. Blank cells are not zero.');
    records=(data.grn?.rows||[]).filter(r=>canonicalCategory(r.category)===category&&columns.includes(r.month)&&!unavailable.has(r.month));
    title=(category==='Work Wear'?'Workwear':categoryShort(category))+' - GRN Quantities ('+monthLabel(from)+' - '+monthLabel(to)+')';
    subtitle='Goods received • Net quantities in units'; sourceDates={from,to};
  }else throw Error('Unknown report type.');
  const template=type==='stock'&&group==='department';
  const filename=title+(scope?' - '+scope:'');
  if(template){
    title=category+'  Stock ageing As @ '+dateLabel(date)+(scope?'  /  '+scope:'');
  }
  const map=new Map();
  for(const rec of records){
    const k=template?departmentLabel(groupName(rec,group),combine):group==='category'?GRN_LABELS[category]:groupName(rec,group);
    const col=type==='stock'?(rec.launchDate!==undefined?ageingBand(rec.launchDate,date):rec.ageBand):rec.month;
    if(!columns.includes(col))throw Error('Unrecognized report column: '+col);
    if(!map.has(k))map.set(k,Array(columns.length).fill(0));
    map.get(k)[columns.indexOf(col)]+=qty(rec.qty);
  }
  const rows=[...map].sort((a,b)=>template?departmentOrder(a[0],b[0]):a[0].localeCompare(b[0],'en',{numeric:true})).map(([label,values])=>({label,values:values.map((v,i)=>unavailable.has(columns[i])?null:v),total:values.reduce((a,b)=>a+b,0)}));
  const totals=columns.map((c,i)=>unavailable.has(c)?null:rows.reduce((n,r)=>n+r.values[i],0));
  const grandTotal=totals.reduce((a,b)=>a+(b??0),0);
  if(!rows.length)warnings.push('No matching category rows in the available source data.');
  if(data.reference)warnings.unshift(data.referenceKind==='purchase-summary'?'Historical reference — verified Purchase workbook summary, not current published data.':'Historical reference — transcribed from the supplied 22 Dec 2026 report images, not live uploaded data.');
  if(data.demo)warnings.unshift('DEMONSTRATION ONLY — fictional sample data, not a company report.');
  return {template,filename,title,subtitle,type,category,group,columns,headers:template?columns.map(v=>v==='Not Launched'?'Not launched':v):type==='grn'?columns.map(monthLabel):columns,rows,totals,grandTotal,missing:[...unavailable],warnings,sourceDates,demo:!!data.demo,reference:!!data.reference,canExport:rows.length>0};
}
export const reportFilename=(report,ext)=>(report.filename||report.title).replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').slice(0,150).trim()+'.'+ext;
export const stockVsSalesFilename=(date)=>'Stock vs Sales Analysis as at '+date.replaceAll('-','.');
