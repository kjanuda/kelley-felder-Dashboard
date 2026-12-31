import {openImportFile,previewImport} from './import-reader.mjs';
import {processImport} from './auto-import.mjs';
let book;
self.onmessage=async e=>{
  const {id,action,file,sheet,options,type}=e.data;
  try{let result;
    if(action==='open'){book=null;book=await openImportFile(file,type);result={sheets:book.sheets.map(s=>s.name),sample:await previewImport(book,0)};}
    else if(action==='preview'){if(!book)throw Error('Choose a file first.');result=await previewImport(book,sheet);}
    else if(action==='process'){if(!book)throw Error('Choose a file first.');result=await processImport(book,sheet,options,{progress:(progress,phase)=>self.postMessage({id,progress,phase})});}
    else throw Error('Unknown reader action.');
    self.postMessage({id,result});
  }catch(err){self.postMessage({id,error:err.message||String(err)});}
};
