import {coverCanvas} from './cover-layout.mjs';
import {renderAgeing} from './ageing-layout.mjs';
import {reportFilename,GROUP_LABELS} from './report-model.mjs';
import {formatPerformance} from './performance-model.mjs';
import {reportWorkbook} from './report-xlsx.mjs';
const fmt=v=>v===null?'N/A':v===0?'–':v<0?'('+new Intl.NumberFormat('en-US').format(-v)+')':new Intl.NumberFormat('en-US').format(v);
const colors={ink:'#152b26',muted:'#59706a',green:'#17674e',light:'#eaf4ee',line:'#c7dbd0',white:'#ffffff'};
const groupLabel=GROUP_LABELS;
function clipped(ctx,text,x,y,w,align='left'){ctx.textAlign=align;let t=String(text);while(t.length>1&&ctx.measureText(t).width>w)t=t.slice(0,-1);if(t!==String(text))t=t.slice(0,-1)+'…';ctx.fillText(t,x,y);}
function wrap(ctx,s,max){const result=[]; let line='';for(const word of s.split(/\s+/)){if(line&&ctx.measureText(line+' '+word).width>max){result.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)result.push(line);return result;}
export function renderReport(report,{start=0,end=report.rows.length,page=1,pages=1,scale=2}={}){
  if(report.stockDate)return coverCanvas(report);
  if(report.template)return renderAgeing(report,{start,end,page,pages,scale});
  const salesQty=report.type==='sales'&&report.valueFormat==='units';
  const ncols=report.columns.length+(report.staticGrid?0:1)+(report.showAverage?1:0),wide=report.valueFormat==='money'?142:102;
  const canvas=document.createElement('canvas');const ctx=canvas.getContext('2d');
  ctx.font='bold 14px Arial';
  const labelW=report.ageingMatrix?Math.max(260,...report.rows.map(r=>Math.ceil(ctx.measureText(r.label).width+40))):report.type==='sales'?360:226;
  const width=Math.max(1120,(report.ageingMatrix?labelW+36:report.type==='sales'?400:260)+ncols*wide),x=12,top=12,rw=width-2*x,cellW=(rw-labelW)/ncols,rowH=28,headerH=38,titleH=40;
  ctx.font='13px Arial';const warningLines=report.warnings.flatMap(w=>wrap(ctx,w,rw-22));
  const gridY=top+titleH,footerY=gridY+headerH+(end-start+(report.noTotal?0:1))*rowH+17,height=footerY+warningLines.length*19+21;
  if(width*scale>16000||height*scale>16000)throw Error('This report has too many rows for one image. Download the paginated PDF or Excel instead.');
  canvas.width=Math.round(width*scale);canvas.height=Math.round(height*scale);ctx.scale(scale,scale);
  ctx.fillStyle=colors.white;ctx.fillRect(0,0,width,height);
  const stock=report.type==='stock'||report.ageingMatrix;
  ctx.fillStyle=stock?'#28582c':report.staticGrid?'#fff2a1':'#b6e2a1';ctx.fillRect(x,top,rw,titleH);
  ctx.fillStyle=stock?'#fff':'#162c18';ctx.font='bold 19px Arial';clipped(ctx,report.title,x+rw/2,top+25,rw-24,'center');
  ctx.strokeStyle='#667967';ctx.lineWidth=.8;ctx.strokeRect(x,top,rw,titleH);
  ctx.fillStyle=stock?'#e6f0df':'#d2ebc8';ctx.fillRect(x,gridY,rw,headerH);
  const cols=[report.firstHeader||groupLabel[report.group],...report.headers,...(report.staticGrid?[]:[report.missing.length?'Available total':'Grand Total']),...(report.showAverage?[salesQty?'Monthly Avg Qty':'Monthly Avg']:[])];
  ctx.fillStyle='#15301d';ctx.font='bold 13px Arial';
  cols.forEach((h,i)=>{const startX=i===0?x:x+labelW+(i-1)*cellW;const w=i===0?labelW:cellW;const lines=wrap(ctx,h,w-12);lines.forEach((line,j)=>clipped(ctx,line,startX+w/2,gridY+headerH/2-(lines.length-1)*7+4+j*14,w-12,'center'));ctx.strokeRect(startX,gridY,w,headerH);});
  const rows=report.rows.slice(start,end);
  if(!report.noTotal)rows.push({label:report.missing.length?'Available period total':pages>1?'Grand Total (all pages)':report.type==='stock'?'Category total':'Grand Total',values:report.totals,total:report.grandTotal,average:report.monthlyAverage,totalRow:true});
  rows.forEach((r,i)=>{
    const y=gridY+headerH+i*rowH;
    ctx.fillStyle=salesQty?(r.totalRow?'#c7e6cb':'#ffffff'):(r.totalRow||r.isSubtotal)?'#e6f0df':i%2===0?'#fbfcfa':'#ffffff';ctx.fillRect(x,y,rw,rowH);
    ctx.strokeStyle=salesQty?'#536658':'#9caa9c';ctx.strokeRect(x,y,labelW,rowH);
    ctx.fillStyle='#18271d';ctx.font=(r.totalRow||r.isSubtotal?'bold ':'')+'14px Arial';const indent=r.depth===1?16:0;clipped(ctx,r.label,x+7+indent,y+19,labelW-14-indent);
    [...r.values,...(report.staticGrid?[]:[r.total]),...(report.showAverage?[r.average]:[])].forEach((v,j)=>{ctx.strokeRect(x+labelW+j*cellW,y,cellW,rowH);ctx.font=(r.totalRow||r.isSubtotal||j===r.values.length?'bold ':'')+'14px Arial';const kind=report.columnFormats?.[j]||(report.showAverage&&j===ncols-1?(report.valueFormat==='money'?'money':'average'):report.valueFormat);clipped(ctx,kind?formatPerformance(v,kind):fmt(v),x+labelW+(j+1)*cellW-6,y+19,cellW-12,'right');});
  });
  ctx.font='13px Arial';ctx.fillStyle=colors.muted;warningLines.forEach((w,i)=>{ctx.textAlign='left';ctx.fillText(w,x,footerY+i*19);});
  ctx.font='11px Arial';ctx.textAlign='right';ctx.fillText('KF Insight  •  '+page+' / '+pages,x+rw,height-7);
  return canvas;
}
const save=(blob,filename)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);};
const canvasBlob=(canvas,type,quality)=>new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(Error('Unable to create image.')),type,quality));
const bytes=s=>new TextEncoder().encode(s);
// Compact PDF encoder: JPEG page images, proper byte offsets and xref; no external dependencies.
export function imagePagesPdf(images){
  let parts=[],offset=0,offsets=[0];const add=v=>{const b=typeof v==='string'?bytes(v):v;parts.push(b);offset+=b.length;};
  const obj=(n,segments)=>{offsets[n]=offset;add(n+' 0 obj\n');segments.forEach(add);add('\nendobj\n');};
  add('%PDF-1.4\n');obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);
  const kids=images.map((_,i)=>(3+i*3)+' 0 R').join(' ');obj(2,['<< /Type /Pages /Kids [ '+kids+' ] /Count '+images.length+' >>']);
  images.forEach((im,i)=>{const n=3+i*3,pw=841.89,ph=595.28,margin=20,k=Math.min((pw-2*margin)/im.width,(ph-2*margin)/im.height),w=im.width*k,h=im.height*k,x=(pw-w)/2,y=ph-margin-h;
    const stream=bytes('q '+w.toFixed(3)+' 0 0 '+h.toFixed(3)+' '+x.toFixed(3)+' '+y.toFixed(3)+' cm /Im0 Do Q\n');
    obj(n,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+pw+' '+ph+'] /Resources << /XObject << /Im0 '+(n+1)+' 0 R >> >> /Contents '+(n+2)+' 0 R >>']);
    obj(n+1,['<< /Type /XObject /Subtype /Image /Width '+im.width+' /Height '+im.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+im.data.length+' >>\nstream\n',im.data,'\nendstream']);
    obj(n+2,['<< /Length '+stream.length+' >>\nstream\n',stream,'endstream']);
  });
  const xref=offset;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
  add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}
export async function downloadReport(report,format){
  if(!report.canExport)throw Error('No matching data to export.');
  if(format==='xlsx'){
    save(reportWorkbook(report),reportFilename(report,'xlsx'));
  }else if(format==='pdf'){
    // 16 rows/page keeps the typical 12-month table readable on A4 landscape.
    const perPage=report.stockDate?100:16,pages=Math.max(1,Math.ceil(report.rows.length/perPage)),images=[];
    if(pages>100)throw Error('Too many rows for a PDF ('+report.rows.length.toLocaleString('en-US')+'). Use Excel for the full list, or filter first.');
    for(let i=0;i<pages;i++){
      const canvas=renderReport(report,{start:i*perPage,end:Math.min((i+1)*perPage,report.rows.length),page:i+1,pages,scale:2});
      const blob=await canvasBlob(canvas,'image/jpeg',.98);
      images.push({width:canvas.width,height:canvas.height,data:new Uint8Array(await blob.arrayBuffer())});
    }
    save(imagePagesPdf(images),reportFilename(report,'pdf'));
  }else if(format==='png'||format==='jpg'){
    const canvas=renderReport(report,{scale:2});save(await canvasBlob(canvas,format==='png'?'image/png':'image/jpeg',.98),reportFilename(report,format));
  }else throw Error('Unsupported export format.');
}
