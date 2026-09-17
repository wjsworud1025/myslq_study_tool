import {_electron as electron} from 'playwright';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const app=await electron.launch({executablePath:resolve(process.argv[2]||'node_modules/electron/dist/electron.exe'),args:[...(process.argv[2]?[]:['.']),'--astara-data='+resolve('.local/codex-ui-'+Date.now())]});
const page=await app.firstWindow();
try{
 await page.getByRole('textbox',{name:'SQL 에디터'}).waitFor();
 await page.getByRole('button',{name:'설정',exact:true}).click();
 await page.getByLabel('AI 연결 방식').selectOption('codex');
 await page.getByText('ChatGPT 계정 미연결',{exact:true}).waitFor();
 assert.ok(await page.getByLabel('Codex 모델').locator('option').count()>1);
 await page.screenshot({path:'artifacts/screenshots/codex-settings.png'});
 // Mock only the external account/model turn; retain actual IPC, UI, provider persistence and schema flow.
 await app.evaluate(({app})=>{
  const load=process.mainModule.require.bind(process.mainModule);
  const {CodexClient}=load(load('node:path').join(app.getAppPath(),'electron/codex-client.cjs'));
  let signed=false;
  CodexClient.prototype.status=async function(){return {configured:signed,plan:signed?'plus':null};};
  CodexClient.prototype.login=async function(){signed=true;this.emit('login',{success:true});return {};};
  CodexClient.prototype.logout=async function(){signed=false;this.emit('status');};
  CodexClient.prototype.ask=async function(input){globalThis.lastCodexQuestion=input;this.emit('delta',{requestId:input.requestId,text:'스트리밍 답변'});await new Promise(r=>setTimeout(r,200));return {text:'SELECT는 고객 테이블을 조회합니다.',model:'test-model',incomplete:false};};
 });
 await page.getByRole('button',{name:'ChatGPT로 로그인',exact:true}).click();
 await page.getByText('ChatGPT 연결됨 · plus',{exact:true}).waitFor();
 await page.getByRole('dialog').getByRole('button',{name:'저장',exact:true}).click();
 const editor=page.getByRole('textbox',{name:'SQL 에디터'}),sql='SELECT 고객회사명 FROM 고객;';
 await editor.fill(sql);await page.keyboard.press('Control+a');await editor.click({button:'right'});
 await page.getByRole('menuitem',{name:'AI에게 질문하기'}).click();
 await page.getByRole('button',{name:'질문 보내기',exact:true}).click();
 await page.getByText('SELECT는 고객 테이블을 조회합니다.',{exact:true}).waitFor();
 assert.equal((await app.evaluate(()=>globalThis.lastCodexQuestion)).sql,sql);
 await page.getByRole('dialog').getByRole('button',{name:'닫기',exact:true}).last().click();
 assert.equal(await editor.innerText(),sql);
 await page.getByRole('button',{name:'설정',exact:true}).click();
 await page.getByRole('button',{name:'ChatGPT 로그아웃',exact:true}).click();
 await page.getByText('ChatGPT 계정 미연결',{exact:true}).waitFor();
 await page.getByLabel('AI 연결 방식').selectOption('api');
 await page.getByLabel('OpenAI API 키',{exact:true}).waitFor();
 writeFileSync('artifacts/codex-desktop.json',JSON.stringify({checks:['real bundled runtime status and models','mock official account completion','provider selection','right-click question and response','SQL unchanged','logout','API still available'],liveGeneration:false},null,2));
 console.log('PASS: Codex settings, real runtime model list, mocked account/answer, IPC and API switch');
}finally{await app.close();}
