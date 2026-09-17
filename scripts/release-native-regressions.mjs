import {_electron as electron} from 'playwright';
import {resolve} from 'node:path';
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const directory=resolve('.local/release-fixes-native-'+Date.now());
const executablePath=resolve(process.argv[2]||'release/installer/win-unpacked/Astara DB Studio.exe');
let app;
const checks=[];
async function launch(){app=await electron.launch({executablePath,args:['--astara-data='+directory]});const page=await app.firstWindow();await page.getByRole('textbox',{name:'SQL 에디터'}).waitFor();return page;}
try{
 let page=await launch();
 await page.getByRole('button',{name:'설정',exact:true}).click();
 await page.getByLabel('실행 전 SQL 문법 검사',{exact:true}).uncheck();
 await page.getByRole('dialog').getByRole('button',{name:'저장',exact:true}).click();
 await app.close();page=await launch();
 await page.getByRole('button',{name:'설정',exact:true}).click();
 assert.equal(await page.getByLabel('실행 전 SQL 문법 검사',{exact:true}).isChecked(),false);
 assert.equal(JSON.parse(readFileSync(directory+'/environment.json','utf8')).values['astara-checkSyntax'],'false');
 checks.push('syntax checker disabled preference survives actual app restart');
 await app.evaluate(({app})=>{
  const load=process.mainModule.require.bind(process.mainModule);
  const {CodexClient}=load(load('node:path').join(app.getAppPath(),'electron/codex-client.cjs'));
  globalThis.originalCodexStatus=CodexClient.prototype.status;
  CodexClient.prototype.status=async()=>{throw Error('검수용 Codex 시작 실패');};
 });
 await page.getByLabel('AI 연결 방식').selectOption('codex');
 await page.getByText(/검수용 Codex 시작 실패/).waitFor();
 assert.equal(await page.getByLabel('AI 연결 방식').inputValue(),'api');
 assert.equal(await page.evaluate(async()=>(await window.astaraAI.status()).provider),'api');
 await app.evaluate(({app})=>{const load=process.mainModule.require.bind(process.mainModule);const {CodexClient}=load(load('node:path').join(app.getAppPath(),'electron/codex-client.cjs'));CodexClient.prototype.status=globalThis.originalCodexStatus;});
 checks.push('failed Codex switch keeps API in both real IPC state and settings UI');
 await page.getByRole('dialog').getByRole('button',{name:'저장',exact:true}).click();
 await page.getByRole('button',{name:'연결 추가',exact:true}).click();
 const dialog=page.getByRole('dialog');
 await dialog.getByLabel('Port',{exact:true}).fill('3308');
 await dialog.getByLabel('기본 DB',{exact:true}).fill('astara_validation');
 await dialog.getByRole('button',{name:'연결',exact:true}).click();await dialog.waitFor({state:'hidden'});
 await page.locator('.object-list button').filter({has:page.getByText('고객',{exact:true})}).dblclick();
 await page.getByRole('gridcell',{name:'굿모닝서울',exact:true}).dblclick();
 await page.getByRole('textbox',{name:'셀 값',exact:true}).fill('검수 값 - 실제 반영 안 함');
 await page.getByRole('button',{name:'변경 SQL 확인',exact:true}).click();
 await page.getByRole('button',{name:'DB에 적용',exact:true}).waitFor();
 await page.route('**/api/edit/**',async route=>{
  assert.equal(route.request().postDataJSON().confirmed,true);
  await route.fulfill({json:{affectedRows:1,warnings:['DB 변경은 적용했지만 로컬 히스토리를 저장하지 못했습니다. 변경을 다시 적용하지 말고 결과를 확인하세요.']}});
 });
 await page.getByRole('button',{name:'DB에 적용',exact:true}).click();
 await page.getByRole('dialog').filter({has:page.getByRole('heading',{name:'DB 변경은 적용되었습니다',exact:true})}).waitFor();
 await page.waitForFunction(()=>document.querySelector('.result-status')?.textContent==='완료');
 assert.match(await page.getByRole('alert').innerText(),/히스토리/);
 await page.getByRole('button',{name:'확인',exact:true}).click();
 assert.equal(await page.getByRole('gridcell',{name:'굿모닝서울',exact:true}).count(),1);
 checks.push('history-only failure remains visible after table refresh; mocked edit does not modify DB');
 writeFileSync('artifacts/release-fixes-0.5.2/native-regressions.json',JSON.stringify({checks},null,2));
 console.log(checks);
}finally{await app?.close();}
