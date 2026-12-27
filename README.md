# IA Academy AI

Base inicial do núcleo de inteligência da plataforma IA Academy AI.

## Estrutura

- `server/index.js`: API HTTP, CORS e validação de entrada.
- `server/agent.js`: instruções centrais e chamada ao modelo de IA.
- `.env.example`: variáveis necessárias para configuração segura.

## Requisitos

- Node.js 20 ou superior.
- Uma chave de API válida do provedor configurado.
- Um identificador de modelo habilitado para a conta.

## Executar localmente

1. Instale as dependências: `npm install`
2. Copie `.env.example` para `.env`.
3. Configure `OPENAI_API_KEY`, `OPENAI_MODEL` e `ALLOWED_ORIGINS`.
4. Inicie: `npm run dev`

## Endpoints

- `GET /api/health`: verifica o estado do serviço.
- `POST /api/chat`: recebe `{ "messages": [{ "role": "user", "content": "..." }] }` e retorna `{ "reply": "..." }`.

## Segurança

A chave da API deve existir somente nas variáveis de ambiente do servidor. Nunca coloque segredos no frontend, no GitHub ou em arquivos enviados ao navegador.

## Estado atual

Esta é a fundação inicial do backend. Memória persistente por projeto, autenticação, limites por usuário, ferramentas, agentes especializados e implantação ainda precisam ser implementados e testados.