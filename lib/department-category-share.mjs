import {departmentLabel,departmentOrder} from './ageing-layout.mjs';
import {BANDS,mergedDepartment,dateLabel,canonicalCategory,buildReport,ageingBand} from './report-model.mjs';
import {enrichRow,makeMatcher,matches} from './insights.mjs';

// The identical stock snapshot and ageing bands used by the original report.
export function departmentCategoryAgeing(rows,{combine=false,date}={}) {
  const byDepartment=new Map();
  for(const r of rows) {
    const dept=departmentLabel(mergedDepartment(r.department)||'Unspecified',combine);
    const category=String(r.sourceCategory||enrichRow(r).report||'Unspecified').trim().toUpperCase()||'UNSPECIFIED';
    const index=BANDS.indexOf(date&&r.launchDate!==undefined?ageingBand(r.launchDate,date):r.ageBand);
    if(index===-1)throw Error('Unrecognized ageing band: '+r.ageBand);
    if(!byDepartment.has(dept))byDepartment.set(dept,new Map());
    const categories=byDepartment.get(dept);
    if(!categories.has(category))categories.set(category,BANDS.map(()=>0));
    categories.get(category)[index]+=r.qty;
  }
  return [...byDepartment].sort((a,b)=>departmentOrder(a[0],b[0])).map(([department,categories])=>{
    const rows=[...categories].sort((a,b)=>a[0].localeCompare(b[0],'en',{numeric:true})).map(([label,values])=>({label,values,total:values.reduce((a,b)=>a+b,0)}));
    const totals=BANDS.map((_,i)=>rows.reduce((n,r)=>n+r.values[i],0));
    return {department,rows,totals,grandTotal:totals.reduce((a,b)=>a+b,0)};
  });
}

export function departmentCategoryAgeingReport(groups,date,department,scope='') {
  const group=groups.find(g=>g.department===department);
  const title=(department||'Department')+' Stock ageing As @ '+dateLabel(date);
  return {
    title,filename:title+' - By Category'+(scope?' - '+scope:''),
    subtitle:'Stock ageing • Quantities in units',type:'stock',template:true,group:'category',
    firstHeader:'Category',totalLabel:'Department total',
    columns:[...BANDS],headers:BANDS.map(v=>v==='Not Launched'?'Not launched':v),
    rows:group?.rows||[],totals:group?.totals||BANDS.map(()=>0),grandTotal:group?.grandTotal||0,
    missing:[],warnings:scope?['Filters: '+scope]:[],sourceDates:{date},canExport:!!group?.rows.length
  };
}


export const ALL_AGEING_DEPARTMENTS='__all__';

// One shared selection for both tables. All always includes every visible department.
// Old single-department links are compatible with repeated department values.
export function linkedAgeingSummary(rows,{date,category,requestedDepartment,requestedDepartments,combine=false,scope=''}) {
  const has70=rows.some(r=>canonicalCategory(r.category)===category&&departmentLabel(mergedDepartment(r.department)||'Unspecified')==='70% OFF');
  const combined=combine&&has70;
  const report=buildReport({stockSnapshots:[{date,rows}]},{type:'stock',category,date,combine:combined,scope});
  const allDepartments=requestedDepartment===ALL_AGEING_DEPARTMENTS;
  const requested=new Set([].concat(requestedDepartments??requestedDepartment??[]));
  const selectedRows=report.rows.filter(r=>allDepartments||requested.has(r.label));
  if(!selectedRows.length&&report.rows.length)selectedRows.push(report.rows[0]);
  const selectedDepartments=selectedRows.map(r=>r.label);
  const selectedTotals=BANDS.map((_,i)=>selectedRows.reduce((n,r)=>n+r.values[i],0));
  const selectedTotal=selectedTotals.reduce((a,b)=>a+b,0);
  return {report,selectedRow:selectedRows[0]||null,selectedRows,selectedDepartments,selectedTotals,selectedTotal,allDepartments,departmentSelection:allDepartments?ALL_AGEING_DEPARTMENTS:selectedRows[0]?.label||'',has70,combined};
}

// Product ageing is collected from the very same raw rows as the department
// summary. Never estimate historical product bands from a newer stock report.
export function productAgeingReport(records,{date,category,department,combine=false,filters={},selectedRow,scope=''}) {
  const title=category+' / '+(department||'Department')+' — Product stock ageing As @ '+dateLabel(date);
  const report={title,filename:title+(scope?' - '+scope:''),subtitle:'Product stock ageing • Quantities in units',type:'stock',template:true,group:'category',firstHeader:'Product code / name',totalLabel:'Selected total',columns:[...BANDS],headers:BANDS.map(v=>v==='Not Launched'?'Not launched':v),rows:[],totals:BANDS.map(()=>0),grandTotal:0,missing:[],warnings:scope?['Filters: '+scope]:[],sourceDates:{date},canExport:false};
  if(!selectedRow)return {...report,status:'empty'};
  if(!Array.isArray(records))return {...report,status:'unavailable'};
  const byProduct=new Map();
  const ok=makeMatcher(filters);
  for(const [c,d,l,itemCategory,sourceCategory,ageBand,sku,name,qty] of records){
    if(canonicalCategory(c)!==category||departmentLabel(mergedDepartment(d)||'Unspecified',combine)!==department||!matches(ageBand,filters.band))continue;
    if(!ok(enrichRow({category:c,department:d,location:l,itemCategory,sourceCategory,ageBand,qty})))continue;
    const i=BANDS.indexOf(ageBand);
    if(i<0)return {...report,status:'mismatch'};
    const key=JSON.stringify([sku,name]);
    if(!byProduct.has(key))byProduct.set(key,{sku,name,label:sku+' — '+name,values:BANDS.map(()=>0)});
    byProduct.get(key).values[i]+=qty;
  }
  report.rows=[...byProduct.values()].map(r=>({...r,total:r.values.reduce((a,b)=>a+b,0)})).filter(r=>r.values.some(q=>q!==0)).sort((a,b)=>a.sku.localeCompare(b.sku,'en',{numeric:true})||a.name.localeCompare(b.name));
  report.totals=BANDS.map((_,i)=>report.rows.reduce((n,r)=>n+r.values[i],0));
  report.grandTotal=report.totals.reduce((a,b)=>a+b,0);
  if(report.totals.some((q,i)=>q!==selectedRow.values[i]))return {...report,rows:[],status:'mismatch'};
  return {...report,status:report.rows.length?'ready':'empty',canExport:report.rows.length>0};
}

// Use the exact same filtered snapshot rows as the upper summary. itemCategory
// is the persisted "Sub Category 1" field from the Stock Report workbook.
export function subcategoryAgeingReport(rows,{date,category,department,combine=false,selectedRow,selectedRows,allDepartments=false,scope=''}) {
  const summaryRows=selectedRows??(selectedRow?[selectedRow]:[]);
  const departments=new Set(summaryRows.map(r=>r.label||department).filter(Boolean));
  const expected=BANDS.map((_,i)=>summaryRows.reduce((n,r)=>n+r.values[i],0));
  const title=category+' / '+(allDepartments?'All Departments':([...departments].join(' + ')||'Department'))+' — Sub Category stock ageing As @ '+dateLabel(date);
  const report={title,filename:title+(scope?' - '+scope:''),subtitle:'Stock ageing • Sub Category 1 • Quantities in units',type:'stock',template:true,group:'itemCategory',firstHeader:'Sub Category',totalLabel:'Selected total',columns:[...BANDS],headers:BANDS.map(v=>v==='Not Launched'?'Not launched':v),rows:[],totals:BANDS.map(()=>0),grandTotal:0,missing:[],warnings:scope?['Filters: '+scope]:[],sourceDates:{date},canExport:false};
  if(!departments.size)return {...report,status:'empty'};
  const grouped=new Map();
  for(const r of rows||[]){
    if(canonicalCategory(r.category)!==category||!departments.has(departmentLabel(mergedDepartment(r.department)||'Unspecified',combine)))continue;
    const band=r.launchDate!==undefined?ageingBand(r.launchDate,date):r.ageBand,i=BANDS.indexOf(band);
    if(i<0)return {...report,status:'mismatch'};
    const label=String(r.itemCategory??'').trim()||'Unspecified';
    if(!grouped.has(label))grouped.set(label,BANDS.map(()=>0));
    grouped.get(label)[i]+=r.qty;
  }
  report.rows=[...grouped].filter(([,values])=>values.some(q=>q!==0)).map(([label,values])=>({label,values,total:values.reduce((a,b)=>a+b,0)})).sort((a,b)=>a.label.localeCompare(b.label,'en',{numeric:true}));
  report.totals=BANDS.map((_,i)=>report.rows.reduce((n,r)=>n+r.values[i],0));
  report.grandTotal=report.totals.reduce((a,b)=>a+b,0);
  if(report.totals.some((q,i)=>q!==expected[i]))return {...report,rows:[],status:'mismatch'};
  if(report.rows.some(r=>r.label.toLowerCase()==='unspecified'))report.warnings.push('Unspecified: source Sub Category is blank or was not mapped in this snapshot.');
  return {...report,status:report.rows.length?'ready':'empty',canExport:report.rows.length>0};
}
