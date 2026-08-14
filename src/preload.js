const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getStudents: () => ipcRenderer.invoke('get-students'),
  getStudent: id => ipcRenderer.invoke('get-student', id),
  searchStudents: query => ipcRenderer.invoke('search-students', query),
  savePhoto: (id, dataUrl) => ipcRenderer.invoke('save-photo', id, dataUrl),
  saveStudent: student => ipcRenderer.invoke('save-student', student),
  deleteStudent: id => ipcRenderer.invoke('delete-student', id),
  getPromotions: () => ipcRenderer.invoke('get-promotions'),
  savePromotions: payload => ipcRenderer.invoke('save-promotions', payload),
  getUsers: () => ipcRenderer.invoke('get-users'),
  saveUsers: payload => ipcRenderer.invoke('save-users', payload),
  authenticateUser: (username, password) => ipcRenderer.invoke('authenticate-user', username, password),
  exportBackupSql: () => ipcRenderer.invoke('export-backup-sql'),
  importBackupSql: () => ipcRenderer.invoke('import-backup-sql'),
  openDocument: doc => ipcRenderer.invoke('open-document', doc),
});

contextBridge.exposeInMainWorld('versions', {
  node: () => process.versions.node,
  chrome: () => process.versions.chrome,
  electron: () => process.versions.electron
});
