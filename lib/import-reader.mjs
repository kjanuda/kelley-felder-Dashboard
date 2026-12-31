import {openWorkbook,previewSheet,readRows} from './xlsx.mjs';
import {previewCsv,readCsvRows} from './csv.mjs';
export async function openImportFile(file,type){
 const name=String(file.name||'').toLowerCase();
 if(name.endsWith('.csv')){
  if(!['grn','sales'].includes(type))throw Error('CSV is supported for Purchase and Sales reports only.');
  return {csv:true,file,sheets:[{name:'CSV data'}],date1904:false};
 }
 if(!name.endsWith('.xlsx'))throw Error(['grn','sales'].includes(type)?'Choose a .csv or .xlsx file.':'Choose an .xlsx workbook.');
 return openWorkbook(file);
}
function checkSheet(book,sheet){if(!book?.sheets?.[sheet])throw Error('Choose a valid worksheet.');}
export async function previewImport(book,sheet){
 checkSheet(book,sheet);
 return book.csv?previewCsv(book.file):previewSheet(book,sheet);
}
export async function readImportRows(book,sheet,onRow){
 checkSheet(book,sheet);
 return book.csv?readCsvRows(book.file,onRow):readRows(book,sheet,onRow);
}
