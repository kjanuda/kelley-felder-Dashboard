'use client';
import dynamic from 'next/dynamic';
// Excel processing lives in a browser Worker; skip server-side evaluation of it.
const AdminClient=dynamic(()=>import('./AdminClient'),{ssr:false,loading:()=> <main className="loginscreen"><div className="loginbox"><h1>Loading admin…</h1></div></main>});
export default function AdminEntry(props){return <AdminClient {...props}/>;}
