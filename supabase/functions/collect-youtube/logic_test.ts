// node --test supabase/functions/collect-youtube/logic_test.ts
//
// Usa node:test em vez de Deno.test porque o Node já está instalado na máquina e
// o Deno não — e o node:test roda igual dentro do Deno, se um dia a CI usar ele.
// Um arquivo, sem framework de terceiros, sem fixture. Cada teste falha se a
// lógica que protege uma invariante quebrar.

import test from "node:test";
import assert from "node:assert/strict";
import {
  classifyFormat,
  detectRemovals,
  hourBucket,
  parseIsoDuration,
  shouldMeasure,
  toCount,
  type DbPost,
} from "./logic.ts";

test("hourBucket trunca para a hora em UTC — base da idempotência (inv. 6)", () => {
  assert.equal(hourBucket(new Date("2026-09-08T15:47:31.812Z")), "2026-09-08T15:00:00.000Z");
  // Duas execuções na mesma hora produzem a MESMA chave: a segunda colide e é
  // ignorada, em vez de duplicar a medição e envenenar a curva.
  assert.equal(
    hourBucket(new Date("2026-09-08T15:00:00Z")),
    hourBucket(new Date("2026-09-08T15:59:59Z")),
  );
  // Horas diferentes não colidem.
  assert.notEqual(
    hourBucket(new Date("2026-09-08T15:00:00Z")),
    hourBucket(new Date("2026-09-08T18:00:00Z")),
  );
});

test("parseIsoDuration", () => {
  assert.equal(parseIsoDuration("PT59S"), 59);
  assert.equal(parseIsoDuration("PT1M30S"), 90);
  assert.equal(parseIsoDuration("PT1H2M3S"), 3723);
  assert.equal(parseIsoDuration("P1DT2H"), 93600);
  assert.equal(parseIsoDuration("lixo"), 0); // não explode com formato novo
});

test("classifyFormat é conservador: na dúvida, 'video'", () => {
  assert.equal(classifyFormat(59), "short");
  assert.equal(classifyFormat(60), "short");
  assert.equal(classifyFormat(61), "video");
  assert.equal(classifyFormat(0), "video"); // duração ausente não vira 'short'
});

test("toCount: métrica escondida pelo dono é null, nunca zero (inv. 2)", () => {
  assert.equal(toCount("1234"), 1234);
  assert.equal(toCount(undefined), null);
  assert.equal(toCount(null), null);
  assert.equal(toCount(""), null);
  assert.equal(toCount("0"), 0); // zero de verdade continua zero

  // O Instagram devolve -1 para "curtidas escondidas pelo dono". Isso é ausência,
  // e ausência não tem valor numérico: gravado como -1, envenena mediana e taxa.
  assert.equal(toCount(-1), null);
  assert.equal(toCount("-1"), null);
  assert.equal(toCount(-12345), null);
});

test("shouldMeasure congela em 30 dias", () => {
  const now = new Date("2026-09-08T00:00:00Z");
  assert.equal(shouldMeasure(new Date("2026-09-07T00:00:00Z"), now), true);
  assert.equal(shouldMeasure(new Date("2026-08-10T00:00:00Z"), now), true);
  assert.equal(shouldMeasure(new Date("2026-07-01T00:00:00Z"), now), false);
});

// ---------------------------------------------------------------- inv. 9

const post = (id: string, ext: string, at: string, missing = 0): DbPost => ({
  id,
  external_id: ext,
  published_at: at,
  missing_runs: missing,
});

test("detectRemovals: sumir uma vez só não declara remoção", () => {
  const db = [post("p1", "vid_a", "2026-09-05T10:00:00Z")];
  const plan = detectRemovals(db, new Set(["vid_b"]), new Date("2026-09-01T00:00:00Z"));
  assert.deepEqual(plan.incremented, [{ id: "p1", missing_runs: 1 }]);
  assert.deepEqual(plan.removed, []);
});

test("detectRemovals: sumir duas vezes seguidas declara remoção", () => {
  const db = [post("p1", "vid_a", "2026-09-05T10:00:00Z", 1)];
  const plan = detectRemovals(db, new Set(["vid_b"]), new Date("2026-09-01T00:00:00Z"));
  assert.deepEqual(plan.removed, ["p1"]);
  assert.deepEqual(plan.incremented, []);
});

test("detectRemovals: reaparecer zera o contador", () => {
  const db = [post("p1", "vid_a", "2026-09-05T10:00:00Z", 1)];
  const plan = detectRemovals(db, new Set(["vid_a"]), new Date("2026-09-01T00:00:00Z"));
  assert.deepEqual(plan.reset, ["p1"]);
  assert.deepEqual(plan.removed, []);
});

test("detectRemovals NÃO marca acervo antigo que ficou fora da janela buscada", () => {
  // O caso que corrompe tudo: o canal tem vídeo de 2024, a busca traz só os 50
  // mais recentes (o mais antigo é de 01/09). Sem a guarda, o acervo inteiro
  // seria declarado removido de uma vez.
  const db = [
    post("p_antigo", "vid_2024", "2024-03-01T10:00:00Z", 1),
    post("p_novo", "vid_novo", "2026-09-05T10:00:00Z", 1),
  ];
  const plan = detectRemovals(db, new Set(["vid_outro"]), new Date("2026-09-01T00:00:00Z"));
  assert.deepEqual(plan.removed, ["p_novo"]); // só o que estava na janela
  assert.deepEqual(plan.incremented, []);
});

test("detectRemovals: coleta vazia não remove nada", () => {
  // Canal sem nenhum vídeo retornado — pode ser falha da API, e falha não é
  // evidência de remoção (inv. 2). Sem janela observada, ninguém é candidato.
  const db = [post("p1", "vid_a", "2026-09-05T10:00:00Z", 1)];
  const plan = detectRemovals(db, new Set(), null);
  assert.deepEqual(plan.removed, []);
  assert.deepEqual(plan.incremented, []);
});
