import {chromium} from 'playwright';
import {startServer} from '../server/app.mjs';
import assert from 'node:assert/strict';
const server=await startServer({directory:'.local/final-ui-regression'});
server.store.profile({id:'saved',name:'Saved',host:'127.0.0.1',port:3308,user:'root',database:'astara_validation'});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
 for(const tabs of [{unexpected:true},[],[null,{id:'bad'}]]) {
  const context=await browser.newContext();
  await context.addInitScript(value=>localStorage.setItem('astara-tabs',JSON.stringify(value)),tabs);
  const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(server.url);await page.getByRole('textbox',{name:'SQL 에디터'}).waitFor();
  assert.deepEqual(errors,[]);await context.close();
 }
 const page=await browser.newPage();await page.goto(server.url);
 await page.getByRole('button',{name:'연결 관리',exact:false}).first().click();
 await page.getByLabel('저장된 프로필').selectOption('saved');
 assert.equal(await page.getByLabel('Port',{exact:true}).inputValue(),'3308');
 await page.getByLabel('저장된 프로필').selectOption('');
 assert.equal(await page.getByLabel('Port',{exact:true}).inputValue(),'3306');
 assert.equal(await page.getByLabel('기본 DB',{exact:true}).inputValue(),'');
 console.log('PASS: 3 corrupt tab states recover; new profile resets fields');
}finally{await browser.close();server.close();}
