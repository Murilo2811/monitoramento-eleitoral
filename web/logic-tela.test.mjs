// node web/logic-tela.test.mjs
import assert from "node:assert/strict";
import { calcularSobAtaque, modoDaTela, DIAS_PARA_VEREDITO_SEMANAL } from "./logic-tela.js";

// --- modoDaTela: a decisão que faz a tela ser híbrida
assert.equal(modoDaTela(0, true), "reta_final", "dia 1 nao tem semana anterior");
assert.equal(modoDaTela(13, true), "reta_final", "13 dias ainda nao fecham a comparacao");
assert.equal(modoDaTela(DIAS_PARA_VEREDITO_SEMANAL, true), "semanal");
assert.equal(modoDaTela(90, true), "semanal");
assert.equal(modoDaTela(3, false), "vazio", "sem ranking nao ha tela nenhuma");
assert.equal(modoDaTela(null, true), "semanal", "sem informacao de serie, nao entra em reta final");

// --- calcularSobAtaque
const normais = [
  { id: "a", likes: 1000, comments: 20 },
  { id: "b", likes: 1000, comments: 22 },
  { id: "c", likes: 1000, comments: 18 },
  { id: "d", likes: 1000, comments: 21 },
];
assert.deepEqual(calcularSobAtaque(normais), [], "conjunto homogeneo nao tem ataque");

const comAtaque = [...normais, { id: "x", likes: 100, comments: 400 }];
const achados = calcularSobAtaque(comAtaque);
assert.equal(achados.length, 1);
assert.equal(achados[0].id, "x", "o post com razao muito acima da mediana e apontado");

// Amostra pequena: preferimos nao apontar a apontar sem base.
assert.deepEqual(calcularSobAtaque([{ id: "y", likes: 1, comments: 90 }]), []);

// Piso de comentarios: razao alta com volume irrisorio nao e ataque.
const ruido = [
  { id: "a", likes: 1000, comments: 20 },
  { id: "b", likes: 1000, comments: 22 },
  { id: "c", likes: 1000, comments: 18 },
  { id: "d", likes: 1, comments: 3 },
];
assert.deepEqual(calcularSobAtaque(ruido), [], "3 comentarios em 1 curtida nao e ataque");

// Ausencia nao vira zero: post sem medicao nao entra na conta (invariante 2).
const comNulos = [...normais, { id: "z", likes: null, comments: null }];
assert.deepEqual(calcularSobAtaque(comNulos), []);

console.log("logic-tela: todos os testes passaram");

// ---------------------------------------------------------------- sob ataque por conta
//
// A régua passou a ser a da própria conta, na mesma rede. Estes casos existem para
// provar as duas mentiras que a régua global contava: audiência falante tratada como
// ataque, e conta pequena apanhando escondida dentro da mediana das grandes.
{
  const { calcularSobAtaquePorConta, idadeDoPost } = await import("./logic-tela.js");

  const contas = [
    { id: "nossa", role: "proprio" },
    { id: "rival", role: "par" },
    { id: "falante", role: "lider" },
    { id: "nova", role: "par" },
  ];
  const serie = (account_id, network, razoes, likes = 1000) => razoes.map((r, i) => ({
    post_id: `${account_id}-${network}-${i}`, account_id, network,
    likes, comments: Math.round(r * likes),
  }));

  // "falante": 0,30 comentário por curtida em TODO post — é o jeito da audiência dela.
  // "nossa": normal 0,02; um post a 0,20 (10x o normal).
  // "rival": normal 0,02; um post a 0,10 (5x o normal).
  // "nova": só 2 posts medidos — sem régua.
  const posts = [
    ...serie("falante", "youtube", [0.30, 0.31, 0.29, 0.30, 0.32]),
    ...serie("nossa", "youtube", [0.02, 0.021, 0.019, 0.02, 0.20]),
    ...serie("rival", "instagram", [0.02, 0.02, 0.022, 0.018, 0.10]),
    ...serie("nova", "instagram", [0.02, 0.5]),
  ];

  // Registro do defeito que motivou a troca: a régua global aponta a conta falante.
  assert.ok(calcularSobAtaque(posts).some((p) => p.account_id === "falante"),
    "a régua global deveria mostrar o defeito que motivou a régua por conta");

  const r = calcularSobAtaquePorConta(posts, contas);
  assert.deepEqual(r.nossos.map((p) => p.post_id), ["nossa-youtube-4"],
    "o post nosso a 10x o normal da nossa conta tem de ir para o bloco da campanha");
  assert.deepEqual(r.adversarios.map((p) => p.post_id), ["rival-instagram-4"],
    "o post do rival vai para o bloco de adversários, nunca para o nosso");
  assert.ok(!r.adversarios.some((p) => p.account_id === "falante"),
    "audiência que sempre comenta muito não está sob ataque — está no normal dela");
  assert.ok(Math.abs(r.nossos[0].vezesONormal - 10) < 0.01, "0,20 sobre um normal de 0,02 é 10x");
  assert.ok(Math.abs(r.adversarios[0].vezesONormal - 5) < 0.01);
  assert.equal(r.perfisSemRegua, 1, "a conta com 2 posts fica fora e é CONTADA");
  assert.equal(r.perfisAvaliados, 3);
  assert.equal(r.perfisSemReguaNossos, 0, "a conta própria tem 5 posts, portanto régua ok");
  assert.equal(r.perfisSemReguaAdversarios, 1, "a conta nova é adversária e tem só 2 posts");
  assert.equal(r.perfisAvaliadosNossos, 1);
  assert.equal(r.perfisAvaliadosAdversarios, 2);

  // Piso de comentários continua valendo: 5 comentários a 25x o normal é ruído.
  const pequeno = calcularSobAtaquePorConta([
    ...serie("rival", "instagram", [0.02, 0.02, 0.02, 0.02]),
    { post_id: "p", account_id: "rival", network: "instagram", likes: 10, comments: 5 },
  ], contas);
  assert.equal(pequeno.adversarios.length, 0, "5 comentários não é ataque, mesmo a 25x");

  // A mesma conta em outra rede tem outra régua: normal do YouTube não serve de régua
  // para o Instagram.
  const duasRedes = calcularSobAtaquePorConta([
    ...serie("nossa", "youtube", [0.02, 0.02, 0.02, 0.02]),
    { post_id: "ig", account_id: "nossa", network: "instagram", likes: 1000, comments: 200 },
  ], contas);
  assert.equal(duasRedes.nossos.length, 0, "post de Instagram medido contra a régua do YouTube");
  assert.equal(duasRedes.perfisSemRegua, 1, "o Instagram da conta, sem régua própria, é contado");

  // Ausência nunca vira zero: sem medição o post não entra nem na régua.
  const comNulosPorConta = calcularSobAtaquePorConta([
    ...serie("nossa", "youtube", [0.02, 0.02, 0.02]),
    { post_id: "n1", account_id: "nossa", network: "youtube", likes: null, comments: 90 },
    { post_id: "n2", account_id: "nossa", network: "youtube", likes: 1000, comments: null },
  ], contas);
  assert.equal(comNulosPorConta.perfisSemRegua, 1,
    "post sem medição contou como post medido e completou a régua");

  // Conta arquivada (fora da lista de contas vivas) não aparece em bloco nenhum.
  const arquivada = calcularSobAtaquePorConta(
    serie("sumida", "youtube", [0.02, 0.02, 0.02, 0.02, 0.5]), contas);
  assert.equal(arquivada.nossos.length + arquivada.adversarios.length, 0);
  assert.equal(arquivada.perfisAvaliados, 0);

  assert.deepEqual(calcularSobAtaquePorConta(null, null), {
    nossos: [], adversarios: [], perfisSemRegua: 0, perfisAvaliados: 0,
    perfisSemReguaNossos: 0, perfisSemReguaAdversarios: 0,
    perfisAvaliadosNossos: 0, perfisAvaliadosAdversarios: 0
  });

  // Idade escrita: a seção não tem limite de idade, então a idade precisa aparecer.
  const agora = Date.parse("2026-09-11T12:00:00Z");
  assert.equal(idadeDoPost("2026-09-11T11:30:00Z", agora), "há menos de 1 hora");
  assert.equal(idadeDoPost("2026-09-11T11:00:00Z", agora), "há 1 hora");
  assert.equal(idadeDoPost("2026-09-10T02:00:00Z", agora), "há 34 horas");
  assert.equal(idadeDoPost("2026-09-02T12:00:00Z", agora), "há 9 dias");
  assert.equal(idadeDoPost(null, agora), null, "sem data não vira 'há 0 horas'");
  assert.equal(idadeDoPost("2026-09-12T12:00:00Z", agora), null, "data futura não vira idade negativa");

  console.log("sob ataque por conta: régua própria, separação e idade ok");
}

// ---------------------------------------------------------------- sentimento
{
  const { resumirSentimento, PISO_SENTIMENTO } = await import("./logic-tela.js");

  // Sem análise: null. Quem chama mostra ausência, nunca zero.
  assert.equal(resumirSentimento(null), null);
  assert.equal(resumirSentimento({ analisados: 0 }), null);

  // Abaixo do piso: contagem sim, percentual não.
  const pouco = resumirSentimento({ analisados: 3, positivos: 0, negativos: 3, ironicos: 0 });
  assert.equal(pouco.confiavel, false);
  assert.equal(pouco.pct_negativo, undefined, "percentual sobre amostra minuscula nao pode existir");
  assert.equal(pouco.negativos, 3);

  const ok = resumirSentimento({ analisados: 20, positivos: 12, negativos: 5, ironicos: 3 });
  assert.equal(ok.confiavel, true);
  assert.equal(ok.pct_positivo, 60);
  assert.equal(ok.dominante, "positivo");

  const atacado = resumirSentimento({ analisados: 20, positivos: 4, negativos: 14, ironicos: 2 });
  assert.equal(atacado.dominante, "negativo");

  // Ironia dominante não é lida como negativo: o modelo erra ironia de propósito
  // declarado, e a categoria de duvida existe para isso.
  const ironico = resumirSentimento({ analisados: 20, positivos: 5, negativos: 6, ironicos: 9 });
  assert.equal(ironico.dominante, "ironico_indeterminado");

  assert.ok(PISO_SENTIMENTO >= 10);
  console.log("sentimento: piso e dominancia ok");
}

// ---------------------------------------------------------------- arranque 6h
{
  const { compararArranque, MIN_POSTS_PARA_MEDIANA } = await import("./logic-tela.js");
  const conta = { mediana_curtidas: 300, posts_com_arranque: 10 };

  // Sem medição na janela: null. A tela mostra ausência, não zero.
  assert.equal(compararArranque(null, conta), null);
  assert.equal(compararArranque({ curtidas_arranque: null, horas_cobertas: 5 }, conta), null);

  const acima = compararArranque({ curtidas_arranque: 450, horas_cobertas: 5.5, medicoes: 2 }, conta);
  assert.equal(acima.veredito, "acima");
  assert.equal(acima.diferenca_pct, 50);
  assert.equal(acima.janela_parcial, false);

  assert.equal(compararArranque({ curtidas_arranque: 200, horas_cobertas: 6, medicoes: 2 }, conta).veredito, "abaixo");
  // Faixa morta: 6% de diferença não é sinal, é ruído.
  assert.equal(compararArranque({ curtidas_arranque: 318, horas_cobertas: 6, medicoes: 2 }, conta).veredito, "no_padrao");

  // Janela curta é declarada: 1 medição a 40 min não é "arranque de 6 horas".
  assert.equal(compararArranque({ curtidas_arranque: 90, horas_cobertas: 0.7, medicoes: 1 }, conta).janela_parcial, true);

  // Mediana sobre poucos posts não vira régua: número existe, comparação não.
  const semRegua = compararArranque(
    { curtidas_arranque: 450, horas_cobertas: 6, medicoes: 2 },
    { mediana_curtidas: 300, posts_com_arranque: MIN_POSTS_PARA_MEDIANA - 1 },
  );
  assert.equal(semRegua.referencia, null);
  assert.equal(semRegua.veredito, null);
  assert.equal(semRegua.curtidas, 450);

  // Conta sem mediana nenhuma também não inventa comparação.
  assert.equal(compararArranque({ curtidas_arranque: 10, horas_cobertas: 6 }, undefined).referencia, null);
  console.log("arranque: janela, regua e faixa morta ok");
}

// --- invariante 12: comparabilidade
import {
  agruparPorComparabilidade, razaoDePorte, taxaEhExibivel, resumirDesempenhoDePosts,
} from "./logic-tela.js";

assert.equal(razaoDePorte(2010000, 127000).toFixed(2), "15.83");
assert.equal(razaoDePorte(127000, 2010000).toFixed(2), "15.83", "razao nao depende da ordem");
assert.equal(razaoDePorte(0, 100), Infinity, "sem seguidores nao ha razao");
assert.equal(razaoDePorte(null, 100), Infinity);

assert.equal(taxaEhExibivel({ followers: 800 }), false, "piso de 1.000 seguidores");
assert.equal(taxaEhExibivel({ followers: 1000 }), true);
assert.equal(taxaEhExibivel({ followers: 5e6, taxa_e_confiavel: false }), false,
  "view mandou nao confiar");

// O cenario real do banco: Tabata no YouTube tem 127k contra 2,01M do Kim.
const real = [
  { account_id: "t-yt", network: "youtube", role: "proprio", followers: 127000,  mobilizacao_pct: 0.0025 },
  { account_id: "k-yt", network: "youtube", role: "par",     followers: 2010000, mobilizacao_pct: 0.0078 },
  { account_id: "b-yt", network: "youtube", role: "lider",   followers: 496000,  mobilizacao_pct: 0.0022 },
  { account_id: "t-tt", network: "tiktok",  role: "proprio", followers: 1100000, mobilizacao_pct: 0.0000082 },
  { account_id: "k-tt", network: "tiktok",  role: "par",     followers: 1800000, mobilizacao_pct: 0.00025 },
  { account_id: "b-tt", network: "tiktok",  role: "lider",   followers: 899200,  mobilizacao_pct: 0.0076 },
];
const grupos = agruparPorComparabilidade(real);
const yt = grupos.find((g) => g.network === "youtube");
const tt = grupos.find((g) => g.network === "tiktok");

assert.equal(grupos.length, 2, "rede e o primeiro corte");
assert.deepEqual(yt.pareo.map((c) => c.account_id), ["t-yt"],
  "no YouTube a conta propria nao tem pareo: 496k e 3,9x e 2,01M e 15,8x");
assert.deepEqual(yt.foraDeFaixa.map((c) => c.account_id), ["k-yt", "b-yt"],
  "os dois viram referencia, ordenados por porte");
assert.equal(yt.foraDeFaixa[0].maior, true, "Kim e maior que a propria");

assert.equal(tt.pareo.length, 3, "no TikTok 899k, 1,1M e 1,8M sao o mesmo porte");
assert.deepEqual(tt.pareo.map((c) => c.account_id), ["b-tt", "k-tt", "t-tt"],
  "ordenado por taxa; a propria fica em ultimo porque e onde ela esta");
assert.deepEqual(tt.foraDeFaixa, [], "ninguem fora de faixa no TikTok");

// A fronteira do log10 nao pode voltar: 899.200 (faixa 5) e 1.100.000 (faixa 6)
// sao 1,22x e precisam continuar sendo pareo.
assert.ok(tt.pareo.some((c) => c.account_id === "b-tt"),
  "artefato de fronteira do log10 nao pode separar 899k de 1,1M");

// Sem conta propria nao ha ancora, e ninguem entra em ranking.
const semAncora = agruparPorComparabilidade([
  { account_id: "x", network: "x", role: "par", followers: 5000, mobilizacao_pct: 0.1 },
]);
assert.equal(semAncora[0].semAncora, true);
assert.deepEqual(semAncora[0].pareo, [], "sem ancora ninguem e pareo");
assert.equal(semAncora[0].foraDeFaixa.length, 1);

assert.deepEqual(agruparPorComparabilidade([]), [], "ranking vazio nao inventa grupo");
assert.deepEqual(agruparPorComparabilidade(null), [], "null nao quebra a tela");

// --- desempenho de conteudo
const vazio = resumirDesempenhoDePosts([]);
assert.deepEqual(vazio, { melhores: [], medianas: new Map(), mediana: null, total: 0 });
assert.equal(resumirDesempenhoDePosts([{ likes: null, comments: 3 }]).total, 0,
  "sem curtidas medidas o post nao entra: ausencia nao vira zero (inv. 2)");

const r = resumirDesempenhoDePosts(
  [{ likes: 10, comments: 0 }, { likes: 100, comments: 0 }, { likes: 1000, comments: 0 }],
  { topo: 2 });
assert.equal(r.total, 3);
assert.equal(r.mediana, 100, "mediana impar");
assert.deepEqual(r.melhores.map((p) => p.engajamento), [1000, 100], "topo respeita o limite");
assert.equal(
  resumirDesempenhoDePosts([{ likes: 10, comments: 0 }, { likes: 20, comments: 0 }]).mediana, 15,
  "mediana par e a media dos dois centrais");
assert.equal(resumirDesempenhoDePosts([{ likes: 5, comments: 2 }]).melhores[0].engajamento, 7,
  "engajamento soma curtidas e comentarios");

// A regua e por rede, e a ordem e pelo multiplo dela.
//
// Este e o caso real que motivou a correcao, em miniatura: o Instagram tem
// numeros dez vezes maiores, mas o melhor post da conta e o do YouTube, que
// rendeu 7x o normal do YouTube. Ordenar por numero cru poria os dois posts de
// Instagram na frente e a barra do YouTube no chao do grafico.
{
  const misto = resumirDesempenhoDePosts([
    { network: "instagram", likes: 5000, comments: 0 },  // 1,0x da regua 5000
    { network: "instagram", likes: 5000, comments: 0 },  // 1,0x
    { network: "youtube", likes: 1400, comments: 0 },    // 7,0x da regua 200
    { network: "youtube", likes: 200, comments: 0 },     // 1,0x
    { network: "youtube", likes: 200, comments: 0 },     // 1,0x
  ]);

  assert.equal(misto.medianas.get("instagram"), 5000, "regua do instagram e so do instagram");
  assert.equal(misto.medianas.get("youtube"), 200, "regua do youtube e so do youtube");
  assert.equal(misto.mediana, null,
    "com duas redes nao existe regua unica: um numero so seria a mediana de duas populacoes coladas");
  assert.equal(misto.melhores[0].network, "youtube",
    "o melhor post e o que mais superou a propria rede, nao o de maior numero");
  assert.equal(misto.melhores[0].multiplo, 7, "1400 contra regua 200 da 7x");

  // Regua zerada nao divide: 0/0 viraria numero inventado (inv. 13).
  const zerado = resumirDesempenhoDePosts([{ network: "tiktok", likes: 0, comments: 0 }]);
  assert.equal(zerado.total, 1, "post medido em zero e medicao, nao ausencia");
  assert.equal(zerado.melhores[0].multiplo, null, "sem normal nao ha multiplo a afirmar");
}

console.log("logic-tela: todos os testes passaram");

// --- organizarPorRede: a decisão de qual post fica grande, e por quê
{
  const { organizarPorRede } = await import("./logic-tela.js");

  const posts = [
    { post_id: "yt1", network: "youtube",   comments: 100, likes: 1000 },
    { post_id: "yt2", network: "youtube",   comments: 800, likes: 200 },
    { post_id: "ig1", network: "instagram", comments: 50,  likes: 9000 },
    { post_id: "ig2", network: "instagram", comments: 10,  likes: 4000 },
  ];

  const porComentarios = organizarPorRede(posts, { criterio: "comentarios" });
  const yt = porComentarios.find((b) => b.rede === "youtube");
  const ig = porComentarios.find((b) => b.rede === "instagram");
  assert.equal(yt.destaque.post_id, "yt2", "destaque e por rede, nao global");
  assert.equal(ig.destaque.post_id, "ig1");
  assert.equal(yt.outros.length, 1, "o destaque nao se repete na grade");

  // O post com mais curtidas do mundo (ig1) nao pode roubar o destaque do YouTube.
  const porCurtidas = organizarPorRede(posts, { criterio: "curtidas" });
  assert.equal(porCurtidas.find((b) => b.rede === "youtube").destaque.post_id, "yt1");
  assert.equal(porCurtidas.find((b) => b.rede === "instagram").destaque.post_id, "ig1");

  // Metrica ausente e desconhecida, nao zero: nao ganha e nao perde por padrao.
  const comNulo = organizarPorRede(
    [{ post_id: "a", network: "x", comments: null, likes: 5 },
     { post_id: "b", network: "x", comments: 3, likes: 5 }],
    { criterio: "comentarios" });
  assert.equal(comNulo[0].destaque.post_id, "b", "null nunca vence uma medicao real");

  // Rede inteira sem a metrica: sem destaque, e a faixa dira isso.
  const semMetrica = organizarPorRede(
    [{ post_id: "a", network: "x", comments: null, likes: null }],
    { criterio: "comentarios" });
  assert.equal(semMetrica[0].destaque, null);
  assert.equal(semMetrica[0].motivo, null);

  // Criterio "ataque" sem ninguem apanhando: nao promove o menos ruim.
  const semAtaque = organizarPorRede(posts, { criterio: "ataque" });
  const igSemAtaque = semAtaque.find((b) => b.rede === "instagram");
  assert.equal(igSemAtaque.destaque, null, "sem ataque a faixa fica sem destaque");
  assert.equal(igSemAtaque.outros.length, 2, "e nenhum post some da grade");

  // Rede com mais posts medidos vem primeiro.
  const ordem = organizarPorRede(
    [{ post_id: "a", network: "tiktok", comments: 1, likes: 1 },
     { post_id: "b", network: "youtube", comments: 1, likes: 1 },
     { post_id: "c", network: "youtube", comments: 1, likes: 1 }],
    { criterio: "comentarios" });
  assert.equal(ordem[0].rede, "youtube");
}

console.log("organizarPorRede: todos os casos passaram.");

// --- Share of Voice e rendimento por formato (views da 0015)
import {
  montarShareOfVoice,
  fraseDoDenominador,
  montarRendimentoPorFormato,
  rotuloFormatadoFormato,
  calcularEficienciaFormato,
} from "./logic-tela.js";
{
  // Linhas como a v_share_of_voice devolve: numeric vem do Postgres como string.
  const linha = (o) => ({
    contas_fora_do_calculo: 0, total_candidatos_disputa: 800,
    share_of_voice: null, motivo_sem_share: null, ...o,
  });

  const blocos = montarShareOfVoice([
    linha({ handle: "propria", network: "instagram", faixa: 4, share_of_voice: "0.36" }),
    linha({ handle: "rival",   network: "instagram", faixa: 4, share_of_voice: "0.64" }),
    linha({ handle: "gigante", network: "instagram", faixa: 6,
            motivo_sem_share: "sozinho na faixa comparavel" }),
    linha({ handle: "semseg",  network: "instagram", faixa: null, contas_fora_do_calculo: 1,
            motivo_sem_share: "sem medicao de seguidores" }),
    linha({ handle: "tk",      network: "tiktok", faixa: 4,
            motivo_sem_share: "sem medicao de post na janela" }),
  ]);

  const igFaixa4 = blocos.find((b) => b.rede === "instagram" && b.faixa === 4);
  assert.equal(igFaixa4.comparavel, true);
  assert.equal(igFaixa4.linhas[0].handle, "rival", "fatia maior tem de vir primeiro");

  // Faixa de porte diferente NAO entra no mesmo bloco (inv. 12).
  assert.ok(blocos.find((b) => b.rede === "instagram" && b.faixa === 6),
    "gigante foi misturado na faixa da campanha");

  // Rede sem coleta: o bloco existe, nao e comparavel, e carrega o motivo. Some da
  // tela seria tao ruim quanto mostrar 0% — a campanha precisa saber que faltou dado.
  const tk = blocos.find((b) => b.rede === "tiktok");
  assert.equal(tk.comparavel, false);
  assert.equal(tk.motivo, "sem medicao de post na janela");
  assert.equal(tk.linhas.length, 1, "a linha sumiu junto com a fatia");

  // Conta sem fatia vai para o fim do bloco, nunca para fora dele.
  const semPorte = blocos.find((b) => b.faixa === null);
  assert.equal(semPorte.motivo, "sem medicao de seguidores");
  assert.equal(semPorte.contas_fora_do_calculo, 1);

  // Blocos comparaveis primeiro: a tela abre no que da para comparar.
  assert.equal(blocos[0].comparavel, true);

  // Teste de fallbackRede: quando nenhuma faixa atinge minContas, mas a rede tem >= 2 contas
  const linhasCasoReal = [
    linha({ handle: "pequeno", network: "instagram", faixa: 3, posts_medidos: 4, posts: 8, interacoes: 300, motivo_sem_share: "sozinho na faixa comparavel" }),
    linha({ handle: "medio",   network: "instagram", faixa: 4, posts_medidos: 10, posts: 10, interacoes: 2700, motivo_sem_share: "sozinho na faixa comparavel" }),
    linha({ handle: "gigante", network: "instagram", faixa: 6, posts_medidos: 7, posts: 14, interacoes: 47000, motivo_sem_share: "sozinho na faixa comparavel" }),
    linha({ handle: "tiktoker", network: "tiktok", faixa: 4, posts_medidos: 5, posts: 5, interacoes: 50, motivo_sem_share: "sozinho na faixa comparavel" }),
  ];

  const blocosFallback = montarShareOfVoice(linhasCasoReal, { fallbackRede: true });
  const igConsolidado = blocosFallback.find((b) => b.rede === "instagram");
  assert.ok(igConsolidado, "deve gerar bloco para o instagram");
  assert.equal(igConsolidado.modo, "consolidado");
  assert.equal(igConsolidado.comparavel, true, "deve se tornar comparavel no modo consolidado");
  assert.equal(igConsolidado.linhas.length, 3, "deve incluir os 3 candidatos");
  assert.equal(igConsolidado.linhas[0].handle, "gigante", "maior volume de interacao fica em primeiro");
  assert.ok(Number(igConsolidado.linhas[0].share_of_voice) > 0.9, "gigante deve ter mais de 90% da fatia");

  const tkUnico = blocosFallback.find((b) => b.rede === "tiktok");
  assert.ok(tkUnico, "deve manter bloco do tiktok");
  assert.equal(tkUnico.modo, "conta_unica", "tiktok com apenas 1 conta vira modo conta_unica");

  // --- denominador da disputa
  assert.match(fraseDoDenominador(igFaixa4), /de 800 candidatos na disputa/);
  assert.equal(fraseDoDenominador({ ...igFaixa4, total_candidatos_disputa: null }), null,
    "sem total_candidatos_disputa a frase tem de sumir, nao chutar numero");

  // --- rendimento por formato
  const fmt = (o) => ({ account_id: "A", posts_na_rede: 4, ...o });
  const rend = montarRendimentoPorFormato([
    fmt({ network: "youtube", format: "short", mediana_interacoes: "77", n: 1, formatos_na_rede: 2 }),
    fmt({ network: "youtube", format: "video", mediana_interacoes: "20", n: 3, formatos_na_rede: 2 }),
    fmt({ network: "tiktok",  format: "video", mediana_interacoes: "420", n: 1, formatos_na_rede: 1 }),
    fmt({ network: "instagram", format: "reel", mediana_interacoes: "110", n: 1, formatos_na_rede: 2 }),
    fmt({ network: "instagram", format: "foto", mediana_interacoes: "55", n: 1, formatos_na_rede: 2 }),
    fmt({ network: "instagram", format: null,   mediana_interacoes: "30", n: 1, formatos_na_rede: 2 }),
  ]);

  // TikTok tem um formato so: nao vira bloco, e nao ha regra escrita para isso.
  assert.equal(rend.find((b) => b.rede === "tiktok"), undefined,
    "rede de formato unico virou comparacao de uma barra so");

  const yt = rend.find((b) => b.rede === "youtube");
  assert.deepEqual(yt.formatos.map((f) => f.format), ["short", "video"],
    "mediana maior tem de vir primeiro");

  // Formato desconhecido nao entra na comparacao, mas continua visivel.
  const ig = rend.find((b) => b.rede === "instagram");
  assert.deepEqual(ig.formatos.map((f) => f.format), ["reel", "foto"]);
  assert.equal(Number(ig.sem_formato.n), 1, "post sem formato sumiu da tela");

  // Filtro por conta: a tela mostra a campanha, nao o adversario junto.
  const outraConta = montarRendimentoPorFormato([
    fmt({ account_id: "B", network: "youtube", format: "short", mediana_interacoes: "1", n: 1, formatos_na_rede: 2 }),
    fmt({ account_id: "B", network: "youtube", format: "video", mediana_interacoes: "2", n: 1, formatos_na_rede: 2 }),
  ], "A");
  assert.equal(outraConta.length, 0);

  // --- rótulo contextual e identidade visual de formatos
  assert.equal(rotuloFormatadoFormato("short", "youtube"), "⚡ Short");
  assert.equal(rotuloFormatadoFormato("reel", "instagram"), "⚡ Reel");
  assert.equal(rotuloFormatadoFormato("video", "youtube"), "🎬 Vídeo Longo");
  assert.equal(rotuloFormatadoFormato("foto", "instagram"), "🖼️ Foto");
  assert.equal(rotuloFormatadoFormato("carousel", "instagram"), "📑 Carrossel");
  assert.equal(rotuloFormatadoFormato(null), "📄 Sem Formato");

  // --- cálculo de eficiência comparativa de formatos
  const efLider = calcularEficienciaFormato(yt.formatos, "youtube");
  assert.equal(efLider.temComparacao, true);
  assert.equal(efLider.deltaPct, 285);
  assert.ok(efLider.badge.includes("+285%"));
  assert.ok(efLider.frase.includes("⚡ Short"));
  assert.ok(efLider.frase.includes("🎬 Vídeo Longo"));

  const efEmpate = calcularEficienciaFormato([
    { format: "short", mediana_interacoes: 100 },
    { format: "video", mediana_interacoes: 100 }
  ], "youtube");
  assert.equal(efEmpate.deltaPct, 0);
  assert.equal(efEmpate.badge, "⚖️ Rendimento Equivalente");

  assert.equal(calcularEficienciaFormato([{ format: "video", mediana_interacoes: 50 }]).temComparacao, false);
}

// ---------------------------------------------------------------- Sistema Saiba Mais
{
  const { renderizarBotaoSaibaMais, TEXTOS_SAIBA_MAIS } = await import("./logic-tela.js");

  assert.ok(TEXTOS_SAIBA_MAIS.saude_coleta, "chave saude_coleta deve existir");
  assert.ok(TEXTOS_SAIBA_MAIS.termometro_executivo, "chave termometro_executivo deve existir");
  assert.ok(TEXTOS_SAIBA_MAIS.confronto_desempenho, "chave confronto_desempenho deve existir");
  assert.ok(TEXTOS_SAIBA_MAIS.share_of_voice, "chave share_of_voice deve existir");
  assert.ok(TEXTOS_SAIBA_MAIS.rendimento_formato, "chave rendimento_formato deve existir");
  assert.ok(TEXTOS_SAIBA_MAIS.analise_regional, "chave analise_regional deve existir");

  for (const [k, v] of Object.entries(TEXTOS_SAIBA_MAIS)) {
    assert.ok(v.titulo && v.titulo.length > 0, `chave ${k} deve ter título`);
    assert.ok(v.oQueMostra && v.oQueMostra.length > 0, `chave ${k} deve ter texto 'O que mostra'`);
    assert.ok(v.paraQueServe && v.paraQueServe.length > 0, `chave ${k} deve ter texto 'Para que serve'`);
  }

  const html = renderizarBotaoSaibaMais("share_of_voice");
  assert.ok(html.includes('class="btn-saiba-mais"'), "deve renderizar o botão saiba mais");
  assert.ok(html.includes('class="saiba-mais-popover"'), "deve renderizar o popover");
  assert.ok(html.includes("💡 O que mostra"), "deve conter a tag 'O que mostra'");
  assert.ok(html.includes("🎯 Para que serve"), "deve conter a tag 'Para que serve'");
  assert.ok(html.includes("Fatia da Conversa"), "deve conter o título correto");
}

console.log("share of voice + formato + saiba mais: todos os casos passaram.");

// ---------------------------------------------------------------- Visão de Campanha (Nossa Campanha vs Concorrentes)
{
  const { organizarPorRede } = await import("./logic-tela.js");

  const contas = [
    { id: "acc-propria", role: "proprio" },
    { id: "acc-rival-1", role: "adversario" },
    { id: "acc-rival-2", role: "lider" }
  ];
  const mapContas = new Map(contas.map(c => [c.id, c]));

  const posts = [
    { post_id: "p-proprio-1", account_id: "acc-propria", network: "youtube", comments: 300, likes: 1500 },
    { post_id: "p-proprio-2", account_id: "acc-propria", network: "youtube", comments: 100, likes: 500 },
    { post_id: "p-rival-1",   account_id: "acc-rival-1", network: "youtube", comments: 1200, likes: 8000 },
    { post_id: "p-rival-2",   account_id: "acc-rival-2", network: "youtube", comments: 600, likes: 4000 }
  ];

  // Visão 'proprio': só considera a nossa campanha
  const postsNossos = posts.filter(p => mapContas.get(p.account_id)?.role === "proprio");
  const bandasNossas = organizarPorRede(postsNossos, { criterio: "comentarios" });
  assert.equal(bandasNossas[0].destaque.post_id, "p-proprio-1", "destaque próprio deve ser p-proprio-1 com 300 comentários");
  assert.equal(bandasNossas[0].total, 2);

  // Visão 'adversario': só considera os concorrentes
  const postsAdversarios = posts.filter(p => mapContas.get(p.account_id)?.role !== "proprio");
  const bandasAdversarios = organizarPorRede(postsAdversarios, { criterio: "comentarios" });
  assert.equal(bandasAdversarios[0].destaque.post_id, "p-rival-1", "destaque adversário deve ser p-rival-1 com 1200 comentários");
  assert.equal(bandasAdversarios[0].total, 2);

  console.log("visao de campanha: separação Nossa Campanha vs Concorrentes ok");
}

