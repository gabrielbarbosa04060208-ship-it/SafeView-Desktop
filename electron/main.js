// SafeView 4.0 - v50 | Feito por Gabriel Madureira em 14/03/2026
const { app, BrowserWindow, session, dialog, Menu, ipcMain } = require('electron');
const path = require('path');
const { startServer, stopServer } = require('./server');

// Remove completamente a barra de menu nativa (File/Edit/View/Help)
// que aparece como barra branca no topo de cada janela
Menu.setApplicationMenu(null);

let safeviewWindow  = null;
let dashboardWindow = null;

const ICON_PATH = path.join(__dirname, 'icon.ico');

// ── Controles de janela via IPC ───────────────────────────────────────────────
// O renderer não pode acessar BrowserWindow diretamente (contextIsolation: true),
// então expõe minimize/maximize/close via ipcMain.
ipcMain.on('window-minimize', (e) => {
  BrowserWindow.fromWebContents(e.sender)?.minimize();
});
ipcMain.handle('window-maximize-toggle', (e) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (!win) return false;
  if (win.isMaximized()) win.unmaximize(); else win.maximize();
  return win.isMaximized();
});
ipcMain.handle('window-is-maximized', (e) => {
  return BrowserWindow.fromWebContents(e.sender)?.isMaximized() ?? false;
});
ipcMain.on('window-close', (e) => {
  BrowserWindow.fromWebContents(e.sender)?.close();
});

// IPC: chat:ask — o renderer chama isso, o main faz o fetch para Groq/Gemini
// Esta é a arquitetura recomendada: renderer nunca toca em APIs externas diretamente.
// O main process tem acesso total ao Node.js sem restrições do Chromium.
ipcMain.handle('chat:ask', async (event, { messages, sessionsContext, groqApiKey, geminiApiKey, provider }) => {
  const key = provider === 'groq'
    ? (groqApiKey || process.env.GROQ_API_KEY || '')
    : (geminiApiKey || process.env.GEMINI_API_KEY || '');

  if (!key) throw new Error('Chave ' + provider.toUpperCase() + ' não configurada. Acesse ⚙️.');
  if (!Array.isArray(messages) || messages.length === 0) throw new Error('Nenhuma mensagem para enviar.');

  const safeContext = (typeof sessionsContext === 'string' && sessionsContext.trim())
    ? sessionsContext : 'Nenhuma sessão registrada ainda.';

  const systemPrompt = 'Você é o assistente de IA do SafeView Dashboard.\n\nDADOS DAS SESSÕES:\n' + safeContext + '\n\nINSTRUÇÕES:\n- Responda sempre em português brasileiro.\n- Use markdown quando apropriado.\n- Níveis de fadiga: Baixa (<30%), Moderada (30-60%), Alta (>60%).';

  if (provider === 'groq') {
    const openAiMessages = [
      { role: 'system', content: systemPrompt },
      ...messages
        .filter(m => {
          if (!m.content || typeof m.content !== 'string') return false;
          const t = m.content.trim();
          if (!t) return false;
          // Remove mensagens de erro anteriores do histórico —
          // elas não são respostas reais e confundem o LLM
          if (t.startsWith('⚠️')) return false;
          if (t.includes('step=') && t.includes('name=') && t.includes('msg=')) return false;
          return true;
        })
        .map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content.trim() })),
    ];

    // Garante que openAiMessages tem pelo menos uma mensagem de user
    // (pode ser removida pelo filtro acima em edge cases)
    const hasUser = openAiMessages.some(m => m.role === 'user');
    if (!hasUser) throw new Error('Nenhuma mensagem válida do usuário para enviar.');

    // Garante alternância correta user/assistant — remove duplicatas consecutivas de mesmo role
    const dedupedNonSystem = [];
    for (const msg of openAiMessages.filter(m => m.role !== 'system')) {
      const last = dedupedNonSystem[dedupedNonSystem.length - 1];
      if (!last || last.role !== msg.role) {
        dedupedNonSystem.push(msg);
      }
      // se roles iguais consecutivos, mantém apenas o último (mais recente)
      else {
        dedupedNonSystem[dedupedNonSystem.length - 1] = msg;
      }
    }
    openAiMessages.length = 0;
    openAiMessages.push({ role: 'system', content: systemPrompt }, ...dedupedNonSystem);

    const models = ['llama-3.1-8b-instant', 'llama-3.3-70b-versatile', 'gemma2-9b-it'];
    let lastError = '';

    for (const model of models) {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify({ model, messages: openAiMessages, stream: false, max_tokens: 2048, temperature: 0.7 }),
      });
      const raw = await res.text();
      console.log('[IPC chat:ask] Groq', model, 'status=' + res.status, 'raw=' + raw.slice(0, 120));
      if (!res.ok) { lastError = raw; if (res.status === 404 || res.status === 429) continue; break; }
      const data = JSON.parse(raw);
      const text = data?.choices?.[0]?.message?.content;
      if (text) return text;
    }
    throw new Error('Groq falhou: ' + lastError.slice(0, 200));
  }

  // Gemini
  const geminiContents = messages
    .filter(m => {
      if (!m.content || typeof m.content !== 'string') return false;
      const t = m.content.trim();
      if (!t) return false;
      if (t.startsWith('⚠️')) return false;
      if (t.includes('step=') && t.includes('name=') && t.includes('msg=')) return false;
      return true;
    })
    .map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content.trim() }] }));

  if (!geminiContents.length) throw new Error('Nenhuma mensagem válida para Gemini.');
  if (geminiContents[0].role !== 'user') throw new Error('Primeira mensagem deve ser do usuário.');

  // Modelos disponíveis na API v1beta (março 2026).
  // gemini-1.5-x foi aposentado — todas as requisições retornam 404.
  // gemini-2.0-flash e 2.0-flash-lite continuam disponíveis até junho/2026.
  // gemini-2.5-flash é o modelo mais recente com free tier.
  const models = [
    'gemini-2.5-flash',          // mais recente e inteligente
    'gemini-2.5-flash-lite-preview-06-17', // versão lite do 2.5
    'gemini-2.0-flash',          // estável, confirmado funcional
    'gemini-2.0-flash-lite',     // fallback leve
  ];
  let lastError = '';
  for (const model of models) {
    const res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + key,
      { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: systemPrompt }] }, contents: geminiContents, generationConfig: { temperature: 0.7, maxOutputTokens: 2048 } }) }
    );
    const raw = await res.text();
    console.log('[IPC chat:ask] Gemini', model, 'status=' + res.status, 'raw=' + raw.slice(0, 120));
    if (!res.ok) { lastError = raw; const isQuota = raw.includes('limit: 0') || raw.includes('PerDay'); if (isQuota) continue; break; }
    const data = JSON.parse(raw);
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (text) return text;
  }
  throw new Error('Gemini falhou: ' + lastError.slice(0, 200));
});



function createSafeviewWindow() {
  safeviewWindow = new BrowserWindow({
    width: 1024, height: 768,
    minWidth: 800, minHeight: 600,
    title: 'SafeView 4.0 — Detector de Fadiga',
    autoHideMenuBar: true,
    frame: false,       // remove a barra nativa do SO — botões ficam dentro da página
    icon: ICON_PATH,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      allowRunningInsecureContent: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  const indexPath = path.join(__dirname, '..', 'apps', 'safeview', 'dist', 'index.html');
  safeviewWindow.loadFile(indexPath);
  safeviewWindow.on('closed', () => { safeviewWindow = null; });
  // F12 abre DevTools — útil para diagnóstico
  safeviewWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12') { safeviewWindow.webContents.toggleDevTools(); event.preventDefault(); }
  });
}

function createDashboardWindow() {
  dashboardWindow = new BrowserWindow({
    width: 1400, height: 900,
    minWidth: 900, minHeight: 600,
    title: 'SafeView Dashboard',
    autoHideMenuBar: true,
    frame: false,
    icon: ICON_PATH,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      webSecurity: false,
      allowRunningInsecureContent: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });

  const indexPath = path.join(__dirname, '..', 'apps', 'dashboard', 'dist', 'index.html');
  dashboardWindow.loadFile(indexPath);
  dashboardWindow.on('closed', () => { dashboardWindow = null; });
  // F12 abre DevTools
  dashboardWindow.webContents.on('before-input-event', (event, input) => {
    if (input.key === 'F12') { dashboardWindow.webContents.toggleDevTools(); event.preventDefault(); }
  });
}

app.whenReady().then(async () => {
  // Permite fetch para localhost e APIs externas mesmo em file://
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: http://127.0.0.1:3001 ws://127.0.0.1:3001 https: wss:"
        ]
      }
    });
  });

  try {
    await startServer();
  } catch (err) {
    // Mostra erro visível ao usuário em vez de janelas brancas sem explicação
    dialog.showErrorBox(
      'SafeView — Erro ao Iniciar',
      `Não foi possível iniciar o servidor interno.\n\n` +
      `Causa: ${err.message}\n\n` +
      `Solução: Verifique se outra instância do SafeView já está aberta, ` +
      `ou reinicie o computador e tente novamente.`
    );
    app.quit();
    return;
  }

  createSafeviewWindow();
  createDashboardWindow();

  app.on('activate', () => {
    if (!safeviewWindow)  createSafeviewWindow();
    if (!dashboardWindow) createDashboardWindow();
  });
}).catch((err) => {
  // Captura qualquer erro inesperado fora do bloco try/catch acima
  // (ex: falha ao registrar CSP, erro de inicialização do BrowserWindow)
  dialog.showErrorBox(
    'SafeView — Erro Inesperado',
    `Ocorreu um erro inesperado na inicialização.\n\nDetalhes: ${err.message}`
  );
  app.quit();
});

app.on('window-all-closed', () => {
  // Electron NÃO suporta async listeners — usar .finally() garante
  // que app.quit() só é chamado depois que o servidor fechar
  stopServer().finally(() => {
    if (process.platform !== 'darwin') app.quit();
  });
});
