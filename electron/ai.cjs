const {ipcMain,safeStorage,app,shell} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const {createClient} = require('./ai-client.cjs');
const {CodexClient} = require('./codex-client.cjs');
module.exports=function installAI({directory,trusted,schema}) {
  const file=path.join(directory,'ai-settings.json');
  let settings={model:'gpt-4.1-mini',credential:null};
  try {const saved=JSON.parse(fs.readFileSync(file,'utf8')); if(saved && typeof saved.model==='string' && (saved.credential===null || typeof saved.credential==='string'))settings=saved;}catch{}
  let provider='api',codexModel='';
  const providerFile=path.join(directory,'ai-provider.json');
  try {const saved=JSON.parse(fs.readFileSync(providerFile,'utf8'));provider=saved.provider==='codex'?'codex':'api';codexModel=typeof saved.model==='string'?saved.model:'';}catch{}
  const codex=new CodexClient({directory,executable:app.isPackaged?path.join(process.resourcesPath,'codex','bin','codex.exe'):path.join(__dirname,'../node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe')});
  const listeners=new Set();
  const emit=data=>{for(const sender of listeners){if(sender.isDestroyed())listeners.delete(sender);else sender.send('ai:event',data);}};
  codex.on('delta',data=>emit({type:'delta',...data}));
  codex.on('login',data=>emit({type:'login',...data}));
  codex.on('status',()=>emit({type:'status'}));
  app.on('before-quit',()=>codex.close());
  const status=async()=>provider==='api'?{provider,configured:!!settings.credential,model:settings.model}:{provider,model:codexModel,...await codex.status()};
  let asking=false,changingProvider=false;
  const persist=next=>{fs.mkdirSync(directory,{recursive:true});fs.writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600});fs.renameSync(file+'.tmp',file);settings=next;};
  const client=createClient({getConfig:()=>{
    if (!settings.credential) return {key:null,model:settings.model};
    try{return {key:safeStorage.decryptString(Buffer.from(settings.credential,'base64')),model:settings.model};}
    catch{throw Error('저장된 API 키를 읽을 수 없습니다. 설정에서 다시 등록하세요.');}
  }});
  ipcMain.handle('ai:status',event=>{trusted(event);listeners.add(event.sender);return status();});
  ipcMain.handle('ai:provider',async(event,input)=>{
    trusted(event);if(asking||changingProvider)throw Error('진행 중인 AI 작업이 끝난 뒤 연결 방식을 바꾸세요.');
    if(!['api','codex'].includes(input?.provider))throw Error('연결 방식을 확인하세요.');
    if(typeof input.model!=='undefined' && (typeof input.model!=='string'||input.model.length>100))throw Error('모델 이름을 확인하세요.');
    changingProvider=true;
    try {
      const nextProvider=input.provider,nextModel=input.model??codexModel;
      const nextStatus=nextProvider==='api'
        ?{provider:nextProvider,configured:!!settings.credential,model:settings.model}
        :{provider:nextProvider,model:nextModel,...await codex.status()};
      fs.mkdirSync(directory,{recursive:true});
      fs.writeFileSync(providerFile+'.tmp',JSON.stringify({provider:nextProvider,model:nextModel}),{mode:0o600});
      fs.renameSync(providerFile+'.tmp',providerFile);
      provider=nextProvider;codexModel=nextModel;
      if(provider==='api')codex.close();
      return nextStatus;
    } finally {changingProvider=false;}
  });
  ipcMain.handle('ai:login',event=>{trusted(event);listeners.add(event.sender);return codex.login(url=>shell.openExternal(url));});
  ipcMain.handle('ai:login-cancel',event=>{trusted(event);return codex.cancelLogin();});
  ipcMain.handle('ai:logout',event=>{trusted(event);return codex.logout();});
  ipcMain.handle('ai:models',event=>{trusted(event);return codex.models();});
  ipcMain.handle('ai:limits',event=>{trusted(event);return codex.limits();});
  ipcMain.handle('ai:save',(event,{key='',model}={})=>{
    trusted(event);
    if (typeof model!=='string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,99}$/.test(model))throw Error('올바른 모델 이름을 입력하세요.');
    if(typeof key!=='string' || key.length>1024)throw Error('API 키 형식이 올바르지 않습니다.');
    const next={...settings,model};
    if(key.trim()) {
      if(!safeStorage.isEncryptionAvailable())throw Error('Windows 암호화 저장을 사용할 수 없습니다.');
      if(!/^sk-\S+$/.test(key.trim()))throw Error('OpenAI API 키 형식을 확인하세요.');
      next.credential=safeStorage.encryptString(key.trim()).toString('base64');
    }
    if(!next.credential)throw Error('API 키를 입력하세요.');
    persist(next);return status();
  });
  ipcMain.handle('ai:forget',event=>{trusted(event);client.cancel();persist({model:settings.model,credential:null});return status();});
  ipcMain.handle('ai:schema-list',(event,input)=>{trusted(event);return schema.list(input);});
  ipcMain.handle('ai:schema-preview',(event,input)=>{trusted(event);return schema.preview(input);});
  ipcMain.handle('ai:ask',async(event,input)=>{
    trusted(event);if(asking||changingProvider)throw Error('진행 중인 AI 작업이 끝난 뒤 질문하세요.');
    if(!input || (input.requestId!==undefined && (typeof input.requestId!=='string'||input.requestId.length>100)))throw Error('질문 형식을 확인하세요.');
    asking=true;
    try {const value={sql:input.sql,question:input.question,...(input.schemaToken?{schema:schema.resolve(input)}:{})};return await (provider==='codex'?codex.ask({...value,model:codexModel,requestId:input.requestId}):client.ask(value));}
    finally {asking=false;}
  });
  ipcMain.handle('ai:cancel',event=>{trusted(event);client.cancel();codex.cancel();});
};
