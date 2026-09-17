import {chromium} from 'playwright';
import {startServer} from '../server/app.mjs';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const server=await startServer({directory:'.local/connection-switch-'+Date.now()});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const page=await browser.newPage(),checks=[];
async function connect(database){
 await page.getByRole('button',{name:'연결 추가',exact:true}).click();
 const d=page.getByRole('dialog');await d.getByLabel('Port',{exact:true}).fill('3308');await d.getByLabel('기본 DB',{exact:true}).fill(database);
 await d.getByRole('button',{name:'연결',exact:true}).click();await d.waitFor({state:'hidden',timeout:7000}).catch(async e=>{console.log(await d.innerText());throw e;});
}
const session=()=>page.getByLabel('실행 세션',{exact:true}).inputValue();
async function run(sql){
 await page.getByRole('textbox',{name:'SQL 에디터'}).fill(sql);
 const [response]=await Promise.all([page.waitForResponse(r=>r.url().includes('/api/run/') && r.request().method()==='POST'),page.getByRole('button',{name:/현재 문장 실행|선택 영역 실행/}).click()]);
 const {jobId}=await response.json();assert.ok(jobId);
 const deadline=Date.now()+7000;
 while(['running','cancelling'].includes(server.db.jobs.get(jobId).status) && Date.now()<deadline)await new Promise(r=>setTimeout(r,10));
 assert.equal(server.db.jobs.get(jobId).status,'success');
 await page.waitForFunction(()=>document.querySelector('.result-status')?.textContent==='완료');
 return server.db.jobs.get(jobId);
}
try{
 await page.goto(server.url);await connect('information_schema');
 const old=await session();await run('SELECT DATABASE();');
 await connect('mysql');
 assert.notEqual(await session(),old,'new connection must become active execution session');
 assert.equal(await page.locator('.sessionbar strong').innerText(),'mysql');
 assert.equal(await page.locator('.result-status').count(),0,'old connection result must not appear under new session');
 assert.equal(await page.getByRole('textbox',{name:'SQL 에디터'}).innerText(),'SELECT DATABASE();');
 const executed=await run('SELECT DATABASE();');assert.equal(executed.results[0].rows[0][0],'mysql');
 assert.equal(server.db.get(await session()).database,'mysql');
 checks.push('new connection switches current SQL tab, preserves SQL and clears old results');
 const transactionSession=await session(),tabId=await page.locator('.tab.active').getAttribute('data-tab-id');
 await run('START TRANSACTION;');assert.equal(server.db.get(transactionSession).inTransaction,true);
 await connect('information_schema');
 assert.notEqual(await session(),transactionSession);
 assert.notEqual(await page.locator('.tab.active').getAttribute('data-tab-id'),tabId);
 assert.equal(server.db.get(transactionSession).inTransaction,true);
 await page.locator(`.tab[data-tab-id="${tabId}"]`).click();assert.equal(await session(),transactionSession);
 await run('ROLLBACK;');
 checks.push('open transaction stays on original tab; new connection opens a separate SQL tab');
 await page.getByRole('button',{name:'새 세션',exact:true}).click();
 await page.waitForFunction(id=>document.querySelector('.tab.active')?.getAttribute('data-tab-id')!==id,tabId);
 const independent=await session();await page.locator(`.tab[data-tab-id="${tabId}"]`).click();
 assert.equal(await session(),transactionSession);assert.notEqual(independent,transactionSession);
 checks.push('independent session still preserves original tab binding');
 writeFileSync('artifacts/connection-switch.json',JSON.stringify({at:new Date().toISOString(),checks},null,2));console.log(checks);
}finally{await browser.close();server.close();}
