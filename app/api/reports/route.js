import {readState} from '../../../lib/storage.mjs';
import {publicReports} from '../../../lib/public-reports.mjs';
import {gzipSync} from 'node:zlib';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request){
  try{
    const {state}=await readState();
    // The upload log (file names and who-published-what details) is admin only.
    const published=publicReports(state);
    const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    // Polling clients send the version they hold and get a tiny answer if nothing changed.
    const since=new URL(request.url).searchParams.get('since');
    if(since&&since===published.version+':'+(published.updatedAt||''))return Response.json({unchanged:true},{headers});
    const body=JSON.stringify(published);
    // Transport large summaries as explicitly encoded JSON rather than setting
    // Content-Encoding ourselves (some edge/framework layers also compress HTTP).
    if(Buffer.byteLength(body)>2*1024*1024)return Response.json({encoding:'gzip-base64',payload:gzipSync(body).toString('base64')},{headers});
    return new Response(body,{headers});
  }catch(e){console.error('Read report store:',e.message);return Response.json({error:'Report storage is unavailable. Ask the administrator to check configuration.'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
