import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{createClient,DEFAULT_QUESTION}=require('../electron/ai-client.cjs');
const config=()=>({key:'sk-fake-test-only',model:'test-model'});
const ok=text=>({ok:true,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text}]}]})});
test('blank question gets exact default and only tagged SQL is sent; storage disabled',async()=>{
 let sent;
 const client=createClient({getConfig:config,fetchImpl:async(url,options)=>{sent={url,...options};return ok('설명');}});
 assert.equal((await client.ask({sql:'SELECT 고객회사명 FROM 고객;',question:'  '})).text,'설명');
 const body=JSON.parse(sent.body);
 assert.equal(sent.url,'https://api.openai.com/v1/responses');assert.equal(sent.redirect,'error');assert.equal(body.store,false);
 assert.deepEqual(JSON.parse(body.input),{question:DEFAULT_QUESTION,sql:'SELECT 고객회사명 FROM 고객;'});
 assert.equal(body.tools,undefined);
});
test('custom question and refusal output are retained',async()=>{
 const client=createClient({getConfig:config,fetchImpl:async(_,o)=>{assert.equal(JSON.parse(JSON.parse(o.body).input).question,'왜 오류야?');return {ok:true,json:async()=>({output:[{content:[{type:'refusal',refusal:'답변 제한'}]}]})};}});
 assert.equal((await client.ask({sql:'SELECT 1',question:'왜 오류야?'})).text,'답변 제한');
});
test('missing key and oversized SQL never call provider',async()=>{
 let calls=0;const client=createClient({getConfig:()=>({}),fetchImpl:()=>{calls++;}});
 await assert.rejects(client.ask({sql:'SELECT 1'}),/API 키/);
 await assert.rejects(client.ask({sql:'x'.repeat(100001)}),/100,000/);
 assert.equal(calls,0);
});
test('provider errors do not echo secrets or remote body',async()=>{
 const client=createClient({getConfig:config,fetchImpl:async()=>({ok:false,status:401,json:async()=>({secret:'sk-fake-test-only'})})});
 await assert.rejects(client.ask({sql:'SELECT 1'}),e=>/API 키가 올바르지/.test(e.message)&&!e.message.includes('sk-'));
});
test('cancellation releases single-flight guard',async()=>{
 let start;const ready=new Promise(r=>start=r);
 const client=createClient({getConfig:config,fetchImpl:(_,o)=>new Promise((_,reject)=>{o.signal.addEventListener('abort',()=>reject(Error('aborted')));start();})});
 const request=client.ask({sql:'SELECT 1'});await ready;
 await assert.rejects(client.ask({sql:'SELECT 2'}),/이미 AI/);
 client.cancel();await assert.rejects(request,/취소/);
});
test('timeout and incomplete responses are distinguished',async()=>{
 const slow=createClient({getConfig:config,timeoutMs:5,fetchImpl:(_,o)=>new Promise((_,reject)=>o.signal.addEventListener('abort',()=>reject(Error('abort'))))});
 await assert.rejects(slow.ask({sql:'SELECT 1'}),/시간이 초과/);
 const partial=createClient({getConfig:config,fetchImpl:async()=>({ok:true,json:async()=>({status:'incomplete',output:[{content:[{type:'output_text',text:'일부'}]}]})})});
 assert.equal((await partial.ask({sql:'SELECT 1'})).incomplete,true);
});
