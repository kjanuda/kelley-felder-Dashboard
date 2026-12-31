import {NextResponse} from 'next/server';
import {COOKIE,sameOrigin,cookieSettings} from '../../../../lib/auth.mjs';
export async function POST(request){if(!sameOrigin(request))return NextResponse.json({error:'Invalid request origin.'},{status:403});const r=NextResponse.json({ok:true});r.cookies.set(COOKIE,'',{...cookieSettings(request),maxAge:0});return r;}
