import {chromium,_electron} from 'playwright';
import {resolve} from 'node:path';
import {startServer} from '../server/app.mjs';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const native=process.argv.includes('--desktop');
const server=native?null:await startServer({directory:'.local/sql-colors-'+Date.now()});
const app=native?await _electron.launch({executablePath:resolve('release/installer/win-unpacked/Astara DB Studio.exe'),args:['--astara-data='+resolve('.local/sql-colors-native-'+Date.now())]}):null;
const browser=native?null:await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const sql="-- 주문 금액과 날짜 표시\nSELECT\n  title AS 도서명,\n  ROUND(price * (1 - discount_rate / 100), 2) AS 할인가,\n  DATE_FORMAT(order_date, '%Y-%m-%d') AS 주문일,\n  COALESCE(customer_name, '미등록') AS 고객\nFROM book_order\nWHERE qty > 0 AND ship_date IS NOT NULL;\n\nCREATE TABLE sample (id INT, name VARCHAR(30), d DATE);\nSELECT DATE(d), CAST(id AS CHAR(10)), CHAR(65) FROM sample;";
try {
 const page=native?await app.firstWindow():await browser.newPage({viewport:{width:1440,height:960}});
 if(server)await page.goto(server.url);
 if(app)assert.equal(await app.evaluate(({app})=>app.getVersion()),'0.5.5');
 const editor=page.getByRole('textbox',{name:'SQL 에디터'});await editor.fill(sql);await editor.press('Control+Home');await page.waitForTimeout(700);
 const readSQL=()=>editor.locator('.cm-line').evaluateAll(lines=>lines.map(line=>line.textContent).join('\n'));
 assert.equal(await readSQL(),sql);
 const inspect=()=>page.evaluate(()=>{
  const root=document.querySelector('.cm-content');const result={};
  for(const c of ['sql-keyword','sql-function','sql-string','sql-number','sql-special','sql-type','sql-comment','sql-identifier','sql-bracket-0','sql-bracket-1']) {
   const e=root.querySelector('.'+c);result[c]=e?{text:e.textContent,color:getComputedStyle(e.lastElementChild || e).color}:null;
  }
  return result;
 });
 const dark=await inspect();for(const [kind,value] of Object.entries(dark))assert.ok(value,kind);
 assert.notEqual(dark['sql-function'].color,dark['sql-keyword'].color);
 assert.notEqual(dark['sql-type'].color,dark['sql-function'].color);
 const dates=await editor.locator('span').filter({hasText:/^DATE$/}).evaluateAll(es=>es.filter(e=>!e.children.length).map(e=>getComputedStyle(e).color));
 assert.equal(new Set(dates).size,2,'DATE type and DATE() call must have different rendered colors');
 await page.screenshot({path:`artifacts/sql-colors-${native?'native-':''}dark.png`});
 await page.getByRole('button',{name:'테마 변경',exact:true}).click();await page.waitForTimeout(150);
 const light=await inspect();assert.notEqual(light['sql-function'].color,dark['sql-function'].color);
 await page.screenshot({path:`artifacts/sql-colors-${native?'native-':''}light.png`});
 assert.equal(await readSQL(),sql);
 await editor.fill('SELECT ROUND((1));');await editor.press('End');await editor.press('ArrowLeft');
 await page.waitForTimeout(100);
 assert.equal(await editor.locator('.cm-matchingBracket').count(),2,'matching pair remains highlighted');
 writeFileSync(`artifacts/sql-colors-${native?'native':'ui'}.json`,JSON.stringify({sqlUnchanged:true,dark,light},null,2));
 console.log('PASS: token colors, DATE context, nested parentheses, both themes and unchanged SQL');
}finally{await browser?.close();await app?.close();server?.close();}
