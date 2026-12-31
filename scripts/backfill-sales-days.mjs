import {readFile} from 'node:fs/promises';
import {readState,updateState} from '../lib/storage.mjs';
import {applySalesDays} from '../lib/sales-days-backfill.mjs';
try {
  const seed=JSON.parse(await readFile(new URL('../.data/sales-daily-backfill.json',import.meta.url),'utf8'));
  const {state}=await readState();
  const result=applySalesDays(state,seed);
  if(result.applied.length) await updateState(state.version,()=>result.state);
  console.log('Daily sales quantities installed for '+result.applied.length+' matching month(s): '+result.applied.join(', '));
  if(result.skipped.length) console.log('Unchanged (already daily-enabled, missing or different source): '+result.skipped.join(', ')+'. Re-import the dated Sales workbook only if daily detail is needed for these months.');
  console.log('Monthly totals, original amounts and other reports remain unchanged.');
} catch(e) {
  console.error(e.message);
  process.exitCode=1;
}
