import assert from "node:assert/strict";

console.log("Iniciando testes de filtro de candidatos arquivados...");

// 1. Simulação de contas do banco
const contasDb = [
  { id: "c1", handle: "@proprio", role: "proprio", arquivado_em: null, active: true },
  { id: "c2", handle: "@rival_ativo", role: "adversario", arquivado_em: null, active: true },
  { id: "c3", handle: "@rival_arquivado", role: "adversario", arquivado_em: "2026-08-10T12:00:00Z", active: false }
];

// Regra aplicada no painel:
const contasVivas = contasDb.filter((c) => !c.arquivado_em);
const idsContasVivas = new Set(contasVivas.map((c) => c.id));

assert.equal(contasVivas.length, 2, "Apenas 2 contas devem estar vigentes");
assert.ok(!idsContasVivas.has("c3"), "Conta arquivada c3 não deve constar em idsContasVivas");

// 2. Filtragem de posts da galeria e desempenho
const postsDb = [
  { id: "p1", post_id: "p1", account_id: "c1", caption: "Post da campanha" },
  { id: "p2", post_id: "p2", account_id: "c2", caption: "Post do rival ativo" },
  { id: "p3", post_id: "p3", account_id: "c3", caption: "Post do candidato arquivado" }
];

const postsFiltrados = postsDb.filter((p) => idsContasVivas.has(p.account_id));
assert.equal(postsFiltrados.length, 2, "Posts de candidatos arquivados devem ser removidos");
assert.ok(!postsFiltrados.some((p) => p.account_id === "c3"), "Post do candidato arquivado vazou para as análises");

// 3. Filtragem de rankings
const rankingDb = [
  { account_id: "c1", taxa_de_mobilizacao: 0.05, posts: 10 },
  { account_id: "c2", taxa_de_mobilizacao: 0.04, posts: 8 },
  { account_id: "c3", taxa_de_mobilizacao: 0.08, posts: 15 }
];

const rankingFiltrado = rankingDb.filter((r) => idsContasVivas.has(r.account_id));
assert.equal(rankingFiltrado.length, 2, "Ranking não pode conter candidato arquivado");
assert.ok(!rankingFiltrado.some((r) => r.account_id === "c3"));

// 4. Filtragem de Diretrizes Táticas (O que fazer)
const diretrizesDb = [
  { account_id: "c1", diretriz_tatica: { foco_principal: "Ativar base" } },
  { account_id: "c2", diretriz_tatica: { foco_principal: "Contra-atacar" } },
  { account_id: "c3", diretriz_tatica: { foco_principal: "Ignorar" } }
];

const mapaDiretrizes = {};
for (const d of diretrizesDb) {
  if (d.account_id && idsContasVivas.has(d.account_id)) {
    mapaDiretrizes[d.account_id] = d;
  }
}

assert.equal(Object.keys(mapaDiretrizes).length, 2);
assert.equal(mapaDiretrizes["c3"], undefined, "Diretriz de candidato arquivado não pode existir no mapa");

// 5. Filtragem de Share of Voice e Formatos
const blocosSov = [
  {
    rede: "youtube",
    linhas: [
      { account_id: "c1", handle: "@proprio", share_of_voice: 0.6 },
      { account_id: "c2", handle: "@rival_ativo", share_of_voice: 0.4 },
      { account_id: "c3", handle: "@rival_arquivado", share_of_voice: 0.2 }
    ]
  }
];

const blocosSovFiltrados = blocosSov.map((b) => ({
  ...b,
  linhas: b.linhas.filter((l) => idsContasVivas.has(l.account_id))
})).filter((b) => b.linhas.length > 0);

assert.equal(blocosSovFiltrados[0].linhas.length, 2, "Linha arquivada deve sair do Share of Voice");
assert.ok(!blocosSovFiltrados[0].linhas.some((l) => l.account_id === "c3"));

console.log("✓ Todos os testes de filtro de candidatos arquivados passaram com sucesso!");
