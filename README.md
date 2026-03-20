# SafeView 4.0

> Sistema desktop de monitoramento de fadiga para operadores industriais.  
> Feito por **Gabriel Madureira** — 14/03/2026

## O que é

SafeView é uma aplicação Electron que une dois sistemas:

- **SafeView 4.0** — detector de fadiga em tempo real via câmera (MediaPipe)
- **Dashboard** — histórico de sessões, gráficos, exportação PDF e assistente IA

Funciona 100% offline (banco SQLite local). O chat IA requer internet e uma chave Groq gratuita.

## Tecnologias

| Camada | Stack |
|---|---|
| Desktop | Electron 29, Node 20 |
| Frontend | React 18, TypeScript, Vite, Tailwind, shadcn/ui |
| Banco | sql.js (SQLite via WASM) |
| Servidor local | Express 4, WebSocket |
| IA | Groq API (llama-3.1-8b-instant) via IPC |
| Visão computacional | MediaPipe Tasks Vision |

## Como rodar

### Pré-requisitos
- [Node.js 18+](https://nodejs.org)
- [Git](https://git-scm.com)

### Passos

```bash
# 1. Clone este repositório
git clone https://github.com/gabrielbarbosa04060208-ship-it/SafeView-Desktop.git
cd SafeView-Desktop

# 2. Setup — terminal normal
setup.bat

# 3. Build — terminal como Administrador
npm run build
```

Instalador gerado em `dist-electron/SafeView Setup 1.0.0.exe`.

## Configurar o chat IA

1. Crie uma chave grátis em [console.groq.com/keys](https://console.groq.com/keys)
2. No Dashboard, clique no ⚙️ do chat → selecione **Groq** → cole a chave → Salvar
3. Para testar antes de buildar: `node test-chat.js groq gsk_SUA_CHAVE`

## Estrutura

```
SafeView-Desktop/
├── electron/               # Processo main (IPC, Express, SQLite)
│   ├── main.js             # Janelas + ipcMain (chat:ask → Groq/Gemini)
│   ├── server.js           # Express local (sessões, WebSocket)
│   ├── preload.js          # Bridge renderer ↔ main
│   └── database.js         # sql.js / SQLite
├── dashboard-patches/      # Patches do app Dashboard
├── safeview-patches/       # Patches do app SafeView
├── assets/                 # Ícones
├── setup.bat               # Setup automatizado
└── test-chat.js            # Teste da API de IA
```

---

*SafeView • build MD-50*
