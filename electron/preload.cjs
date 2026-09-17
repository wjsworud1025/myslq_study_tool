const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld('astaraAI', {
  schemaList: value => ipcRenderer.invoke('ai:schema-list',value),
  schemaPreview: value => ipcRenderer.invoke('ai:schema-preview',value),
  status: () => ipcRenderer.invoke('ai:status'),
  save: value => ipcRenderer.invoke('ai:save',value),
  forget: () => ipcRenderer.invoke('ai:forget'),
  ask: value => ipcRenderer.invoke('ai:ask',value),
  cancel: () => ipcRenderer.invoke('ai:cancel'),
  provider: value => ipcRenderer.invoke('ai:provider',value),
  login: () => ipcRenderer.invoke('ai:login'),
  cancelLogin: () => ipcRenderer.invoke('ai:login-cancel'),
  logout: () => ipcRenderer.invoke('ai:logout'),
  models: () => ipcRenderer.invoke('ai:models'),
  limits: () => ipcRenderer.invoke('ai:limits'),
  onEvent: callback => {const listener=(_event,data)=>callback(data);ipcRenderer.on('ai:event',listener);return()=>ipcRenderer.removeListener('ai:event',listener);},
});
contextBridge.exposeInMainWorld('astaraEnvironment', {
  load: () => ipcRenderer.sendSync('environment:load'),
  save: values => ipcRenderer.sendSync('environment:save', values),
  remember: profile => ipcRenderer.invoke('environment:remember', profile),
  status: () => ipcRenderer.invoke('environment:status'),
  forget: () => ipcRenderer.invoke('environment:forget'),
  context: value => ipcRenderer.invoke('environment:context', value),
  restore: id => ipcRenderer.invoke('environment:restore', id),
  manual: () => ipcRenderer.invoke('environment:manual'),
});
contextBridge.exposeInMainWorld("astaraFiles", {
  openSQL: () => ipcRenderer.invoke("files:open"),
  saveSQL: (sql, name, handle) =>
    ipcRenderer.invoke("files:save", { sql, name, handle }),
  openProject: () => ipcRenderer.invoke("files:project"),
  readProjectFile: (handle) => ipcRenderer.invoke("files:read", handle),
});
