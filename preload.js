const { contextBridge, ipcRenderer } = require('electron');
const channels = ['state:get', 'file:pick', 'profile:save', 'game:save', 'game:remove', 'game:play', 'game:folder', 'site:toggle', 'site:open', 'saves:backup', 'saves:restore', 'cloud:choose', 'theme:save'];
contextBridge.exposeInMainWorld('launcher', {
  call: (channel, arg) => channels.includes(channel) ? ipcRenderer.invoke(channel, arg) : Promise.reject(new Error('Blocked')),
  onState: fn => ipcRenderer.on('state', (_e, state) => fn(state))
});
