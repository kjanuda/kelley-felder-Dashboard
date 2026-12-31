import {monthLabel} from './report-model.mjs';
import {dateText} from './sales-range.mjs';

export const QUICK_GRN_ROWS=[
 ['Denim','0102 DENIM'],['Non Denim','0105 NON DENIM'],['Basic','0113 BASICS'],
 ['Work Wear','0106 WORK WEAR'],['Linen','0107 LINEN'],['Casual','0116 CASUAL WEAR'],
 ['Evening Wear','0117 EVENING WEAR'],['RBL Mens Wear','08 MENS WEAR'],['SCY Scylla','13 SCYLLA ZELLUS'],
];
const id=(parent,label)=>JSON.stringify([parent,label]);
export function grnSelectionOptions(report){
 return (report?.departments||[]).flatMap(d=>[
  {id:id('',d.label),label:d.label,display:d.label,row:d},
  ...d.children.map(c=>({id:id(d.label,c.label),label:c.label,display:d.label+' / '+c.label,row:c})),
 ]);
}
// Select a single hierarchy row, not the currently expanded subset.
// Copy its monthly quantities verbatim; a department row already includes its children.
export function buildGrnSelection(report,selectedId){
 const selected=grnSelectionOptions(report).find(o=>o.id===selectedId);
 if(!selected)return null;
 const {label,display,row}=selected;
 const period=monthLabel(report.columns[0])+' to '+monthLabel(report.columns.at(-1));
 return {
  type:'grn',group:'hierarchy',firstHeader:'Row Labels',grnSelection:true,valueFormat:'units',
  title:'GRN QUANTITIES — '+period,
  subtitle:report.subtitle,
  filename:'GRN Quantities - '+display+' - '+period+' - '+report.subtitle.split(' / ')[0],
  columns:report.columns,headers:report.headers,missing:report.missing,
  rows:[{label,values:row.values,total:row.total}],totals:row.values,grandTotal:row.total,
  hierarchy:false,showAverage:false,noTotal:true,canExport:report.canExport,
  warnings:report.warnings.filter(w=>!w.startsWith('Monthly average uses ')&&!w.startsWith('Management layout:')).concat(report.layout==='management'?['Management layout; 50% OFF departments excluded.']:[]),
 };
}

// The Sales page uses the same source department/category hierarchy and one-row
// export as GRN. Take quantities from its existing (already date-sliced) report.
export function buildSalesSelection(report,selectedId){
 if(report?.type!=='sales'||report.valueFormat!=='units')return null;
 const selected=grnSelectionOptions(report).find(o=>o.id===selectedId);
 if(!selected)return null;
 const {label,display,row}=selected;
 const range=report.selectedRange;
 const period=range?dateText(range.from)+' to '+dateText(range.to):monthLabel(report.columns[0])+' to '+monthLabel(report.columns.at(-1));
 return {
  type:'sales',group:'hierarchy',firstHeader:'Row Labels',salesSelection:true,valueFormat:'units',
  title:'SALES QUANTITIES — '+period,
  subtitle:display+' / '+report.subtitle,
  filename:'Sales Quantities - '+display+' - '+period+' - '+report.subtitle.split(' / ')[0],
  columns:report.columns,headers:report.headers,missing:report.missing,
  rows:[{label,values:row.values,total:row.total}],totals:row.values,grandTotal:row.total,
  hierarchy:false,showAverage:false,noTotal:true,canExport:report.canExport,reference:!!report.reference,
  warnings:['Department / category: '+display+' • '+report.subtitle,...report.warnings.filter(w=>!w.startsWith('Monthly average uses ')&&!w.startsWith('All source departments,'))],
 };
}
