import {cookies} from 'next/headers';
import {COOKIE,verifySession} from '../../../../lib/auth.mjs';
import {readState} from '../../../../lib/storage.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){
  const headers={'Cache-Control':'no-store'};
  if(!verifySession((await cookies()).get(COOKIE)?.value))return Response.json({error:'Admin login required.'},{status:401,headers});
  try{const {state}=await readState();return Response.json({history:state.history||[]},{headers});}
  catch(e){console.error('Read upload history:',e.message);return Response.json({error:'Upload history is unavailable.'},{status:503,headers});}
}
