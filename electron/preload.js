// SafeView 4.0 - v50 | Feito por Gabriel Madureira em 14/03/2026
const { contextBridge, ipcRenderer, shell } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  apiUrl: 'http://127.0.0.1:3001',
  wsUrl:  'ws://127.0.0.1:3001',

  // Abre URLs no browser padrão do sistema (restrito a https://)
  openExternal: (url) => {
    if (typeof url === 'string' && url.startsWith('https://')) {
      shell.openExternal(url);
    }
  },

  // Controles da janela frameless — chamados pelo componente TitleBar
  windowControls: {
    minimize:        ()  => ipcRenderer.send('window-minimize'),
    maximizeToggle:  ()  => ipcRenderer.invoke('window-maximize-toggle'),
    close:           ()  => ipcRenderer.send('window-close'),
  },

  // Verifica estado maximizado (usado pelo TitleBar para trocar o ícone □ ↔ ❐)
  isMaximized: () => ipcRenderer.invoke('window-is-maximized'),

  // Chat IA — chama o main process que faz o fetch para Groq/Gemini
  // O main tem Node.js completo sem restrições do Chromium do renderer.
  chatAsk: (payload) => ipcRenderer.invoke('chat:ask', payload),
});
