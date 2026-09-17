import { chromium } from 'playwright';
import { startServer } from '../server/app.mjs';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
const server=await startServer({directory:'.local/editor-interaction'});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const checks=[];
try {
  await page.goto(server.url);
  const editor=page.getByRole('textbox',{name:'SQL 에디터'});
  async function replace(text){await editor.click();await page.keyboard.press('Control+a');await page.keyboard.insertText(text);}
  for(const key of ['Tab','Enter']){
    await replace('SEL');
    await page.keyboard.press('Control+Space');
    await page.locator('.cm-tooltip-autocomplete').waitFor();
    await page.waitForTimeout(150);
    const selected=await page.locator('.cm-tooltip-autocomplete [aria-selected="true"] .cm-completionLabel').innerText();
    await page.keyboard.press(key);
    assert.equal((await editor.innerText()).trim(),selected);
    checks.push(`${key} accepts completion: ${selected}`);
  }
  await replace('SELECT 1;');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  assert.ok((await editor.innerText()).includes('\n'));
  await page.keyboard.press('Tab');
  assert.ok((await editor.innerText()).length>10);
  checks.push('Enter inserts newline and Tab indents without completion');
  await replace('SELECT 고객번호, 고객회사명 FROM 고객;\nSELECT * FROM 주문;');
  const box=await page.locator('.cm-line').first().boundingBox();
  await page.mouse.move(box.x+23,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+210,box.y+box.height/2,{steps:12});
  await page.mouse.up();
  await page.getByRole('button',{name:'선택 영역 실행',exact:false}).waitFor();
  await page.locator('.cm-selectionBackground').first().waitFor();
  const color=await page.locator('.cm-selectionBackground').first().evaluate(e=>getComputedStyle(e).backgroundColor);
  assert.equal(color,'rgb(56, 101, 140)');
  await page.screenshot({path:'artifacts/screenshots/editor-drag-selection.png'});
  checks.push('Real mouse drag selects SQL, shows blue highlight and selection execution action');
  writeFileSync('artifacts/editor-interactions.json',JSON.stringify({at:new Date().toISOString(),checks},null,2));
  console.log(JSON.stringify(checks,null,2));
} finally {await browser.close();server.close();}
