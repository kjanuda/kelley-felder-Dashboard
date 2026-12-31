'use client';
import {Exports} from './InsightTable';
import {layout,widths} from '../lib/cover-layout.mjs';
// Same colours, borders and merged headings as the template. On screen the columns share the space
// available; the Excel, PDF and picture downloads keep their own fixed sizes.
const all=widths.reduce((a,b)=>a+b);
export default function CoverTable({report}){
 return <section className="bi-box cover-box">
 <div className="bi-head"><div><h2>{report.title}</h2><small>{report.subtitle}</small></div><Exports report={report}/></div>
 <div className="cover-wrap" tabIndex={0}>
 <table className="cover-table" aria-label={report.title}>
 <colgroup>{widths.map((width,i)=><col key={i} style={{width:(width/all*100).toFixed(2)+'%'}}/>)}</colgroup>
 <tbody>{layout(report).map(({cells,height,kind},i)=><tr key={i} className={'cover-'+kind}>{cells.map(({text,c,span,fill,bold,align})=>{
 const Tag=kind==='headers'||!c?'th':'td';
 const names=['a-'+align,bold&&'b',[1,5,9,12,13].includes(c)&&'edge',c===0&&span===1&&'stick'].filter(Boolean).join(' ');
 return <Tag key={c} colSpan={span} className={names} style={{background:'#'+fill,height:(height/15).toFixed(2)+'em'}}>{kind==='title'?<span>{text}</span>:text}</Tag>
 })}</tr>)}</tbody></table></div></section>
}
