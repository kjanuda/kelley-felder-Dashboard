import {readStockHistory} from '../../../lib/storage.mjs';
import {validDate} from '../../../lib/sales-range.mjs';
import {gzipSync} from 'node:zlib';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
export async function GET(request){
 const date=new URL(request.url).searchParams.get('date');
 if(date&&!validDate(date))return Response.json({error:'Invalid snapshot date.'},{status:400,headers});
 try{
  const result=await readStockHistory(date);
  if(!result)return Response.json({error:'No snapshot exists for this date.'},{status:404,headers});
  const body=JSON.stringify(result);
  if(Buffer.byteLength(body)>2*1024*1024)return Response.json({encoding:'gzip-base64',payload:gzipSync(body).toString('base64')},{headers});
  return Response.json(result,{headers});
 }catch(e){
  console.error('Stock history read:',e.message);
  return Response.json({error:'Stock history is unavailable. Ask the administrator to check storage.'},{status:503,headers});
 }
}
