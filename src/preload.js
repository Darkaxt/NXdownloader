const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('nx', {
    providers: () => ipcRenderer.invoke('nx:providers'),
    settings: () => ipcRenderer.invoke('nx:settings'),
    saveSettings: value => ipcRenderer.invoke('nx:save-settings', value),
    ready: () => ipcRenderer.invoke('nx:ready'),
    search: (id, provider, query) => ipcRenderer.invoke('nx:operation', { id, provider, query, type: 'search' }),
    blocks: (id, provider, searchId, index) => ipcRenderer.invoke('nx:operation', { id, provider, searchId, index, type: 'blocks' }),
    cancel: id => ipcRenderer.send('nx:cancel', id),
    copy: text => ipcRenderer.invoke('nx:copy', text),
    onProgress: listener => {
        const handler = (_event, progress) => listener(progress);
        ipcRenderer.on('nx:progress', handler);
        return () => ipcRenderer.removeListener('nx:progress', handler);
    }
});
