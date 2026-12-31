import {cookies} from 'next/headers';
import {gunzipSync} from 'node:zlib';
import {COOKIE,verifySession,sameOrigin} from '../../../../lib/auth.mjs';
import {updateState,ConflictError} from '../../../../lib/storage.mjs';
import {validateImport,validateMeta,assertMonthsEnded,mergeState,StockSnapshotDateError,MAX_JSON,MAX_TRANSFER} from '../../../../lib/state.mjs';
export const runtime='nodejs';
export const maxDuration=60;
export async function POST(request){
  if(!sameOrigin(request))return Response.json({error:'Invalid request origin.'},{status:403});
  if(!verifySession((await cookies()).get(COOKIE)?.value))return Response.json({error:'Admin login required.'},{status:401});
  let payload;try{
    if(Number(request.headers.get('content-length')||0)>MAX_TRANSFER)throw Error('Report summary exceeds transfer limit.');
    const reader=request.body.getReader(),chunks=[];let size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX_TRANSFER){await reader.cancel();throw Error('Report summary exceeds transfer limit.');}chunks.push(Buffer.from(value));}
    let bytes=Buffer.concat(chunks);
    if(request.headers.get('x-report-compression')==='gzip')bytes=gunzipSync(bytes,{maxOutputLength:MAX_JSON});
    if(bytes.length>MAX_JSON)throw Error('Report summary exceeds data limit.');payload=JSON.parse(bytes.toString('utf8'));if(!Number.isSafeInteger(payload.expectedVersion)||payload.expectedVersion<0)throw Error('Invalid report version.');
    payload.imported=validateImport(payload.imported);
    assertMonthsEnded(payload.imported);
    payload.meta=validateMeta(payload.meta);
  }catch(e){return Response.json({error:e.message},{status:400});}
  try{const state=await updateState(payload.expectedVersion,old=>mergeState(old,payload.imported,undefined,payload.meta));return Response.json({ok:true,version:state.version,total:payload.imported.total,amountMinor:payload.imported.amountMinor,updatedAt:state.updatedAt});}
  catch(e){if(e instanceof StockSnapshotDateError)return Response.json({error:e.message},{status:400});if(e instanceof ConflictError)return Response.json({error:e.message},{status:409});console.error('Publish error:',e.message);return Response.json({error:/limit/.test(e.message)?e.message:'Could not publish reports. Check storage configuration. Previous data has not intentionally been overwritten.'},{status:503});}
}
