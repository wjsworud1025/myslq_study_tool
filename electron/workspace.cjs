const { ipcMain, safeStorage, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
module.exports = function installWorkspace({ directory, trusted, backend, manual }) {
  const file = path.join(directory, 'environment.json');
  let state = { values: {}, credential: null, connection: null };
  try { state = { ...state, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch {}
  if (!state.values || typeof state.values !== 'object' || Array.isArray(state.values)) state.values = {};
  state.values = Object.fromEntries(Object.entries(state.values).filter(([key,value]) => key.startsWith('astara-') && typeof value === 'string'));
  function save() {
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(file + '.tmp', file);
  }
  ipcMain.on('environment:load', (event) => {
    try { trusted(event); event.returnValue = state.values; }
    catch { event.returnValue = {}; }
  });
  ipcMain.on('environment:save', (event, values) => {
    try {
      trusted(event);
      if (!values || typeof values !== 'object' || JSON.stringify(values).length > 8 * 1024 * 1024) throw Error('환경 저장 용량 초과');
      const allowed = /^(astara-(tabs|active|theme|font|help|hover|delay|split|sidebar|closed-tabs|grid-widths|checkSyntax))$/;
      state.values = Object.fromEntries(Object.entries(values).filter(([key,value]) => allowed.test(key) && typeof value === 'string'));
      save(); event.returnValue = { ok: true };
    } catch (e) { event.returnValue = { error: e.message }; }
  });
  ipcMain.handle('environment:remember', (event, profile) => {
    trusted(event);
    if (!safeStorage.isEncryptionAvailable()) throw Error('Windows 암호화 저장을 사용할 수 없습니다. 자동 연결은 저장하지 않았습니다.');
    const {id,name,host,port,user,password,database,tag,tls,ca,history} = profile;
    const data={id,name,host,port,user,password,database,tag,tls,ca,history};
    const encrypted=safeStorage.encryptString(JSON.stringify(data)).toString('base64');
    state.credential=encrypted;state.connection={id,database};save();return {ok:true};
  });
  ipcMain.handle('environment:status', event => { trusted(event);return {enabled:!!state.credential}; });
  ipcMain.handle('environment:forget', event => { trusted(event);state.credential=null;state.connection=null;save();return {ok:true}; });
  ipcMain.handle('environment:context', (event, context) => {
    trusted(event);
    if (state.credential && state.connection?.id === context.id) {
      state.connection={id:context.id,database:typeof context.database==='string'?context.database:''};save();
    }
  });
  ipcMain.handle('environment:restore', async (event, expectedId) => {
    trusted(event);
    if (!state.credential) return null;
    if (expectedId && state.connection?.id !== expectedId) throw Error('저장된 연결이 변경되었습니다. 연결 관리에서 다시 연결하세요.');
    if (!safeStorage.isEncryptionAvailable()) throw Error('저장된 연결을 복호화할 수 없습니다. 수동으로 연결하세요.');
    const profile=JSON.parse(safeStorage.decryptString(Buffer.from(state.credential,'base64')));
    profile.database=state.connection?.database ?? profile.database;
    const session=await backend.db.connect(profile);
    const {password,...safe}=profile;
    return {session,profile:safe};
  });
  ipcMain.handle('environment:manual', async event => {
    trusted(event);
    const error=await shell.openPath(manual);
    if(error) throw Error('설명서를 열 수 없습니다: '+error);
  });
};
