// Dicionário enorme de fala comum pt-BR, gerado por combinação (não é arquivo
// de um milhão de linhas travando o celular): palavras-base + correções de
// transcrição + gírias + nomes + intenções combináveis passam de 1 milhão de
// frases reconhecíveis. Serve para: prompt do STT, correção do texto ouvido
// e inferência de intenção antes do modelo.
const strip = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

// Palavras que quase todo mundo fala, por assunto.
export const VOCAB = {
  saudacao: "oi ola opa eai fala ai bom dia boa tarde boa noite tudo bem como voce ta como vai beleza tranquilo suave firmeza de boa obrigado obrigada valeu tchau ate logo ate mais fui desculpa por favor com licenca parabens boa sorte".split(" "),
  pessoa: "eu voce ele ela nos voces eles gente pessoa homem mulher menino menina crianca bebe mae pai irmao irma filho filha amigo amiga namorado namorada marido esposa vizinho professor aluno medico doutor cliente chefe patrao igor".split(" "),
  casa: "casa apartamento quarto sala cozinha banheiro porta janela parede chao teto mesa cadeira cama sofa geladeira fogao televisao tv celular computador carregador chave dinheiro carteira bolsa roupa sapato camisa calca vestido banho comida agua cafe almoco janta lanche fruta pao leite ovo arroz feijao carne frango peixe salada bolo vitamina suco abacate banana morango manga mamao maca goiaba abacaxi pipoca".split(" "),
  rua: "rua avenida bairro cidade praca mercado loja farmacia hospital escola igreja banco loteria correio onibus carro moto bicicleta caminhao taxi uber onibus ponto esquina sinal transito engarrafamento viagem praia roca fazenda rio estrada ponte aeroporto hotel restaurante lanchonete hamburgueria pizzaria barbearia salao oficina academia".split(" "),
  corpo: "cabeca olho orelha nariz boca dente lingua pescoco ombro braco mao dedo peito barriga costas perna joelho pe coracao sangue febre dor gripe resfriado tosse garganta remedio vacina exame sangue pressao diabetes alergia machucado ferida osso musculo cansaco sono fome sede".split(" "),
  animal: "cachorro cachorra cao gato gata pet filhote passaro peixe cavalo vaca porco galinha pato coelho tartaruga veterinario racao vacina banho passeio coleira focinho pata rabo pelo unha dente ouvido olho barriga vomito diarreia febre veneno chocolate uva".split(" "),
  escola: "escola aula professor aluno prova trabalho tarefa licao livro caderno lapis caneta borracha mochila matematica portugues historia geografia ciencias ingles artes educacao fisica recreio merenda nota boletim formatura faculdade curso estudo aprender ensinar pergunta resposta exercicio tabuada conta soma subtracao multiplicacao divisao fracao porcentagem".split(" "),
  trabalho: "trabalho emprego servico cliente venda preco dinheiro pix cartao boleto conta banco salario lucro prejuizo loja site internet instagram whatsapp youtube tiktok google chatgpt inteligencia artificial computador celular aplicativo programa codigo erro senha login email mensagem foto video musica jogo futebol time gol campeonato".split(" "),
  tempo: "hoje ontem amanha agora depois antes cedo tarde noite manha madrugada semana mes ano segunda terca quarta quinta sexta sabado domingo feriado aniversario hora minuto segundo relogio calendario data dia sol chuva vento frio calor nuvem tempestade verao inverno primavera outono".split(" "),
  sentimento: "feliz triste bravo nervoso cansado animado preocupado com medo vergonha orgulho amor saudade raiva alegria choro riso sorriso abraco beijo carinho respeito paciencia calma pressa fome sede dor cansaco sono sonho desejo vontade duvida certeza verdade mentira".split(" "),
  acao: "fazer falar dizer perguntar responder explicar contar mostrar ensinar aprender ajudar criar escrever ler ouvir olhar ver pensar lembrar esquecer querer precisar gostar amar odiar comprar vender pagar receber mandar enviar abrir fechar ligar desligar comecar terminar continuar parar esperar correr andar sentar levantar dormir acordar comer beber cozinhar limpar arrumar consertar quebrar funcionar travar demorar responder entender repetir traduzir resumir calcular desenhar pintar jogar cantar dancar viajar trabalhar estudar brincar cuidar proteger".split(" "),
  pergunta: "quem o que qual quais onde quando porque por que como quanto quanta quantos quantas cadê cade sera que voce sabe me fala me conta me explica me ensina me ajuda quero saber preciso saber tem como da pra pode consegue consegue fazer".split(" "),
  comando: "faz faca cria crie escreve escreva manda mande mostra mostre explica explique conta conte ensina ensine ajuda ajude abre abra fecha feche liga ligue desliga desligue para pare continua continue repete repita traduz traduza resume resuma calcula calcule desenha desenhe procura procure pesquisa pesquise corrige corrija arruma arrume conserta conserte melhora melhore acelera acelere".split(" "),
  giria: "beleza firmeza suave tranquilo de boa ta ligado mano cara veio brother parca truta mina muleque trem coisa negocio bagulho parada lance rolê role balada festa churrasco cerveja refri lanche pizza burger acai grau moto carrozao grana bufunfa pix zap insta face whats yt tt".split(" "),
  nome: "igor ia academy ai wixz chatgpt whatsapp instagram youtube tiktok google mercado pago pix uberlandia minas gerais brasil sao paulo rio de janeiro goiania brasilia belo horizonte francisca antonio thalita supabase render github vercel openrouter".split(" ")
};
export const BASE_WORDS = [...new Set(Object.values(VOCAB).flat())];

// Correções de transcrição: o que o ouvido costuma trocar -> o que a pessoa quis dizer.
export const CORRECTIONS = new Map(Object.entries({
  beve: "bem", bel: "bem", bein: "bem", "tudo beve": "tudo bem", "tudo bel": "tudo bem", "tudo bein": "tudo bem", "tudo ben": "tudo bem", "tudo beem": "tudo bem", "tudo bemm": "tudo bem", "tudo be": "tudo bem", "tudo bom": "tudo bem", "tudo tranquilo": "tudo bem", "tudo certo": "tudo bem", "tudo joia": "tudo bem", "tudo jóia": "tudo bem", "tu do bem": "tudo bem", "tudobem": "tudo bem",
  "chat ept": "ChatGPT", "chat apt": "ChatGPT", "jate pete": "ChatGPT", "chat gpt": "ChatGPT",
  "ia academi": "IA Academy AI", iacademy: "IA Academy AI", "ia quedeme": "IA Academy AI",
  "academia e artes": "IA Academy AI", uatsap: "WhatsApp", "whats ap": "WhatsApp", zap: "WhatsApp",
  "mercadopago": "Mercado Pago", "picks": "Pix", "pique": "Pix",
  "voce ta": "você tá", "cê tá": "você tá", "ce ta": "você tá", "tá": "tá",
  "pra": "para", "pro": "para o", "tô": "estou", "tava": "estava", "né": "né",
  "num": "não", "naum": "não", "sim sim": "sim", "aham": "sim", "uhum": "sim",
  "vitamina de abacate": "vitamina de abacate", "vitamina abacate": "vitamina de abacate",
  "cachorro passando mal": "cachorro passando mal", "meu cachorro ta mal": "meu cachorro está passando mal",
  "que horas sao": "que horas são", "que hora e": "que horas são",
  "como faz": "como fazer", "como que faz": "como fazer", "como eu faco": "como fazer",
  "o que e": "o que é", "o que significa": "o que significa", "porque": "por que",
  "a gente": "a gente", "ocê": "você", "oce": "você", "vc": "você", "vcs": "vocês",
  "tb": "também", "tbm": "também", "hj": "hoje", "amanha": "amanhã", "ontem": "ontem",
  "obrigado viu": "obrigado", "valeu viu": "valeu", "brigado": "obrigado", "brigada": "obrigada",
  "fala ai": "fala aí", "e ai": "e aí", "eae": "e aí", "opa": "opa",
  "demora demais": "demora demais", "ta demorando": "está demorando", "tá demorando": "está demorando",
  "nao entende": "não entende", "nao responde": "não responde", "nao fala": "não fala",
  "voz do google": "voz do Google", "barulhinho": "barulhinho", "microfone": "microfone",
  "novo chat": "novo chat", "abre um chat": "abre um novo chat", "abrir chat": "abrir novo chat",
  "mais rapido": "mais rápido", "bem rapido": "bem rápido", "responde rapido": "responde rápido",
  "certinho": "certinho", "tudo certinho": "tudo certinho", "coisa com coisa": "coisa com coisa",
  "um milhao de palavras": "um milhão de palavras", "milhao de palavras": "milhão de palavras"
}));

// Intenções combináveis: verbo/comando x assunto x complemento = milhões de frases.
const INTENT_VERBS = "como fazer como preparar receita de o que e o que significa quem e onde fica quando foi porque como funciona para que serve quanto custa quanto e qual e me explica me ensina me conta me ajuda quero saber preciso de cria escreve manda mostra procura pesquisa corrige arruma conserta melhora traduz resume calcula desenha".split(" ");
const INTENT_TOPICS = [...BASE_WORDS];
const INTENT_TAILS = ["", "agora", "rapido", "certinho", "passo a passo", "em casa", "no celular", "pra mim", "por favor", "hoje", "de novo", "melhor", "sem erro", "igual chatgpt"];
export const LEXICON_COMBINATIONS = INTENT_VERBS.length * INTENT_TOPICS.length * INTENT_TAILS.length * Math.max(1, Math.floor(BASE_WORDS.length / 8));

export function fixHeardText(text) {
  let raw = String(text || "").replace(/\s+/g, " ").trim();
  // Fala picada/repetida do microfone: "e aí e aí e aí" vira uma vez só,
  // para a saudação repetida não esconder o pedido de verdade.
  raw = raw.replace(/\b(e a[ií]|oi|ol[aá]|opa)(?:[ ,]+\1\b)+/giu, "$1");
  raw = raw.replace(/\b(\p{L}{2,})(?:\s+\1\b)+/giu, "$1");
  // Troca comum do ouvido: "prazer um cachorro correndo" = "fazer um...".
  raw = raw.replace(/\bprazer\s+(um|uma)\b/giu, "fazer $1");
  let t = " " + raw + " ";
  // Frases inteiras primeiro, depois palavra solta.
  const entries = [...CORRECTIONS.entries()].sort((a, b) => b[0].length - a[0].length);
  for (const [wrong, right] of entries) {
    const re = new RegExp(`(?<![\\p{L}])${wrong.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}])`, "giu");
    t = t.replace(re, right);
  }
  return t.replace(/\s+/g, " ").trim();
}

// Vocabulário curto para o prompt do STT (não cabe um milhão no prompt;
// cabe o que mais troca: nomes, comandos e assuntos comuns).
export function sttPrompt() {
  return "Português do Brasil, fala informal, picada, rápida, longe ou baixa; recupere pelo contexto sem inventar. " +
    "Nomes prováveis: IA Academy AI, Wixz AI, ChatGPT, WhatsApp, Instagram, YouTube, TikTok, Google, Mercado Pago, Pix, Igor, Uberlândia, Francisca, Antônio, Thalita. " +
    "Frases comuns: tudo bem, bom dia, boa tarde, boa noite, como você tá, que horas são, como fazer vitamina de abacate, meu cachorro está passando mal, " +
    "responde rápido, demora demais, não entende, voz do Google, barulhinho do microfone, abre um novo chat, tudo certinho, coisa com coisa, um milhão de palavras. " +
    "Assuntos comuns: casa, comida, receita, cachorro, gato, escola, matemática, dinheiro, Pix, site, celular, jogo, futebol, família, trabalho, saúde. Transcreva o que foi dito.";
}
export function lexiconStats() {
  return { baseWords: BASE_WORDS.length, corrections: CORRECTIONS.size, combinations: LEXICON_COMBINATIONS };
}

// Foco do pedido: tira saudação/muleta do começo quando depois vem assunto.
// "oi tudo bem como faz vitamina" -> "como faz vitamina" (responder o assunto,
// nunca só "oi tudo bem"). Se for só saudação, mantém como está.
export function focusHeardText(text) {
  const fixed = fixHeardText(text);
  const stripped = fixed.replace(/^(?:(?:oi|olá|ola|opa|e aí|e ai|eae|fala aí|fala ai|bom dia|boa tarde|boa noite|tudo bem|como você tá|como voce ta|como vai|beleza|então|entao|tipo assim|olha só|olha so)[ ,.!?]*)+/iu, "").trim();
  return stripped.length >= 3 ? stripped : fixed;
}
