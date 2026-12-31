// Small XLSX reader: reads ZIP directory and streams only the selected worksheet.
// Supports standard, unencrypted, non-ZIP64 .xlsx with cached values.
import {SaxesParser} from 'saxes';
const decoder=new TextDecoder();
const u16=(v,i)=>v.getUint16(i,true),u32=(v,i)=>v.getUint32(i,true);
const localName=n=>n.split(':').at(-1);
async function zipDirectory(file){
  const tailSize=Math.min(file.size,65557),tail=new DataView(await file.slice(file.size-tailSize).arrayBuffer());let end=-1;
  for(let i=tail.byteLength-22;i>=0;i--)if(u32(tail,i)===0x06054b50&&i+22+u16(tail,i+20)===tail.byteLength){end=i;break;}
  if(end<0)throw Error('Not a standard .xlsx workbook (ZIP end not found).');
  const count=u16(tail,end+10),size=u32(tail,end+12),offset=u32(tail,end+16);
  if(count===65535||size===0xffffffff||offset===0xffffffff||u16(tail,end+4)||u16(tail,end+6))throw Error('Multi-part / ZIP64 Excel files are not supported.');
  if(size>16*1024*1024||offset+size>file.size)throw Error('Invalid workbook directory.');
  const ab=await file.slice(offset,offset+size).arrayBuffer(),v=new DataView(ab);let p=0;const entries=new Map();
  for(let i=0;i<count;i++){if(p+46>size||u32(v,p)!==0x02014b50)throw Error('Malformed Excel ZIP directory.');const len=u16(v,p+28),x=u16(v,p+30),comment=u16(v,p+32),name=decoder.decode(new Uint8Array(ab,p+46,len));entries.set(name,{flags:u16(v,p+8),method:u16(v,p+10),compressed:u32(v,p+20),size:u32(v,p+24),offset:u32(v,p+42)});p+=46+len+x+comment;}
  return entries;
}
async function entryStream(file,entry){
  if(!entry)throw Error('Workbook part not found.');
  if(entry.flags&1)throw Error('Encrypted Excel files are not supported.');
  if(entry.size>1024*1024*1024)throw Error('Workbook part exceeds the 1 GB safety limit.');
  const v=new DataView(await file.slice(entry.offset,entry.offset+30).arrayBuffer());if(v.byteLength<30||u32(v,0)!==0x04034b50)throw Error('Invalid ZIP entry.');
  const start=entry.offset+30+u16(v,26)+u16(v,28);if(start+entry.compressed>file.size)throw Error('Truncated ZIP entry.');
  const stream=file.slice(start,start+entry.compressed).stream();
  if(entry.method===0)return stream;
  if(entry.method===8)return stream.pipeThrough(new DecompressionStream('deflate-raw'));
  throw Error('Unsupported Excel compression method.');
}
async function parsePart(file,entries,path,handlers){
  const reader=(await entryStream(file,entries.get(path))).getReader(),p=new SaxesParser({xmlns:false});let consumed=0;
  for(const [event,fn] of Object.entries(handlers))p.on(event,fn);
  p.on('error',e=>{throw Error('Invalid XLSX XML: '+e.message);});
  const dec=new TextDecoder();
  try {while(true){const {value,done}=await reader.read();if(done)break;consumed+=value.byteLength;if(consumed>1024*1024*1024)throw Error('Uncompressed XML exceeds limit.');p.write(dec.decode(value,{stream:true}));}p.write(dec.decode()).close();}
  catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
}
function relPath(target){const parts=(target.startsWith('/')?target.slice(1):'xl/'+target).split('/'),out=[];for(const p of parts){if(p==='..')out.pop();else if(p!=='.')out.push(p);}return out.join('/');}
export async function openWorkbook(file){
  const entries=await zipDirectory(file),sheets=[],rels=new Map();let date1904=false;
  await parsePart(file,entries,'xl/workbook.xml',{opentag(t){const k=localName(t.name);if(k==='sheet')sheets.push({name:t.attributes.name,id:t.attributes['r:id']});if(k==='workbookPr')date1904=['1','true'].includes(t.attributes.date1904);}});
  await parsePart(file,entries,'xl/_rels/workbook.xml.rels',{opentag(t){if(localName(t.name)==='Relationship'&&t.attributes.TargetMode!=='External')rels.set(t.attributes.Id,relPath(t.attributes.Target));}});
  const result=sheets.map(s=>({...s,path:rels.get(s.id)})).filter(s=>s.path&&entries.has(s.path));if(!result.length)throw Error('No readable worksheets found.');
  return {file,entries,sheets:result,date1904,strings:null};
}
async function sharedStrings(book){
  if(book.strings)return book.strings;const strings=[];if(!book.entries.has('xl/sharedStrings.xml'))return book.strings=strings;
  let current=null,inText=false,phonetic=0;
  await parsePart(book.file,book.entries,'xl/sharedStrings.xml',{opentag(t){const k=localName(t.name);if(k==='si')current='';if(k==='rPh')phonetic++;if(k==='t'&&!phonetic)inText=true;},text(s){if(inText&&current!==null)current+=s;},closetag(t){const k=localName(t.name);if(k==='t')inText=false;if(k==='rPh')phonetic--;if(k==='si'){if(strings.length>=2_000_000)throw Error('Too many unique text values.');strings.push(current??'');current=null;}}});
  return book.strings=strings;
}
function colNumber(ref){const letters=String(ref||'').match(/^[A-Z]+/i)?.[0]||'';let n=0;for(const ch of letters.toUpperCase())n=n*26+ch.charCodeAt(0)-64;return n-1;}
class StopPreview extends Error {}
export async function readRows(book,sheetIndex,onRow,{limit=Infinity}={}){
  const sheet=book.sheets[sheetIndex];if(!sheet)throw Error('Choose a valid worksheet.');
  const strings=await sharedStrings(book);let row=null,cell=null,valuePart='',inlinePart='',capture='',rowNo=0,seen=0;
  try{await parsePart(book.file,book.entries,sheet.path,{opentag(t){
    const k=localName(t.name);if(k==='row'){row=[];rowNo=Number(t.attributes.r)||rowNo+1;}
    if(k==='c'&&row){cell={col:colNumber(t.attributes.r),type:t.attributes.t||'n'};if(cell.col<0)cell.col=row.length;if(cell.col>16383)throw Error('Invalid Excel column.');valuePart='';inlinePart='';}
    if(cell&&k==='v')capture='v';if(cell&&k==='t'&&cell.type==='inlineStr')capture='t';
  },text(s){if(capture==='v')valuePart+=s;if(capture==='t')inlinePart+=s;},closetag(t){const k=localName(t.name);if(k==='v'||k==='t')capture='';
    if(k==='c'&&cell&&row){let v=valuePart;if(cell.type==='s'){const n=Number(v);if(!Number.isInteger(n)||n<0||n>=strings.length)throw Error('Invalid shared-string reference.');v=strings[n];}else if(cell.type==='inlineStr')v=inlinePart;else if(cell.type==='e')v='';else if(cell.type==='n'&&v!==''&&Number.isFinite(Number(v)))v=Number(v);row[cell.col]=v;cell=null;}
    if(k==='row'&&row){onRow(row,rowNo);row=null;if(++seen>=limit)throw new StopPreview();}
  }});}catch(e){if(!(e instanceof StopPreview))throw e;}
}
export async function previewSheet(book,sheetIndex,limit=18){const sample=[];await readRows(book,sheetIndex,(cells,row)=>sample.push({row,cells}),{limit});return sample;}
