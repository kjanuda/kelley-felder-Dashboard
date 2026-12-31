import {writeFile,access} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
try{await access('.env.local');console.log('.env.local already exists (not overwritten).');}
catch{const password=randomBytes(18).toString('base64url');await writeFile('.env.local','ADMIN_PASSWORD='+password+'\nSESSION_SECRET='+randomBytes(32).toString('hex')+'\n',{mode:0o600,flag:'wx'});console.log('Admin key:',password,'\nSaved in .env.local. Keep private.');}
