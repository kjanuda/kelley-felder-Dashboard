import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stockArchiveEntries,archiveIndex,historyDates,mergeArchiveEntry,mergeArchiveIndex,archiveStockEntries} from '../lib/stock-archive.mjs';
const snapshot=date=>({date,rows:[{qty:12}]});
test('archive retains dates as distinct stock balances, matches inventory only to its actual day',()=>{
 const state={stockSnapshots:[snapshot('2026-12-31'),snapshot('2026-12-30')],stockMonthlySnapshots:[snapshot('2026-11-29')],inventory:{end:'2026-12-31',items:[[1]]}};
 const entries=stockArchiveEntries(state),idx=archiveIndex(entries);
 assert.equal(entries.length,3);
 assert.deepEqual(historyDates(idx,'ageing',true).map(r=>r.date),['2026-12-31','2026-11-29']);
 assert.deepEqual(historyDates(idx,'inventory').map(r=>r.date),['2026-12-31']);
 assert.equal(entries.find(r=>r.date==='2026-12-30').inventory,null);
 assert.equal(entries.find(r=>r.date==='2026-12-31').inventory.items.length,1);
});
test('same date replaces only provided parts; index preserves both kinds',()=>{
 const prior={date:'2026-12-31',inventory:{end:'2026-12-31'},ageing:snapshot('2026-12-31')};
 const next={date:prior.date,ageing:{...prior.ageing,rows:[{qty:20}]},inventory:null};
 assert.equal(mergeArchiveEntry(prior,next).inventory,prior.inventory);
 assert.equal(mergeArchiveEntry(prior,next).ageing.rows[0].qty,20);
 assert.deepEqual(mergeArchiveIndex(archiveIndex([prior]),archiveIndex([next])),[{date:prior.date,hasInventory:true,hasAgeing:true}]);
});
test('archive write is parameterized and preserves previous separate upload on conflict; no delete',async()=>{
 const calls=[];
 await archiveStockEntries({query:async(...args)=>calls.push(args)},[{date:'2026-12-31',inventory:null,ageing:snapshot('2026-12-31')}]);
 assert.equal(calls.length,1);
 assert.match(calls[0][0],/ON CONFLICT\(snapshot_date\) DO UPDATE/);
 assert.match(calls[0][0],/COALESCE\(EXCLUDED.inventory/);
 assert.deepEqual(calls[0][1],['2026-12-31',null,JSON.stringify(snapshot('2026-12-31'))]);
 assert.doesNotMatch(calls[0][0],/DELETE/i);
});
