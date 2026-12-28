# IA Academy AI — Auditoria do Projeto Oficial (2026-12-28)

Preços mantidos (escolha posterior de Igor): Plus R$ 39,90, Pro R$ 79,90, Ultra R$ 129,90.
Conflito: a especificação oficial cita 29,90/59,90/99,90 — NÃO trocado sem confirmação.

| # | Módulo | Estado |
|---|---|---|
|1|Motor central|Existe: modelos reais OpenRouter grátis, orquestração, prompt verdade/segurança|
|2|Raciocínio|Existe: Rápido/Equilibrado/Pensar mais (effort), agentes especializados|
|3|Velocidade|Existe: streaming, corrida 3 modelos, cache, warm; servidor grátis dorme parado (externo)|
|4|Modelos|Existe: seleção por plano, fallback, roteador corrida; vídeo/imagem modelos limitados grátis|
|5|Chat|Existe+: histórico, nova, renomear, excluir (arquivar), buscar, editar, regenerar, copiar, compartilhar, feedback, anexos, interromper voz; markdown rico/tabelas/equações incompleto|
|6|Memória|Existe: salvar/listar/apagar, liga/desliga uso; correção = apagar+salvar novo|
|7|Voz|Existe: chamada tela cheia, STT/TTS, interrupção por toque, testar voz; qualidade depende aparelho/provedor grátis|
|8|Imagens compreensão|Existe: visão grátis com reservas|
|9|Arquivos|Existe: PDF, DOCX, XLSX, PPTX, TXT/MD/CSV/JSON/código; DOC/XLS/PPT antigos ausentes|
|10|Pesquisa web|Parcial real: Wikipedia+DuckDuckGo com fontes; busca geral/notícias em tempo real depende serviço pago|
|11|Gerar imagem|Existe grátis Pollinations; editar/remover fundo/transparente ausentes|
|12|Gerar vídeo|Parcial: vídeo animado 5s no aparelho; texto→vídeo IA real depende provedor pago|
|13|Programação|Existe via modelos/agente programador; execução isolada de código ausente (segurança/custo)|
|14|Ferramentas|Parcial: pesquisa, arquivos, imagem, memória, projetos; calendário/e-mail dependem credenciais do usuário|
|15|Agentes|Existe como modos reais prompt/modelo (10 agentes); colaboração multiagente autônoma ausente|
|16|Personalidade|Existe: 9 estilos|
|17|Aprendizado|Parcial: feedback up/down contado no admin; sem treino automático (correto)|
|18|Segurança/LGPD|Parcial: auth Supabase, RLS, rate limit, headers, isolamento; política privacidade formal e exportação/exclusão total pendentes|
|19|Organização|Existe: conversas, projetos, memória, busca; favoritos/arquivos salvos ausentes|
|20|Planos|Existe: Pix manual + liberação admin 30d, Mercado Pago implementado desligado (adulto/chaves); preços atuais mantidos|
|21|Admin|Existe+: usuários, liberar plano, métricas requisições/erros/latência/feedback, status; custos provedor ausentes|
|22|Monitoramento|Parcial: health, métricas em memória, logs Render; alertas/backup automático externos|
|23|UX|Existe: escuro branco/preto, responsivo, animações, sem emoji; tema claro ausente (voto Igor escuro)|
|24|Notificações|Existe no site: toast + Notification do navegador opt-in; push/e-mail dependem serviço|
|25|Idiomas|Existe: auto + pt/en/es/fr/de/it na resposta|
|26|Acessibilidade|Parcial+: aria, foco visível, reduced-motion, letra grande; leitor de tela completo a validar no aparelho|
|27|Arquitetura|Existe modular server/agent/payments + Supabase + Render; monolito pequeno, evoluir por módulos|
|28|Banco|Existe Supabase: perfis, conversas, mensagens, memórias, projetos, planos, assinaturas, payment_events; feedback/notificações sem tabela (métricas memória/local)|
|29|Qualidade|Testes automatizados + verificação deploy; teste logado no celular do Igor é a prova final de voz|
|30|Objetivo final|Ecossistema funcional grátis em evolução; limites honestos acima|

Depende de credencial: SUPABASE_SERVICE_ROLE_KEY no Render (liberar plano), chaves Mercado Pago + adulto (pagamento automático).
Depende de serviço pago/externo: vídeo IA real, busca web geral em tempo real, voz realtime tipo ChatGPT, execução de código isolada, push.
