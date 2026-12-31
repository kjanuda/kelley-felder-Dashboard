import { openAsBlob } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { openWorkbook, readRows, previewSheet } from '../lib/xlsx.mjs';
import { createImportAccumulator, suggestMapping } from '../lib/import-model.mjs';
import { emptyState, mergeState, validateImport, MAX_TRANSFER, MAX_JSON } from '../lib/state.mjs';
const manifest = JSON.parse(await readFile(process.argv[2], 'utf8'));
let state = emptyState();
for (const o of manifest) {
  const book = await openWorkbook(await openAsBlob(o.file)),
    sheet = o.sheet || 0,
    headerRow = o.headerRow || 1;
  const headers = (await previewSheet(book, sheet)).find((x) => x.row === headerRow).cells;
  const mapping = { ...suggestMapping(headers, o.type), ...o.mapping };
  console.log(o.type, mapping);
  const acc = createImportAccumulator({ ...o, headerRow, mapping, date1904: book.date1904 });
  await readRows(book, sheet, (r, n) => acc.add(r, n));
  const res = acc.finish();
  const part = validateImport({
    ...res,
    expectedTotal: res.stats.total,
    expectedAmountMinor: res.stats.amountMinor,
  });
  console.log(part.total, res.extra?.items.length, res.stats.amountMinor, res.coverage?.at(-1));
  state = mergeState(state, part);
}
const json = JSON.stringify(state);
console.log(Buffer.byteLength(json), gzipSync(json).length);
if (Buffer.byteLength(json) > MAX_JSON || gzipSync(json).length > MAX_TRANSFER)
  throw Error('Data too large');
await mkdir('.data', { recursive: true });
await writeFile('.data/report-state.json', json, { flag: 'wx' });
