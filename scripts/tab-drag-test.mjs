import { chromium } from 'playwright';
import { startServer } from '../server/app.mjs';
import assert from 'node:assert/strict';
const server = await startServer({directory:'.local/tab-drag-test'});
const browser = await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
 const page=await browser.newPage();
 await page.addInitScript(()=>{
  if(sessionStorage.getItem('seeded')) return;
  sessionStorage.setItem('seeded','yes');
  localStorage.setItem('astara-tabs',JSON.stringify(['a','b','c'].map(id=>({id,name:id+'.sql',sql:'SELECT "'+id+'";',kind:'sql'}))));
  localStorage.setItem('astara-active',JSON.stringify('b'));
 });
 await page.goto(server.url);
 const tabs=page.locator('.tabs .tab');
 const order=()=>tabs.evaluateAll(elements=>elements.map(e=>e.dataset.tabId));
 const tab=id=>page.locator(`[data-tab-id="${id}"]`);
 await tab('c').locator('button').first().dragTo(tab('a'),{targetPosition:{x:5,y:20}});
 assert.deepEqual(await order(),['c','a','b']);
 assert.equal(await page.locator('.tab.active').getAttribute('data-tab-id'),'b');
 assert.match(await page.getByRole('textbox',{name:'SQL 에디터'}).innerText(),/SELECT "b"/);
 const bounds=await tab('b').boundingBox();
 await tab('c').locator('button').first().dragTo(tab('b'),{targetPosition:{x:bounds.width-5,y:20}});
 assert.deepEqual(await order(),['a','b','c']);
 await tab('b').locator('button').first().dragTo(tab('a'),{targetPosition:{x:5,y:20}});
 assert.deepEqual(await order(),['b','a','c']);
 await page.waitForTimeout(600);
 await page.reload();
 assert.deepEqual(await order(),['b','a','c']);
 assert.equal(await page.locator('.tab.active').getAttribute('data-tab-id'),'b');
 await tab('a').locator('.close-tab').click();
 assert.deepEqual(await order(),['b','c']);
 console.log('PASS: drag left/right, active tab/content preserved, reordered tabs restore, close still works');
} finally {await browser.close();server.close();}
