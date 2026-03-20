// SafeView 4.0 - v50 | Feito por Gabriel Madureira em 14/03/2026
const express = require('express');
const cors    = require('cors');
const http    = require('http');
const { WebSocketServer } = require('ws');
const { randomUUID } = require('crypto');
const { initDb, queryAll, queryOne, run, saveFlushed } = require('./database');

const app         = express();
const server      = http.createServer(app);
const wss         = new WebSocketServer({ server });
const PORT        = 3001;
const activeSockets = new Set(); // rastreia todos os sockets HTTP abertos

server.on('connection', (socket) => {
  activeSockets.add(socket);
  socket.on('close', () => activeSockets.delete(socket));
});

app.use(cors());
// Limite aumentado para 10mb: o body /chat inclui o sessionsContext completo
// (histórico de todas as sessões) que facilmente ultrapassa o padrão de 100kb
app.use(express.json({ limit: '10mb' }));

function broadcast(data) {
  const msg = JSON.stringify(data);
  wss.clients.forEach(c => { if (c.readyState === 1) c.send(msg); });
}
wss.on('connection', ws => {
  console.log('[WS] cliente conectado');
  ws.on('close', () => console.log('[WS] cliente desconectado'));
});

// GET /sessions
app.get('/sessions', (req, res) => {
  try {
    const limitRaw  = parseInt(req.query.limit, 10);
    const offsetRaw = parseInt(req.query.offset, 10);
    const limit  = Number.isFinite(limitRaw)  && limitRaw  > 0 ? limitRaw  : 200;
    const offset = Number.isFinite(offsetRaw) && offsetRaw >= 0 ? offsetRaw : 0;
    const data   = queryAll(
      `SELECT * FROM sessoes_de_monitoramento ORDER BY created_at DESC LIMIT ? OFFSET ?`,
      [limit, offset]
    );
    const countRow = queryOne(`SELECT COUNT(*) as count FROM sessoes_de_monitoramento`);
    res.json({ data, count: countRow ? countRow.count : 0 });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /sessions/:id
app.get('/sessions/:id', (req, res) => {
  try {
    const session = queryOne(
      `SELECT * FROM sessoes_de_monitoramento WHERE id = ?`, [req.params.id]
    );
    if (!session) return res.status(404).json({ error: 'Sessão não encontrada' });
    res.json(session);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /sessions
app.post('/sessions', (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object') {
      return res.status(400).json({ error: 'Body ausente ou Content-Type inválido.' });
    }
    const {
      id = randomUUID(),
      duracao_segundos = 0, eventos_bocejos = 0, eventos_olhos_fechados = 0,
      media_fadiga = 0, pico_fadiga = 0, total_alertas = 0,
      nome_funcionario = null, local_trabalho = null,
      trabalho_realizado = null, informacoes_adicionais = null,
    } = req.body;

    // created_at gerado pelo Node.js em ISO UTC (com Z):
    // sql.js roda em WASM sem acesso ao timezone do SO, então
    // datetime('now','localtime') retorna UTC — incorreto para usuários UTC-3.
    // ISO UTC com Z é parseado corretamente por new Date() em qualquer timezone.
    const created_at = new Date().toISOString();

    run(
      `INSERT INTO sessoes_de_monitoramento
        (id, created_at, duracao_segundos, eventos_bocejos, eventos_olhos_fechados,
         media_fadiga, pico_fadiga, total_alertas, nome_funcionario,
         local_trabalho, trabalho_realizado, informacoes_adicionais)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      [id, created_at, duracao_segundos, eventos_bocejos, eventos_olhos_fechados,
       media_fadiga, pico_fadiga, total_alertas, nome_funcionario,
       local_trabalho, trabalho_realizado, informacoes_adicionais]
    );

    const saved = queryOne(`SELECT * FROM sessoes_de_monitoramento WHERE id = ?`, [id]);
    broadcast({ type: 'SESSION_CREATED', session: saved });
    res.status(201).json(saved);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PATCH /sessions/:id
app.patch('/sessions/:id', (req, res) => {
  try {
    if (!req.body || typeof req.body !== 'object') {
      return res.status(400).json({ error: 'Body ausente ou Content-Type inválido.' });
    }
    const allowed = ['duracao_segundos','eventos_bocejos','eventos_olhos_fechados',
                     'media_fadiga','pico_fadiga','total_alertas','nome_funcionario',
                     'local_trabalho','trabalho_realizado','informacoes_adicionais'];
    const entries = Object.entries(req.body).filter(([k]) => allowed.includes(k));
    if (!entries.length) return res.status(400).json({ error: 'Nenhum campo válido' });

    const sets   = entries.map(([k]) => `${k} = ?`).join(', ');
    const values = [...entries.map(([, v]) => v), req.params.id];
    run(`UPDATE sessoes_de_monitoramento SET ${sets} WHERE id = ?`, values);
    // saveFlushed: a atualização final de sessão (endSession) é crítica.
    // Garante persistência síncrona imediata, protegendo contra perda
    // de dados em crash ou force-kill logo após o PATCH.
    saveFlushed();

    const updated = queryOne(`SELECT * FROM sessoes_de_monitoramento WHERE id = ?`, [req.params.id]);
    broadcast({ type: 'SESSION_UPDATED', session: updated });
    res.json(updated);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE /sessions/:id
app.delete('/sessions/:id', (req, res) => {
  try {
    run(`DELETE FROM sessoes_de_monitoramento WHERE id = ?`, [req.params.id]);
    broadcast({ type: 'SESSION_DELETED', id: req.params.id });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /chat-test — testa o flow completo sem SSE, retorna JSON com diagnóstico
app.post('/chat-test', async (req, res) => {
  const { groqApiKey = '', geminiApiKey = '', provider = 'groq' } = req.body || {};
  const log = [];
  const L = (msg) => { console.log('[chat-test]', msg); log.push(msg); };
  L('provider=' + provider);
  L('groqKey=' + (groqApiKey ? groqApiKey.slice(0,8)+'...' : 'VAZIO'));
  L('geminiKey=' + (geminiApiKey ? geminiApiKey.slice(0,8)+'...' : 'VAZIO'));
  const key = provider === 'groq' ? groqApiKey : geminiApiKey;
  L('key usada=' + (key ? key.slice(0,8)+'...' : 'VAZIA'));
  if (!key) return res.json({ ok: false, log, error: 'Chave vazia para provider=' + provider });
  try {
    if (provider === 'groq') {
      const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify({ model: 'llama-3.1-8b-instant', messages: [{role:'system',content:'Assistente.'},{role:'user',content:'Diga: OK'}], max_tokens: 5, stream: false }),
        signal: AbortSignal.timeout(15000),
      });
      L('Groq HTTP status=' + r.status);
      const txt = await r.text();
      L('Groq body=' + txt.slice(0, 400));
      let data = {}; try { data = JSON.parse(txt); } catch {}
      return res.json({ ok: r.ok, status: r.status, text: data?.choices?.[0]?.message?.content, error: data?.error, raw: txt.slice(0,300), log });
    } else {
      const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=' + key, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ systemInstruction:{parts:[{text:'Assistente.'}]}, contents:[{role:'user',parts:[{text:'Diga: OK'}]}], generationConfig:{maxOutputTokens:5} }),
        signal: AbortSignal.timeout(15000),
      });
      L('Gemini HTTP status=' + r.status);
      const txt = await r.text();
      L('Gemini body=' + txt.slice(0, 400));
      let data = {}; try { data = JSON.parse(txt); } catch {}
      return res.json({ ok: r.ok, status: r.status, text: data?.candidates?.[0]?.content?.parts?.[0]?.text, error: data?.error, raw: txt.slice(0,300), log });
    }
  } catch (err) {
    L('EXCECAO: ' + err.message);
    return res.json({ ok: false, log, error: err.message });
  }
});

// GET /debug-chat — testa a conexão com a API sem precisar do frontend
// Uso: abra http://127.0.0.1:3001/debug-chat?key=CHAVE&provider=groq no browser
app.get('/debug-chat', async (req, res) => {
  const key      = req.query.key || '';
  const provider = req.query.provider || 'groq';
  if (!key) {
    return res.json({
      status: 'sem chave',
      instrucao: 'Use: http://127.0.0.1:3001/debug-chat?key=SUA_CHAVE&provider=groq',
    });
  }
  try {
    let url, headers, body;
    if (provider === 'groq') {
      url  = 'https://api.groq.com/openai/v1/chat/completions';
      headers = { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key };
      body = JSON.stringify({
        model: 'llama-3.1-8b-instant',
        messages: [{ role: 'user', content: 'Responda apenas: OK' }],
        max_tokens: 10,
      });
    } else {
      url  = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=' + key;
      headers = { 'Content-Type': 'application/json' };
      body = JSON.stringify({
        systemInstruction: { parts: [{ text: 'Você é um assistente.' }] },
        contents: [{ role: 'user', parts: [{ text: 'Responda apenas: OK' }] }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 10 },
      });
    }
    console.log('[debug-chat] Testando provider=' + provider);
    const r = await fetch(url, { method: 'POST', headers, body });
    const data = await r.json();
    console.log('[debug-chat] Status:', r.status, JSON.stringify(data).slice(0, 200));
    let text = null;
    if (provider === 'groq') {
      text = data?.choices?.[0]?.message?.content;
    } else {
      text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    }
    res.json({ status: r.status, ok: r.ok, text, error: data?.error || null });
  } catch (err) {
    res.json({ status: 'exception', error: err.message });
  }
});

// POST /chat — Groq (provider='groq') ou Gemini (provider='gemini')
app.post('/chat', async (req, res) => {
  // STEP tracking para diagnóstico — aparece no chat como parte do erro 500
  let step = 'init';
  try {
    step = 'parse_body';
    const { messages, sessionsContext, geminiApiKey, groqApiKey, provider = 'groq' } = req.body;

    step = 'select_key';
    const API_KEY = provider === 'groq'
      ? (groqApiKey || process.env.GROQ_API_KEY || '')
      : (geminiApiKey || process.env.GEMINI_API_KEY || '');

    console.log('═══ [Chat] step=' + step + ' provider=' + provider + ' key=' + (API_KEY ? API_KEY.slice(0,8)+'...' : 'VAZIA'));

    step = 'validate_key';
    if (!API_KEY) {
      return res.status(400).json({ error: 'Chave ' + provider.toUpperCase() + ' não configurada. Acesse ⚙️.' });
    }

    step = 'validate_messages';
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'Nenhuma mensagem para enviar.' });
    }

    step = 'build_context';
    const safeContext = (typeof sessionsContext === 'string' && sessionsContext.trim())
      ? sessionsContext : 'Nenhuma sessão registrada ainda.';

    const systemPrompt = 'Você é o assistente de IA do SafeView Dashboard.\n\nDADOS:\n' + safeContext + '\n\nINSTRUÇÕES:\n- Responda em português.\n- Use markdown.\n- Níveis: Baixa (<30%), Moderada (30-60%), Alta (>60%).';

    // ── GROQ ─────────────────────────────────────────────────────────────────
    if (provider === 'groq') {
      step = 'build_groq_messages';
      const openAiMessages = [
        { role: 'system', content: systemPrompt },
        ...messages
          .filter(m => m.content && typeof m.content === 'string' && m.content.trim())
          .map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content.trim() })),
      ];
      console.log('[Chat] Groq messages count=' + openAiMessages.length);

      step = 'groq_fetch';
      // SEM AbortController para evitar problemas com Electron
      const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + API_KEY },
        body: JSON.stringify({
          model: 'llama-3.1-8b-instant',
          messages: openAiMessages,
          stream: false,
          max_tokens: 2048,
          temperature: 0.7,
        }),
      });

      step = 'groq_read_text';
      console.log('[Chat] Groq status=' + groqResponse.status);
      const groqRaw = await groqResponse.text();
      console.log('[Chat] Groq raw length=' + groqRaw.length + ' preview=' + groqRaw.slice(0, 150));

      step = 'groq_parse_json';
      const groqData = JSON.parse(groqRaw);

      step = 'groq_extract_text';
      if (!groqResponse.ok) {
        const errMsg = groqData?.error?.message || groqRaw.slice(0, 200);
        console.error('[Chat] Groq error status=' + groqResponse.status + ' msg=' + errMsg);
        return res.status(groqResponse.status).json({ error: 'Groq ' + groqResponse.status + ': ' + errMsg });
      }

      const groqText = groqData?.choices?.[0]?.message?.content || '';
      console.log('[Chat] ✅ Groq texto ok length=' + groqText.length);

      if (!groqText) {
        return res.status(502).json({ error: 'Groq não retornou texto. Raw: ' + groqRaw.slice(0, 300) });
      }

      step = 'send_response';
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.write('data: ' + JSON.stringify(groqText) + '\n\n');
      res.write('data: "[DONE]"\n\n');
      res.end();
      return;
    }

    // ── GEMINI ────────────────────────────────────────────────────────────────
    step = 'build_gemini_body';
    const geminiContents = messages
      .filter(m => m.content && typeof m.content === 'string' && m.content.trim())
      .map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content.trim() }],
      }));

    if (geminiContents.length === 0 || geminiContents[0].role !== 'user') {
      return res.status(400).json({ error: 'Mensagens inválidas para Gemini.' });
    }

    const GEMINI_MODELS = ['gemini-2.0-flash', 'gemini-2.0-flash-lite', 'gemini-1.5-flash', 'gemini-1.5-flash-8b'];
    let geminiText = '';
    let geminiStatus = 0;
    let geminiError = '';

    for (const model of GEMINI_MODELS) {
      step = 'gemini_fetch_' + model;
      const geminiResponse = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + API_KEY,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: geminiContents,
            generationConfig: { temperature: 0.7, maxOutputTokens: 2048 },
          }),
        }
      );

      step = 'gemini_read_' + model;
      geminiStatus = geminiResponse.status;
      const geminiRaw = await geminiResponse.text();
      console.log('[Chat] Gemini ' + model + ' status=' + geminiStatus + ' raw=' + geminiRaw.slice(0, 150));
      const geminiData = JSON.parse(geminiRaw);

      if (!geminiResponse.ok) {
        geminiError = geminiData?.error?.message || geminiRaw.slice(0, 200);
        const isQuota = geminiError.includes('limit: 0') || geminiError.includes('PerDay');
        if (isQuota) { continue; } // try next model
        break;
      }

      geminiText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (geminiText) break;
    }

    if (!geminiText) {
      return res.status(geminiStatus || 500).json({ error: geminiError || 'Gemini não retornou texto.' });
    }

    step = 'send_gemini_response';
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.write('data: ' + JSON.stringify(geminiText) + '\n\n');
    res.write('data: "[DONE]"\n\n');
    res.end();

  } catch (err) {
    // Retorna o erro COMPLETO incluindo step, name, message e stack
    // Isso aparece no chat e resolve o mistério do 500 de vez
    const detail = 'step=' + step + ' name=' + err.name + ' msg=' + err.message;
    console.error('[Chat] ERRO INESPERADO:', detail);
    console.error(err.stack);
    if (res.headersSent) { res.end(); return; }
    res.status(500).json({ error: detail });
  }
});



async function startServer() {
  await initDb(); // inicializa o banco ANTES de abrir o servidor
  return new Promise((resolve, reject) => {
    // Captura erros de inicialização (ex: porta já em uso)
    server.once('error', (err) => {
      reject(err); // propaga para o main.js que mostra o dialog
    });
    server.listen(PORT, '127.0.0.1', () => {
      server.off('error', reject); // remove listener após sucesso
      console.log(`[Server] http://127.0.0.1:${PORT}`);
      resolve();
    });
  });
}
function stopServer() {
  // 1. Encerra todos os WebSockets abertos
  wss.clients.forEach(ws => ws.terminate());
  // 2. Destrói todos os sockets HTTP ativos (inclui streams SSE do /chat)
  //    Sem isso, server.close() trava enquanto houver stream Gemini em andamento
  activeSockets.forEach(socket => socket.destroy());
  // 3. Fecha o servidor com timeout de segurança: se em 3s não fechar, resolve mesmo assim
  return new Promise(resolve => {
    const timeout = setTimeout(resolve, 3000);
    server.close(() => { clearTimeout(timeout); resolve(); });
  });
}

module.exports = { startServer, stopServer };
