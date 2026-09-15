// A regra que decide quem entra num disparo é a regra que decide quanto se gasta.
// Se ela afrouxar, o teto de USD 5 estoura no meio do mês e a coleta para — o
// modo de falha deste projeto é ficar sem dado, então quebrar aqui é quebrar a
// série inteira. Node 24 importa o .ts direto.
import assert from "node:assert/strict";
import { entrada, LIMITE_POSTS, selecionarContas } from "./logica.ts";

const propria = { id: "a1", network: "instagram", handle: "campanha", role: "proprio" };
const rival = { id: "a2", network: "instagram", handle: "rival", role: "adversario" };
const contas = [propria, rival];

// --- peneira de orçamento (M12)

// Estágio normal: todo mundo coleta.
assert.deepEqual(
  selecionarContas(contas, "completo", "ok", new Set()).map((c) => c.id),
  ["a1", "a2"],
);

// 90% do teto: o adversário sai, a conta da campanha fica. É a série própria que
// não pode ter buraco — buraco nela é o relatório mentindo sobre a campanha.
assert.deepEqual(
  selecionarContas(contas, "completo", "proprio_apenas", new Set()).map((c) => c.id),
  ["a1"],
);

// Sem linha de ledger no mês, budget_stage devolve NULL: trata como 'ok'.
assert.equal(selecionarContas(contas, "completo", null, new Set()).length, 2);

// --- peneira de camada (§ 13)

// Arranque sem post novo não dispara nada. É o que faz dia sem publicação custar
// zero; sem isso pagaríamos 2x por dia para remedir post já na camada diária.
assert.deepEqual(selecionarContas(contas, "arranque", "ok", new Set()), []);

// Arranque com post novo na conta própria: só ela entra, nunca o adversário —
// medir a curva de primeiras horas do rival é dinheiro que não vira decisão.
assert.deepEqual(
  selecionarContas(contas, "arranque", "ok", new Set(["a1", "a2"])).map((c) => c.id),
  ["a1"],
);

// As duas peneiras valem juntas: a 90% do teto o arranque continua restrito.
assert.deepEqual(
  selecionarContas(contas, "arranque", "proprio_apenas", new Set(["a1"])).map((c) => c.id),
  ["a1"],
);

// --- entrada dos atores

// Arranque pede menos posts que a varredura do dia. O número é o que a Apify cobra.
assert.ok(LIMITE_POSTS.arranque < LIMITE_POSTS.completo);

// addParentData é o que traz o total de seguidores junto de cada post. Sem ele a
// taxa por seguidor fica sem denominador e a coleta vem pela metade.
const ig = entrada("instagram", ["campanha"], 3);
assert.equal(ig.addParentData, true);
assert.equal(ig.resultsLimit, 3);
assert.deepEqual(ig.directUrls, ["https://www.instagram.com/campanha/"]);

const tt = entrada("tiktok", ["campanha"], 3);
assert.deepEqual(tt, { profiles: ["campanha"], resultsPerPage: 3 });

console.log("dispatch-apify/logica: ok");
