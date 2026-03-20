#!/usr/bin/env node
/**
 * test-chat.js — Testa a integração com a API de IA do SafeView
 *
 * Groq (recomendado para o Brasil):
 *   node test-chat.js groq gsk_SEU_TOKEN_GROQ
 *   Obtenha grátis em: https://console.groq.com/keys
 *
 * Gemini (pode não funcionar em todas as regiões):
 *   node test-chat.js gemini AIzaSy_SUA_CHAVE_GEMINI
 *   Obtenha em: https://aistudio.google.com/app/apikey
 */

const provider = process.argv[2];
const key      = process.argv[3];

if (!provider || !key) {
  console.log('\nUso:');
  console.log('  node test-chat.js groq   gsk_SEU_TOKEN   (recomendado — funciona no Brasil)');
  console.log('  node test-chat.js gemini AIzaSy_SUA_CHAVE\n');
  process.exit(1);
}

async function testGroq() {
  const models = ['llama-3.1-8b-instant','llama-3.3-70b-versatile','gemma2-9b-it','mixtral-8x7b-32768'];

  console.log('\n════════════════════════════════════════════');
  console.log('  TESTE GROQ');
  console.log('════════════════════════════════════════════');
  console.log('  Chave:', key.slice(0,8)+'...'+key.slice(-4));

  for (const model of models) {
    process.stdout.write(`\n[${model}] ... `);
    try {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: 'Você é um assistente.' },
            { role: 'user',   content: 'Diga apenas: Chat funcionando com Groq!' },
          ],
          stream: true, max_tokens: 20, temperature: 0.1,
        }),
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        const t = await res.text();
        process.stdout.write(`❌ ${res.status} — ${t.slice(0,120)}\n`);
        continue;
      }

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '', text = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const l of lines) {
          if (!l.startsWith('data: ')) continue;
          const j = l.slice(6).trim();
          if (j === '[DONE]') continue;
          try { const t2 = JSON.parse(j)?.choices?.[0]?.delta?.content; if (t2) text += t2; } catch {}
        }
      }
      process.stdout.write(`✅ "${text.trim()}"\n`);
      console.log('\n════════════════════════════════════════════');
      console.log('  ✅ GROQ FUNCIONA! Use esta chave no ⚙️ do Dashboard');
      console.log('  Provider: Groq  |  Modelo:', model);
      console.log('════════════════════════════════════════════\n');
      return true;
    } catch(e) {
      process.stdout.write(`❌ ${e.message}\n`);
    }
  }
  console.log('\n❌ Nenhum modelo Groq funcionou. Verifique a chave em https://console.groq.com\n');
  return false;
}

async function testGemini() {
  const models = ['gemini-2.0-flash','gemini-2.0-flash-lite','gemini-1.5-flash','gemini-1.5-flash-8b'];

  console.log('\n════════════════════════════════════════════');
  console.log('  TESTE GEMINI');
  console.log('════════════════════════════════════════════');
  console.log('  Chave:', key.slice(0,8)+'...'+key.slice(-4));

  for (const model of models) {
    process.stdout.write(`\n[${model}] ... `);
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${key}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: 'Você é um assistente.' }] },
          contents: [{ role: 'user', parts: [{ text: 'Diga apenas: OK' }] }],
          generationConfig: { temperature: 0.1, maxOutputTokens: 10 },
        }),
        signal: AbortSignal.timeout(20_000),
      });

      if (!res.ok) {
        const t = await res.text();
        const isZero = t.includes('limit: 0');
        process.stdout.write(`❌ ${res.status}${isZero ? ' [SEM FREE TIER NESTA REGIÃO]' : ''}\n`);
        if (isZero && model === models[0]) {
          console.log('\n  ⚠️  Gemini não oferece free tier no Brasil.');
          console.log('  Use o provider Groq: node test-chat.js groq gsk_SUA_CHAVE');
          console.log('  Crie chave grátis: https://console.groq.com/keys\n');
        }
        continue;
      }

      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '', text = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';
        for (const l of lines) {
          if (!l.startsWith('data: ')) continue;
          try { const t2 = JSON.parse(l.slice(6).trim())?.candidates?.[0]?.content?.parts?.[0]?.text; if (t2) text += t2; } catch {}
        }
      }
      process.stdout.write(`✅ "${text.trim()}"\n`);
      console.log('\n✅ GEMINI FUNCIONA! Use esta chave no ⚙️ com provider Gemini.\n');
      return true;
    } catch(e) {
      process.stdout.write(`❌ ${e.message}\n`);
    }
  }
  return false;
}

if (provider === 'groq') testGroq().catch(console.error);
else if (provider === 'gemini') testGemini().catch(console.error);
else { console.error('Provider deve ser "groq" ou "gemini"'); process.exit(1); }
