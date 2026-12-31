import {monthRange,monthLabel,dateLabel} from './report-model.mjs';
export const ALL_LOCATIONS='All locations';
export const MANAGEMENT='management';
export const SOURCE='source';
const compare=(a,b)=>a.localeCompare(b,'en',{numeric:true});
const bare=s=>String(s||'').trim().replace(/^\d+[\s_-]+/,'').replace(/\s+/g,' ').toUpperCase();
const code=s=>String(s||'').trim().match(/^(\d+)[\s_-]+/)?.[1]||'';
const sum=a=>a.reduce((s,v)=>s+(v??0),0);
const parentCodes={'LADIES WEAR':'01 LADIES WEAR','BOOKS':'02 BOOKS','MENS WEAR':'08 MENS WEAR','SCYLLA ZELLUS':'13 SCYLLA ZELLUS','NAKED FRIDAY':'18 NAKED FRIDAY','ACCESSORIES':'21 ACCESSORIES','CORE PRODUCTS':'22 CORE PRODUCTS','KIDS WEAR':'23 KIDS WEAR'};
const preferred=s=>parentCodes[bare(s)]||s;
const childNames={'DENIM':'0102 DENIM','NON DENIM':'0105 NON DENIM','NON DENIM-TWILLS':'0105 NON DENIM','WORK WEAR':'0106 WORK WEAR','LINEN':'0107 LINEN','BASICS':'0113 BASICS','BASIC':'0113 BASICS','CASUALS':'0116 CASUAL WEAR','CASUAL WEAR':'0116 CASUAL WEAR','EVENING WEAR':'0117 EVENING WEAR','OUTER WEAR':'0118 OUTER WEAR'};
export function managementGroup(row){
  const dep=row.sourceDepartment,cat=row.sourceCategory,d=bare(dep),c=bare(cat),cc=code(cat);
  // Match the supplied management report. Promotional departments are excluded
  // from this layout only, never removed from stored data.
  if(/^50% OFF(?:\s|$|-)/.test(d))return null;
  if(d==='BOOKS'||d==='ACCESSORIES'||['0114','1306'].includes(cc)||['SZ ACCESSORIES','ACCESSORIES'].includes(c))return ['21 ACCESSORIES',cat];
  if(d==='CORE PRODUCTS'||/^22\d{2}$/.test(cc)||/^CORE\s/.test(c))return ['22 CORE PRODUCTS',cat];
  const parent=preferred(dep);
  return [parent,parent==='01 LADIES WEAR'?(childNames[c]||cat):cat];
}
export function summaryLocations(data){return [...new Set((data.grn?.rows||[]).map(r=>r.location).filter(Boolean))].sort(compare);}
export function buildGrnSummary(data,{from,to,location=ALL_LOCATIONS,layout=MANAGEMENT,expanded}={}){
  if(![MANAGEMENT,SOURCE].includes(layout))throw Error('Choose a valid GRN layout.');
  const columns=monthRange(from,to,36),coverage=new Map((data.grn?.coverage||[]).map(c=>[c.month,c]));
  const missing=columns.filter(m=>!['complete','partial'].includes(coverage.get(m)?.status)),missingSet=new Set(missing);
  const records=(data.grn?.rows||[]).filter(r=>columns.includes(r.month)&&!missingSet.has(r.month)&&(location===ALL_LOCATIONS||r.location===location));
  if(records.some(r=>!r.sourceDepartment||!r.sourceCategory))throw Error('This published GRN data does not contain the original department/category hierarchy. Re-upload the Purchase workbook in Admin with Department code and Category code mapped.');
  const groups=new Map(),excluded=new Map();let sourceTotal=0;
  const totals=columns.map(m=>missingSet.has(m)?null:0);
  for(const r of records){
    if(!Number.isSafeInteger(r.qty))throw Error('Invalid GRN quantity.');
    sourceTotal+=r.qty;
    const pair=layout===MANAGEMENT?managementGroup(r):[r.sourceDepartment,r.sourceCategory];
    if(!pair){excluded.set(r.sourceDepartment,(excluded.get(r.sourceDepartment)||0)+r.qty);continue;}
    const [department,category]=pair,i=columns.indexOf(r.month);
    if(!groups.has(department))groups.set(department,{label:department,values:columns.map(m=>missingSet.has(m)?null:0),children:new Map()});
    const entry=groups.get(department);
    if(!entry.children.has(category))entry.children.set(category,columns.map(m=>missingSet.has(m)?null:0));
    entry.values[i]+=r.qty;entry.children.get(category)[i]+=r.qty;totals[i]+=r.qty;
  }
  const departments=[...groups.values()].sort((a,b)=>compare(a.label,b.label)).map(g=>({...g,total:sum(g.values),children:[...g.children].sort((a,b)=>compare(a[0],b[0])).map(([label,values])=>({label,values,total:sum(values),depth:1,parent:g.label}))}));
  const open=expanded==='all'?new Set(departments.map(g=>g.label)):new Set(expanded??['01 LADIES WEAR']);
  const rows=departments.flatMap(g=>[{label:g.label,values:g.values,total:g.total,depth:0,isSubtotal:true,hasChildren:g.children.length>0,expanded:open.has(g.label)},...(open.has(g.label)?g.children:[])]);
  const grandTotal=sum(totals),excludedTotal=sourceTotal-grandTotal,warnings=[];
  if(location!==ALL_LOCATIONS)warnings.push('Location: '+location+'.');
  warnings.push('Net quantities after supplier returns.');
  for(const m of columns){const c=coverage.get(m);if(c?.status==='partial')warnings.push(monthLabel(m)+' is partial'+(c.through?' (through '+dateLabel(c.through)+')':'')+'.');}
  if(missing.length)warnings.push('Source months unavailable: '+missing.map(monthLabel).join(', ')+'.');
  if(layout===MANAGEMENT){
    warnings.push('Management layout: merges legacy Casual/Non Denim labels, groups accessories/books and core products; 50% OFF departments excluded (net '+excludedTotal.toLocaleString('en-US')+' units).');
  }else warnings.push('Original source departments and categories; no management exclusions.');
  if(data.reference)warnings.unshift(data.referenceKind==='purchase-summary'?'Historical reference — verified Purchase workbook summary, not current published data.':'Historical reference — not current published data.');
  if(!records.length)warnings.push('No matching source data. Upload a Purchase report for this period/location.');
  const title='GRN '+(layout===MANAGEMENT?'Summary':'All Source Departments')+' - '+location+' ('+monthLabel(from)+' - '+monthLabel(to)+')';
  return {title,subtitle:location+' / Net quantities after supplier returns',type:'grn',group:'hierarchy',hierarchy:true,layout,columns,headers:columns.map(monthLabel),rows,departments,totals,grandTotal,sourceTotal,excludedTotal,excluded:[...excluded],missing,warnings,reference:!!data.reference,canExport:rows.length>0};
}
