import {BANDS,monthLabel,canonicalCategory,mergedDepartment} from './report-model.mjs';
import {departmentLabel} from './ageing-layout.mjs';
import {enrichRow,makeMatcher,matches} from './insights.mjs';
import {pivot} from './analytics.mjs';
import {monthlyAgeingSnapshots} from './ageing-history.mjs';

export const monthKeys=year=>Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0'));
export function ageingRows(rows,detail=false) {
  return rows.map(r=>{
    const e=enrichRow(r);
    const source=(r.sourceCategory||'').trim();
    const same=canonicalCategory(source)===e.report||source.toUpperCase()===e.report.toUpperCase();
    return {...e,ageDept:departmentLabel(mergedDepartment(r.department)),ageCategory:detail&&source&&!same?e.report+' / '+source:e.report};
  });
}
export const ageingMatrix=(rows,detail=false)=>pivot(ageingRows(rows,detail),['ageDept','ageCategory'],BANDS,{column:'ageBand'});
export const launchKey=r=>r.ageBand==='Not Launched'?'not-launched':/^\d{4}-(0[1-9]|1[0-2])$/.test(r.launchMonth||'')?r.launchMonth:'unknown';
export function launchAgeingGroups(rows,year,detail=false) {
  const months=monthKeys(year),groups=new Map([...months,'earlier','later','not-launched','unknown'].map(k=>[k,[]]));
  for(const row of rows) {
    const key=launchKey(row);
    const group=months.includes(key)||key==='not-launched'||key==='unknown'?key:key.slice(0,4)<year?'earlier':'later';
    groups.get(group).push(row);
  }
  return [...groups].map(([key,records])=>{
    const label=months.includes(key)?monthLabel(key):({
      earlier:'Launched before '+year,later:'Launched after '+year,'not-launched':'Not launched',unknown:'Launch month unavailable'
    })[key];
    return {key,label,records:records.length,result:ageingMatrix(records,detail)};
  });
}
export function snapshotAgeingGroups(data,year,filters,detail=false) {
  const snapshots=new Map(monthlyAgeingSnapshots(data).map(s=>[s.date.slice(0,7),s]));
  const ok=makeMatcher(filters);
  return monthKeys(year).map(key=>{
    const snapshot=snapshots.get(key);
    return {key,label:monthLabel(key),date:snapshot?.date,available:!!snapshot,result:snapshot?ageingMatrix(snapshot.rows.filter(r=>ok(enrichRow(r))&&matches(r.ageBand,filters.band)),detail):null};
  });
}
