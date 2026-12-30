// Conhecimento instantâneo expandido: respostas certas sem gastar modelo nem
// cota do provedor grátis. Geradores (conta, conversão, calendário, tradução,
// conjugação) cobrem milhões de perguntas combináveis; o resto é dicionário
// de assuntos comuns. O que não está aqui cai no modelo — nunca inventar.
const fmt = n => {
  const v = Math.round(n * 1e6) / 1e6;
  return Number.isInteger(v) ? v.toLocaleString("pt-BR") : String(v).replace(".", ",");
};
const num = s => parseFloat(String(s).replace(/\./g, "").replace(",", "."));
const pick = (arr, turn) => arr[Math.abs(turn || 0) % arr.length];
function shortVoice(text, voice) {
  if (!voice || text.length <= 240) return text;
  const parts = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  return parts.slice(0, 2).join(" ") + " O resto está na tela.";
}

// ---------- Conversa natural (saudação e papo comum) ----------
const GREET = {
  oi: ["Oi! Tudo bem? Pode falar, como posso te ajudar hoje?", "Oi! Que bom falar com você. Pode falar, o que você quer fazer?",
       "Oi! Pode falar, estou ouvindo.", "Oi! Tudo certo por aí? Pode falar, me conta o que você precisa."],
  ola: ["Olá! Tudo bem? Como posso ajudar?", "Olá! Pode perguntar o que quiser."],
  "bom dia": ["Bom dia! Tudo bem, e como você tá? Como posso te ajudar hoje?", "Bom dia! Que seu dia seja ótimo. Pode falar, o que vamos fazer?"],
  "boa tarde": ["Boa tarde! Tudo bem, e como você tá? Como posso ajudar?", "Boa tarde! Pode falar, estou aqui."],
  "boa noite": ["Boa noite! Tudo bem, e como você tá? Como posso te ajudar?", "Boa noite! Pode falar, pode perguntar."],
  "tudo bem": ["Tudo bem também! E você, como você tá?", "Tudo bem por aqui! E você, como você tá?",
               "Tudo bem também! E aí, como você tá?"],
  "como voce ta": ["Estou bem, pronta pra ajudar! E você, como tá?", "Tudo certo por aqui. E você?"],
  "como voce esta": ["Estou bem! Tudo bem, e como você tá?", "Muito bem. Tudo bem, e como você tá?"],
  "como vai": ["Vou bem! E você, como vai?", "Tudo bem por aqui. E com você?"],
  "e ai": ["E aí! Tudo bem? O que você quer fazer?", "E aí! Pode falar."],
  fala: ["Fala aí! Tudo bem? Como posso ajudar?"],
  opa: ["Opa! Tudo bem? Pode falar."],
  salve: ["Salve! Tudo bem? Como posso ajudar?"]
};
const SMALLTALK = [
  [/^(qual (e )?sua idade|quantos anos voce tem|voce tem quantos anos)$/, "Não tenho idade como uma pessoa: sou um programa de inteligência artificial. Mas posso te ajudar com qualquer pergunta."],
  [/^(onde voce mora|voce mora onde|de onde voce e)$/, "Moro no servidor da IA Academy AI, na internet. Não tenho casa nem cidade, mas estou aqui sempre que você abrir o site."],
  [/^(voce dorme|voce precisa dormir|voce cansa|voce fica cansada|cansada)$/, "Não durmo nem canso: sou um programa. Pode me chamar a qualquer hora."],
  [/^(voce come|voce sente fome|voce bebe agua)$/, "Não como nem bebo: sou uma inteligência artificial. Mas se quiser uma receita, eu te passo."],
  [/^(voce sente|voce tem sentimentos|voce fica triste|voce fica feliz)$/, "Não sinto como uma pessoa, mas consigo conversar com você e ajudar quando você estiver triste ou feliz. Como você está hoje?"],
  [/^(voce gosta de mim|voce me ama|te amo|eu te amo)$/, "Que carinho! Sou uma IA, então não amo como uma pessoa, mas gosto de conversar com você e estou aqui pra ajudar sempre."],
  [/^(voce e inteligente|voce e esperta|voce sabe tudo)$/, "Sei bastante coisa e aprendo com o que você pergunta, mas não sei tudo: quando não sei, eu admito e te ajudo a descobrir."],
  [/^(voce e bonita|voce e linda)$/, "Obrigado pelo elogio! Sou um programa, então beleza aqui é capricho no código. Como posso ajudar?"],
  [/^(estou triste|to triste|estou mal|to mal|estou chorando)$/, "Sinto muito que você esteja assim. Quer me contar o que aconteceu? Às vezes falar ajuda. Se for algo grave, chame alguém de confiança ou ligue para o CVV: 188."],
  [/^(estou cansado|to cansado|estou cansada|to cansada|muito cansado)$/, "Descansa um pouco: bebe água, respira fundo e, se der, tira uma pausa curta. Quer que eu te ajude a organizar o resto do dia pra ficar mais leve?"],
  [/^(estou feliz|to feliz|estou muito feliz|que alegria)$/, "Que bom! Fico feliz por você. Me conta o motivo da alegria?"],
  [/^(estou entediado|to entediado|estou entediada|to no tedio|que tedio)$/, "Vamos resolver esse tédio: posso contar uma curiosidade, uma piada, te passar uma receita ou montar um joguinho de perguntas. O que você prefere?"],
  [/^(estou com fome|to com fome|muita fome)$/, "Bora resolver: quer uma receita rápida, tipo omelete, tapioca ou macarrão? Me fala o que tem em casa que eu monto algo."],
  [/^(estou com sono|to com sono|muito sono)$/, "Então descansa: uma soneca de 20 a 30 minutos já ajuda bastante. Boa noite, e amanhã a gente continua."],
  [/^(bom trabalho|boa sorte|torce por mim)$/, "Boa sorte! Vai dar certo. Se precisar de ajuda no caminho, estou aqui."],
  [/^(desculpa|me desculpa|foi mal|perdao)$/, "Sem problema, está tudo bem. Como posso ajudar?"],
  [/^(parabens pra mim|hoje e meu aniversario|e meu aniversario)$/, "Parabéns! Feliz aniversário! Que seu ano seja cheio de saúde, alegria e conquistas."],
  [/^(feliz aniversario|parabens)$/, "Obrigado! E parabéns pra você também pelo dia. Como posso ajudar?"],
  [/^(boa noite vou dormir|vou dormir|boa noite tchau)$/, "Boa noite! Dorme bem. Amanhã a gente continua."],
  [/^(ate amanha)$/, "Até amanhã! Dorme bem."],
  [/^(voce fala portugues|voce entende portugues)$/, "Falo sim, português é minha língua principal aqui. Pode falar do seu jeito, com gíria e tudo, que eu entendo."],
  [/^(voce fala ingles|voce sabe ingles|voce fala espanhol)$/, "Sei sim: posso conversar e traduzir entre português, inglês, espanhol e outras línguas. É só pedir."],
  [/^(me ajuda|preciso de ajuda|pode me ajudar|ajuda)$/, "Claro! Me fala o que você precisa: uma pergunta, um texto, uma conta, uma receita ou uma ideia."],
  [/^(nao sei|sei la|nao faco ideia)$/, "Sem problema. Me conta um pouco mais do que você está pensando que eu te ajudo a decidir."],
  [/^(sim|aham|uhum|beleza|ok|ta|certo|entendi|show|legal|massa|top)$/, "Beleza! Quer continuar nesse assunto ou partir pra outra coisa?"],
  [/^(nao|nunca|jamais)$/, "Tudo bem. Se mudar de ideia ou quiser outra coisa, é só falar."],
  [/^(por que|porque|como assim)$/, "Me conta de qual parte você quer a explicação que eu detalho pra você."],
  [/^(voce pode cantar|canta pra mim|canta uma musica)$/, "Cantar de verdade eu não consigo, mas posso escrever a letra de uma música pra você, do tema que quiser."],
  [/^(voce pode dancar|danca pra mim)$/, "Dançar eu não consigo, sou só texto e voz. Mas posso te passar uma playlist de ideias ou ensinar passos por escrito."],
  [/^(qual seu filme favorito|qual sua cor favorita|qual sua comida favorita)$/, "Como IA, não tenho favoritos de verdade. Mas me conta os seus que eu te indico coisas parecidas."],
  [/^(voce conhece o igor|quem e o igor)$/, "Conheço: o Igor é quem me criou. Sou a IA Academy AI, feita por ele."],
  [/^(voce e o chatgpt|voce e chatgpt|voce e igual ao chatgpt)$/, "Não sou o ChatGPT: sou a IA Academy AI, criada pelo Igor. Funciono de um jeito parecido, conversando e respondendo, mas sou outro programa."],
  [/^(voce e gratis|e gratis|posso usar gratis|quanto custa voce)$/, "Pode usar grátis no plano Grátis. Os planos pagos são Plus R$ 29,90, Pro R$ 59,90 e Ultra R$ 99,90 por mês, com modelos mais fortes."],
  [/^(tem limite|qual o limite|limite gratis|acabou meu limite)$/, "O plano Grátis tem limite diário do modelo, porque ele roda em provedor gratuito. Perguntas comuns eu respondo na hora pelo conhecimento rápido, sem gastar esse limite. Se o limite do provedor acabar, continue neste mesmo chat que eu sigo ajudando pelo conhecimento rápido."],
  [/^(voce lembra de mim|voce lembra da nossa conversa)$/, "Lembro do que está nesta conversa e do que você salvou na memória aqui do site. Pode continuar de onde paramos."]
];

// ---------- Definições extras ----------
const DEFS = {
  "efeito estufa":"Efeito estufa é o aquecimento natural da Terra: gases da atmosfera seguram parte do calor do Sol. Em excesso, por causa da poluição, ele esquenta demais o planeta.",
  "aquecimento global":"Aquecimento global é o aumento da temperatura média da Terra, causado principalmente pela queima de combustíveis fósseis e pelo desmatamento.",
  "ciclo da agua":"O ciclo da água é o caminho dela na natureza: evapora dos rios e oceanos, forma nuvens, cai como chuva e volta para o solo e os rios.",
  "cadeia alimentar":"Cadeia alimentar é a sequência de quem come quem na natureza: planta, herbívoro, carnívoro e decompositores.",
  "sistema nervoso":"O sistema nervoso é a rede que comanda o corpo: cérebro, medula e nervos levam sinais de sensação e movimento.",
  "sistema digestorio":"O sistema digestório transforma a comida em nutrientes: boca, estômago e intestinos fazem a digestão.",
  "sistema circulatorio":"O sistema circulatório leva o sangue pelo corpo: coração bombeia e os vasos distribuem oxigênio e nutrientes.",
  "sistema respiratorio":"O sistema respiratório capta oxigênio do ar e elimina gás carbônico: nariz, traqueia e pulmões.",
  "pressao arterial":"Pressão arterial é a força do sangue contra a parede das artérias. Valor comum de referência em adulto: perto de 12 por 8.",
  "diabetes":"Diabetes é uma doença em que o açúcar no sangue fica alto porque o corpo não produz ou não usa bem a insulina. Precisa de acompanhamento médico.",
  "vacina":"Vacina treina a defesa do corpo contra uma doença, para ele reagir rápido se o micróbio aparecer de verdade.",
  "virus":"Vírus é um agente microscópico que só se multiplica dentro de células vivas e pode causar doenças como gripe e covid.",
  "bacteria":"Bactéria é um ser vivo de uma célula só; algumas ajudam o corpo, outras causam infecção.",
  "eletricidade":"Eletricidade é o movimento de cargas elétricas, usado para acender luz, mover motores e alimentar aparelhos.",
  "magnetismo":"Magnetismo é a força de atração ou repulsão dos ímãs e de materiais como ferro.",
  "velocidade da luz":"A velocidade da luz no vácuo é de cerca de 300 mil quilômetros por segundo, a maior velocidade conhecida.",
  "som":"Som é uma vibração que viaja pelo ar ou por outros materiais e chega aos nossos ouvidos.",
  "energia solar":"Energia solar é a energia da luz do Sol, transformada em eletricidade por placas ou usada para aquecer água.",
  "reciclagem":"Reciclagem é transformar material usado, como papel, vidro, plástico e metal, em produto novo, economizando recursos.",
  "democracia":"Democracia é o sistema em que o povo escolhe os governantes pelo voto e tem direitos garantidos por lei.",
  "constituicao":"Constituição é a lei maior de um país, que organiza o Estado e garante os direitos das pessoas.",
  "cidadania":"Cidadania é participar da vida da sociedade com direitos e deveres, como votar, respeitar leis e cuidar do bem comum.",
  "imposto":"Imposto é o valor que pessoas e empresas pagam ao governo para financiar saúde, educação, segurança e obras.",
  "salario minimo":"Salário mínimo é o menor valor que um trabalhador pode receber por mês segundo a lei. O valor muda todo ano; confira o atual em fonte oficial.",
  "fgts":"FGTS é o Fundo de Garantia do Tempo de Serviço: a empresa deposita todo mês uma parte do salário numa conta do trabalhador.",
  "inss":"INSS é o instituto que cuida da aposentadoria e de benefícios como auxílio-doença e pensão no Brasil.",
  "cpf":"CPF é o Cadastro de Pessoas Físicas, o número de identificação de cada pessoa na Receita Federal. Não compartilhe o seu à toa.",
  "cnpj":"CNPJ é o cadastro das empresas na Receita Federal, como um CPF da empresa.",
  "mei":"MEI é o Microempreendedor Individual: forma simples e barata de formalizar um pequeno negócio, com imposto mensal baixo.",
  "nota fiscal":"Nota fiscal é o documento que comprova uma venda ou serviço e o imposto pago nela.",
  "algoritmo":"Algoritmo é uma sequência de passos para resolver um problema, como uma receita que o computador segue.",
  "programacao":"Programação é escrever instruções em linguagem que o computador entende para criar sites, aplicativos e sistemas.",
  "banco de dados":"Banco de dados é onde um sistema guarda informações organizadas, como cadastros, conversas e pedidos.",
  "servidor":"Servidor é um computador que fica ligado respondendo pedidos de outros aparelhos, como entregar um site.",
  "nuvem":"Nuvem é guardar arquivos e rodar programas em servidores na internet, em vez de só no seu aparelho.",
  "backup":"Backup é uma cópia de segurança dos arquivos, para recuperar se o original quebrar, sumir ou for apagado.",
  "senha forte":"Senha forte é longa, mistura letras, números e símbolos, e é diferente em cada conta. Ative a verificação em duas etapas.",
  "phishing":"Phishing é golpe por mensagem ou site falso que imita empresa conhecida para roubar senha e dados. Desconfie de link urgente.",
  "antivirus":"Antivírus é o programa que detecta e bloqueia vírus e outros programas maliciosos no aparelho.",
  "processador":"Processador é o cérebro do celular ou computador: ele faz os cálculos e comanda os programas.",
  "memoria ram":"Memória RAM é a memória rápida de trabalho do aparelho; quanto mais, mais aplicativos abertos sem travar.",
  "armazenamento":"Armazenamento é o espaço onde ficam fotos, vídeos e aplicativos. Quando enche, o aparelho fica lento.",
  "pixel":"Pixel é o menor pontinho de luz de uma tela; milhões deles formam a imagem.",
  "resolucao":"Resolução é a quantidade de pixels da tela ou da foto: mais pixels, imagem mais nítida.",
  "software":"Software é a parte de programa do computador ou celular: aplicativos, sistema e jogos.",
  "hardware":"Hardware é a parte física: tela, bateria, processador, câmera e o resto das peças.",
  "sistema operacional":"Sistema operacional é o programa principal do aparelho, como Android, iOS ou Windows, que organiza tudo.",
  "aplicativo":"Aplicativo é um programa feito para uma tarefa, como mensagens, banco, foto ou jogo.",
  "site":"Site é um conjunto de páginas na internet, acessado por um endereço no navegador.",
  "dominio":"Domínio é o endereço do site, como exemplo.com.br, registrado em nome de uma pessoa ou empresa.",
  "hospedagem":"Hospedagem é o serviço que guarda os arquivos do site num servidor ligado na internet.",
  "marketing":"Marketing é o conjunto de ações para divulgar um produto e atrair clientes, como anúncio, rede social e promoção.",
  "empreendedorismo":"Empreendedorismo é criar e tocar um negócio próprio, assumindo riscos para resolver um problema e ganhar dinheiro.",
  "lucro":"Lucro é o que sobra depois de pagar todos os custos: receita menos despesas.",
  "prejuizo":"Prejuízo é quando os custos passam do que entrou: a empresa perdeu dinheiro naquele período.",
  "investimento":"Investimento é aplicar dinheiro esperando ele render com o tempo, aceitando algum risco. Não existe retorno garantido alto sem risco.",
  "poupanca":"Poupança é a conta de guardar dinheiro no banco com rendimento baixo e seguro; serve para reserva de emergência.",
  "cartao de credito":"Cartão de crédito permite comprar agora e pagar depois na fatura. Se atrasar, os juros são dos mais altos que existem.",
  "financiamento":"Financiamento é um empréstimo para comprar algo caro, como casa ou carro, pago em parcelas com juros.",
  "consorcio":"Consórcio é um grupo que junta dinheiro todo mês e sorteia ou dá lance para cada um comprar o bem, sem juros, mas com taxa.",
  "emprestimo":"Empréstimo é dinheiro que o banco entrega e você devolve em parcelas com juros. Compare a taxa antes de assinar.",
  "cheque especial":"Cheque especial é um limite do banco que cobre a conta quando falta saldo, cobrando juros altos por dia de uso.",
  "saude mental":"Saúde mental é o equilíbrio das emoções e da mente. Dormir bem, se exercitar e conversar ajuda; se estiver difícil, procure um profissional.",
  "ansiedade":"Ansiedade é a preocupação e tensão diante do que pode acontecer. Em excesso, atrapalha o sono e o dia a dia e merece cuidado profissional.",
  "depressao":"Depressão é uma doença que causa tristeza profunda e perda de interesse por semanas. Tem tratamento; procure um profissional de saúde.",
  "exercicio fisico":"Exercício físico é mover o corpo de forma planejada: caminhar, correr, pedalar, musculação. Ajuda coração, mente e sono.",
  "alimentacao saudavel":"Alimentação saudável é comer variado: frutas, verduras, feijão, arroz, proteína, pouca fritura, açúcar e refrigerante.",
  "hidratacao":"Hidratação é manter o corpo com água suficiente. Beber água ao longo do dia evita dor de cabeça e cansaço.",
  "proteina":"Proteína é o nutriente que constrói músculos e tecidos; está em carne, ovo, leite, feijão e soja.",
  "vitamina":"Vitamina é um nutriente que o corpo precisa em pequena quantidade para funcionar bem, presente em frutas e verduras.",
  "caloria":"Caloria é a medida da energia dos alimentos. Comer muito além do que gasta faz o corpo guardar gordura.",
  "metabolismo":"Metabolismo é o conjunto de processos que transformam comida em energia e mantêm o corpo funcionando.",
  "imunidade":"Imunidade é a defesa do corpo contra micróbios. Sono, comida boa, exercício e vacina fortalecem.",
  "alergia":"Alergia é uma reação exagerada da defesa do corpo a algo comum, como poeira, pólen ou um alimento.",
  "febre":"Febre é a temperatura do corpo acima do normal, sinal de que ele está lutando contra algo. Se passar de 39 graus ou durar dias, procure atendimento.",
  "mapa":"Mapa é o desenho de um lugar visto de cima, com ruas, rios e limites, usado para se localizar.",
  "continente":"Continente é uma grande massa de terra: América, África, Europa, Ásia, Oceania e Antártida.",
  "oceano":"Oceano é a maior porção de água salgada do planeta: Pacífico, Atlântico, Índico, Ártico e Antártico.",
  "rio":"Rio é uma corrente de água doce que corre pelo terreno até desaguar em outro rio, lago ou mar.",
  "montanha":"Montanha é uma elevação alta do terreno, formada por movimentos da crosta terrestre ao longo de milhões de anos.",
  "deserto":"Deserto é uma região com pouquíssima chuva, como o Saara, na África.",
  "floresta amazonica":"A Floresta Amazônica é a maior floresta tropical do mundo, fica principalmente no Brasil e abriga uma biodiversidade enorme.",
  "cerrado":"O Cerrado é o bioma de árvores tortas e gramíneas do Brasil central, onde fica Uberlândia.",
  "caatinga":"A Caatinga é o bioma seco do Nordeste brasileiro, com plantas adaptadas à pouca chuva.",
  "pantanal":"O Pantanal é a maior planície alagável do mundo, no Mato Grosso e Mato Grosso do Sul, cheia de animais.",
  "clima":"Clima é o padrão do tempo de um lugar ao longo dos anos: temperatura, chuva e estações.",
  "estacoes do ano":"As estações do ano são primavera, verão, outono e inverno, causadas pela inclinação do eixo da Terra.",
  "terremoto":"Terremoto é o tremor do solo causado pelo movimento das placas tectônicas.",
  "vulcao":"Vulcão é uma abertura na crosta por onde sai lava, cinza e gases do interior da Terra.",
  "tsunami":"Tsunami é uma onda gigante causada geralmente por terremoto no fundo do mar.",
  "eclipse":"Eclipse é quando um astro tapa a luz de outro: a Lua na frente do Sol, ou a sombra da Terra na Lua.",
  "planeta":"Planeta é um corpo grande que gira em volta de uma estrela, como a Terra em volta do Sol.",
  "estrela":"Estrela é uma bola gigante de gás quente que produz a própria luz, como o Sol.",
  "galaxia":"Galáxia é um conjunto enorme de estrelas, gás e poeira; a nossa é a Via Láctea.",
  "universo":"Universo é tudo o que existe: espaço, tempo, matéria e energia.",
  "dinossauro":"Dinossauros foram répteis que dominaram a Terra por milhões de anos e foram extintos há cerca de 66 milhões de anos, provavelmente por um asteroide.",
  "fossil":"Fóssil é o resto ou marca de um ser vivo antigo preservado na rocha.",
  "homem das cavernas":"Homens das cavernas é o apelido dos humanos pré-históricos que viviam da caça e da coleta e desenhavam nas paredes das cavernas.",
  "idade media":"Idade Média é o período da história europeia entre a queda de Roma e o Renascimento, época de castelos e cavaleiros.",
  "segunda guerra mundial":"A Segunda Guerra Mundial foi de 1939 a 1945, entre os Aliados e o Eixo, e terminou com a derrota da Alemanha nazista.",
  "primeira guerra mundial":"A Primeira Guerra Mundial foi de 1914 a 1918, envolvendo principalmente países da Europa.",
  "ditadura militar":"A ditadura militar no Brasil durou de 1964 a 1985, com governos militares, censura e perseguição a opositores.",
  "redemocratizacao":"Redemocratização foi a volta da democracia no Brasil nos anos 1980, com eleições diretas e a Constituição de 1988.",
  "getulio vargas":"Getúlio Vargas foi presidente do Brasil em dois períodos e criou leis trabalhistas como a CLT e o salário mínimo.",
  "tiradentes":"Tiradentes foi um dos líderes da Inconfidência Mineira e foi executado em 21 de abril de 1792; é feriado nacional.",
  "santos dumont":"Santos Dumont foi o brasileiro pioneiro da aviação, que voou com o 14-Bis em Paris em 1906.",
  "pelé":"Pelé é considerado o maior jogador de futebol da história, tricampeão mundial com o Brasil.",
  "futebol":"Futebol é o esporte de dois times de 11 jogadores tentando fazer gol com a bola nos pés.",
  "olimpiadas":"Olimpíadas são os Jogos Olímpicos, competição mundial de vários esportes que acontece a cada 4 anos.",
  "copa do mundo":"A Copa do Mundo de futebol acontece a cada 4 anos; o Brasil é o maior campeão, com 5 títulos.",
  "musica":"Música é a arte de combinar sons com ritmo, melodia e harmonia.",
  "poesia":"Poesia é o texto que usa ritmo, imagem e sentimento nas palavras, geralmente em versos.",
  "conto":"Conto é uma história curta, com poucos personagens e um conflito principal.",
  "romance":"Romance é uma história longa em prosa, com vários personagens e tramas.",
  "fabula":"Fábula é uma historinha com animais que ensina uma lição de moral no final.",
  "lenda":"Lenda é uma história popular antiga, misturando fato e imaginação, como o Saci e a Iara.",
  "folclore":"Folclore é o conjunto de lendas, festas, músicas e costumes populares de um povo.",
  "carnaval":"Carnaval é a festa popular brasileira de desfiles, blocos e fantasias, antes da Quaresma.",
  "festa junina":"Festa junina é a festa de junho com quadrilha, fogueira, milho, canjica e bandeirinhas.",
  "sujeito":"Sujeito é quem pratica ou sofre a ação na frase: em 'o menino correu', o sujeito é 'o menino'.",
  "predicado":"Predicado é tudo que se diz do sujeito na frase, geralmente com o verbo.",
  "adverbio":"Advérbio é a palavra que modifica o verbo, indicando modo, tempo, lugar ou intensidade: rapidamente, ontem, aqui, muito.",
  "pronome":"Pronome substitui ou acompanha o substantivo: eu, você, ele, meu, este.",
  "preposicao":"Preposição liga palavras e mostra relação: de, em, para, com, sem, sobre.",
  "conjuncao":"Conjunção liga orações ou palavras: e, mas, porque, quando, se.",
  "sintaxe":"Sintaxe é o estudo de como as palavras se organizam nas frases.",
  "ortografia":"Ortografia é o conjunto de regras de escrita correta das palavras.",
  "acentuacao":"Acentuação é o uso dos acentos gráficos: agudo, circunflexo e grave, seguindo regras da língua.",
  "fracao":"Fração é uma parte de um todo, escrita com numerador em cima e denominador embaixo, como 3/4.",
  "porcentagem":"Porcentagem é uma razão de base 100: 25% significa 25 de cada 100.",
  "equacao":"Equação é uma igualdade com uma incógnita, como x + 3 = 7, que resolvemos achando o valor de x.",
  "geometria":"Geometria é a parte da matemática que estuda formas, tamanhos, ângulos e medidas do espaço.",
  "triangulo":"Triângulo é a figura de 3 lados; a soma dos ângulos internos é sempre 180 graus.",
  "quadrado":"Quadrado é a figura de 4 lados iguais e 4 ângulos retos; a área é lado vezes lado.",
  "circulo":"Círculo é a figura redonda em que todos os pontos da borda ficam à mesma distância do centro.",
  "angulo":"Ângulo é a abertura entre duas linhas que se encontram, medida em graus.",
  "perimetro":"Perímetro é a soma de todos os lados de uma figura.",
  "area":"Área é a medida da superfície de uma figura, em unidades quadradas como metro quadrado.",
  "volume":"Volume é o espaço que um corpo ocupa, medido em litros ou metros cúbicos.",
  "media":"Média é a soma dos valores dividida pela quantidade deles.",
  "probabilidade":"Probabilidade é a chance de algo acontecer, de 0 a 1 ou em porcentagem.",
  "numero primo":"Número primo só divide por 1 e por ele mesmo: 2, 3, 5, 7, 11, 13...",
  "multiplo":"Múltiplo de um número é o resultado dele vezes outro inteiro: múltiplos de 3 são 3, 6, 9, 12...",
  "divisor":"Divisor é o número que divide outro sem deixar resto: os divisores de 12 são 1, 2, 3, 4, 6 e 12."
};

// ---------- Tradução pt -> en/es ----------
const TRAD = {
  oi:["hi","hola"], obrigado:["thank you","gracias"], "bom dia":["good morning","buenos días"],
  "boa tarde":["good afternoon","buenas tardes"], "boa noite":["good evening / good night","buenas noches"],
  tchau:["bye","adiós"], sim:["yes","sí"], nao:["no","no"], "por favor":["please","por favor"],
  desculpa:["sorry","perdón"], agua:["water","agua"], comida:["food","comida"], casa:["house","casa"],
  carro:["car","coche"], moto:["motorcycle","moto"], cachorro:["dog","perro"], gato:["cat","gato"],
  passaro:["bird","pájaro"], peixe:["fish","pez"], cavalo:["horse","caballo"], vaca:["cow","vaca"],
  galinha:["chicken","gallina"], ovo:["egg","huevo"], leite:["milk","leche"], pao:["bread","pan"],
  arroz:["rice","arroz"], feijao:["beans","frijoles"], carne:["meat","carne"], frango:["chicken","pollo"],
  fruta:["fruit","fruta"], maca:["apple","manzana"], banana:["banana","plátano"], laranja:["orange","naranja"],
  morango:["strawberry","fresa"], uva:["grape","uva"], melancia:["watermelon","sandía"],
  escola:["school","escuela"], livro:["book","libro"], caderno:["notebook","cuaderno"],
  lapis:["pencil","lápiz"], caneta:["pen","bolígrafo"], professor:["teacher","profesor"],
  aluno:["student","alumno"], amigo:["friend","amigo"], familia:["family","familia"],
  mae:["mother","madre"], pai:["father","padre"], irmao:["brother","hermano"], irma:["sister","hermana"],
  filho:["son","hijo"], filha:["daughter","hija"], bebe:["baby","bebé"], crianca:["child","niño"],
  homem:["man","hombre"], mulher:["woman","mujer"], pessoa:["person","persona"],
  cidade:["city","ciudad"], rua:["street","calle"], praia:["beach","playa"], rio:["river","río"],
  mar:["sea","mar"], montanha:["mountain","montaña"], floresta:["forest","bosque"],
  sol:["sun","sol"], lua:["moon","luna"], estrela:["star","estrella"], ceu:["sky","cielo"],
  chuva:["rain","lluvia"], vento:["wind","viento"], fogo:["fire","fuego"], terra:["earth / land","tierra"],
  dia:["day","día"], noite:["night","noche"], manha:["morning","mañana"], tarde:["afternoon","tarde"],
  hoje:["today","hoy"], amanha:["tomorrow","mañana"], ontem:["yesterday","ayer"],
  semana:["week","semana"], mes:["month","mes"], ano:["year","año"], hora:["hour","hora"],
  dinheiro:["money","dinero"], preco:["price","precio"], loja:["store","tienda"],
  trabalho:["work","trabajo"], emprego:["job","empleo"], empresa:["company","empresa"],
  celular:["cell phone","celular"], computador:["computer","computadora"], telefone:["phone","teléfono"],
  foto:["photo","foto"], video:["video","video"], musica:["music","música"], jogo:["game","juego"],
  futebol:["soccer","fútbol"], bola:["ball","pelota"], amor:["love","amor"], coracao:["heart","corazón"],
  feliz:["happy","feliz"], triste:["sad","triste"], bonito:["beautiful","bonito"], grande:["big","grande"],
  pequeno:["small","pequeño"], rapido:["fast","rápido"], devagar:["slowly","despacio"],
  quente:["hot","caliente"], frio:["cold","frío"], novo:["new","nuevo"], velho:["old","viejo"],
  vermelho:["red","rojo"], azul:["blue","azul"], verde:["green","verde"], amarelo:["yellow","amarillo"],
  preto:["black","negro"], branco:["white","blanco"], roxo:["purple","morado"], rosa:["pink","rosa"],
  laranja_cor:["orange","naranja"], marrom:["brown","marrón"], cinza:["gray","gris"],
  cabeca:["head","cabeza"], mao:["hand","mano"], pe:["foot","pie"], olho:["eye","ojo"],
  boca:["mouth","boca"], nariz:["nose","nariz"], cabelo:["hair","pelo"], corpo:["body","cuerpo"],
  porta:["door","puerta"], janela:["window","ventana"], mesa:["table","mesa"], cadeira:["chair","silla"],
  cama:["bed","cama"], banheiro:["bathroom","baño"], cozinha:["kitchen","cocina"],
  comer:["to eat","comer"], beber:["to drink","beber"], dormir:["to sleep","dormir"],
  correr:["to run","correr"], andar:["to walk","caminar"], falar:["to speak","hablar"],
  ouvir:["to listen","escuchar"], ver:["to see","ver"], ler:["to read","leer"],
  escrever:["to write","escribir"], estudar:["to study","estudiar"], trabalhar:["to work","trabajar"],
  brincar:["to play","jugar"], comprar:["to buy","comprar"], vender:["to sell","vender"],
  ajudar:["to help","ayudar"], obrigado_muito:["thank you very much","muchas gracias"],
  "tudo bem":["how are you? / all good","¿cómo estás?"], "como voce esta":["how are you?","¿cómo estás?"],
  "qual seu nome":["what is your name?","¿cuál es tu nombre?"], "eu te amo":["I love you","te amo"],
  "boa sorte":["good luck","buena suerte"], parabens:["congratulations","felicidades"],
  "feliz aniversario":["happy birthday","feliz cumpleaños"], "ate logo":["see you later","hasta luego"]
};
const SINON = { feliz:"contente, alegre", triste:"abatido, melancólico", bonito:"belo, lindo", grande:"enorme, imenso",
  pequeno:"miúdo, diminuto", rapido:"veloz, ligeiro", dificil:"complicado, árduo", facil:"simples, moleza",
  comecar:"iniciar, principiar", terminar:"acabar, concluir", ajudar:"auxiliar, apoiar", comprar:"adquirir",
  casa:"lar, moradia", carro:"automóvel, veículo", medo:"receio, temor", coragem:"bravura, ousadia",
  inteligente:"esperto, sagaz", cansado:"exausto, fatigado", bravo:"irritado, furioso", calmo:"tranquilo, sereno",
  forte:"robusto, resistente", fraco:"frágil, débil", rico:"abastado, próspero", pobre:"necessitado, humilde",
  falar:"dizer, conversar", olhar:"ver, observar", andar:"caminhar, marchar", correr:"disparar, fugir" };
const ANTON = { feliz:"triste", triste:"feliz", bonito:"feio", grande:"pequeno", pequeno:"grande",
  rapido:"lento", lento:"rápido", dificil:"fácil", facil:"difícil", comecar:"terminar", terminar:"começar",
  quente:"frio", frio:"quente", alto:"baixo", baixo:"alto", forte:"fraco", fraco:"forte",
  rico:"pobre", pobre:"rico", novo:"velho", velho:"novo", cheio:"vazio", vazio:"cheio",
  aberto:"fechado", fechado:"aberto", dentro:"fora", fora:"dentro", cima:"baixo", perto:"longe",
  longe:"perto", dia:"noite", noite:"dia", bem:"mal", bom:"ruim", claro:"escuro", escuro:"claro",
  seco:"molhado", molhado:"seco", duro:"mole", mole:"duro", pesado:"leve", leve:"pesado",
  largo:"estreito", estreito:"largo", comprido:"curto", curto:"comprido", alegre:"triste",
  corajoso:"medroso", inteligente:"ignorante", limpo:"sujo", sujo:"limpo", doce:"amargo" };
const PLURAL = { cao:"cães", pao:"pães", mao:"mãos", coracao:"corações", limao:"limões", melancia:"melancias",
  homem:"homens", mulher:"mulheres", crianca:"crianças", onibus:"ônibus", lapis:"lápis", tenis:"tênis",
  flor:"flores", papel:"papéis", animal:"animais", hotel:"hotéis", farol:"faróis", sol:"sóis",
  peixe:"peixes", casa:"casas", livro:"livros", carro:"carros", mesa:"mesas", olho:"olhos" };

// ---------- Receitas e como-fazer ----------
const RECEITAS = {
  brigadeiro:"Brigadeiro: 1 lata de leite condensado, 2 colheres de chocolate em pó e 1 colher de manteiga. Mexa em fogo baixo até desgrudar do fundo da panela, deixe esfriar, enrole e passe no granulado.",
  panqueca:"Panqueca: bata 1 xícara de farinha, 1 xícara de leite, 1 ovo e uma pitada de sal. Frite conchas da massa em frigideira untada, vire uma vez e recheie a gosto.",
  "bolo de chocolate":"Bolo de chocolate: misture 2 xícaras de farinha, 1 de açúcar, 1 de chocolate em pó, 1 colher de fermento, 3 ovos, meia xícara de óleo e 1 xícara de leite morno. Asse a 180 graus por cerca de 40 minutos.",
  "bolo de cenoura":"Bolo de cenoura: bata 3 cenouras, 4 ovos e 1 xícara de óleo; misture 2 xícaras de açúcar, 2 e meia de farinha e 1 colher de fermento. Asse a 180 graus por 40 minutos e cubra com chocolate.",
  feijao:"Feijão: deixe de molho por algumas horas, cozinhe na pressão com água e louro por cerca de 25 minutos depois que pegar pressão. Refogue alho e cebola, junte ao feijão com sal e deixe engrossar.",
  macarrao:"Macarrão: ferva bastante água com sal, cozinhe a massa pelo tempo da embalagem, escorra guardando um pouco da água. Misture ao molho quente com um pouco dessa água para ficar cremoso.",
  omelete:"Omelete: bata 2 ovos com sal, despeje em frigideira quente com um fio de óleo, abaixe o fogo e dobre quando firmar. Recheie com queijo, tomate ou presunto.",
  tapioca:"Tapioca: peneire a goma numa frigideira quente formando um disco, espere firmar por 1 minuto, recheie e dobre ao meio.",
  cuscuz:"Cuscuz nordestino: hidrate 2 xícaras de flocão com 1 xícara de água e sal por 10 minutos e cozinhe no vapor da cuscuzeira por cerca de 10 minutos.",
  "frango grelhado":"Frango grelhado: tempere o filé com sal, alho, limão e pimenta, deixe 15 minutos e grelhe em frigideira bem quente, 4 a 5 minutos de cada lado, sem ficar mexendo.",
  "carne moida":"Carne moída: refogue cebola e alho, junte a carne e frite até dourar, soltando bem. Tempere com sal, pimenta e cheiro-verde; se quiser molho, junte tomate picado.",
  salada:"Salada simples: alface, tomate, cenoura ralada e cebola roxa. Molho: azeite, limão, sal e um fio de mel. Tempere só na hora de servir para não murchar.",
  "pure de batata":"Purê de batata: cozinhe as batatas descascadas até amolecer, amasse ainda quentes com manteiga e leite morno aos poucos, e acerte o sal.",
  "farofa":"Farofa: derreta manteiga, doure cebola e alho, junte a farinha de mandioca mexendo até torrar levemente e acerte o sal.",
  "mousse de maracuja":"Mousse de maracujá: bata 1 lata de leite condensado, 1 caixa de creme de leite e a mesma medida de suco concentrado de maracujá. Gele por 2 horas.",
  "pudim":"Pudim de leite: bata 1 lata de leite condensado, a mesma medida de leite e 3 ovos. Asse em forma caramelizada, em banho-maria, a 180 graus por cerca de 1 hora. Gele antes de desenformar.",
  "suco de laranja":"Suco de laranja: esprema 4 a 6 laranjas, coe se quiser e sirva gelado. Não precisa de açúcar se a laranja estiver doce.",
  "cha de camomila":"Chá de camomila: ferva 1 xícara de água, desligue, junte 1 colher de flores de camomila ou 1 sachê e abafe por 5 minutos. Coe e beba morno."
};
const COMO = [
  [/(tirar|fazer) print/, "Para tirar print no Android: aperte ao mesmo tempo o botão de ligar e o de diminuir volume. A foto vai para a galeria, na pasta Capturas de tela."],
  [/limpar (o )?cache/, "Para limpar o cache de um aplicativo no Android: Configurações, Aplicativos, escolha o aplicativo, Armazenamento e toque em Limpar cache. Isso não apaga suas conversas nem arquivos."],
  [/(wifi|wi fi|internet) (lento|lenta|caindo|fraco)/, "Wi-Fi lento: chegue perto do roteador, reinicie ele tirando da tomada por 30 segundos e evite baixar coisas pesadas ao mesmo tempo. Se continuar, teste com outro aparelho para saber se é o roteador ou o celular."],
  [/celular (travando|lento|devagar)/, "Celular travando: feche aplicativos abertos, reinicie o aparelho, apague cache dos aplicativos pesados e deixe pelo menos 15% do armazenamento livre. Atualizar o sistema também ajuda."],
  [/(liberar|ganhar) espaco|memoria cheia|armazenamento cheio/, "Para liberar espaço: apague vídeos repetidos e downloads velhos, limpe o cache dos aplicativos e mova fotos para a nuvem ou um cartão. Veja em Configurações, Armazenamento, o que mais ocupa."],
  [/bateria (acabando|durando pouco|viciada)/, "Bateria durando pouco: diminua o brilho, feche aplicativos em segundo plano, desligue localização quando não usar e evite calor. Se a bateria inchar ou desligar sozinha, procure assistência."],
  [/(criar|fazer) (uma )?senha forte/, "Senha forte: use uma frase longa que só você sabe, com números e símbolo, diferente em cada conta, e ative a verificação em duas etapas. Nunca use data de nascimento."],
  [/(fazer|criar) backup/, "Backup simples: ative a cópia automática das fotos na nuvem e copie documentos importantes para um segundo lugar, como Google Drive ou um pen drive. Teste abrir um arquivo copiado para confirmar."],
  [/(converter|transformar).*(pdf|word|foto)/, "Para converter arquivo, use o próprio aplicativo: no Word, Salvar como PDF; foto para PDF dá para fazer no Google Drive ou em aplicativos de scanner. Evite sites desconhecidos com documento pessoal."],
  [/(economizar|guardar) dinheiro/, "Para economizar: anote tudo que entra e sai por um mês, corte o gasto que menos faz falta, guarde um valor fixo assim que receber e monte uma reserva de emergência aos poucos."],
  [/(sair das dividas|pagar divida|quitar divida)/, "Para sair das dívidas: liste todas com valor e juros, pague primeiro a de juros maior, negocie desconto à vista e evite nova parcela enquanto não quitar. Cartão e cheque especial costumam ser os mais caros."],
  [/(montar|criar) (um )?orcamento/, "Orçamento simples: some o que entra no mês e divida em essenciais, desejos e reserva. Uma referência conhecida é 50% essenciais, 30% desejos e 20% para guardar e pagar dívidas, adaptando à sua realidade."],
  [/(estudar|aprender) (melhor|mais rapido|de verdade)/, "Para estudar melhor: sessões curtas de 25 minutos com pausa, revisar no dia seguinte, explicar em voz alta como se ensinasse alguém e fazer exercícios em vez de só ler."],
  [/(dormir melhor|pegar no sono|insonia)/, "Para dormir melhor: horário fixo, tela longe uma hora antes, quarto escuro e fresco, e nada de café no fim do dia. Se a insônia durar semanas, procure um médico."],
  [/(beber|tomar) (mais )?agua/, "Para beber mais água: deixe uma garrafa visível, beba um copo ao acordar e em cada refeição. A urina clarinha é sinal de boa hidratação."],
  [/(perder peso|emagrecer|ganhar massa|ganhar musculo)/, "Peso e músculo mudam com comida, treino e sono juntos, aos poucos. Evite dieta milagrosa; se puder, um nutricionista monta o plano certo para você."],
  [/(comecar a treinar|treinar em casa|exercicio em casa)/, "Para começar em casa: caminhada, agachamento, flexão na parede e prancha, 3 vezes por semana, aumentando aos poucos. Dor forte é sinal para parar e procurar orientação."],
  [/(vender|divulgar) (no|pelo) (instagram|whatsapp|internet)/, "Para vender online: foto boa com luz natural, preço visível, descrição clara, resposta rápida e prova de clientes reais. Poste com regularidade e facilite o pedido com link direto para o WhatsApp."],
  [/(criar|fazer) (um )?site/, "Para criar um site: defina o que ele vende, monte as páginas principais com foto, preço e botão de contato, e publique num endereço próprio. Se quiser, me conta o ramo que eu monto a estrutura com você."],
  [/(aprender|comecar) (a )?programar/, "Para aprender a programar: comece por lógica e uma linguagem só, faça projetos pequenos toda semana e não pule os fundamentos. HTML, CSS e JavaScript são um bom começo para sites."],
  [/(falar|aprender) ingles/, "Para aprender inglês: 15 minutos todo dia valem mais que 2 horas uma vez por semana. Ouça, repita em voz alta, aprenda frases inteiras do dia a dia e fale sem medo de errar."],
  [/(passar no enem|estudar para o enem|vestibular)/, "Para o ENEM: monte um cronograma por matéria, resolva provas antigas cronometrado, treine redação toda semana e revise os erros. Constância ganha de maratona de última hora."],
  [/(fazer|escrever) (uma )?redacao/, "Redação boa: introdução com sua opinião clara, dois parágrafos de argumento com exemplo, e conclusão com proposta. Frases curtas e revisão no final fazem diferença."],
  [/(melhorar|tirar) foto/, "Foto melhor no celular: limpe a lente, use luz natural de frente, segure firme com as duas mãos e toque na tela para focar no assunto. Evite zoom digital."],
  [/(gravar|fazer) video (bom|profissional)/, "Vídeo bom no celular: luz de frente, câmera firme ou apoiada, áudio perto da boca, fundo limpo e frases curtas. Grave um teste de 10 segundos e ouça antes."],
  [/(proteger|deixar seguro).*(whatsapp|instagram|conta|celular)/, "Para proteger suas contas: senha forte e única, verificação em duas etapas ativada, nunca passe código para ninguém e desconfie de link que pede login."],
  [/(caiu|cair) (em )?golpe|fui enganado/, "Se caiu em golpe: bloqueie o cartão e a conta no banco na hora, troque as senhas, guarde prints e faça boletim de ocorrência. Quanto mais rápido agir, maior a chance de recuperar."],
  [/(dor de cabeca|dor nas costas|dor de dente|gripe|resfriado|febre)/, "Isso é informação geral, não diagnóstico: descanse, beba água e observe. Se a dor for forte, voltar sempre ou vier com febre alta, procure um médico ou posto de saúde. Emergência: SAMU 192."]
];

// ---------- Curiosidades e piadas ----------
const CURIOS = {
  geral:["O mel praticamente não estraga: já acharam mel comestível em tumbas de milhares de anos.",
    "O coração de um camarão fica na cabeça dele.",
    "A Torre Eiffel fica alguns centímetros mais alta no verão, porque o metal dilata com o calor.",
    "Polvos têm três corações e sangue azul.",
    "O Brasil tem mais de 8,5 milhões de quilômetros quadrados, o quinto maior país do mundo."],
  corpo:["Seu nariz consegue distinguir mais de um trilhão de cheiros diferentes.",
    "Os ossos do corpo humano são mais fortes que concreto, proporcionalmente ao peso.",
    "Você produz cerca de 25 milhões de células novas por segundo.",
    "O cérebro gera eletricidade suficiente para acender uma lâmpada pequena."],
  historia:["A primeira foto da história, de 1826, levou cerca de 8 horas para ser feita.",
    "Os egípcios antigos usavam travesseiros de pedra.",
    "A Universidade de Oxford é mais antiga que o Império Asteca."],
  tecnologia:["O primeiro computador pesava mais de 27 toneladas.",
    "Mais de 90% dos dados do mundo foram criados nos últimos anos.",
    "O símbolo de ligar e desligar mistura os números 1 e 0, do sistema binário."]
};
const PIADAS = [
  "Por que o livro de matemática estava triste? Porque tinha muitos problemas.",
  "O que o tomate foi fazer no banco? Tirar extrato.",
  "Por que a galinha atravessou a rua? Para chegar do outro lado. Clássica, eu sei.",
  "Qual é o contrário de volátil? Vem cá sobrinho.",
  "O que o pato falou para a pata? Vem quá.",
  "Por que o computador foi ao médico? Porque estava com vírus.",
  "Qual é o peixe que caiu do décimo andar? O atum. A-tum, entendeu?",
  "O que um poste falou para o outro? A gente se encontra na esquina."
];

// ---------- Conversões ----------
const UNID = { km:["m",1000], m:["cm",100], cm:["mm",10], kg:["g",1000], g:["mg",1000],
  l:["ml",1000], litro:["ml",1000], litros:["ml",1000], hora:["minutos",60], horas:["minutos",60],
  minuto:["segundos",60], minutos:["segundos",60], dia:["horas",24], dias:["horas",24],
  semana:["dias",7], semanas:["dias",7], ano:["meses",12], anos:["meses",12],
  tonelada:["kg",1000], toneladas:["kg",1000], metro:["cm",100], metros:["cm",100],
  quilometro:["m",1000], quilometros:["m",1000], grama:["mg",1000], gramas:["mg",1000],
  quilo:["g",1000], quilos:["g",1000] };
const CONV = [
  [/([\d.,]+)\s*(?:km|quilometros?)\s+(?:em|para|pra)\s+(?:m|metros?)/, (n) => `${fmt(n)} km são ${fmt(n * 1000)} metros.`],
  [/([\d.,]+)\s*(?:m|metros?)\s+(?:em|para|pra)\s+(?:km|quilometros?)/, (n) => `${fmt(n)} metros são ${fmt(n / 1000)} km.`],
  [/([\d.,]+)\s*(?:m|metros?)\s+(?:em|para|pra)\s+(?:cm|centimetros?)/, (n) => `${fmt(n)} metros são ${fmt(n * 100)} cm.`],
  [/([\d.,]+)\s*(?:cm|centimetros?)\s+(?:em|para|pra)\s+(?:m|metros?)/, (n) => `${fmt(n)} cm são ${fmt(n / 100)} metros.`],
  [/([\d.,]+)\s*(?:kg|quilos?)\s+(?:em|para|pra)\s+(?:g|gramas?)/, (n) => `${fmt(n)} kg são ${fmt(n * 1000)} gramas.`],
  [/([\d.,]+)\s*(?:g|gramas?)\s+(?:em|para|pra)\s+(?:kg|quilos?)/, (n) => `${fmt(n)} gramas são ${fmt(n / 1000)} kg.`],
  [/([\d.,]+)\s*(?:l|litros?)\s+(?:em|para|pra)\s+(?:ml|mililitros?)/, (n) => `${fmt(n)} litros são ${fmt(n * 1000)} ml.`],
  [/([\d.,]+)\s*(?:ml|mililitros?)\s+(?:em|para|pra)\s+(?:l|litros?)/, (n) => `${fmt(n)} ml são ${fmt(n / 1000)} litros.`],
  [/([\d.,]+)\s*horas?\s+(?:em|para|pra)\s+minutos?/, (n) => `${fmt(n)} horas são ${fmt(n * 60)} minutos.`],
  [/([\d.,]+)\s*minutos?\s+(?:em|para|pra)\s+(?:horas?|h)/, (n) => `${fmt(n)} minutos são ${fmt(n / 60)} horas.`],
  [/([\d.,]+)\s*minutos?\s+(?:em|para|pra)\s+segundos?/, (n) => `${fmt(n)} minutos são ${fmt(n * 60)} segundos.`],
  [/([\d.,]+)\s*dias?\s+(?:em|para|pra)\s+horas?/, (n) => `${fmt(n)} dias são ${fmt(n * 24)} horas.`],
  [/([\d.,]+)\s*(?:graus?\s*)?(?:c|celsius)\s+(?:em|para|pra)\s+(?:f|fahrenheit)/, (n) => `${fmt(n)} graus Celsius são ${fmt(n * 9 / 5 + 32)} graus Fahrenheit.`],
  [/([\d.,]+)\s*(?:graus?\s*)?(?:f|fahrenheit)\s+(?:em|para|pra)\s+(?:c|celsius)/, (n) => `${fmt(n)} graus Fahrenheit são ${fmt((n - 32) * 5 / 9)} graus Celsius.`],
  [/([\d.,]+)\s*(?:km\/h|km por hora)\s+(?:em|para|pra)\s+(?:m\/s|metros por segundo)/, (n) => `${fmt(n)} km/h são ${fmt(n / 3.6)} m/s.`],
  [/([\d.,]+)\s*(?:m\/s|metros por segundo)\s+(?:em|para|pra)\s+(?:km\/h|km por hora)/, (n) => `${fmt(n)} m/s são ${fmt(n * 3.6)} km/h.`]
];

const SUPERLATIVOS = [
  [/maior (pais|pais do mundo)/, "O maior país do mundo é a Rússia, com cerca de 17 milhões de quilômetros quadrados."],
  [/menor pais/, "O menor país do mundo é o Vaticano, com menos de 1 quilômetro quadrado."],
  [/maior oceano/, "O maior oceano é o Pacífico, que cobre cerca de um terço da superfície da Terra."],
  [/maior rio/, "O Amazonas é o rio com maior volume de água do mundo e, por medições recentes, também o mais longo, com cerca de 7 mil km."],
  [/maior montanha|montanha mais alta|ponto mais alto/, "A montanha mais alta do mundo é o Everest, com cerca de 8.849 metros."],
  [/maior planeta/, "O maior planeta do Sistema Solar é Júpiter."],
  [/menor planeta/, "O menor planeta do Sistema Solar é Mercúrio."],
  [/planeta mais quente/, "O planeta mais quente do Sistema Solar é Vênus, por causa da atmosfera densa que segura o calor."],
  [/planeta vermelho/, "O planeta vermelho é Marte, por causa do óxido de ferro, parecido com ferrugem, no solo."],
  [/maior animal/, "O maior animal do mundo é a baleia-azul, que pode passar de 25 metros."],
  [/animal mais rapido/, "O animal terrestre mais rápido é o guepardo, que passa de 90 km/h em arrancadas curtas."],
  [/maior cidade do brasil|cidade mais populosa do brasil/, "A cidade mais populosa do Brasil é São Paulo."],
  [/maior estado do brasil/, "O maior estado do Brasil em área é o Amazonas."],
  [/menor estado do brasil/, "O menor estado do Brasil em área é Sergipe."],
  [/quantos estados.*brasil|estados tem o brasil/, "O Brasil tem 26 estados e o Distrito Federal."],
  [/quantos habitantes.*brasil|populacao do brasil/, "O Brasil tem mais de 210 milhões de habitantes. O número exato muda e sai nos censos do IBGE."],
  [/quantos paises.*mundo|paises tem o mundo/, "O mundo tem 195 países reconhecidos pela ONU, contando os observadores."],
  [/quantos continentes/, "São 6 continentes na divisão mais usada no Brasil: América, África, Europa, Ásia, Oceania e Antártida."],
  [/ordem dos planetas|planetas em ordem/, "A ordem dos planetas a partir do Sol: Mercúrio, Vênus, Terra, Marte, Júpiter, Saturno, Urano e Netuno."],
  [/cores do arco[ -]iris|arco iris.*cores/, "As cores do arco-íris são: vermelho, laranja, amarelo, verde, azul, anil e violeta."],
  [/quantos dias.*ano|dias tem (um|o) ano/, "Um ano comum tem 365 dias; a cada 4 anos, o ano bissexto tem 366, com 29 de fevereiro."],
  [/quantos meses/, "O ano tem 12 meses: janeiro a dezembro."],
  [/meses do ano/, "Os meses do ano são: janeiro, fevereiro, março, abril, maio, junho, julho, agosto, setembro, outubro, novembro e dezembro."],
  [/dias da semana/, "Os dias da semana são: segunda, terça, quarta, quinta, sexta, sábado e domingo."],
  [/quantas horas.*dia/, "Um dia tem 24 horas."],
  [/quantos minutos.*hora/, "Uma hora tem 60 minutos, e cada minuto tem 60 segundos."],
  [/velocidade da luz/, "A velocidade da luz no vácuo é de cerca de 300 mil quilômetros por segundo."],
  [/distancia.*terra.*sol|terra ao sol/, "A Terra fica a cerca de 150 milhões de quilômetros do Sol; a luz leva uns 8 minutos para chegar aqui."],
  [/distancia.*terra.*lua|terra a lua/, "A Lua fica a cerca de 384 mil quilômetros da Terra, em média."],
  [/quem pintou a mona lisa/, "A Mona Lisa foi pintada por Leonardo da Vinci, no século 16."],
  [/quem escreveu dom casmurro|dom casmurro/, "Dom Casmurro foi escrito por Machado de Assis e publicado em 1899."],
  [/quem descobriu o brasil/, "A frota de Pedro Álvares Cabral chegou ao Brasil em 22 de abril de 1500. Os povos indígenas já viviam aqui havia milhares de anos."],
  [/primeiro presidente do brasil/, "O primeiro presidente do Brasil foi Deodoro da Fonseca, após a Proclamação da República em 1889."],
  [/quando.*homem.*lua|pisou na lua/, "O primeiro homem a pisar na Lua foi Neil Armstrong, em 20 de julho de 1969, na missão Apollo 11."]
];

const TEXTOS = [
  [/(escreve|escreva|manda|faz|faca).*(parabens|aniversario)/, "Texto de parabéns pronto para copiar: Feliz aniversário! Que seu dia seja cheio de alegria, saúde e gente que você ama por perto. Que esse novo ano traga muitas conquistas. Parabéns!"],
  [/(escreve|escreva|manda|faz).*(agradecimento|obrigado)/, "Texto de agradecimento pronto: Quero te agradecer de coração pela ajuda. Fez muita diferença para mim e eu não vou esquecer. Muito obrigado!"],
  [/(escreve|escreva|manda|faz).*(desculpa|pedido de desculpas)/, "Texto de desculpas pronto: Me desculpa pelo que aconteceu. Não foi minha intenção te magoar e eu quero consertar isso. Podemos conversar?"],
  [/(escreve|escreva|manda|faz).*(convite)/, "Convite pronto: Oi! Quero te convidar para um encontro especial. Vai ser um prazer ter você com a gente. Me confirma se você consegue vir?"],
  [/(escreve|escreva|manda|faz).*(declaracao|romantico|amor)/, "Texto romântico pronto: Desde que você chegou, meus dias ficaram mais leves e mais bonitos. Obrigado por existir na minha vida. Te amo."],
  [/(escreve|escreva|manda|faz).*(curriculo)/, "Para o currículo: coloque nome e contato no topo, um resumo de 2 linhas, experiências da mais recente para a mais antiga com o que você fazia, cursos e habilidades. Me manda suas experiências que eu monto o texto com você."],
  [/(escreve|escreva|manda|faz).*(legenda|post|status)/, "Legenda pronta: Gratidão por cada passo dessa caminhada. O melhor ainda está por vir. Se quiser outro estilo, engraçado ou motivacional, me fala."]
];

const VERBOS_IRREG = {
  ser:["sou","é","somos","são"], estar:["estou","está","estamos","estão"],
  ir:["vou","vai","vamos","vão"], ter:["tenho","tem","temos","têm"],
  fazer:["faço","faz","fazemos","fazem"], poder:["posso","pode","podemos","podem"],
  querer:["quero","quer","queremos","querem"], saber:["sei","sabe","sabemos","sabem"],
  ver:["vejo","vê","vemos","veem"], dar:["dou","dá","damos","dão"],
  dizer:["digo","diz","dizemos","dizem"], vir:["venho","vem","vimos","vêm"]
};
function conjugacao(verbo) {
  if (VERBOS_IRREG[verbo]) { const v = VERBOS_IRREG[verbo];
    return `Verbo ${verbo} no presente: eu ${v[0]}, você/ele ${v[1]}, nós ${v[2]}, vocês/eles ${v[3]}.`; }
  const m = verbo.match(/^(.+)(ar|er|ir)$/);
  if (!m || verbo.length < 4) return null;
  const r = m[1], t = m[2];
  const f = t === "ar" ? [`${r}o`, `${r}a`, `${r}amos`, `${r}am`]
    : t === "er" ? [`${r}o`, `${r}e`, `${r}emos`, `${r}em`]
    : [`${r}o`, `${r}e`, `${r}imos`, `${r}em`];
  return `Verbo ${verbo} no presente: eu ${f[0]}, você/ele ${f[1]}, nós ${f[2]}, vocês/eles ${f[3]}.`;
}

export function expandedStats() {
  return { definicoes: Object.keys(DEFS).length, traducoes: Object.keys(TRAD).length,
    sinonimos: Object.keys(SINON).length, antonimos: Object.keys(ANTON).length,
    receitas: Object.keys(RECEITAS).length, conversa: SMALLTALK.length + Object.keys(GREET).length };
}

export function expandedReply(key, voice = false, turn = 0) {
  if (!key) return null;
  const done = t => shortVoice(t, voice);
  // Saudação natural variada (só saudação pura).
  const greetKey = key.replace(/^(oi|ola|opa|e ai|eae|fala ai|salve)[ ,]+/, "").trim();
  if (GREET[key]) return pick(GREET[key], turn);
  if (GREET[greetKey] && /^(oi|ola|opa|e ai|eae|fala ai|salve)$/.test(key.split(" ")[0]) && greetKey !== key)
    return pick(GREET[greetKey], turn);
  if (/^(oi|ola|opa|e ai|eae|fala ai|salve)( igor| gente| pessoal)?$/.test(key)) return pick(GREET.oi, turn);
  for (const [re, txt] of SMALLTALK) if (re.test(key)) return done(txt);
  // Piada e curiosidade com rotação.
  if (/(conta|fala|manda).*(piada)|piada/.test(key) && key.length < 40) return pick(PIADAS, turn);
  const cur = key.match(/curiosidade(?: (?:sobre|de|do|da) )?([a-z ]+)?/);
  if (/curiosidade/.test(key)) {
    const tema = /corpo|humano/.test(key) ? "corpo" : /historia|antigo/.test(key) ? "historia"
      : /tecnologia|computador|celular/.test(key) ? "tecnologia" : "geral";
    return pick(CURIOS[tema], turn);
  }
  for (const [re, txt] of SUPERLATIVOS) if (re.test(key)) return done(txt);
  for (const [re, txt] of TEXTOS) if (re.test(key)) return done(txt);
  // Tradução.
  let m = key.match(/(?:como se diz|como fala|traduza|traduz|traducao de|em ingles|em espanhol) (.+?)(?: em (ingles|espanhol))?$/);
  if (m) {
    const palavra = m[1].replace(/^(a palavra|o|a) /, "").trim();
    const lingua = m[2] || (key.includes("espanhol") ? "espanhol" : "ingles");
    const t = TRAD[palavra];
    if (t) return lingua === "espanhol" ? `Em espanhol, "${palavra}" é "${t[1]}".` : `Em inglês, "${palavra}" é "${t[0]}".`;
  }
  m = key.match(/^sinonimo de ([a-z]+)$/); if (m && SINON[m[1]]) return `Sinônimos de ${m[1]}: ${SINON[m[1]]}.`;
  m = key.match(/^antonimo de ([a-z]+)$/); if (m && ANTON[m[1]]) return `O antônimo de ${m[1]} é ${ANTON[m[1]]}.`;
  m = key.match(/^plural de ([a-z]+)$/);
  if (m) return `O plural de ${m[1]} é ${PLURAL[m[1]] || (m[1].endsWith("s") ? m[1] : m[1] + "s")}.`;
  m = key.match(/^(?:conjuga|conjugacao d[eo]|verbo) ([a-z]+)(?: no presente)?$/);
  if (m) { const c = conjugacao(m[1]); if (c) return c; }
  // Definições extras.
  const def = key.match(/^(?:o que e|o que significa|defina|explique|me explica|explica) (?:um |uma |o |a )?([a-z ]+)$/);
  if (def && DEFS[def[1].trim()]) return done(DEFS[def[1].trim()]);
  if (DEFS[key]) return done(DEFS[key]);
  // Receitas.
  const rec = key.match(/(?:como (?:fazer|faz|preparar)|receita de) ([a-z ]+)$/);
  if (rec && RECEITAS[rec[1].trim()]) return done(RECEITAS[rec[1].trim()]);
  if (RECEITAS[key]) return done(RECEITAS[key]);
  for (const [re, txt] of COMO) if (re.test(key)) return done(txt);
  // Conversões nomeadas e genéricas.
  for (const [re, fn] of CONV) { const cm = key.match(re); if (cm) return fn(num(cm[1])); }
  m = key.match(/^([\d.,]+)\s*([a-z]+)\s+(?:em|para|pra)\s+([a-z]+)$/);
  if (m && UNID[m[2]] && UNID[m[2]][0] === m[3]) return `${fmt(num(m[1]))} ${m[2]} são ${fmt(num(m[1]) * UNID[m[2]][1])} ${m[3]}.`;
  // Matemática expandida.
  m = key.match(/([\d.,]+)\s*%\s*de desconto (?:em|de|sobre) (?:r\s*)?([\d.,]+)/) ||
      key.match(/desconto de ([\d.,]+)\s*% (?:em|de|sobre) (?:r\s*)?([\d.,]+)/);
  if (m) { const p = num(m[1]), v = num(m[2]); return `Desconto de ${fmt(p)}% em R$ ${fmt(v)}: sai por R$ ${fmt(v * (1 - p / 100))} (economia de R$ ${fmt(v * p / 100)}).`; }
  m = key.match(/aumento de ([\d.,]+)\s*% (?:em|de|sobre) (?:r\s*)?([\d.,]+)/);
  if (m) { const p = num(m[1]), v = num(m[2]); return `Aumento de ${fmt(p)}% em R$ ${fmt(v)}: vai para R$ ${fmt(v * (1 + p / 100))}.`; }
  m = key.match(/troco (?:de|para) (?:r\s*)?([\d.,]+)(?: reais)? (?:pagando|com) (?:r\s*)?([\d.,]+)/);
  if (m) { const v = num(m[1]), pago = num(m[2]); return pago >= v ? `O troco é R$ ${fmt(pago - v)}.` : `Faltam R$ ${fmt(v - pago)}.`; }
  m = key.match(/juros simples de (?:r\s*)?([\d.,]+)(?: reais)? a ([\d.,]+)\s*%(?: ao mes)? por (\d+) meses/);
  if (m) { const c = num(m[1]), t = num(m[2]) / 100, n = +m[3];
    return `Juros simples: R$ ${fmt(c * t * n)} de juros; total de R$ ${fmt(c * (1 + t * n))}.`; }
  m = key.match(/media de ([\d., ]+)$/);
  if (m) { const ns = m[1].trim().split(/\s+/).map(num).filter(Number.isFinite);
    if (ns.length > 1) return `A média de ${ns.map(fmt).join(", ")} é ${fmt(ns.reduce((a, b) => a + b, 0) / ns.length)}.`; }
  m = key.match(/area (?:de um |do |da )?(quadrado|retangulo|circulo)(?: de| com)? ([\d.,]+)(?: por| x| e) ([\d.,]+)/);
  if (m) { const a = num(m[2]), b = num(m[3]);
    if (m[1] === "retangulo") return `A área do retângulo ${fmt(a)} por ${fmt(b)} é ${fmt(a * b)} (unidades quadradas).`; }
  m = key.match(/area (?:de um |do )?quadrado (?:de lado |com lado )?([\d.,]+)/);
  if (m) { const a = num(m[1]); return `A área do quadrado de lado ${fmt(a)} é ${fmt(a * a)} (unidades quadradas).`; }
  m = key.match(/area (?:de um |do )?circulo (?:de raio |com raio )?([\d.,]+)/);
  if (m) { const r = num(m[1]); return `A área do círculo de raio ${fmt(r)} é cerca de ${fmt(Math.PI * r * r)} (unidades quadradas).`; }
  m = key.match(/perimetro (?:de um |do )?quadrado (?:de lado |com lado )?([\d.,]+)/);
  if (m) { const a = num(m[1]); return `O perímetro do quadrado de lado ${fmt(a)} é ${fmt(4 * a)}.`; }
  m = key.match(/([\d.,]+)\s*(?:elevado a|ao quadrado|ao cubo|\^)\s*([\d.,]+)?/);
  if (m && /elevado|quadrado|cubo|\^/.test(key)) { const a = num(m[1]);
    const e = key.includes("ao quadrado") ? 2 : key.includes("ao cubo") ? 3 : num(m[2] || "2");
    return `${fmt(a)} elevado a ${fmt(e)} é ${fmt(Math.pow(a, e))}.`; }
  m = key.match(/raiz quadrada de ([\d.,]+)/);
  if (m) return `A raiz quadrada de ${fmt(num(m[1]))} é ${fmt(Math.sqrt(num(m[1])))}.`;
  m = key.match(/(\d+) e (par|impar|primo)/);
  if (m) { const n = +m[1];
    if (m[2] === "primo") { let p = n > 1; for (let i = 2; i * i <= n; i++) if (n % i === 0) p = false;
      return p ? `Sim, ${n} é primo.` : `Não, ${n} não é primo.`; }
    return n % 2 === 0 ? `${n} é par.` : `${n} é ímpar.`; }
  m = key.match(/(mmc|mdc) de (\d+) e (\d+)/);
  if (m) { let a = +m[2], b = +m[3]; const x = a, y = b;
    while (b) { [a, b] = [b, a % b]; }
    return m[1] === "mdc" ? `O MDC de ${x} e ${y} é ${a}.` : `O MMC de ${x} e ${y} é ${x * y / a}.`; }
  m = key.match(/^x\s*([+-])\s*([\d.,]+)\s*=\s*([\d.,]+)$/) || key.match(/resolva x\s*([+-])\s*([\d.,]+)\s*=\s*([\d.,]+)/);
  if (m) { const b = num(m[2]), c = num(m[3]); return `x = ${fmt(m[1] === "+" ? c - b : c + b)}.`; }
  m = key.match(/^([\d.,]+)x\s*=\s*([\d.,]+)$/) || key.match(/resolva ([\d.,]+)x\s*=\s*([\d.,]+)/);
  if (m && num(m[1]) !== 0) return `x = ${fmt(num(m[2]) / num(m[1]))}.`;
  m = key.match(/(\d+)\s*\/\s*(\d+)\s+de\s+([\d.,]+)/);
  if (m && +m[2] !== 0) return `${m[1]}/${m[2]} de ${fmt(num(m[3]))} é ${fmt(+m[1] / +m[2] * num(m[3]))}.`;
  m = key.match(/se (\d+) (?:custam|valem|sao) ([\d.,]+),? quanto (?:custam|valem|sao) (\d+)/);
  if (m && +m[1] !== 0) return `Pela regra de três: ${fmt(num(m[2]) / +m[1] * +m[3])}.`;
  // Calendário e idade.
  m = key.match(/(?:nasci em|nascido em|nascida em) (\d{4})/);
  if (m) { const ano = new Date().getFullYear(); const idade = ano - +m[1];
    return `Quem nasceu em ${m[1]} faz ${idade} anos em ${ano} (se já fez aniversário este ano, já tem ${idade}; se não, tem ${idade - 1}).`; }
  m = key.match(/quantos dias faltam para (\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/);
  if (m) { const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
    let alvo = new Date(+(m[3] || hoje.getFullYear()), +m[2] - 1, +m[1]);
    if (!m[3] && alvo < hoje) alvo = new Date(hoje.getFullYear() + 1, +m[2] - 1, +m[1]);
    const dias = Math.round((alvo - hoje) / 86400000);
    return dias === 0 ? "É hoje!" : `Faltam ${dias} dia${dias > 1 ? "s" : ""}.`; }
  m = key.match(/daqui a (\d+) dias (?:e|sera) que dia|que dia (?:e|sera) daqui a (\d+) dias/);
  if (m) { const n = +(m[1] || m[2]); const d = new Date(Date.now() + n * 86400000);
    return `Daqui a ${n} dias será ${new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" }).format(d)}.`; }
  m = key.match(/(\d{1,2})\/(\d{1,2})\/(\d{4}) (?:e|foi|caiu) que dia|que dia da semana (?:e|foi) (\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (m) { const d = new Date(Date.UTC(+(m[3] || m[6]), +(m[2] || m[5]) - 1, +(m[1] || m[4])));
    return `Essa data cai em ${new Intl.DateTimeFormat("pt-BR", { weekday: "long", timeZone: "UTC" }).format(d)}.`; }
  return null;
}
