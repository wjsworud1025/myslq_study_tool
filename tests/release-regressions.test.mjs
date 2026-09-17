import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {Store} from '../server/store.mjs';
import {startServer} from '../server/app.mjs';
test('malformed saved state remains usable',()=>{
 const dir='.local/corrupt-store-test';mkdirSync(dir,{recursive:true});
 for(const value of [null,[],{profiles:{},history:null,settings:null}]) {
  writeFileSync(dir+'/state.json',JSON.stringify(value));
  const store=new Store(dir);assert.deepEqual(store.profiles(),[]);assert.deepEqual(store.history(),[]);
 }
});
test('port conflict rejects without uncaught server error',async()=>{
 const server=await startServer({directory:'.local/port-test'});
 try {await assert.rejects(startServer({port:server.server.address().port,directory:'.local/port-test-2'}),{code:'EADDRINUSE'});}
 finally{server.close();}
});
