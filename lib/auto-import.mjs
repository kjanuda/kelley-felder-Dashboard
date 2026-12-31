import {createImportAccumulator,excelDate} from './import-model.mjs';
import {readImportRows} from './import-reader.mjs';
const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toLowerCase();
const localDate=now=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const monthEnd=m=>new Date(Date.UTC(+m.slice(0,4),+m.slice(5),0)).toISOString().slice(0,10);
const isMonthly=t=>t==='grn'||t==='sales';
// Date inference must read every record, not just the preview or first/last physical row.
export async function inferImportPeriod(book,sheet,options,{now=new Date(),progress=()=>{}}={}){
 const {type,mapping,headerRow}=options;
 if(!isMonthly(type))throw Error('Automatic date detection requires Purchase or Sales.');
 const dateKey=type==='grn'?'purchaseDate':'saleDate';
 if(!(mapping[dateKey]>=0))throw Error('Map the transaction date column.');
 const pick=(r,k)=>mapping[k]>=0?r[mapping[k]]:undefined;
 let first='',last='',count=0;
 await readImportRows(book,sheet,(row,n)=>{
  if(++count%10000===0)progress(count,'detect');
  if(n<=headerRow||!row.some(v=>norm(v)))return;
  const explicit=/^(total|grand total|sub total|subtotal)$/.test(norm(row[0]));
  const sourceDate=pick(row,dateKey);
  if(explicit&&!norm(pick(row,'department'))&&!norm(pick(row,'category'))&&!norm(pick(row,'location'))&&(!norm(sourceDate)||(type==='sales'&&mapping.saleDate===0)))return;
  let d;try{d=excelDate(sourceDate,book.date1904);}catch(e){throw Error('Row '+n+': '+e.message);}
  if(!first||d<first)first=d;if(d>last)last=d;
 });
 if(!first)throw Error('No dated transactions found.');
 const today=localDate(now);
 if(last>today)throw Error('File includes future transactions: '+last+'.');
 const from=first.slice(0,7),to=last.slice(0,7);
 // The current business day may not be closed yet, even on month-end.
 const through=to===today.slice(0,7)||last<monthEnd(to)?last:'';
 return {first,last,from,to,through};
}
export function automaticReturnTypes(type,mapping){
 if(type==='grn'&&mapping.returnQty>=0)return '';
 return type==='grn'?'Supplier Return\nPurchase Return':type==='sales'?'Sales Return\nSale Return\nCustomer Return\nCredit Note':'';
}
export async function processImport(book,sheet,options,{now=new Date(),progress=()=>{}}={}){
 if(book.csv&&!isMonthly(options.type))throw Error('CSV is supported for Purchase and Sales reports only.');
 const period=isMonthly(options.type)?await inferImportPeriod(book,sheet,options,{now,progress}):null;
 const auto=period?{...period,returnTypes:automaticReturnTypes(options.type,options.mapping),locationFilter:'',excludeDepartments:''}:{};
 const acc=createImportAccumulator({...options,...auto,date1904:book.date1904});
 let count=0;
 await readImportRows(book,sheet,(row,n)=>{acc.add(row,n);if(++count%10000===0)progress(count,'aggregate');});
 const result=acc.finish();
 if(period)result.detectedPeriod=period;
 return result;
}
// A month is a replacement unit, not an append. Stop an obviously truncated
// upload before it can erase previously published dates. Historical files without
// daily detail still need the administrator's full-month confirmation.
export function assertAutoReplacement(preview,data){
 const p=preview?.detectedPeriod;
 if(!p||!data)return;
 const prior=data[preview.type];
 if(!prior)return;
 const first=p.first.slice(0,7),last=p.last.slice(0,7);
 for(const c of preview.coverage){
  const old=prior.coverage?.find(x=>x.month===c.month);
  if(!old)continue;
  if(c.month===last&&old.status==='partial'&&old.through>p.last)throw Error('This file ends before the already published '+old.through+'. Export the full month to the newest date.');
  if(c.month===last&&old.status==='complete'&&c.status==='partial'&&p.last<monthEnd(last))throw Error('This file would replace a complete month with a partial month. Export the full month.');
  if(c.month===first&&Number(p.first.slice(-2))>1&&old.dailyQty){
   const cutoff=Number(p.first.slice(-2))-1;
   if(prior.rows.some(r=>r.month===first&&r.days?.slice(0,cutoff).some(q=>q!==0)))throw Error('This file starts after existing '+first+' transactions. Export from the beginning of that month to avoid losing data.');
  }
 }
}
