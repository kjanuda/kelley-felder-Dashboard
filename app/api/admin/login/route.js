import {NextResponse} from 'next/server';
import {COOKIE,hasAuthConfig,validPassword,issueSession,sameOrigin,cookieSettings} from '../../../../lib/auth.mjs';
export const runtime='nodejs';
export async function POST(request){
  if(!sameOrigin(request))return NextResponse.json({error:'Invalid request origin.'},{status:403});
  if(!hasAuthConfig())return NextResponse.json({error:'Admin is not configured. Run npm run setup, or set Vercel environment variables.'},{status:503});
  try{if(Number(request.headers.get('content-length')||0)>2048)return NextResponse.json({error:'Invalid request.'},{status:400});const {password}=await request.json();if(!validPassword(password)){await new Promise(r=>setTimeout(r,700));return NextResponse.json({error:'Incorrect admin key.'},{status:401});}
    const response=NextResponse.json({ok:true});response.cookies.set(COOKIE,issueSession(),cookieSettings(request));return response;
  }catch{return NextResponse.json({error:'Invalid request.'},{status:400});}
}
