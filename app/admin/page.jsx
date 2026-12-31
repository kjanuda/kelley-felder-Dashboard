import {cookies} from 'next/headers';
import {COOKIE,verifySession,hasAuthConfig} from '../../lib/auth.mjs';
import AdminEntry from '../../components/AdminEntry';
export const dynamic='force-dynamic';
export default async function Admin(){return <AdminEntry authenticated={verifySession((await cookies()).get(COOKIE)?.value)} configured={hasAuthConfig()}/>}
