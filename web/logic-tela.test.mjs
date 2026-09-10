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
assert.deepEqual(vazio, { melhores: [], mediana: null, total: 0 });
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
