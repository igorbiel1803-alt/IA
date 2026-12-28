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
| OpenRouter (modelos `:free`) | `OPENROUTER_API_KEY` | escada por plano abaixo | openrouter.ai |
| OpenAI (pago) | `OPENAI_API_KEY` | `OPENAI_MODEL` / `gpt-4o-mini` | platform.openai.com |

No Render: serviço `ia-academy-ai-core` > Environment > Add Environment Variable > nome `GROQ_API_KEY`, valor = sua chave > Save. **Nunca mande a chave no chat nem coloque no GitHub/código.** Limites grátis têm rate limit e podem mudar; modelos grátis também podem ser desligados (ex.: `llama-3.3-70b-versatile` saiu do tier grátis do Groq em ago/2026) — nesse caso troque a variável de modelo.
4. Inicie: `npm run dev`

## Endpoints

- `GET /api/health`: estado do serviço, `aiConfigured`, `provider` e `model` (sem expor a chave).
- `POST /api/chat`: recebe `{ "messages": [{ "role": "user", "content": "..." }] }` e retorna `{ "reply": "..." }`.
- `POST /api/chat/stream`: mesmo corpo, resposta em streaming (SSE `data: {"delta":"..."}` e `{"done":true}`), usada pela tela para mostrar o texto conforme a IA gera. Histórico considerado: últimas 12 mensagens; `max_tokens` adaptativo (450 normal, 900 tarefa longa/código).

## Segurança

A chave da API deve existir somente nas variáveis de ambiente do servidor. Nunca coloque segredos no frontend, no GitHub ou em arquivos enviados ao navegador.

## Estado atual (implementado no código; publicação e fluxo real ainda precisam de teste)

- Cadastro, login, logout e recuperação de senha com Supabase Auth.
- Banco Supabase conectado ao projeto `IA Academy AI` (região São Paulo).
- Conversas e mensagens persistidas por usuário; histórico recente aparece na barra lateral.\n- Memória privada controlada pelo usuário: criar/listar/apagar registros, com até 12 itens recentes usados como contexto em novas respostas.\n- Workspace de projetos: criar, listar, atualizar e apagar projetos; abrir um projeto injeta seu contexto no chat.\n- API de catálogo de planos (`GET /api/plans`) e rotas autenticadas de memória (`/api/memories`).
- Catálogo de planos com os preços mensais definidos: Plus R$ 39,90, Pro R$ 79,90 e Ultra R$ 129,90.
- Cota Free de **500 mensagens por dia por conta**, renovada à meia-noite no horário de Brasília. Há também proteção anti-abuso de 60 solicitações por minuto por IP.
- A função de cota é aplicada no banco, não aceita um plano informado pelo navegador. O usuário não pode alterar seu próprio plano nem promover a própria conta a administrador.
- Escada: Grátis Nemotron 3.5 Lightning, Plus Gemma 4 26B, Pro Gemma 4 31B pago, Ultra GLM 5.3 grátis com reservas INTELLECT-4 e Nemotron 3.5 Super VL.

**Implementado nesta etapa:** seleção de modelos com permissão por plano conferida no servidor (`GET /api/models`, campo `modelId` no chat), plano Gratuito exibido, painel administrativo protegido por `ADMIN_EMAILS` (`GET /api/admin/overview`), estrutura de pagamentos desligada (`POST /api/payments/checkout|cancel|webhook`, webhook com assinatura HMAC, nenhuma cobrança) e SQL complementar idempotente em `supabase/subscriptions-admin.sql`.

**Ainda depende de configuração externa:** definir `ADMIN_EMAILS` no Render com o e-mail do responsável; contratar/escolher provedor de pagamentos, criar produtos recorrentes e cadastrar chaves no Render antes de ligar `PAYMENTS_ENABLED=true`; confirmar URLs/e-mails do Supabase Auth; ferramentas/agentes especializados e geração de mídia.

A autenticação depende das configurações de e-mail e URLs permitidas no Supabase Auth. A publicação no Render deve ser verificada após os commits; não considerar o deploy concluído apenas porque o GitHub recebeu as alterações.

## Academy Pro (Gemma 4 31B)

- `PRO_PROVIDER`: provedor do Academy Pro (padrão `openrouter`).
- `PRO_MODEL`: modelo exato (padrão `google/gemma-4-31b-it`, sem sufixo `:free`).
- A chave do provedor correspondente deve ficar somente no Environment do Render.

## Academy Astra (Ultra)

- Padrão sem contratar nada: GLM 5.3 grátis no OpenRouter, acima do Gemma em código/contexto; não supera em tudo (ex.: imagem/vídeo do Gemma).
- `ULTRA_PROVIDER`/`ASTRA_PROVIDER` e `ULTRA_MODEL`/`ASTRA_MODEL`: opcionais para trocar o modelo Ultra.
- A chave do provedor correspondente permanece somente no Environment do Render.
- `GET /api/health` informa se o modelo Pro e o Astra estão configurados, sem expor segredos.

O servidor escolhe o modelo a partir do plano lido do perfil autenticado no banco. Nunca confia em um campo `plan` enviado pelo navegador.

## Pix manual (ativo)
Botão **Assinar** (logado) abre o WhatsApp `wa.me/5534992449540` com plano, preço e e-mail da conta pedindo a chave Pix — nenhuma chave Pix fica no site. Depois que o Pix cair, o admin (e-mail em `ADMIN_EMAILS`) libera em **Painel administrativo**: lista de usuários com botões Plus/Pro/Ultra/Grátis em 1 clique, ou e-mail + plano + **Liberar plano agora** (`GET /api/admin/users`, `POST /api/admin/activate`, 30 dias, registro `manual_pix`). Exige `SUPABASE_SERVICE_ROLE_KEY` só no Render Environment; sem ela o painel mostra erro claro e não altera nada.

## Mercado Pago (desligado; ativação pelo responsável adulto)

Integração pronta e desligada por padrão: cartão vira assinatura mensal recorrente
(preapproval), Pix libera 1 mês pré-pago via Checkout Pro (renovação manual).
O plano só libera quando o webhook assinado confirma e o servidor consulta o
pagamento/assinatura na API do Mercado Pago. Cancelamento para a renovação no cartão.

Passo exato para ativar (conta de adulto responsável, nunca mandar chave no chat):

1. Mercado Pago Developers > Suas integrações > criar/abrir aplicação de produção.
2. Webhooks > Configurar notificações: URL
   `https://ia-academy-ai-core.onrender.com/api/payments/webhook`, eventos
   Pagamentos, Assinaturas (subscription_preapproval) e Pagamento recorrente
   (subscription_authorized_payment). Salvar e copiar a assinatura secreta.
3. Render > ia-academy-ai-core > Environment, cadastrar:
   `PAYMENT_PROVIDER=mercado_pago`,
   `MERCADO_PAGO_ACCESS_TOKEN` (Access Token de produção),
   `MERCADO_PAGO_WEBHOOK_SECRET` (assinatura secreta do webhook),
   `SUPABASE_SERVICE_ROLE_KEY` (Supabase > Settings > API > service_role),
   `APP_BASE_URL=https://ia-academy-ai-core.onrender.com`.
4. Só então mudar `PAYMENTS_ENABLED=true` e tocar Save, rebuild, and deploy.
5. Conferir `GET /api/health`: `paymentsEnabled:true`. Fazer uma compra de teste
   real de baixo valor somente com autorização do responsável e conferir o plano.
