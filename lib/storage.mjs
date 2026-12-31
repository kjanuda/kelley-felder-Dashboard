import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { mkdir, readFile, writeFile, rename, open, unlink, stat } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { emptyState, MAX_JSON, MAX_TRANSFER } from './state.mjs';
import {ARCHIVE_SCHEMA,archiveStockEntries,stockArchiveEntries,archiveIndex,mergeArchiveIndex,mergeArchiveEntry} from './stock-archive.mjs';
const key = 'kf-insight/v2/report-state.json';
const dir = () => path.resolve(process.env.KF_DATA_DIR || '.data');
const usingBlob = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
function storageMode() {
  if (usingBlob()) return 'blob';
  if (process.env.VERCEL) throw Error('Vercel Blob storage is not connected.');
  return 'local';
}
export async function readState() {
  if (process.env.DATABASE_URL)
    return {
      state: (await (await postgres()).query('SELECT body FROM kf_reports WHERE id=1')).rows[0]
        .body,
      etag: null,
    };
  if (storageMode() === 'blob') {
    const result = await get(key, { access: 'private', useCache: false });
    if (!result) return { state: emptyState(), etag: null };
    if (result.statusCode !== 200 || !result.stream)
      throw Error('Unable to read the report store.');
    return { state: await new Response(result.stream).json(), etag: result.blob.etag };
  }
  try {
    return {
      state: JSON.parse(await readFile(path.join(dir(), 'report-state.json'), 'utf8')),
      etag: null,
    };
  } catch (e) {
    if (e.code === 'ENOENT') return { state: emptyState(), etag: null };
    throw e;
  }
}
function encoded(state) {
  const body = JSON.stringify(state);
  if (Buffer.byteLength(body) > MAX_JSON || gzipSync(body).length > MAX_TRANSFER)
    throw Error(
      'Summary exceeds storage/transfer limit. Reduce optional dimensions or historical data. Nothing was published.',
    );
  return body;
}
export class ConflictError extends Error {}
export async function updateState(expectedVersion, change) {
  if (process.env.DATABASE_URL) {
    const client=await (await postgres()).connect();
    try {
      await client.query('BEGIN');
      const {rows}=await client.query('SELECT body FROM kf_reports WHERE id=1 FOR UPDATE');
      const state=rows[0].body;
      if(state.version!==expectedVersion)throw new ConflictError('Refresh and preview again.');
      const next=change(state);
      const body=encoded(next);
      // Archive the old snapshots before pruning and the newly published ones.
      // Sales/Purchase/settings uploads do not rewrite stock archive rows.
      if(next.stockSnapshots!==state.stockSnapshots||next.inventory!==state.inventory||expectedVersion===0){
        await archiveStockEntries(client,stockArchiveEntries(state));
        await archiveStockEntries(client,stockArchiveEntries(next));
      }
      const result=await client.query('UPDATE kf_reports SET version=$1,body=$2 WHERE id=1 AND version=$3',[next.version,body,expectedVersion]);
      if(!result.rowCount)throw new ConflictError('Refresh and preview again.');
      await client.query('COMMIT');
      return next;
    }catch(e){await client.query('ROLLBACK').catch(()=>{});throw e;}
    finally{client.release();}
  }
  if (storageMode() === 'blob') {
    const { state, etag } = await readState();
    if (state.version !== expectedVersion)
      throw new ConflictError('Data was changed by someone else. Refresh and preview again.');
    const next = change(state),
      body = encoded(next);
    try {
      await put(key, body, {
        access: 'private',
        contentType: 'application/json',
        addRandomSuffix: false,
        allowOverwrite: Boolean(etag),
        ...(etag ? { ifMatch: etag } : {}),
        cacheControlMaxAge: 60,
      });
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError || /already exists/i.test(e.message))
        throw new ConflictError('Data changed while publishing. Refresh and retry.');
      throw e;
    }
    return next;
  }
  await mkdir(dir(), { recursive: true });
  const lockPath = path.join(dir(), 'write.lock');
  let lock;
  // A crash during publishing can leave the lock behind and block every later
  // upload. A publish never takes minutes, so an old lock is safe to remove.
  try {
    if (Date.now() - (await stat(lockPath)).mtimeMs > 5 * 60 * 1000) await unlink(lockPath);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  try {
    lock = await open(lockPath, 'wx');
  } catch (e) {
    if (e.code === 'EEXIST') throw new ConflictError('Another publish is in progress. Try again.');
    throw e;
  }
  try {
    const { state } = await readState();
    if (state.version !== expectedVersion)
      throw new ConflictError('Data changed. Refresh and preview again.');
    const next = change(state),
      body = encoded(next),
      temp = path.join(dir(), randomUUID() + '.tmp');
    await writeFile(temp, body, { mode: 0o600 });
    await rename(temp, path.join(dir(), 'report-state.json'));
    return next;
  } finally {
    await lock.close();
    await unlink(lockPath).catch(() => {});
  }
}

// One versioned JSON document. Compare-and-swap prevents simultaneous imports
// from overwriting each other, including across serverless instances.
let pgReady;
async function postgres() {
  if (!pgReady)
    pgReady = (async () => {
      const { Pool } = await import('pg');
      const pool = new Pool({
        connectionString: process.env.DATABASE_URL,
        max: 3,
        idleTimeoutMillis: 10000,
      });
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        // Supabase exposes public-schema tables through its Data API. The
        // application uses direct PostgreSQL connections, not browser keys.
        // Create and secure the tables within the same transaction.
        await client.query('CREATE TABLE IF NOT EXISTS kf_reports (id integer primary key, version bigint not null, body jsonb not null)');
        await client.query(ARCHIVE_SCHEMA);
        await client.query('ALTER TABLE kf_reports ENABLE ROW LEVEL SECURITY');
        await client.query('ALTER TABLE kf_stock_history ENABLE ROW LEVEL SECURITY');
        await client.query('REVOKE ALL ON TABLE kf_reports,kf_stock_history FROM PUBLIC');
        await client.query(`DO $$ BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
            EXECUTE 'REVOKE ALL ON TABLE kf_reports,kf_stock_history FROM anon';
          END IF;
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
            EXECUTE 'REVOKE ALL ON TABLE kf_reports,kf_stock_history FROM authenticated';
          END IF;
        END $$`);
        await client.query('INSERT INTO kf_reports VALUES (1,0,$1) ON CONFLICT DO NOTHING',[emptyState()]);
        await client.query('COMMIT');
      } catch(e) {
        await client.query('ROLLBACK').catch(()=>{});
        throw e;
      } finally {client.release();}
      return pool;
    })().catch((e) => {
      pgReady = null;
      throw e;
    });
  return pgReady;
}

// The dashboard loads one historical day at a time instead of transferring
// the complete archive. Local/blob mode exposes only already-retained snapshots.
export async function readStockHistory(date) {
 const {state}=await readState();
 const entries=stockArchiveEntries(state);
 if(!process.env.DATABASE_URL)return date?entries.find(e=>e.date===date)||null:{dates:archiveIndex(entries),persistent:false};
 const pool=await postgres();
 if(!date){
  const {rows}=await pool.query('SELECT snapshot_date::text AS date, inventory IS NOT NULL AS "hasInventory", ageing IS NOT NULL AS "hasAgeing" FROM kf_stock_history ORDER BY snapshot_date DESC');
  return {dates:mergeArchiveIndex(rows,archiveIndex(entries)),persistent:true};
 }
 const {rows}=await pool.query('SELECT snapshot_date::text AS date, inventory, ageing FROM kf_stock_history WHERE snapshot_date=$1',[date]);
 return mergeArchiveEntry(rows[0],entries.find(e=>e.date===date))||null;
}
