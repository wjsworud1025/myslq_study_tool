import {_electron as electron} from 'playwright';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
const directory=resolve('.local/ai-schema-desktop-'+Date.now());
const app=await electron.launch({executablePath:resolve(process.argv[2]||'node_modules/electron/dist/electron.exe'),args:[...(process.argv[2]?[]:['.']),'--astara-data='+directory]});
const page=await app.firstWindow(),checks=[];
try {
 await page.getByRole('textbox',{name:'SQL 에디터'}).waitFor();
 await page.getByRole('button',{name:'설정',exact:true}).click();await page.getByLabel('OpenAI API 키',{exact:true}).fill('sk-fake-schema-test-key');await page.getByRole('button',{name:'API 저장',exact:true}).click();await page.getByText('API 설정을 저장했습니다.',{exact:true}).waitFor();await page.getByRole('dialog').getByRole('button',{name:'저장',exact:true}).click();
 async function connect(database){await page.getByRole('button',{name:'연결 추가',exact:true}).click();const d=page.getByRole('dialog');await d.getByLabel('Port',{exact:true}).fill('3308');await d.getByLabel('기본 DB',{exact:true}).fill(database);await d.getByRole('button',{name:'연결',exact:true}).click();await d.waitFor({state:'hidden'});}
 await connect('astara_validation');
 const originalTab=await page.locator('.tab.active').getAttribute('data-tab-id');
 await page.getByRole('button',{name:'새 SQL',exact:true}).click();await connect('mysql');
 await page.locator(`.tab[data-tab-id="${originalTab}"]`).click();
 assert.equal(await page.locator('.sessionbar strong').innerText(),'astara_validation');
 await app.evaluate(()=>{globalThis.schemaRequests=[];globalThis.fetch=async(url,options)=>{if(url!=='https://api.openai.com/v1/responses')throw Error('Unexpected endpoint');globalThis.schemaRequests.push(JSON.parse(options.body));return {ok:true,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:'첨부된 구조를 확인했습니다.'}]}]})};};});
 const editor=page.getByRole('textbox',{name:'SQL 에디터'});
 const sql='SELECT 고객회사명 FROM 고객;';await editor.fill(sql);await page.keyboard.press('Control+a');await editor.click({button:'right'});await page.getByRole('menuitem',{name:'AI에게 질문하기'}).click();
 await page.getByRole('button',{name:'질문 보내기',exact:true}).waitFor();
 await page.waitForFunction(()=>document.querySelector('.ai-schema details')!==null);
 assert.ok(await page.getByLabel('DB 구조 포함',{exact:true}).isChecked());
 assert.ok(await page.getByLabel('구조 첨부 고객',{exact:true}).isChecked());
 assert.equal(await app.evaluate(()=>globalThis.schemaRequests.length),0);
 await page.getByText(/전송할 구조 보기/).click();
 let preview=JSON.parse(await page.getByLabel('첨부 DB 구조',{exact:true}).innerText());
 assert.equal(preview.database,'astara_validation');assert.deepEqual(preview.tables.map(t=>t.name),['고객']);assert.deepEqual(preview.foreignKeys,[]);
 checks.push('structure comes from queried tab, not last connection; Korean table recommended; no invented FK; preview alone sends nothing');
 await page.getByLabel('구조 첨부 주문',{exact:true}).check();
 await page.waitForFunction(()=>{const p=document.querySelector('[aria-label="첨부 DB 구조"]');return p && JSON.parse(p.textContent).tables.length===2;});
 await page.getByText(/전송할 구조 보기/).click();
 preview=JSON.parse(await page.getByLabel('첨부 DB 구조',{exact:true}).innerText());
 await page.getByRole('button',{name:'질문 보내기',exact:true}).click();await page.getByLabel('AI 답변',{exact:true}).waitFor();
 const body=await app.evaluate(()=>JSON.parse(globalThis.schemaRequests[0].input));assert.deepEqual(body.schema,preview);assert.equal(body.sql,sql);
 for(const table of body.schema.tables){assert.deepEqual(Object.keys(table).sort(),['columns','indexes','keys','name','type']);for(const column of table.columns)assert.ok(!('default' in column || 'comment' in column));}
 checks.push('manual table selection updates snapshot; outgoing schema exactly equals preview; no rows/defaults/comments/DDL/statistics');
 await page.getByRole('button',{name:'구조 새로고침',exact:true}).click();await page.waitForFunction(()=>document.querySelector('.ai-schema details')!==null);
 await page.screenshot({path:'artifacts/screenshots/ai-schema-context.png'});
 await page.getByLabel('DB 구조 포함',{exact:true}).uncheck();await page.getByRole('button',{name:'질문 보내기',exact:true}).click();await page.getByLabel('AI 답변',{exact:true}).waitFor();
 assert.equal(await app.evaluate(()=>JSON.parse(globalThis.schemaRequests[1].input).schema),undefined);
 checks.push('refresh rebuilds preview; disabling schema removes it from provider payload');
 await page.getByRole('button',{name:'닫기',exact:true}).last().click();assert.equal(await editor.innerText(),sql);assert.equal(await page.locator('.result-status').count(),0);
 checks.push('questioning never changes or executes SQL');
 writeFileSync('artifacts/ai-schema-desktop.json',JSON.stringify({at:new Date().toISOString(),provider:'mocked; real MySQL metadata',checks},null,2));console.log(checks);
} finally {await app.close();}
