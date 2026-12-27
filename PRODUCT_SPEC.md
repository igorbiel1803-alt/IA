# IA Academy AI — Especificação do produto

Este documento reúne os requisitos confirmados pelo proprietário do projeto. "Planejado" não significa que a função já esteja implementada ou disponível em produção.

## 1. Produto e experiência
- Plataforma completa de inteligência artificial, não apenas um chatbot.
- Identidade, marca e nomes próprios.
- Respostas profissionais, compreensão de perguntas complexas e reconhecimento explícito de incerteza.
- Memória de longo prazo configurável e controlada pelo usuário; perfis separados por usuário; preferências aprendidas com transparência.
- Personalidades e estilos de resposta selecionáveis.
- Histórico organizado, retomada e pesquisa de conversas antigas.
- Página de apresentação independente: não solicitada.
- Respostas faladas por voz: não solicitadas; interpretação de mensagens de voz é desejada.

## 2. Design e navegação
- Direção visual futurista, tecnológica e luminosa.
- Tema claro, com branco, cinzas suaves e azul tecnológico; não usar tema escuro roxo/preto como padrão.
- Animações e transições suaves.
- Tela inicial com saudação, conversa, assistentes e atalhos.
- Menu lateral para conversas, projetos, assistentes, ferramentas, histórico e configurações.
- Logotipo e identidade visual próprios.
- Conversa profissional com mensagens organizadas, código, anexos e respostas estruturadas.
- Layout responsivo para celulares e tablets.
- Personalização de cores, tema, tamanho dos elementos e organização.
- Cartões individuais para ferramentas, com microinterações.
- Galeria de assistentes com ícone, nome, descrição e ação de iniciar.
- Painel de projetos recentes com status, data e ação de continuar.
- Central de notificações para projetos, tarefas, segurança e novidades.
- Indicadores visuais de processamento, pesquisa, execução e análise.
- Página Central de Ferramentas.
- Editor integrado para criar e editar sites, códigos e projetos, com pré-visualização ao vivo e áreas separadas para código, visualização e arquivos (a construir).

## 3. Ferramentas e multimídia
- Pesquisa na internet e informações atualizadas.
- Análise de imagens, PDFs, documentos Word e planilhas.
- Geração de imagens.
- Geração de vídeos a partir de texto e de imagem.
- Geração e edição de cenas e animações 3D.
- Resoluções de vídeo 4K e 8K quando o provedor e o fluxo de exportação suportarem. "8D" não é resolução de vídeo; a especificação adota 8K.
- Edição assistida de vídeo: cenas, efeitos, fundos e movimentos.
- Interpretação de mensagens de voz.
- Não há requisito confirmado para respostas faladas por voz.
- Ferramentas de programação, pesquisa, escrita, documentos, planilhas, dados e criação.
- Execução e teste de código em ambiente isolado e seguro.

## 4. Chat, modelos e planos
- Nome comercial do modelo básico: **Chat 5.6**. Este é um nome de produto da IA Academy AI, não uma afirmação sobre a identidade do modelo técnico conectado.
- Catálogo próprio de modelos com nomes exclusivos e níveis de capacidade.
- Planos gratuitos e pagos, com página comparativa.
- Planos superiores devem liberar capacidades, limites e ferramentas adicionais reais; não basta trocar o nome do modelo.
- Seletor de modelos e controles de uso por plano.
- Preços, limites e provedores devem ser definidos e validados antes de vender assinaturas.
- Pagamentos, direitos de acesso e cotas devem ser verificados no servidor, nunca apenas no navegador.

## 5. Agentes e engenharia
- Seleção de modelos conforme a tarefa.
- Roteador próprio para selecionar o modelo adequado.
- Integração com APIs de diferentes provedores.
- Fallback automático entre provedores: não solicitado.
- Assistentes especializados em programação, pesquisa, escrita e análise.
- Criação de novos assistentes e configuração pelo usuário.
- Avaliação de qualidade, identificação de contradições e verificação de informações duvidosas.
- Arquitetura modular e expansível.
- Integração com GitHub para repositórios autorizados.
- Publicação em Render/Vercel mediante autorização.
- Histórico de alterações e recuperação de versões.

## 6. Administração, segurança e conta
Os requisitos administrativos ainda precisam ser confirmados. Antes de ativar contas, planos pagos ou memória persistente, implementar autenticação, autorização por função, proteção de dados, logs de auditoria, exclusão de dados, confirmação de ações críticas e limites de uso no backend.

## 7. Estado de implementação conhecido
A versão examinada contém uma tela de chat, endpoints de chat e streaming, verificação de saúde do serviço e conexão com provedores compatíveis com API OpenAI. A interface desta branch apresenta a estrutura visual e os espaços previstos para as áreas do produto.

Os cartões de ferramentas, assistentes, projetos, editor, planos e recursos multimídia não devem ser apresentados como funcionais até que suas integrações e testes estejam concluídos. A assinatura e a cobrança ainda não estão ativadas. Nunca expor chaves de API no navegador ou no repositório.
