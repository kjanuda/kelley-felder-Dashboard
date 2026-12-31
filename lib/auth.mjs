import {createHmac,timingSafeEqual,createHash,randomBytes} from 'node:crypto';
export const COOKIE='kf_admin';
const digest=s=>createHash('sha256').update(s).digest();
function config(){const password=process.env.ADMIN_PASSWORD,secret=process.env.SESSION_SECRET;if(!password||password.length<16||!secret||secret.length<32)return null;return {password,secret};}
export function hasAuthConfig(){return !!config();}
export function validPassword(input){const c=config();return !!c&&typeof input==='string'&&input.length<=512&&timingSafeEqual(digest(input),digest(c.password));}
const sign=(body,c)=>createHmac('sha256',c.secret).update(body+'|'+digest(c.password).toString('hex')).digest('base64url');
export function issueSession(){const c=config();if(!c)throw Error('Admin auth is not configured.');const exp=Math.floor(Date.now()/1000)+8*3600,body=exp+'.'+randomBytes(18).toString('base64url');return body+'.'+sign(body,c);}
export function verifySession(token){const c=config();if(!c||typeof token!=='string'||token.length>200)return false;const [exp,nonce,sig,...rest]=token.split('.');if(rest.length||!nonce||!sig||!/^\d+$/.test(exp)||Number(exp)<=Math.floor(Date.now()/1000))return false;return timingSafeEqual(digest(sig),digest(sign(exp+'.'+nonce,c)));}
export function sameOrigin(request){try{const origin=request.headers.get('origin');if(!origin)return false;const host=request.headers.get('host')||new URL(request.url).host;return new URL(origin).host===host&&['http:','https:'].includes(new URL(origin).protocol);}catch{return false;}}
export const cookieSettings=request=>({httpOnly:true,secure:Boolean(process.env.VERCEL)||new URL(request.url).protocol==='https:',sameSite:'strict',path:'/',maxAge:8*3600});
