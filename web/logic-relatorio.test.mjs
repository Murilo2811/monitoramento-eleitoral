// Teste da estrutura do relatório em PDF.
//
// O relatório sai do sistema e não volta: vai para os responsáveis pela campanha no
// partido, não tem login, não expira e não tem como ser corrigido depois. Isso muda
// o que este teste precisa provar. Não basta o número estar certo — o documento não
// pode AFIRMAR nada que os dados não sustentem.
//
// Os modos de mentir que estão cobertos aqui:
//   1. ausência virando zero (inv. 2, 7 e 13)
//   2. período pedido maior que a série, impresso como se estivesse cheio
//   3. contas de portes diferentes no mesmo ranking (inv. 12)
//   4. posição relativa sem o denominador da disputa
//   5. texto de eleitor viajando dentro do documento (inv. 5 e 10)
//
// Rodar: node web/logic-relatorio.test.mjs

import assert from "node:assert/strict";
import {
  montarRelatorio, ausenciasDeclaradas, ORDEM_DOS_BLOCOS, RESSALVAS, PISO_REGIONAL,
} from "./logic-relatorio.js";

const FIM = new Date("2026-09-10T12:00:00Z");
const INICIO = new Date("2026-09-03T12:00:00Z");

const conta = (over = {}) => ({
  account_id: "a1", handle: "campanha", network: "instagram", role: "proprio",
  followers: 50000, posts: 8, faixa: 4, taxa_e_confiavel: true,
  taxa_de_vaidade: 0.02, taxa_de_mobilizacao_aprox: 0.004, mobilizacao_e_completa: false,
  ...over,
});

const post = (over = {}) => ({
  post_id: "p1", network: "instagram", published_at: "2026-09-05T10:00:00Z",
  likes: 1000, comments: 100, format: "reel", collected_at: "2026-09-10T06:00:00Z",
  ...over,
});

const base = {
  inicio: INICIO, fim: FIM,
  campanha: { candidato: "Fulana", cargo: "Deputado Federal", total_candidatos_disputa: 800 },
  diasDeSerie: 30,
};

// ----------------------------------------------------- 1. ausência nunca é zero

{
  const r = montarRelatorio({ ...base, ranking: [], posts: [], saude: [] });

  for (const nome of ORDEM_DOS_BLOCOS) {
    const b = r.blocos[nome];
    assert.equal(b.presente, false, `bloco '${nome}' se disse presente sem dado nenhum`);
    assert.equal(typeof b.motivo, "string", `bloco '${nome}' ausente sem motivo escrito`);
    assert.ok(b.motivo.length > 10, `motivo do bloco '${nome}' curto demais para explicar`);
    assert.equal(b.dados, undefined, `bloco '${nome}' ausente veio com dados`);
  }

  const serializado = JSON.stringify(r.blocos);
  assert.ok(!/:0[,}]/.test(serializado),
    "algum bloco ausente devolveu 0 — zero é uma afirmação, e falsa (inv. 2, 7 e 13)");

  assert.equal(ausenciasDeclaradas(r).length, ORDEM_DOS_BLOCOS.length,
    "todas as ausências têm de entrar no sumário da capa");
}
console.log("ok  sem dado: todo bloco sai ausente, com motivo escrito, e nenhum zero");

// ------------------------------------- 2. período maior que a série é declarado

{
  const r = montarRelatorio({
    ...base,
    inicio: new Date("2026-06-01T00:00:00Z"),
    serieComecaEm: new Date("2026-08-28T00:00:00Z"),
    diasDeSerie: 13,
  });
  assert.equal(r.serie.periodo_excede_serie, true,
    "pediu 100 dias com 13 de coleta e o relatório não avisou");
  assert.match(r.serie.aviso, /2026-08-28/,
    "o aviso tem de dizer a partir de quando existe dado");
}
{
  const r = montarRelatorio({ ...base, serieComecaEm: new Date("2026-08-01T00:00:00Z") });
  assert.equal(r.serie.periodo_excede_serie, false);
  assert.equal(r.serie.aviso, null, "período que cabe na série não pode gerar aviso");
}
console.log("ok  período maior que a série sai declarado, não como janela cheia");

// -------------------------------------------- 3. invariante 12 no ranking impresso

{
  // Própria com 50 mil; um par com 30 mil; um "líder" com 2 milhões.
  const ranking = [
    conta(),
    conta({ account_id: "a2", handle: "par", role: "par", followers: 30000 }),
    conta({ account_id: "a3", handle: "lider", role: "lider", followers: 2000000, faixa: 6 }),
  ];
  const r = montarRelatorio({ ...base, ranking });
  assert.equal(r.blocos.ranking.presente, true);

  const idsNoRanking = r.blocos.ranking.dados.grupos
    .flatMap((g) => g.pareo.map((c) => c.account_id));
  assert.ok(idsNoRanking.includes("a1") && idsNoRanking.includes("a2"),
    "contas da mesma ordem de grandeza têm de dividir o ranking");
  assert.ok(!idsNoRanking.includes("a3"),
    "conta 40x maior entrou no mesmo ranking — inv. 12 violada no papel");

  const refs = r.blocos.ranking.dados.referencias.map((c) => c.account_id);
  assert.deepEqual(refs, ["a3"], "quem está fora de faixa vira linha de referência, não some");

  assert.equal(r.blocos.ranking.dados.denominador, "de 800 candidatos na disputa",
    "posição relativa sem denominador mente por omissão");
}
console.log("ok  ranking separa páreo de referência e carrega o denominador da disputa");

// ------------------------------- 3b. sem denominador declarado, a frase é omitida

{
  const r = montarRelatorio({
    ...base,
    campanha: { candidato: "Fulana", total_candidatos_disputa: null },
    ranking: [conta(), conta({ account_id: "a2", role: "par", followers: 30000 })],
  });
  assert.equal(r.blocos.ranking.dados.denominador, null,
    "sem total_candidatos_disputa a frase tem de sumir, nunca ser chutada (inv. 13)");
}
console.log("ok  denominador ausente omite a frase em vez de inventar número");

// ------------------------------------- 4. ranking sem par comparável é ausência

{
  const r = montarRelatorio({
    ...base,
    ranking: [conta(), conta({ account_id: "a3", role: "lider", followers: 2000000, faixa: 6 })],
  });
  assert.equal(r.blocos.ranking.presente, false,
    "uma conta própria e um gigante não formam ranking");
  assert.match(r.blocos.ranking.motivo, /ordem de grandeza/);
}
console.log("ok  sem duas contas do mesmo porte o ranking sai ausente, com motivo");

// ------------------------------------------ 5. conteúdos trazem melhores E piores

{
  const posts = [
    post({ post_id: "otimo", likes: 5000, comments: 400 }),
    post({ post_id: "medio", likes: 1000, comments: 100 }),
    post({ post_id: "fraco", likes: 50, comments: 2 }),
  ];
  const r = montarRelatorio({ ...base, posts });
  assert.equal(r.blocos.conteudos.presente, true);
  assert.equal(r.blocos.conteudos.dados.melhores[0].post_id, "otimo");
  assert.equal(r.blocos.conteudos.dados.piores[0].post_id, "fraco",
    "o relatório vai para quem decide orçamento: os piores não podem sumir");
  assert.equal(r.blocos.conteudos.dados.total, 3);
  assert.equal(r.blocos.conteudos.dados.mediana, 1100, "mediana é a régua contra o topo");
}
console.log("ok  conteúdos trazem os melhores, os piores e a mediana da própria conta");

// ------------------------------------------- 5b. post sem medição não vira zero

{
  const r = montarRelatorio({ ...base, posts: [post({ post_id: "sem", likes: null })] });
  assert.equal(r.blocos.conteudos.presente, false,
    "post sem medição não pode entrar como engajamento zero");
}
console.log("ok  post sem medição sai de fora, não entra como zero");

// ---------------------------------------- 6. sentimento desligado é declarado

{
  const r = montarRelatorio({ ...base, iaConfigurada: false, sentimento: [] });
  assert.equal(r.blocos.sentimento.presente, false);
  assert.match(r.blocos.sentimento.motivo, /não configurado/);
}
{
  // Ligado, mas com amostra abaixo do piso de 10.
  const r = montarRelatorio({
    ...base, iaConfigurada: true,
    sentimento: [{ analisados: 4, positivos: 1, negativos: 3, ironicos: 0 }],
  });
  assert.equal(r.blocos.sentimento.presente, false,
    "4 comentários não viram '75% negativo' num documento que circula");
  assert.match(r.blocos.sentimento.motivo, /Amostra insuficiente/);
}
{
  const r = montarRelatorio({
    ...base, iaConfigurada: true,
    sentimento: [
      { analisados: 30, positivos: 18, negativos: 6, ironicos: 6 },
      { analisados: 30, positivos: 12, negativos: 12, ironicos: 6 },
    ],
  });
  assert.equal(r.blocos.sentimento.presente, true);
  assert.equal(r.blocos.sentimento.dados.analisados, 60, "soma as linhas do período");
  assert.equal(r.blocos.sentimento.dados.pct_positivo, 50);
}
console.log("ok  sentimento: desligado, abaixo do piso e agregado do período");

// ------------------------------------------------- 7. piso geográfico

{
  const r = montarRelatorio({ ...base, regional: [{ comentarios: PISO_REGIONAL - 1 }] });
  assert.equal(r.blocos.regional.presente, false, "abaixo do piso o mapa não sai");
  assert.match(r.blocos.regional.motivo, /piso de 30/);
}
{
  const r = montarRelatorio({ ...base, regional: [{ comentarios: 20 }, { comentarios: 20 }] });
  assert.equal(r.blocos.regional.presente, true, "40 comentários com sinal passam do piso");
  assert.equal(r.blocos.regional.dados.comentarios_com_sinal, 40);
}
console.log("ok  indicador geográfico respeita o piso de 30 comentários com sinal");

// ------------------------------------ 8. rede que falhou aparece, não desaparece

{
  const saude = [
    { network: "instagram", last_success_at: "2026-09-10T06:00:00Z", consecutive_failures: 0 },
    { network: "tiktok", last_success_at: "2026-09-07T06:00:00Z", consecutive_failures: 3 },
  ];
  const r = montarRelatorio({ ...base, saude });
  assert.equal(r.blocos.saude.presente, true,
    "rede com falha não pode derrubar o bloco de saúde das outras (M10)");
  assert.equal(r.blocos.saude.dados.todas_saudaveis, false);
  assert.deepEqual(r.blocos.saude.dados.falhas.map((f) => f.network), ["tiktok"],
    "a rede que parou tem de aparecer NOMEADA, com a última coleta boa");
}
console.log("ok  saúde da coleta entra no relatório e nomeia a rede que parou");

// ---------------------------------------------- 9. as ressalvas são incondicionais

{
  const cheio = montarRelatorio({
    ...base, ranking: [conta(), conta({ account_id: "a2", role: "par", followers: 30000 })],
    posts: [post()], saude: [{ network: "instagram", consecutive_failures: 0 }],
  });
  const vazio = montarRelatorio({ ...base });
  assert.deepEqual(cheio.ressalvas, RESSALVAS);
  assert.deepEqual(vazio.ressalvas, RESSALVAS,
    "ressalva que só aparece quando o dado está ruim ensina o leitor a ignorá-la");
  assert.equal(RESSALVAS.length, 4);
}
console.log("ok  as quatro ressalvas saem em todo relatório, sem condição");

// ------------------------------- 10. nenhum texto de eleitor na estrutura

{
  const r = montarRelatorio({
    ...base, iaConfigurada: true,
    sentimento: [{ analisados: 30, positivos: 20, negativos: 5, ironicos: 5 }],
    posts: [post()],
  });
  const serializado = JSON.stringify(r.blocos);
  for (const proibido of ["comment_text", "author_hash", "comentario_texto"]) {
    assert.ok(!serializado.includes(proibido),
      `a estrutura do relatório carrega '${proibido}' — inv. 5 e 10: um PDF não expira`);
  }
}
console.log("ok  a estrutura não carrega texto nem identificador de comentarista");

console.log("\nTodas as asserções do relatório passaram.");
