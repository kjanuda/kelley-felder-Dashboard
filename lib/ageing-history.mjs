// Recent exact stock snapshots plus one compact latest snapshot per month.
// A monthly archive never adds together repeated uploads of a stock balance.
function compactSnapshot(snapshot) {
  const groups=new Map();
  for (const r of snapshot.rows) {
    const {launchMonth,qty,...dimensions}=r;
    const key=JSON.stringify(dimensions);
    const row=groups.get(key)||{...dimensions,qty:0};
    row.qty+=qty;
    groups.set(key,row);
  }
  return {...snapshot,rows:[...groups.values()].filter(r=>r.qty!==0),monthlyArchive:true};
}

export function monthlyAgeingSnapshots(data) {
  const snapshots=[...(data.stockMonthlySnapshots||[]),...(data.stockSnapshots||[])];
  const map=new Map();
  for(const s of snapshots) {
    const k=s.date.slice(0,7),prior=map.get(k);
    if(!prior||s.date>=prior.date) map.set(k,s);
  }
  return [...map.values()].sort((a,b)=>b.date.localeCompare(a.date));
}

export function retainAgeingHistory(state,incoming,recentLimit=7,monthLimit=12) {
  const candidates=[...(state.stockSnapshots||[]).filter(s=>s.date!==incoming.date),incoming].sort((a,b)=>b.date.localeCompare(a.date));
  const recent=candidates.slice(0,recentLimit);
  const latestPerMonth=monthlyAgeingSnapshots({
    stockMonthlySnapshots:(state.stockMonthlySnapshots||[]).filter(s=>s.date!==incoming.date),
    stockSnapshots:candidates,
  }).slice(0,monthLimit);
  const monthly=latestPerMonth.filter(s=>!recent.some(r=>r.date===s.date)).map(compactSnapshot);
  return {recent,monthly};
}
