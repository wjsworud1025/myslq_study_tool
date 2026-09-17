import {_electron as electron} from 'playwright';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const app=await electron.launch({executablePath:resolve(process.argv[2] || 'release/installer/win-unpacked/Astara DB Studio.exe'),args:['--astara-data='+resolve('.local/function-completion-native-'+Date.now())]});
try {
 const page=await app.firstWindow();const editor=page.getByRole('textbox',{name:'SQL 에디터'});await editor.waitFor();
 await editor.fill('SELECT ');await editor.press('End');await page.keyboard.type('ROU',{delay:40});
 await page.getByRole('option').filter({hasText:'ROUND'}).waitFor();
 await page.waitForTimeout(200);
 await editor.press('Tab');assert.equal(await editor.innerText(),'SELECT ROUND()');
 await page.keyboard.type('123.456, 2');
 await page.waitForTimeout(300);
 const guide=page.locator('.function-guide').last();await guide.waitFor();
 assert.ok(await guide.locator('.argument-number.argument-active').count());
 assert.match(await guide.innerText(),/현재 2번째 인자/);
 await editor.press('Escape');
 await page.locator('.function-guide').waitFor({state:'detached',timeout:3000});
 assert.equal(await page.locator('.result-status').count(),0);
 assert.equal(await app.evaluate(({app})=>app.getVersion()),'0.5.4');
 console.log('PASS: packaged 0.5.4 function completion, Tab insertion, colored active argument, Escape, no SQL execution');
}finally{await app.close();}
