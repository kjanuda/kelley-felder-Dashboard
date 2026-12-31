const codes = {
 KF:['LADIES WEAR','Grand Total',{'DENIM':'0102','NON DENIM':'0105','WORK WEAR':'0106',LINEN:'0107',BASICS:'0113','CASUAL WEAR':'0116','EVENING WEAR':'0117'}],
 RBL:['MENS WEAR','RBL Grand Total',{SHIRTS:'0801','T-SHIRTS':'0802',PANTS:'0803',SHORTS:'0804',JEANS:'0806',UNDERWEAR:'0807',POLO:'0809'}],
 SCY:['SCYLLA ZELUS','SCYLLA ZELUS Total',{'SCYLLA LADIES':'1301','SCYLLA MENS':'1302','SCYLLA UNISEX':'1303','SZ- SEAMLESS LADIES WEAR':'1309',BASICS:'0113'}]
};
export const widths=[263,103,90,92,77,93,87,92,91,100,100,100,157,170];
const heads=['Row Labels','Normal Sale','50% Off\nSale','Total Sale','Stock\nVS sold','Normal\nSale','50% Off\nSale','Total Sale','Stock VS\nsold','Normal\nStock','50% Off\nStock','Total Stock','STOCK COVER\nDAYS NORMAL\nSTOCK BASED ON\n90DAY AVG','STOCK COVER DAYS\nTOTAL STOCK BASED\nON 90 DAY AVG'];
export function layout(report){
 const rows=[];
 function add(kind,values,height=26,refs=[]){
   const spans=kind==='title'?[14]:kind==='groups'?[1,4,4,3,1,1]:Array(14).fill(1);
   let j=0;
   const cells=spans.map((span,i)=>{
     const c=j; j+=span;
     const value=values[i]??null, pct=c===4||c===8;
     const numeric=['line','total'].includes(kind)&&c>0;
     const text=numeric?(value===null?'–':value===0&&!pct?'':Math.round(value).toLocaleString('en-US')+(pct?'%':'')):value??'';
     const fill=kind==='title'||kind==='total'||(kind==='dept'&&!c)?'FFFF99':
        kind!=='line'||!c||c>11?'FFFFFF':pct||c===11?'FCE4D6':c>=9?'F2F2F2':'DDEBF7';
     const bold=kind!=='line'||pct||c===11;
     const align=kind==='title'||kind==='groups'||(kind==='headers'&&c)?'center':c?'right':'left';
     return {c,span,text,value,pct,numeric,fill,bold,align,width:widths.slice(c,j).reduce((a,b)=>a+b)};
   });
   rows.push({kind,height,cells,refs});
 }
 add('title',['STOCK VS SALES ANALYSIS AS AT '+report.stockDate.replaceAll('-','.')],72);
 add('groups',['','90 DAYS','30 DAYS','STOCK','','']);
 add('headers',heads,100);
 let current,refs=[];const totals=[];
 for(const r of report.rows){
   if(r.isSubtotal){
     add('total',[codes[current][1],...r.values],26,refs);
     totals.push(rows.length);add('gap',[]);refs=[];continue;
   }
   const [brand,line]=r.label.split(' / ');
   if(brand!==current){current=brand;add('dept',[codes[brand][0]],28)}
   const code=codes[brand][2][line];
   add('line',[code?code+' '+line:line,...r.values]);refs.push(rows.length);
 }
 add('total',['Grand Total',...report.totals],28,totals);
 return rows;
}
export function coverCanvas(report){
 const rows=layout(report),width=widths.reduce((a,b)=>a+b),height=rows.reduce((s,r)=>s+r.height,0);
 const canvas=document.createElement('canvas');
 canvas.width=(width+32)*2;canvas.height=(height+32)*2;
 const ctx=canvas.getContext('2d');ctx.scale(2,2);ctx.fillStyle='white';ctx.fillRect(0,0,width+32,height+32);
 let y=16;
 for(const {cells,height:h,kind} of rows){
   let x=16;
   for(const {text,width:w,fill,align,bold,c,span} of cells){
     ctx.fillStyle='#'+fill;ctx.fillRect(x,y,w,h);
     ctx.strokeStyle=kind==='gap'?'#ddd':'black';ctx.lineWidth=1;ctx.strokeRect(x,y,w,h);
     ctx.fillStyle='black';ctx.font=(bold?'bold ':'')+'15px Arial';ctx.textBaseline='middle';ctx.textAlign=align;
     const lines=text.split('\n');
     lines.forEach((line,i)=>ctx.fillText(line,x+(align==='left'?4:align==='right'?w-4:w/2),y+(kind==='headers'&&!c?h-12:h/2)+(i-(lines.length-1)/2)*22,w-7));
     ctx.strokeStyle='black';ctx.lineWidth=2;
     if([0,1,5,9,12,13].includes(c)){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x,y+h);ctx.stroke()}
     x+=w;
   }
   if(['title','groups','total'].includes(kind))ctx.strokeRect(16,y,width,h);
   y+=h;
 }
 ctx.strokeRect(16,16,width,height);
 return canvas;
}
