// Stream comma-delimited UTF-8 Purchase exports, retaining text (especially
// leading-zero department/category codes) and logical record numbers.
const MAX_FILE=1024*1024*1024, MAX_FIELD=1024*1024, MAX_COLS=16384;
export async function readCsvRows(file,onRow,{limit=Infinity}={}){
 if(file.size>MAX_FILE)throw Error('CSV exceeds the 1 GB safety limit.');
 const reader=file.stream().getReader(), decoder=new TextDecoder('utf-8',{fatal:true});
 let row=[],field='',state=0,number=0,skipLF=false,active=false,stopped=false;
 // 0 = start of field; 1 = unquoted; 2 = quoted; 3 = closing quote.
 const fail=message=>{throw Error('CSV record '+(number+1)+': '+message);};
 const append=c=>{field+=c;if(field.length>MAX_FIELD)fail('Field exceeds safety limit.');};
 function endField(){
  if(row.length>=MAX_COLS)fail('Too many columns.');
  row.push(field);field='';state=0;
 }
 function endRow(){
  endField();onRow(row,++number);row=[];active=false;
  if(number>=limit)stopped=true;
 }
 function consume(text){
  for(let i=0;i<text.length&&!stopped;i++){
   const c=text[i];
   if(skipLF){skipLF=false;if(c==='\n')continue;}
   active=true;
   if(state===2){if(c==='"')state=3;else append(c);continue;}
   if(state===3&&c==='"'){append('"');state=2;continue;}
   if(c===','){endField();continue;}
   if(c==='\r'||c==='\n'){endRow();skipLF=c==='\r';continue;}
   if(state===3)fail('Unexpected text after a closing quote.');
   if(c==='"'){if(state!==0)fail('Unexpected quote in an unquoted field.');state=2;continue;}
   state=1;append(c);
  }
 }
 try{
  while(!stopped){
   const {value,done}=await reader.read();
   if(done)break;
   consume(decoder.decode(value,{stream:true}));
  }
  if(!stopped){consume(decoder.decode());if(state===2)fail('Unclosed quoted field.');if(active&&!stopped)endRow();}
 }finally{
  await reader.cancel().catch(()=>{});
  reader.releaseLock();
 }
}
export async function previewCsv(file,limit=18){
 const sample=[];
 await readCsvRows(file,(cells,row)=>sample.push({row,cells}),{limit});
 if(!sample.some(r=>r.cells.some(c=>c.trim())))throw Error('No readable CSV records found.');
 return sample;
}
