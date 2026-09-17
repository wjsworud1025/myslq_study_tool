const {CodexClient}=require('../electron/codex-client.cjs');
const path=require('node:path');
const client=new CodexClient({executable:path.resolve('node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe'),directory:path.resolve('.local/codex-turn-probe-'+Date.now()),timeout:15000});
const receive=client.receive.bind(client);
client.receive=m=>{if(m.error)console.log('RPC error',JSON.stringify(m.error));receive(m);};
(async()=>{try{
 await client.start();const models=await client.models();
 const s=await client.request('thread/start',{model:models.find(m=>m.isDefault).model,cwd:client.cwd,ephemeral:true,permissions:'astara-sql',approvalPolicy:'never',baseInstructions:'Explain SQL only.'});
 console.log('sandbox',s.sandbox.type);
 const r=await client.request('turn/start',{threadId:s.thread.id,input:[{type:'text',text:'Explain SELECT 1'}],permissions:'astara-sql',approvalPolicy:'never'});
 console.log('turn accepted',!!r.turn);if(r.turn)await client.request('turn/interrupt',{threadId:s.thread.id,turnId:r.turn.id});
}finally{client.close();}})().catch(e=>{console.error(e.message);process.exitCode=1;});
