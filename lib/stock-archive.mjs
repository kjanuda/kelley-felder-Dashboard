// Full stock snapshots are stored by their actual source date, separately
// from the rolling report document. No synthetic dates or daily deletions.
export function stockArchiveEntries(state) {
 const entries=new Map();
 for(const snapshot of [...(state.stockMonthlySnapshots||[]),...(state.stockSnapshots||[])]){
  if(snapshot?.date&&Array.isArray(snapshot.rows))entries.set(snapshot.date,{date:snapshot.date,ageing:snapshot,inventory:null});
 }
 if(state.inventory?.end){
  const date=state.inventory.end,prior=entries.get(date);
  entries.set(date,{date,ageing:prior?.ageing||null,inventory:state.inventory});
 }
 return [...entries.values()];
}
export function archiveIndex(entries){
 return entries.map(e=>({date:e.date,hasAgeing:!!e.ageing,hasInventory:!!e.inventory})).sort((a,b)=>b.date.localeCompare(a.date));
}
export function mergeArchiveIndex(a,b){
 const map=new Map();
 for(const e of [...a,...b]){
  const prior=map.get(e.date);
  map.set(e.date,{date:e.date,hasAgeing:!!(prior?.hasAgeing||e.hasAgeing),hasInventory:!!(prior?.hasInventory||e.hasInventory)});
 }
 return [...map.values()].sort((a,b)=>b.date.localeCompare(a.date));
}
export function historyDates(index,kind,monthly=false){
 const rows=index.filter(r=>kind==='ageing'?r.hasAgeing:r.hasInventory).sort((a,b)=>b.date.localeCompare(a.date));
 if(!monthly)return rows;
 const months=new Set();
 return rows.filter(r=>{const key=r.date.slice(0,7);if(months.has(key))return false;months.add(key);return true;});
}
export function mergeArchiveEntry(prior,next){
 if(!prior)return next;
 if(!next)return prior;
 return {date:next.date,inventory:next.inventory||prior.inventory||null,ageing:next.ageing||prior.ageing||null};
}
export const ARCHIVE_SCHEMA='CREATE TABLE IF NOT EXISTS kf_stock_history (snapshot_date date PRIMARY KEY, inventory jsonb, ageing jsonb, CHECK (inventory IS NOT NULL OR ageing IS NOT NULL))';
// The caller must hold the same transaction as the versioned state update.
export async function archiveStockEntries(client,entries){
 for(const e of entries){
  if(!e.ageing&&!e.inventory)continue;
  await client.query(
   'INSERT INTO kf_stock_history(snapshot_date,inventory,ageing) VALUES($1,$2,$3) ON CONFLICT(snapshot_date) DO UPDATE SET inventory=COALESCE(EXCLUDED.inventory,kf_stock_history.inventory),ageing=COALESCE(EXCLUDED.ageing,kf_stock_history.ageing)',
   [e.date,e.inventory?JSON.stringify(e.inventory):null,e.ageing?JSON.stringify(e.ageing):null]);
 }
}
