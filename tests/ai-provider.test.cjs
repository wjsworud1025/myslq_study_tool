const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
test('failed Codex start or persistence keeps prior provider and successful switch commits once',async()=>{
 const handlers={},writes=[];let unavailable=true,writeFails=false;
 class Codex {on(){} close(){} async status(){if(unavailable)throw Error('runtime unavailable');return {configured:false};}}
 const fakefs={mkdirSync(){},readFileSync(){throw Error('missing');},writeFileSync(p,s){if(writeFails)throw Error('disk failure');writes.push(JSON.parse(s));},renameSync(){}};
 const context={module:{exports:{}},__dirname:path.resolve('electron'),require(n){
  if(n==='electron')return {ipcMain:{handle(n,f){handlers[n]=f;}},app:{isPackaged:false,on(){}}};
  if(n==='node:fs')return fakefs;if(n==='node:path')return path;
  if(n==='./ai-client.cjs')return {createClient:()=>({ask:async()=>({text:'API'})})};
  if(n==='./codex-client.cjs')return {CodexClient:Codex};throw Error(n);
 }};
 vm.runInNewContext(fs.readFileSync('electron/ai.cjs','utf8'),context);
 context.module.exports({directory:'unused',trusted(){},schema:{}});
 const event={sender:{}};
 await assert.rejects(handlers['ai:provider'](event,{provider:'codex'}),/runtime unavailable/);
 assert.equal(writes.length,0);assert.equal((await handlers['ai:status'](event)).provider,'api');
 assert.equal((await handlers['ai:ask'](event,{sql:'SELECT 1',question:''})).text,'API');
 unavailable=false;writeFails=true;
 await assert.rejects(handlers['ai:provider'](event,{provider:'codex'}),/disk failure/);
 assert.equal((await handlers['ai:status'](event)).provider,'api');
 writeFails=false;
 assert.equal((await handlers['ai:provider'](event,{provider:'codex'})).provider,'codex');
 assert.equal(writes.length,1);assert.equal(writes[0].provider,'codex');
 assert.equal((await handlers['ai:provider'](event,{provider:'api'})).provider,'api');
});
