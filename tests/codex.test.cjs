const test=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {PassThrough,Writable}=require('node:stream');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const path=require('node:path');
const {CodexClient,cleanEnv,CONFIG}=require('../electron/codex-client.cjs');
function harness(){
 const directory=mkdtempSync(path.join(tmpdir(),'astara-codex-'));const calls=[];let signedIn=true,hold=false,child;
 const send=msg=>child.stdout.write(JSON.stringify(msg)+'\n');
 const spawnImpl=()=>{
  child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();child.kill=()=>{child.emit('exit',0);};
  child.stdin=new Writable({write(chunk,encoding,done){const m=JSON.parse(chunk);calls.push(m);queueMicrotask(()=>{
   if(m.id===undefined||!m.method)return;
   let result={};
   if(m.method==='account/read')result={account:signedIn?{type:'chatgpt',planType:'plus'}:null};
   if(m.method==='model/list')result={data:[{id:'test',model:'test-model',isDefault:true}],nextCursor:null};
   if(m.method==='account/login/start')result={loginId:'login1',authUrl:'https://auth.openai.com/authorize?test=1'};
   if(m.method==='account/logout')signedIn=false;
   if(m.method==='thread/start')result={thread:{id:'thread1'},sandbox:{type:'readOnly'},approvalPolicy:'never'};
   if(m.method==='turn/start')result={turn:{id:'turn1'}};
   send({id:m.id,result});
   if(m.method==='turn/start'&&!hold){send({method:'item/agentMessage/delta',params:{threadId:'thread1',delta:'한국어 답변'}});send({method:'turn/completed',params:{threadId:'thread1',turn:{id:'turn1',status:'completed'}}});}
  });done();}});return child;
 };
 const client=new CodexClient({executable:'fake',directory,spawnImpl,timeout:1000});
 return {client,calls,send,setHold:v=>hold=v,cleanup:()=>{client.close();rmSync(directory,{recursive:true,force:true});}};
}
test('account flow, isolated credentials, models and safe text-only turn',async()=>{
 const h=harness();try{
  assert.equal((await h.client.status()).configured,true);
  let opened='';await h.client.login(async url=>opened=url);assert.ok(opened.startsWith('https://auth.openai.com/'));
  await h.client.cancelLogin();
  const deltas=[];h.client.on('delta',d=>deltas.push(d));
  const r=await h.client.ask({sql:'SELECT 고객회사명 FROM 고객;',schema:{tables:[]},requestId:'r1'});
  assert.equal(r.text,'한국어 답변');assert.equal(deltas[0].requestId,'r1');
  const p=h.calls.find(c=>c.method==='turn/start').params;
  assert.equal(JSON.parse(p.input[0].text).question,'쿼리문을 해석하고 문제가 있다면 개선안을 제안해줘');
  assert.equal(p.permissions,'astara-sql');assert.equal(p.sandboxPolicy,undefined);
  assert.equal(h.calls.find(c=>c.method==='thread/start').params.permissions,'astara-sql');
  assert.equal(h.calls.find(c=>c.method==='thread/start').params.ephemeral,true);
  await h.client.logout();assert.equal((await h.client.status()).configured,false);
  await assert.rejects(h.client.ask({sql:'SELECT 1'}),/로그인/);
 }finally{h.cleanup();}
});
test('cancellation and denied tools never become successful answers',async()=>{
 const h=harness();try{
  h.setHold(true);await h.client.start();const pending=h.client.ask({sql:'SELECT 1',requestId:'r2'});const rejected=assert.rejects(pending,/취소/);
  while(!h.calls.some(c=>c.method==='turn/start'))await new Promise(r=>setTimeout(r,1));
  h.send({id:900,method:'item/commandExecution/requestApproval',params:{threadId:'thread1'}});
  await rejected;assert.deepEqual(h.calls.find(c=>c.id===900).result,{decision:'decline'});
  assert.ok(!h.calls.some(c=>c.method==='command/exec'));
 }finally{h.cleanup();}
});
test('child environment excludes keys and unrelated Codex configuration',()=>{
 const before=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='not-a-real-key';
 try{const env=cleanEnv('isolated');assert.equal(env.OPENAI_API_KEY,undefined);assert.equal(env.CODEX_HOME,'isolated');}
 finally{if(before===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=before;}
 assert.match(CONFIG,/cli_auth_credentials_store = "keyring"/);assert.match(CONFIG,/shell_tool = false/);assert.match(CONFIG,/plugins = false/);
});
test('RPC errors identify failing stage without exposing remote text',async()=>{
 const h=harness();try{
  await h.client.start();
  const pending=h.client.request('turn/start',{});
  const id=h.client.sequence;
  h.client.receive({id,error:{code:-32600,message:'secret-token and arbitrary server content'}});
  await assert.rejects(pending,e=>e.message.includes('질문 전송 실패 (-32600)')&&!e.message.includes('secret-token'));
 }finally{h.cleanup();}
});
