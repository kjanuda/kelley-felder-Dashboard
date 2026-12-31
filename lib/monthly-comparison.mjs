import {monthRange,monthLabel} from './report-model.mjs';
import {buildGrnSalesComparison} from './performance-model.mjs';

// Each card is a full calendar-month comparison, using the same category
// calculation, location scopes and management rules as the main report.
// Missing/partial coverage remains a separate N/A card, never a zero month.
export function buildMonthlyComparisonReports(data,{from,to,grnLocation,salesLocation,category='All categories',matchScope=false}){
 const months=monthRange(from,to,36);
 return months.map(month=>{
  const report=buildGrnSalesComparison(data,{from:month,to:month,grnLocation,salesLocation,category,matchScope,view:'category'});
  return {...report,month,title:'GRN vs Sales - '+(category==='All categories'?'All Categories':category)+' ('+monthLabel(month)+') - By Category'};
 });
}
