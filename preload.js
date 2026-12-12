const { contextBridge, ipcRenderer } = require('electron');

// Expose safe, tightly-controlled APIs to the Renderer Process
contextBridge.exposeInMainWorld('zoltoAPI', {
    getHWID: () => ipcRenderer.invoke('get-hwid'),
    activateLicense: (token) => ipcRenderer.invoke('activate-license', token),
    getLicenseStatus: () => ipcRenderer.invoke('get-license-status')
});
