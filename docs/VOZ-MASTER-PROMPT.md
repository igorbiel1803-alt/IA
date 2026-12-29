# Master Prompt — Sistema de Voz IA Academy AI (estado real)

Regra do Igor: **não mudar nada no site/menu**; só a voz da ligação.
Texto digitado continua texto; voz só no botão circular.

## O que funciona hoje (grátis, sem Google, sem beep)

| Módulo | Estado real |
|---|---|
| 1 Motor de voz | Coordenado na tela da chamada + servidor: captura, VAD, ASR, modelo em streaming, TTS por frases, fila serial, recuperação por etapa. |
| 2 ASR | Whisper tiny local no servidor (pt-BR), sem chave/saldo. Correção contextual pelo dicionário (fala picada/errada). Nuvem só como reserva. |
| 3 Compreensão | Intenção + contexto das últimas 6 mensagens da sessão + memória autorizada; responde do assunto, sem saudação genérica. |
| 4 Tempo real | HTTPS + streaming SSE do modelo, fala começa na primeira frase/cláusula, TTS da próxima frase pré-buscado, cache de TTS e de respostas, pré-aquecimento (Render + ASR + saudações). **Não é WebRTC.** |
| 5 TTS | Edge neural pt-BR 96 kbps (Francisca/Antônio/Thalita), prosódia leve, pausas da pontuação, só a voz escolhida. |
| 6 Full-duplex | Microfone monitora durante a fala; interrupção por voz acima do eco calibrado ou toque na esfera. Sem sobreposição: fila serial. |
| 7 VAD | Adaptativo ao ruído, ouvido de longe (ganho, redução de ruído/eco, isolamento de voz quando o aparelho oferece), silêncio adaptativo 650–900 ms. |
| 8 Interrupção | Calibra o eco da própria voz (~1,1 s) e só corta com voz sustentada bem acima dele — não se corta sozinha. Cancela geração e ouve a nova fala. |
| 9 Contexto/memória | Sessão: últimas 6 mensagens. Persistente: memória do usuário (liga/desliga), separada do histórico. |
| 10 Inteligência | Prompt oficial do Igor: verdade, sem inventar, resposta primeiro, voz curta. |
| 11 Experiência | Esfera, estados `idle/listening/processing/speaking/interrupted/reconnecting/error`, legenda/transcrição na tela, mudo, câmera, testar voz, escolher voz, encerrar. |
| 12 Áudio | Captura crua (não muda no Android), normalização/reforço de voz longe, WAV mono 16 kHz, eco/ruído do aparelho. |
| 13 Latência | Medida de verdade: servidor mede ASR/TTS; aparelho mede transcrição, primeiro token e primeiro áudio (`/api/voice/event`). Médias no health/admin. Sem tempo fictício. |
| 14 Modelos | Corrida escalonada de modelos grátis respeitando a escada do plano também na voz (Grátis Lightning, Plus Gemma 26B, Pro Gemma 31B, Ultra GLM 5.3), conferida no backend. |
| 15 Segurança | HTTPS, login obrigatório, chaves só no servidor, rate limit, cota diária no banco, áudio não é guardado. |
| 16 Compatibilidade | Chrome Android é o alvo testado pelo Igor; iOS/desktop dependem de MediaRecorder/getUserMedia do navegador. |
| 17 Planos | Plus R$ 29,90 · Pro R$ 59,90 · Ultra R$ 99,90. Voz disponível em todos; modelo e cota por plano validados no backend. Pagamento automático segue desligado (Pix manual). |
| 18 Monitoramento | Health com `voiceEngine.metrics`; admin com turnos, ASR/TTS ok/falha, interrupções, erros, uso por plano e latências médias. |
| 19 Recuperação | Transcrição tenta de novo 1x; streaming que falha antes de responder cai 1x no chat comum; TTS repete na mesma voz; erro visível por etapa; novo chat destrava a chamada. |
| 20 Testes | `npm test` + prova ao vivo `/api/tts/test` e `/api/transcribe/test`. Prova final é a ligação logada no celular do Igor. |

## Depende de serviço externo/pago (não simulado)

- **WebRTC / voz realtime tipo ChatGPT** (áudio contínuo bidirecional com modelo de áudio): exige provedor pago por uso. Hoje é HTTPS + streaming de texto + frases faladas.
- Servidor que não dorme (Render grátis dorme parado; primeira abertura demora).
- Modelo grátis tem limite diário/fila do OpenRouter; ao acabar, avisa e abre novo chat (perguntas comuns seguem pelo conhecimento rápido).
- ASR maior que o Whisper tiny (mais precisão em ruído/sotaque) e TTS premium: pagos ou servidor mais forte.
- Ligação telefônica de verdade: não ligada.
