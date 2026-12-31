// Department labels and display order shared by the preview and all downloads.
const labels = new Map([
  ['LADIES WEAR','Ladies Wear'], ['MENS WEAR','Mens Wear'],
  ['SCYLLA ZELLUS','Scylla Zellus'], ['50% OFF','50% OFF'],
  ['50% OFF KF - MONTHLY','50% OFF Monthly'], ['50% OFF MONTHLY','50% OFF Monthly'],
  ['KF - FLAT PRICE','KF Flat Price'], ['KF FLAT PRICE','KF Flat Price'],
  ['CORE PRODUCTS','Core'], ['CORE','Core'], ['DISCOUNTED - 70% OFF','70% OFF'],
]);
const order = [...new Set(labels.values())];
export function departmentLabel(name,combine=false) {
  const key=name.toUpperCase().replace(/^\d{2}\s+/,'').trim();
  const label=labels.get(key)||name;
  return combine && label==='70% OFF'?'50% OFF':label;
}
export function departmentOrder(a,b) {
  const rank=x=>order.includes(x)?order.indexOf(x):order.length;
  return rank(a)-rank(b)||a.localeCompare(b,'en',{numeric:true});
}
export function renderAgeing(report,{start,end,page,pages,scale}) {
  const canvas=document.createElement('canvas');
  const widths=[234,149,149,149,149,149,149,149,118,149];
  const w=widths.reduce((a,b)=>a+b),height=22,left=26,top=21;
  const rows=report.rows.slice(start,end);
  const notes=[...report.warnings];
  if(pages>1)notes.push('Page '+page+' of '+pages+' • Total includes all pages');
  const heading=[report.firstHeader||'Department',...report.headers,'Grand Total'];
  const lines=[heading,...rows.map(r=>[r.label,...r.values,r.total]),[report.totalLabel||'Category total',...report.totals,report.grandTotal]];
  const ctx=canvas.getContext('2d');
  ctx.font='15px Arial';
  widths[0]=Math.max(widths[0],...rows.map(r=>Math.ceil(ctx.measureText(r.label).width+16)));
  const width=w+widths[0]-234;
  const h=top*2+height*(1+lines.length)+notes.length*20;
  if(h*scale>16000)throw Error('Select PDF or Excel for this many rows.');
  canvas.width=(width+2*left)*scale;canvas.height=h*scale;ctx.scale(scale,scale);
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.textBaseline='middle';
  ctx.fillStyle='#305837';ctx.fillRect(left,top,width,height);
  ctx.fillStyle='#fff';ctx.font='bold 15px Arial';ctx.textAlign='center';
  ctx.fillText(report.title,left+width/2,top+height/2+1,width-10);
  ctx.strokeStyle='#243226';ctx.strokeRect(left+.5,top+.5,width,height);
  lines.forEach((line,i)=>{
    const y=top+height*(i+1),last=i===lines.length-1;
    let x=left;
    ctx.fillStyle=i===0?'#eaf1e5':last?'#dcebd6':'#ffffff';
    ctx.fillRect(left,y,width,height);
    ctx.font=(i===0||last?'bold ':'')+'15px Arial';
    ctx.fillStyle=i===0||last?'#233b24':'#202820';
    line.forEach((v,j)=>{
      const size=widths[j];
      ctx.strokeStyle='#526054';ctx.strokeRect(x+.5,y+.5,size,height);
      ctx.textAlign=i===0?'center':j?'right':'left';
      const label=typeof v!=='number'?v:v===0?'-':v.toLocaleString('en-US');
      ctx.fillText(label,x+(i===0?size/2:j?size-5:5),y+height/2+1,size-9);
      x+=size;
    });
  });
  ctx.font='14px Arial';ctx.textAlign='left';
  notes.forEach((n,i)=>ctx.fillText(n,left,top+height*(lines.length+1)+15+20*i,width));
  return canvas;
}
