const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nikki', {
  portraits: () => ipcRenderer.invoke('nikki:portraits'),
  onWear: callback => ipcRenderer.on('nikki:wear', (_, id) => callback(id)),
  wearFinished: id => ipcRenderer.send('nikki:wear-finished', id),
  ready: () => ipcRenderer.send('nikki:ready'),
  startDrag: () => ipcRenderer.send('nikki:drag-start'),
  stopDrag: () => ipcRenderer.send('nikki:drag-end')
});
