import {layout,widths} from './cover-layout.mjs';
// Browser-side XLSX feature: small, standards-based OOXML ZIP, no new dependency.
// All source quantities are numeric cells; totals use Excel SUM formulas.
import {GROUP_LABELS} from './report-model.mjs';
const enc=new TextEncoder();
const xml=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const table=Array.from({length:256},(_,n)=>{let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(data){let c=0xffffffff;for(const byte of data)c=(c>>>8)^table[(c^byte)&255];return (c^0xffffffff)>>>0;}
function zip(entries){
  const chunks=[],central=[];let offset=0,centralSize=0;
  for(const [name,source] of entries){const n=enc.encode(name),body=enc.encode(source),crc=crc32(body);
    const local=new Uint8Array(30+n.length),l=new DataView(local.buffer);
    l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint32(14,crc,true);l.setUint32(18,body.length,true);l.setUint32(22,body.length,true);l.setUint16(26,n.length,true);local.set(n,30);
    const c=new Uint8Array(46+n.length),v=new DataView(c.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint32(16,crc,true);v.setUint32(20,body.length,true);v.setUint32(24,body.length,true);v.setUint16(28,n.length,true);v.setUint32(42,offset,true);c.set(n,46);
    chunks.push(local,body);central.push(c);offset+=local.length+body.length;centralSize+=c.length;
  }
  const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
  return new Blob([...chunks,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
const col=n=>{let s='';for(;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
const sc=(r,c,v,style)=>'<c r="'+col(c)+r+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
const nc=(r,c,v,style,f)=>v===null?'<c r="'+col(c)+r+'" s="'+style+'"/>':'<c r="'+col(c)+r+'" s="'+style+'">'+(f?'<f>'+xml(f)+'</f>':'')+'<v>'+v+'</v></c>';
const row=(n,cells,height=20,depth=0,hidden=false,collapsed=false)=>'<row r="'+n+'" ht="'+height+'" customHeight="1"'+(depth?' outlineLevel="1"':'')+(hidden?' hidden="1"':'')+(collapsed?' collapsed="1"':'')+'>'+cells.join('')+'</row>';
function allRows(report){
  if(!report.hierarchy||!report.departments)return report.rows;
  const open=new Set(report.rows.filter(r=>r.isSubtotal&&r.expanded).map(r=>r.label));
  const ids=report.averageIndexes||[];
  const average=values=>ids.length?((v)=>Math.sign(v)*Math.round((Math.abs(v)+Number.EPSILON)*100)/100)(ids.reduce((s,j)=>s+(values[j]??0),0)/ids.length):null;
  return report.departments.flatMap(g=>[
    {label:g.label,values:g.values,total:g.total,average:average(g.values),isSubtotal:true,depth:0},
    ...g.children.map(c=>({...c,average:average(c.values),hidden:!open.has(g.label)})),
  ]);
}
const decl='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const rel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const pk='http://schemas.openxmlformats.org/package/2006/relationships';
const styles=decl+'<styleSheet xmlns="'+main+'"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0;(#,##0);&quot;-&quot;"/><numFmt numFmtId="165" formatCode="#,##0.00;(#,##0.00);&quot;-&quot;"/><numFmt numFmtId="166" formatCode="0.0&quot;%&quot;"/></numFmts><fonts count="4"><font><sz val="10"/><name val="Arial"/><color rgb="FF18251F"/></font><font><b/><sz val="13"/><name val="Arial"/><color rgb="FFFFFFFF"/></font><font><b/><sz val="10"/><name val="Arial"/><color rgb="FF183622"/></font><font><i/><sz val="10"/><name val="Arial"/><color rgb="FF604B22"/></font></fonts><fills count="5"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF28582C"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6F1DF"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF6DB"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFB5C3B4"/></left><right style="thin"><color rgb="FFB5C3B4"/></right><top style="thin"><color rgb="FFB5C3B4"/></top><bottom style="thin"><color rgb="FFB5C3B4"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="11"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf><xf numFmtId="164" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="4" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="2" fillId="3" borderId="1" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
export function reportWorkbook(report){
  if(report.stockDate)return coverBook(report);
  if(!report.canExport)throw Error('No report data to export.');
  // Excel always receives every detail row; collapsed groups are folded, not dropped.
  const detail=allRows(report);
  const salesQty=report.type==='sales'&&report.valueFormat==='units';
  const greenTemplate=salesQty||report.grnSelection;
  const monthCount=report.columns.length,totalCol=monthCount+2,last=monthCount+1+(report.staticGrid?0:1)+(report.showAverage?1:0),endCol=col(last),dataStart=4,endData=3+detail.length,totalR=endData+1;
  const head=[report.firstHeader||GROUP_LABELS[report.group]||'Report group',...report.headers,...(report.staticGrid?[]:[report.missing.length?'Available total':'Grand Total']),...(report.showAverage?[salesQty?'Monthly Avg Qty':'Monthly Avg']:[])];
  const values=report.template?[row(1,[sc(1,1,report.title,1)],17),row(2,[],0),row(3,head.map((v,i)=>sc(3,i+1,v,2)),17)]:[row(1,[sc(1,1,report.title,1)],26),row(2,[sc(2,1,report.subtitle+(report.reference?' • Historical reference':''),0)],20),row(3,head.map((v,i)=>sc(3,i+1,v,2)),28)];
  const parentRows=[];
  function style(kind,bold){return kind==='percentage'?(bold?10:9):kind==='money'||kind==='average'?(bold?8:7):(bold?5:4);}
  function averageFormula(n){const ids=report.averageIndexes||[];return ids.length?'ROUND(AVERAGE('+ids.map(j=>col(j+2)+n).join(',')+'),2)':undefined;}
  for(const [i,r] of detail.entries()){
    const n=dataStart+i;let childCount=0;
    if(r.isSubtotal){
      parentRows.push(n);
      while(detail[i+childCount+1]?.depth===1&&detail[i+childCount+1]?.parent===r.label)childCount++;
    }
    const rowValues=r.values.map((v,j)=>(report.grnSelection||report.salesSelection)&&v===null?sc(n,j+2,'N/A',3):nc(n,j+2,v,style(report.columnFormats?.[j]||report.valueFormat,r.isSubtotal),childCount&&v!==null?'SUM('+col(j+2)+(n+1)+':'+col(j+2)+(n+childCount)+')':typeof report.formulas?.[j]==='function'?report.formulas[j](n):undefined));
    const extra=report.staticGrid?[]:[nc(n,totalCol,r.total,style(report.valueFormat,true),'SUM(B'+n+':'+col(monthCount+1)+n+')')];
    if(report.showAverage)extra.push(nc(n,last,r.average,style(report.valueFormat==='money'?'money':'average',true),averageFormula(n)));
    values.push(row(n,[sc(n,1,(r.depth===1?'    ':'')+r.label,r.isSubtotal?5:3),...rowValues,...extra],20,r.depth,r.hidden,childCount>0&&detail[i+1]?.hidden));
  }
  function grandFormula(c){
    if(report.staticGrid)return undefined;
    const name=col(c);
    if(!report.hierarchy)return 'SUM('+name+dataStart+':'+name+endData+')';
    const chunks=[];for(let i=0;i<parentRows.length;i+=200)chunks.push('SUM('+parentRows.slice(i,i+200).map(n=>name+n).join(',')+')');
    return chunks.join('+');
  }
  function staticTotal(i){
    const rule=report.formulas?.[i];
    if(rule==='sum')return 'SUM('+col(i+2)+dataStart+':'+col(i+2)+endData+')';
    return typeof rule==='function'?rule(totalR):undefined;
  }
  const totalCells=report.totals.map((v,i)=>nc(totalR,i+2,v,style(report.columnFormats?.[i]||report.valueFormat,true),v===null?undefined:report.staticGrid?staticTotal(i):grandFormula(i+2)));
  if(!report.staticGrid)totalCells.push(nc(totalR,totalCol,report.grandTotal,style(report.valueFormat,true),grandFormula(totalCol)));
  if(report.showAverage)totalCells.push(nc(totalR,last,report.monthlyAverage,style(report.valueFormat==='money'?'money':'average',true),averageFormula(totalR)));
  if(!report.noTotal)values.push(row(totalR,[sc(totalR,1,report.totalLabel||(report.missing.length?'Available period total':report.type==='stock'?'Category total':'Grand Total'),5),...totalCells]));
  const warnings=report.warnings||[];warnings.forEach((w,i)=>values.push(row(totalR+2+i,[sc(totalR+2+i,1,w,6)],32)));
  const merges=['A1:'+endCol+'1',...(report.template?[]:['A2:'+endCol+'2']),...warnings.map((_,i)=>'A'+(totalR+2+i)+':'+endCol+(totalR+2+i))];
  let sheet=decl+'<worksheet xmlns="'+main+'">'+(report.hierarchy?'<sheetPr><outlinePr summaryBelow="0"/></sheetPr>':'')+'<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="1" ySplit="3" topLeftCell="B4" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols><col min="1" max="1" width="'+(report.template&&['Category','Product code / name','Sub Category'].includes(report.firstHeader)?Math.max(34,...detail.map(r=>r.label.length+6)):report.ageingMatrix?Math.max(48,...detail.map(r=>r.label.length+6)):48)+'" customWidth="1"/><col min="2" max="'+last+'" width="'+(report.valueFormat==='money'?19:14)+'" customWidth="1"/></cols><sheetData>'+values.join('')+'</sheetData><mergeCells count="'+merges.length+'">'+merges.map(ref=>'<mergeCell ref="'+ref+'"/>').join('')+'</mergeCells><pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.1" footer="0.1"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
  const sheetStyles=greenTemplate?styles.replace('FF28582C','FFB6E2A1').replace('FFFFFFFF','FF172A1C').replace('FFE6F1DF','FFC7E6CB').replaceAll('FFB5C3B4','FF637769'):styles;
  return pack(sheet,sheetStyles,report);
}
function pack(sheet,styles,report){
  return zip([
    ['[Content_Types].xml',decl+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels',decl+'<Relationships xmlns="'+pk+'"><Relationship Id="rId1" Type="'+rel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml',decl+'<workbook xmlns="'+main+'" xmlns:r="'+rel+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'],
    ['xl/_rels/workbook.xml.rels',decl+'<Relationships xmlns="'+pk+'"><Relationship Id="rId1" Type="'+rel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+rel+'/styles" Target="styles.xml"/></Relationships>'],
    ['xl/worksheets/sheet1.xml',report.template?(['Category','Product code / name','Sub Category'].includes(report.firstHeader)?sheet:sheet.replace('width="48"','width="34"')).replace('width="14"','width="20"').replaceAll('ht="20"','ht="17"').replace('<row r="2" ht="0"', '<row r="2" hidden="1" ht="0"'):sheet],['xl/styles.xml',report.template?styles.replace('FF28582C','FF305837').replaceAll('FFB5C3B4','FF526054').replace('FFE6F1DF','FFE4EFDE').replace('sz val="13"','sz val="11"'):styles]
  ]);
}
function coverBook(report){
 const formats=['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
 const colors=['FFFF99','FFFFFF','FCE4D6','F2F2F2','DDEBF7'];
 const rows=layout(report).map(({cells,kind,height,refs},i)=>{
   const n=i+1,out=[];
   for(const {c,span,text,numeric,value,pct,bold,fill,align} of cells){
     const style='<xf numFmtId="'+(numeric?(pct?9:164):0)+'" fontId="'+Number(bold)+'" fillId="'+(colors.indexOf(fill)+2)+'" borderId="'+(kind==='gap'?0:1)+'" xfId="0" applyAlignment="1" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"><alignment wrapText="1" horizontal="'+align+'" vertical="'+(kind==='headers'&&!c?'bottom':'center')+'"/></xf>';
     if(!formats.includes(style))formats.push(style);
     const id=formats.indexOf(style);
     if(!numeric){
       out.push(sc(n,c+1,text,id));
       for(let z=1;z<span;z++)out.push(nc(n,c+1+z,null,id));
       continue;
     }
     const f={
       3:'B'+n+'+C'+n,7:'F'+n+'+G'+n,11:'J'+n+'+K'+n,
       4:'IF(L'+n+'>0,D'+n+'/L'+n+',"-")',8:'IF(L'+n+'>0,H'+n+'/L'+n+',"-")',
       12:'IF(B'+n+'>0,J'+n+'*90/B'+n+',"-")',13:'IF(D'+n+'>0,L'+n+'*90/D'+n+',"-")'
     }[c] || (refs.length?'SUM('+refs.map(k=>col(c+1)+k).join(',')+')':'');
     out.push(value===null?'<c r="'+col(c+1)+n+'" s="'+id+'" t="str"><f>'+xml(f)+'</f><v>-</v></c>':nc(n,c+1,pct?value/100:value,id,f));
   }
   return row(n,out,height*.78);
 });
 const sheet=decl+'<worksheet xmlns="'+main+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" zoomScale="75" workbookViewId="0"><pane xSplit="1" ySplit="3" topLeftCell="B4" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>'+widths.map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+Math.ceil(w/6.55)+'" customWidth="1"/>').join('')+'</cols><sheetData>'+rows.join('')+'</sheetData><mergeCells count="4"><mergeCell ref="A1:N1"/><mergeCell ref="B2:E2"/><mergeCell ref="F2:I2"/><mergeCell ref="J2:L2"/></mergeCells><pageMargins left=".2" right=".2" top=".25" bottom=".25" header=".1" footer=".1"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/></worksheet>';
 const css=decl+'<styleSheet xmlns="'+main+'"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0;(#,##0);;@"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'+colors.map(c=>'<fill><patternFill patternType="solid"><fgColor rgb="FF'+c+'"/></patternFill></fill>').join('')+'</fills><borders count="2"><border/><border>'+['left','right','top','bottom'].map(k=>'<'+k+' style="thin"><color rgb="FF000000"/></'+k+'>').join('')+'</border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="'+formats.length+'">'+formats.join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
 return pack(sheet,css,{});
}
// A plain list with text and number columns (used by the Insights action lists).
export function listWorkbook({title,note,headers,rows}){
  const end=col(headers.length),out=[row(1,[sc(1,1,title,1)],26),row(2,[sc(2,1,note||'',0)],20),row(3,headers.map((h,i)=>sc(3,i+1,h,2)),28)];
  rows.forEach((values,i)=>{const n=4+i;out.push(row(n,values.map((v,j)=>typeof v==='number'?nc(n,j+1,v,Number.isInteger(v)?4:7):sc(n,j+1,v??'',3))));});
  const sheet=decl+'<worksheet xmlns="'+main+'"><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="20"/><cols>'+headers.map((h,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+(/product|name/i.test(h)?42:18)+'" customWidth="1"/>').join('')+'</cols><sheetData>'+out.join('')+'</sheetData>'+(rows.length?'<autoFilter ref="A3:'+end+(3+rows.length)+'"/>':'')+'<mergeCells count="2"><mergeCell ref="A1:'+end+'1"/><mergeCell ref="A2:'+end+'2"/></mergeCells><pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.1" footer="0.1"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
  return pack(sheet,styles,{});
}
