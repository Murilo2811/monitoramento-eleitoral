import assert from "node:assert/strict";

// Testes para a lógica da Sala de Guerra · IA Estratégica
// Valida o isolamento entre a candidatura titular e os concorrentes

// 1. Geração de chaves de cache por visão
function obterChaveBriefing(rede, visao) {
  const visaoNormalizada = (visao === "adversario" || visao === "concorrentes") ? "adversario" : "proprio";
  return `rede:${rede}:visao:${visaoNormalizada}`;
}

assert.equal(obterChaveBriefing("instagram", "proprio"), "rede:instagram:visao:proprio");
assert.equal(obterChaveBriefing("instagram", "todos"), "rede:instagram:visao:proprio");
assert.equal(obterChaveBriefing("instagram", "adversario"), "rede:instagram:visao:adversario");
assert.equal(obterChaveBriefing("youtube", "concorrentes"), "rede:youtube:visao:adversario");

// 2. Filtro estrito de contas por visão
const mockContas = [
  { id: "c1", handle: "candidato_principal", display_name: "Candidato Titular", network: "instagram", role: "proprio" },
  { id: "c2", handle: "concorrente_a", display_name: "Adversário A", network: "instagram", role: "adversario" },
  { id: "c3", handle: "concorrente_b", display_name: "Adversário B", network: "instagram", role: "adversario" },
  { id: "c4", handle: "candidato_yt", display_name: "Candidato Titular YT", network: "youtube", role: "proprio" }
];

function filtrarContasParaAnalise(contas, rede, visao) {
  const ehProprio = visao !== "adversario";
  return contas.filter((c) => c.network === rede && (ehProprio ? c.role === "proprio" : c.role !== "proprio"));
}

const contasPropriasInsta = filtrarContasParaAnalise(mockContas, "instagram", "proprio");
assert.equal(contasPropriasInsta.length, 1);
assert.equal(contasPropriasInsta[0].id, "c1");
assert.equal(contasPropriasInsta[0].handle, "candidato_principal");

const contasAdversariasInsta = filtrarContasParaAnalise(mockContas, "instagram", "adversario");
assert.equal(contasAdversariasInsta.length, 2);
assert.ok(contasAdversariasInsta.every((c) => c.role === "adversario"));

// 3. Filtro estrito de posts por conta titular
const mockPosts = [
  { id: "p1", account_id: "c1", caption: "Vídeo do piso salarial" },
  { id: "p2", account_id: "c2", caption: "Vídeo do adversário com número 44007" },
  { id: "p3", account_id: "c3", caption: "Outro vídeo com número 3030" },
  { id: "p4", account_id: "c1", caption: "Prestação de contas da saúde" }
];

const postsTitular = mockPosts.filter((p) => p.account_id === contasPropriasInsta[0].id);
assert.equal(postsTitular.length, 2);
assert.ok(postsTitular.every((p) => p.account_id === "c1"));
assert.ok(!postsTitular.some((p) => p.caption.includes("44007")), "Posts de adversários jamais devem entrar na análise titular");

// 4. Isolamento de comentários
const mockComentarios = [
  { post_id: "p1", text: "Apoiamos o esporte de base!" },
  { post_id: "p2", text: "Votem 44007 no concorrente" },
  { post_id: "p4", text: "Excelente projeto na saúde" }
];

const idsPostsTitular = new Set(postsTitular.map((p) => p.id));
const comentariosTitular = mockComentarios.filter((c) => idsPostsTitular.has(c.post_id));
assert.equal(comentariosTitular.length, 2);
assert.ok(!comentariosTitular.some((c) => c.text.includes("44007")), "Comentários de concorrentes isolados com sucesso");

console.log("war-room-ia: todos os testes de segregação e isolamento do candidato principal passaram com sucesso!");
