import {_electron as electron} from 'playwright';
import {spawn} from 'node:child_process';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const exe=resolve(process.argv[2] || 'node_modules/electron/dist/electron.exe');
const args=[...(process.argv[2]?[]:['.']),'--astara-data='+resolve('.local/single-instance-'+Date.now())];
const app=await electron.launch({executablePath:exe,args});
try {
 const page=await app.firstWindow();await page.getByRole('textbox',{name:'SQL 에디터'}).waitFor();
 const second=spawn(exe,args,{stdio:'ignore'});
 const code=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>{second.kill();reject(Error('Second instance did not exit'));},15000);
  second.once('error',reject);second.once('exit',code=>{clearTimeout(timer);resolve(code);});
 });
 assert.equal(code,0);assert.equal(app.windows().length,1);
 await page.getByRole('textbox',{name:'SQL 에디터'}).fill('SELECT 1;');
 console.log('PASS: second instance exits; first window remains editable');
}finally{await app.close();}
