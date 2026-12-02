# Chat Agente IA - Gemini + MongoDB (Arquitetura MVC)

Este repositório contém a refatoração e as melhorias aplicadas na Sprint 0 do projeto de integração com a API do Google Gemini, utilizando arquitetura modularizada (MVC).

## 🚀 Tecnologias Utilizadas
- Node.js & Express
- Mongoose & MongoDB Atlas (Persistência de Histórico de Conversas)
- Google Generative AI SDK
- Marked.js (Renderização de Markdown)

## 📁 Estrutura do Projeto
- `backend/`: API, modelos, rotas, middlewares, testes e dependências Node.js.
- `frontend/`: páginas e arquivos estáticos da interface.

## ⚙️ Como executar localmente
1. Acesse `backend/` e instale as dependências: `npm install`.
2. Copie `backend/.env.example` para `backend/.env` e preencha as credenciais.
3. Ainda em `backend/`, inicie o servidor com `npm start` (ou `node server.js`).
4. Rode os testes com `npm test` (não precisam de MongoDB nem de chave do Gemini).
## 📊 Sprint — Dashboard Administrativo, RBAC e Analytics de IA

### Variáveis de ambiente (`.env`)
Configure `backend/.env`. Obrigatórias: `MONGO_URI`, `GEMINI_API_KEY`, `JWT_SECRET`.
Opcionais: `JWT_EXPIRES_IN` (padrão `1d`) e `ANALYTICS_TIMEZONE` (padrão `America/Sao_Paulo`).

### Novas rotas
| Método | Rota | Proteção |
|---|---|---|
| POST | `/api/auth/registrar` | pública (sempre cria `role: "user"`; 5 por IP a cada 15 min) |
| POST | `/api/auth/login` | pública (10 tentativas por IP a cada 15 min) |
| POST | `/api/auth/logout` | pública |
| GET | `/api/auth/me` | JWT |
| GET | `/api/analytics/tokens` | JWT + `apenasAdmin` |
| GET | `/dashboard` | cookie de sessão + role `admin` (verificado no servidor) |
| DELETE | `/api/chat/limpar` | JWT + `apenasAdmin` (apaga todo o histórico) |

### Tornar um usuário administrador (MongoDB Atlas)
1. Cadastre-se em `/login.html` → aba **Criar conta**.
2. No Atlas: **Browse Collections** → banco do projeto → coleção `usuarios`.
3. Filtre **apenas o seu documento**: `{ "email": "seu-email@exemplo.com" }`.
4. Edite o campo `role` de `"user"` para `"admin"` e clique em **Update**.

Ou, no `mongosh`:
```js
db.usuarios.updateOne({ email: "seu-email@exemplo.com" }, { $set: { role: "admin" } })
```
Confira que o resultado mostra `matchedCount: 1`. A role é lida do banco a cada requisição,
então a mudança vale imediatamente (e a revogação também).

### Tempo real
O dashboard se conecta ao Socket.IO do próprio servidor com o JWT. Apenas administradores
entram na sala `admins`, que recebe o evento `novoGastoDeToken` após cada resposta do Gemini.

### Correções incluídas nesta sprint
- **Function calling do XP**: as `tools` estavam no 2º argumento de `getGenerativeModel` (opções da requisição)
  e nunca chegavam ao Gemini. Agora o XP funciona, e o servidor só aceita `+50` ou `-10` para o
  nickname da própria requisição (a IA não pode ser induzida a dar XP arbitrário).
- **Análise de documentos**: o `pdf-parse` 2.x não exporta mais uma função (`pdf(buffer)` lançava
  `pdf is not a function`). Migrado para `PDFParse`, com suporte a `.txt`, limite de 10 MB e modelo
  atualizado. O consumo de tokens dos documentos também aparece no dashboard (`origem: "documento"`).
- **XSS**: a resposta da IA é sanitizada com DOMPurify, e o texto do usuário e os apelidos do ranking
  são escapados.
- **Credenciais**: o arquivo local `backend/salvar` contém credenciais antigas e está ignorado pelo Git.
  Se ainda forem válidas, **troque a senha do usuário do banco no Atlas**.

### Deploy no Render (front-end + backend no mesmo serviço)

O `backend/server.js` serve a API, o Socket.IO, o dashboard protegido **e** as páginas de `frontend/public/`.
Por isso basta **um único Web Service** no Render: front e back ficam no mesmo domínio (cookies, `fetch('/api/...')`
e WebSocket funcionam sem configuração extra).

```
Navegador ──► Render (backend/server.js: páginas + API + dashboard + Socket.IO) ──► MongoDB Atlas / Gemini
```

**1. GitHub**: suba este repositório (o `.gitignore` já impede que `.env`, `backend/salvar` e `node_modules` sejam enviados).

**2. MongoDB Atlas**: em *Network Access*, libere `0.0.0.0/0` (o Render free não tem IP fixo).

**3. Render**:
1. *New + → Blueprint* → selecione o repositório (usa o `render.yaml` da raiz).
2. Preencha `MONGO_URI` e `GEMINI_API_KEY`. O `JWT_SECRET` é gerado automaticamente.
3. Após o deploy, abra a URL (ex.: `https://bot-vinivius.onrender.com`) e teste `/api/health`.

> No plano free o Render "dorme" após ~15 min sem uso: a primeira requisição pode levar até ~1 minuto.

#### Opcional: front-end no Vercel
O `frontend/vercel.json` permite publicar `frontend/public/` no Vercel com proxy para o Render
(Root Directory = `frontend`, Framework Preset = **Other**). Nesse caso, ajuste a URL do Render nas 5 linhas do
`vercel.json`, defina `CORS_ORIGINS` no Render com o domínio do Vercel e troque `TRUST_PROXY` para `2`.
