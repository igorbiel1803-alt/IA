# Vídeo IA de verdade — Agnes Video 2.5 Flash

Varredura de 2026-12-29. O vídeo animado (fotos com movimento) continua
existindo só como opção manual; o botão **Criar vídeo** agora chama primeiro
o provedor de vídeo real.

## Provedor escolhido

- **Agnes Video 2.5 Flash** (`agnes-video-2.5-flash`): texto→vídeo de
  verdade, personagem se mexendo, 720P, 9:16 (720×1280), 4–12s.
- Preço oficial na doc: lista US$ 0,025/s, **Angel User Trial Price
  US$ 0/s** para usuário padrão, promoção por tempo limitado, sem data
  final publicada. Se a promoção acabar, um vídeo de 5s passa a custar
  US$ 0,125 de saldo — por isso o limite de 3 no grátis continua valendo.
- Sem chave a API responde 401 (testado). A chave é gratuita: criar conta
  em platform.agnes-ai.com e gerar a API key. Termos do app Agnes: 13+,
  menor de 18 com pai/responsável tendo lido e concordado.
- A chave vai **só no Render** como `AGNES_API_KEY` (Environment →
  Save, rebuild, and deploy). Nunca no chat, no GitHub ou no navegador.
- Sem a chave, `/api/video/generate` responde 503 honesto e **não
  desconta** do limite de 3 vídeos do plano grátis. Pagos sem esse limite.
- Fluxo: `POST /api/video/generate` (login + cota no servidor) →
  Agnes `POST /v1/videos` → tela consulta `GET /api/video/status` →
  URL do MP4. Falha do provedor devolve o vídeo ao contador.

## O que foi testado sem chave/saldo/idade

- Agnes sem chave: 401 "Token not provided".
- Pollinations vídeo sem chave: 401, todos os modelos de vídeo são
  paid-only (Wan 2.2 US$ 0,01/s é o mais barato).
- Hugging Face ZeroGPU anônimo (Wan 2.2 TI2V-5B): Spaces aceitam a
  chamada, mas a cota anônima de 2 GPU-min/dia já estava estourada neste
  IP ("ZeroGPU quota exceeded"); conta grátis dá 5 min/dia, insuficiente
  e instável para servir vários usuários de um servidor só.
- LTX-2 distilled no HF: Space em erro (503).
- OpenRouter vídeo: pago (Wan 3.0 a partir de US$ 0,03/s), chave atual sem
  saldo já recusou áudio com 402.
- Google Flow/Veo: 50 créditos/dia, mas 18+ com idade verificada.
- Runware: US$ 2 uma vez, e-mail comercial, termos 18+.
- Protoface: 50 créditos/mês só no Studio; API só depois de pagamento.
- SiliconFlow: US$ 1 de bônus uma vez. Alibaba Model Studio: cota de
  vídeo removida p/ novos usuários e exige cartão. Modal: US$ 30/mês de
  GPU, mas cartão obrigatório. fal/Replicate/Together: pago por uso.
- PixVerse/Kling/Vidu/Dreamina: créditos diários só no app, sem API
  grátis, marca d'água e sem uso comercial; PixVerse é 16+.
- Open source em CPU: ModelScope 1.7B faz 256×256 em ~203s numa máquina
  de 8 núcleos/16 GB (licença não comercial, marca d'água); Wan 2.1 1.3B
  pede ~16 GB de RAM em CPU. Render grátis tem 512 MB: não roda.

## Falta para ligar de verdade

1. Igor (com pai/responsável ciente) cria a conta gratuita na Agnes e a
   API key.
2. Cola a chave no Render em `AGNES_API_KEY` e salva com deploy.
3. Conferir health `realVideoConfigured:true` e gerar um vídeo logado.
