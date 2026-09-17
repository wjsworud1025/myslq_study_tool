const {CodexClient}=require('../electron/codex-client.cjs');
const path=require('node:path');
const fs=require('node:fs');
const directory=path.join(process.env.APPDATA,'astara-db-studio');
const selected=JSON.parse(fs.readFileSync(path.join(directory,'ai-provider.json'),'utf8'));
const client=new CodexClient({executable:path.resolve('node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe'),directory});
(async()=>{try{
 const status=await client.status();console.log('Authenticated:',status.configured);
 if(!status.configured)throw Error('No signed-in Astara account');
 const r=await client.ask({sql:'SELECT 1;',question:'이 SQL의 의미를 한국어 한 문장으로 설명하세요. 도구는 사용하지 마세요.',model:selected.model,requestId:'connection-repair-check'});
 if(!r.text?.trim())throw Error('Empty answer');
 console.log('PASS: authenticated Astara account returned SQL explanation; characters='+r.text.length);
}finally{client.close();}})().catch(e=>{console.error(e.message);process.exitCode=1;});
