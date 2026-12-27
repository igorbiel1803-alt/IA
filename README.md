# IA Academy AI

Base inicial do núcleo de inteligência da plataforma IA Academy AI.

## Estrutura

- `server/index.js`: API HTTP, CORS e validação de entrada.
- `server/agent.js`: instruções centrais e chamada ao modelo de IA.
- `public/index.html`: tela de chat (histórico, contexto, nova conversa), servida pelo próprio backend.
- `.env.example`: variáveis necessárias para configuração segura.

## Requisitos

- Node.js 20 ou superior.
- Uma chave de API válida do provedor configurado.
- Um identificador de modelo habilitado para a conta.

## Executar localmente

1. Instale as dependências: `npm install`
2. Copie `.env.example` para `.env`.
3. Configure `OPENAI_API_KEY` (obrigatória). `OPENAI_MODEL` é opcional (padrão `gpt-4o-mini`) e `ALLOWED_ORIGINS` só é preciso se o frontend ficar em outro domínio.
4. Inicie: `npm run dev`

## Endpoints

- `GET /api/health`: verifica o estado do serviço.
- `POST /api/chat`: recebe `{ "messages": [{ "role": "user", "content": "..." }] }` e retorna `{ "reply": "..." }`.

## Segurança

A chave da API deve existir somente nas variáveis de ambiente do servidor. Nunca coloque segredos no frontend, no GitHub ou em arquivos enviados ao navegador.

## Estado atual

Backend + tela de chat funcionais; a IA só responde com uma `OPENAI_API_KEY` válida configurada no servidor (no Render: serviço > Environment > Add Environment Variable). Sem a chave, o servidor sobe, `/api/health` mostra `aiConfigured: false` e `/api/chat` retorna 503 explicando a falta — nenhuma resposta é simulada. Memória persistente por projeto, autenticação, limites por usuário, ferramentas e agentes especializados ainda precisam ser implementados e testados.