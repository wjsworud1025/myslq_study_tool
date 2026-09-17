import {_electron as electron} from 'playwright';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const [phase,exe]=process.argv.slice(2);
const app=await electron.launch({executablePath:resolve(exe),args:['--astara-data='+resolve('.local/release-update-profile')]});
try{
 const page=await app.firstWindow();const editor=page.getByRole('textbox',{name:'SQL 에디터'});await editor.waitFor();
 if(phase==='seed'){
  await editor.fill('SELECT 123 AS 설치_업데이트_복원;');
  await page.getByRole('button',{name:'설정',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'저장',exact:true}).click();
 }else{
  assert.equal(await editor.innerText(),'SELECT 123 AS 설치_업데이트_복원;');
  assert.equal(await page.locator('.result-status').count(),0);
  assert.equal(await app.evaluate(({app})=>app.getVersion()),JSON.parse(readFileSync('package.json','utf8')).version);
 }
 console.log('PASS installer state '+phase);
}finally{await app.close();}
