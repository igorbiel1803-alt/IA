# IA Academy AI

Base inicial do núcleo de inteligência da plataforma IA Academy AI.

## Estrutura

- `server/index.js`: API HTTP, CORS e validação de entrada.
- `server/agent.js`: instruções centrais e chamada ao modelo de IA.
- `public/index.html`: tela de chat (histórico, contexto, nova conversa), servida pelo próprio backend.
- `.env.example`: variáveis necessárias para configuração segura.

## Requisitos

- Node.js 20 ou superior.
- Uma chave de API de um provedor (grátis: Groq, Gemini ou OpenRouter; pago: OpenAI).

## Executar localmente

1. Instale as dependências: `npm install`
2. Copie `.env.example` para `.env`.
3. Configure UMA chave (veja Provedores abaixo). CORS: o próprio domínio do Render (`https://ia-academy-ai-core.onrender.com`), `localhost` de desenvolvimento e requisições same-origin (a tela de chat é servida por este backend) já são aceitos por padrão; `ALLOWED_ORIGINS` (separadas por vírgula) só adiciona origens extras, ex. um frontend em outro domínio. Origens desconhecidas continuam bloqueadas (403).

## Provedores de IA (grátis primeiro)

Prioridade automática: **Groq → Gemini → OpenRouter → OpenAI**. Para forçar um, use `AI_PROVIDER=groq|gemini|openrouter|openai`.

| Provedor | Variável da chave | Modelo (variável / padrão) | Onde pegar a chave |
|---|---|---|---|
| Groq (grátis, recomendado) | `GROQ_API_KEY` | `GROQ_MODEL` / `openai/gpt-oss-20b` | console.groq.com > API Keys > Create API Key |
| Gemini (grátis) | `GEMINI_API_KEY` (ou `GOOGLE_API_KEY`) | `GEMINI_MODEL` / `gemini-3.8-flash` | Google AI Studio |
| OpenRouter (modelos `:free`) | `OPENROUTER_API_KEY` | `OPENROUTER_MODEL` / `liquid/lfm-3-1.7b:free` (rápido, com reserva automática) | openrouter.ai |
| OpenAI (pago) | `OPENAI_API_KEY` | `OPENAI_MODEL` / `gpt-4o-mini` | platform.openai.com |

No Render: serviço `ia-academy-ai-core` > Environment > Add Environment Variable > nome `GROQ_API_KEY`, valor = sua chave > Save. **Nunca mande a chave no chat nem coloque no GitHub/código.** Limites grátis têm rate limit e podem mudar; modelos grátis também podem ser desligados (ex.: `llama-3.3-70b-versatile` saiu do tier grátis do Groq em ago/2026) — nesse caso troque a variável de modelo.
4. Inicie: `npm run dev`

## Endpoints

- `GET /api/health`: estado do serviço, `aiConfigured`, `provider` e `model` (sem expor a chave).
- `POST /api/chat`: recebe `{ "messages": [{ "role": "user", "content": "..." }] }` e retorna `{ "reply": "..." }`.
- `POST /api/chat/stream`: mesmo corpo, resposta em streaming (SSE `data: {"delta":"..."}` e `{"done":true}`), usada pela tela para mostrar o texto conforme a IA gera. Histórico considerado: últimas 12 mensagens; `max_tokens` adaptativo (450 normal, 900 tarefa longa/código).

## Segurança

A chave da API deve existir somente nas variáveis de ambiente do servidor. Nunca coloque segredos no frontend, no GitHub ou em arquivos enviados ao navegador.

## Estado atual

Backend + tela de chat funcionais; a IA responde com uma chave válida de Groq/Gemini/OpenRouter (grátis) ou OpenAI configurada no servidor. Sem nenhuma chave, o servidor sobe, `/api/health` mostra `aiConfigured: false` e `/api/chat` retorna 503 explicando quais variáveis cadastrar — nenhuma resposta é simulada. Memória persistente por projeto, autenticação, limites por usuário, ferramentas e agentes especializados ainda precisam ser implementados e testados.

## Catálogo Academy (fase de base)
- `GET /api/catalog`: lista modelos comerciais, planos e assistentes.
- `Chat 5.6` é o nome comercial do modelo básico; o modelo técnico é o que estiver configurado no provedor.
- `POST /api/chat` e `POST /api/chat/stream` aceitam `assistant` (`general|code|research|writer|data`), `style` (`professional|concise|detailed|beginner`) e `model` (`chat-5-6`).
- Modelos comerciais Plus/Pro permanecem bloqueados até haver autenticação, assinatura verificada no servidor, cotas e modelos técnicos configurados. Definir `ACADEMY_PLUS_MODEL` e `ACADEMY_PRO_MODEL` não concede acesso a usuários.

## Banco de dados (Supabase)
A migração `supabase/migrations/202612270001_academy_core.sql` cria perfis, conversas, mensagens, projetos, assistentes próprios, assinaturas, uso, notificações e auditoria, com RLS e grants explícitos. Ela foi aplicada ao projeto dedicado `oamnwgvitxsessndtsox` (região `sa-east-1`). O frontend usa somente a publishable key pública; nunca inclua service-role/secret key no navegador ou GitHub. O usuário só pode editar preferências do próprio perfil; mensagens também precisam pertencer a uma conversa própria. Escritas de assinatura, uso e auditoria devem vir de backend confiável/webhook. O frontend oferece cadastro/login por e-mail e senha e persiste conversas quando o usuário está autenticado; a confirmação de e-mail depende das URLs permitidas no painel Supabase.

## CI
O workflow `.github/workflows/ci.yml` executa `npm test` em pull requests e pushes para main.
