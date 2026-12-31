import { readFile } from 'node:fs/promises';
import { updateState } from '../lib/storage.mjs';
if (!process.env.DATABASE_URL) throw Error('Configure DATABASE_URL in .env.local first.');
const local = JSON.parse(await readFile('.data/report-state.json', 'utf8'));
if (!local.updatedAt || !local.stockSnapshots || !local.sales || !local.grn)
  throw Error('Check local summary.');
await updateState(0, () => ({ ...local, version: 1 }));
console.log('Local report summary copied to empty kf_reports table.');
