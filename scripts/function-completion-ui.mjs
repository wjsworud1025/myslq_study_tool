import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {startServer} from '../server/app.mjs';
import {writeFileSync} from 'node:fs';
const server=await startServer({directory:'.local/function-completion-ui-'+Date.now()});
const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const checks=[];
try {
 const page=await browser.newPage({viewport:{width:1440,height:960}});
 await page.addInitScript(()=>{localStorage.setItem('astara-hover','false');localStorage.setItem('astara-theme',JSON.stringify('light'));});
 await page.goto(server.url);const editor=page.locator('.cm-content');
 for(const [prefix,name] of [['ROU','ROUND'],['DATE_F','DATE_FORMAT'],['TIMESTAMPD','TIMESTAMPDIFF'],['SUBS','SUBSTRING'],['IFN','IFNULL'],['CONC','CONCAT'],['NOW','NOW'],['COU','COUNT']]){
  await editor.fill('SELECT ');await editor.press('End');await page.keyboard.type(prefix,{delay:35});await page.waitForTimeout(400);
  assert.ok((await page.locator('.cm-completionLabel').allTextContents()).includes(name),name);
  await editor.press('Control+Space');await page.waitForTimeout(150);
  assert.equal((await page.locator('.cm-completionLabel').allTextContents()).filter(t=>t===name).length,1,name);
  await editor.press('Escape');
 }
 checks.push('eight formerly missing/common functions appear automatically and explicitly without duplicates');
 for(const key of ['Tab','Enter']){
  await editor.fill('SELECT ');await editor.press('End');await page.keyboard.type('ROU',{delay:40});await page.waitForTimeout(400);
  await editor.press(key);assert.equal(await editor.innerText(),'SELECT ROUND()');
  await page.keyboard.type('12.345, 2');assert.equal(await editor.innerText(),'SELECT ROUND(12.345, 2)');
 }
 checks.push('Tab and Enter insert parentheses and put cursor inside without executing');
 await editor.fill('SELECT ROU(1)');await editor.press('Home');await editor.press('ArrowRight');
 for(let i=0;i<9;i++)await editor.press('ArrowRight');
 await editor.press('Control+Space');await page.waitForTimeout(300);await editor.press('Tab');
 assert.equal(await editor.innerText(),'SELECT ROUND(1)');checks.push('existing parentheses are preserved');
 await editor.fill('SELECT DATE_FORMAT(');await editor.press('End');await page.waitForTimeout(300);
 const guide=page.locator('.function-guide').last();await guide.waitFor();
 assert.ok(await guide.locator('.argument-date').count());assert.ok(await guide.locator('.argument-text').count());
 await page.keyboard.type("NOW(), ");await page.waitForTimeout(200);assert.match(await guide.innerText(),/현재 2번째 인자/);
 assert.ok(await guide.locator('.argument-text.argument-active').count());
 await page.screenshot({path:'artifacts/function-completion-light.png'});
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light');
 await page.getByRole('button',{name:'테마 변경',exact:true}).click();
 await editor.press('End');
 assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'dark');
 await page.screenshot({path:'artifacts/function-completion-dark.png'});
 checks.push('typed nested function argument guide shows distinct labeled colors and current argument in both themes');
 await editor.press('Escape');await page.locator('.function-guide').waitFor({state:'detached',timeout:3000});
 checks.push('Escape dismisses argument guide immediately');
 for(const doc of ["SELECT 'DATE_F",'SELECT 1 -- DATE_F','SELECT /* DATE_F']){
  await editor.fill(doc);await editor.press('End');await editor.press('Control+Space');await page.waitForTimeout(150);
  assert.equal(await page.locator('.cm-completionLabel').count(),0);
 }
 checks.push('strings and comments do not offer builtin functions');
 writeFileSync('artifacts/function-completion-ui.json',JSON.stringify({passed:checks.length,checks},null,2));console.log(checks);
}finally{await browser.close();server.close();}
