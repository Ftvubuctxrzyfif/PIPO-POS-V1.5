const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('arDesktop', {
  isDesktop: true,
  openDataFolder: () => ipcRenderer.invoke('ar:open-data-folder'),
  printToPdf: (defaultName) => ipcRenderer.invoke('ar:print-to-pdf', defaultName),
});
