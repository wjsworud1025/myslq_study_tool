import {chromium} from 'playwright';
import {startServer} from '../server/app.mjs';
import assert from 'node:assert/strict';
const server=await startServer({directory:'.local/convenience-ui'});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try {
 const context=await browser.newContext({permissions:['clipboard-read','clipboard-write'],viewport:{width:1440,height:1000}});
 const page=await context.newPage();await page.goto(server.url);
 await page.getByRole('button',{name:'연결 관리',exact:false}).first().click();
 const dialog=page.getByRole('dialog');await dialog.getByLabel('Port',{exact:true}).fill('3308');
 await dialog.getByLabel('기본 DB',{exact:true}).fill('astara_validation');
 await dialog.getByRole('button',{name:'연결',exact:true}).click();await dialog.waitFor({state:'hidden'});
 async function run(sql){const editor=page.getByRole('textbox',{name:'SQL 에디터'});await editor.click();await page.keyboard.press('Control+a');await page.keyboard.insertText(sql);await page.getByRole('button',{name:/현재 문장 실행|선택 영역 실행/}).click();await page.waitForFunction(()=>['완료','실행 오류'].includes(document.querySelector('.result-status')?.textContent));}
 await run('SELECT 고객번호, 고객회사명 FROM 고객 ORDER BY 고객번호;');
 const grip=page.locator('.grid-header > div > i').first();const b=await grip.boundingBox();
 await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+80,b.y+10,{steps:8});await page.mouse.up();
 await page.waitForTimeout(600);
 const before=await page.locator('.grid-header').evaluate(e=>e.style.gridTemplateColumns);
 await run('SELECT 고객번호, 고객회사명 FROM 고객 ORDER BY 고객번호;');
 assert.equal(await page.locator('.grid-header').evaluate(e=>e.style.gridTemplateColumns),before);
 await run('SELECT 존재하지않는컬럼 FROM 고객;');
 await page.getByRole('button',{name:'오류·SQL 복사'}).click();
 const copied=await page.evaluate(()=>navigator.clipboard.readText());assert.match(copied,/ER_BAD_FIELD_ERROR/);assert.match(copied,/존재하지않는컬럼/);
 const original=await page.getByRole('textbox',{name:'SQL 에디터'}).innerText();
 await page.getByRole('button',{name:'실패 문장으로 이동'}).click();
 assert.equal(await page.getByRole('textbox',{name:'SQL 에디터'}).innerText(),original);
 assert.match(await page.locator('.statusbar').innerText(),/파일 미저장/);
 await page.getByRole('button',{name:'단축키',exact:true}).click();await page.getByRole('heading',{name:'단축키 안내'}).waitFor();
 console.log('PASS: real-data column widths retained; error and SQL copy; navigation does not edit SQL; dirty status; shortcut guide');
} finally {await browser.close();server.close();}
