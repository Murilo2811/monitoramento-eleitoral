// node --test supabase/functions/_shared/rubrica_test.ts
//
// Três coisas sob prova: a rubrica recusa resposta fora dela, a amostragem é
// determinística, e as duas cópias do texto da rubrica (servidor e navegador) não
// divergiram.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  interpretarRespostaRubrica,
  montarPromptRubrica,
  RUBRICA_VERSAO,
  SENTIMENTOS,
} from "./rubrica.ts";
import { estratificarPosts, hashAutor, normalizarNomeLugar } from "./amostragem.ts";

test("rubrica aceita JSON válido, com ou sem cerca de código", () => {
  const a = interpretarRespostaRubrica(
    '```json\n{"sentimento":"negativo","tema":"Segurança pública","localidade":"Zona Leste","justificativa":"Acusa."}\n```',
  );
  assert.equal(a.sentimento, "negativo");
  assert.equal(a.localidade, "Zona Leste");
  assert.equal(a.ironico, false);
});

test("ironia marca a bandeira, e categoria fora da rubrica é erro (inv. 13)", () => {
  assert.equal(interpretarRespostaRubrica('{"sentimento":"ironico_indeterminado"}').ironico, true);
  for (const ruim of ['{"sentimento":"apoio"}', "{}", '{"sentimento":null}']) {
    assert.throws(() => interpretarRespostaRubrica(ruim), /fora da rubrica/);
  }
  assert.throws(() => interpretarRespostaRubrica("sem json aqui"), /não devolveu JSON/);
  assert.throws(() => interpretarRespostaRubrica(""), /vazio/);
});

test("versão da rubrica é declarada: análise antiga não se mistura com nova", () => {
  assert.match(RUBRICA_VERSAO, /^[a-z0-9-]+$/);
});

test("a rubrica do servidor e a do navegador são o mesmo texto", () => {
  // Se este teste falhar, alguém editou uma cópia e esqueceu a outra — e a demo
  // passaria a mostrar uma classificação que o banco não reproduz.
  const aqui = fileURLToPath(new URL(".", import.meta.url));
  const js = readFileSync(`${aqui}../../../web/ai-service.js`, "utf-8");

  const trecho = (texto: string) => {
    const i = texto.indexOf("Você classifica comentários");
    const f = texto.indexOf("Comentário a classificar", i);
    assert.ok(i > -1 && f > i, "rubrica não encontrada no arquivo");
    return texto.slice(i, f).replace(/\s+/g, " ").trim();
  };

  assert.equal(trecho(montarPromptRubrica("x")), trecho(js));
});

test("prompt carrega as quatro categorias e o texto do eleitor", () => {
  const p = montarPromptRubrica("comentário de teste");
  for (const s of SENTIMENTOS) assert.ok(p.includes(s), `rubrica sem ${s}`);
  assert.ok(p.includes("comentário de teste"));
});

test("amostragem estratificada pega topo, ataque e resto, sem repetir post", () => {
  const posts = [
    { post_id: "top1", likes: 9000, comments: 100 },
    { post_id: "top2", likes: 8000, comments: 90 },
    { post_id: "atacado", likes: 50, comments: 400 }, // razão altíssima
    { post_id: "meio1", likes: 300, comments: 5 },
    { post_id: "meio2", likes: 200, comments: 4 },
    { post_id: "meio3", likes: 100, comments: 3 },
  ];
  const r = estratificarPosts(posts, { topo: 2, ataque: 1, amostra: 2 });
  const porId = new Map(r.map((e) => [e.post_id, e.faixa]));

  assert.equal(porId.get("top1"), "topo");
  assert.equal(porId.get("top2"), "topo");
  assert.equal(porId.get("atacado"), "sob_ataque");
  assert.equal(r.length, new Set(r.map((e) => e.post_id)).size, "post repetido em duas faixas");
  assert.ok(r.length <= 5);

  // Determinística: reexecutar o ciclo escolhe os mesmos posts, ou a fila enche de
  // comentário repetido e a comparação entre dias perde sentido.
  assert.deepEqual(estratificarPosts(posts, { topo: 2, ataque: 1, amostra: 2 }), r);
});

test("post com poucos comentários não entra como sob ataque", () => {
  const r = estratificarPosts(
    [
      { post_id: "a", likes: 1, comments: 2 }, // razão 2,0 e não significa nada
      { post_id: "b", likes: 500, comments: 5 },
    ],
    { topo: 1, ataque: 1, amostra: 0 },
  );
  assert.ok(!r.some((e) => e.faixa === "sob_ataque"));
});

test("hash de autor exige sal, e o mesmo @ dá sempre o mesmo hash", async () => {
  await assert.rejects(() => hashAutor("@eleitor", ""), /COMMENT_HASH_SALT/);
  await assert.rejects(() => hashAutor("@eleitor", "curto"), /COMMENT_HASH_SALT/);

  const sal = "sal-longo-de-teste-0001";
  const h1 = await hashAutor("@Eleitor", sal);
  const h2 = await hashAutor("  @eleitor ", sal);
  assert.equal(h1, h2, "caixa e espaço não podem gerar hashes diferentes");
  assert.match(h1, /^[0-9a-f]{64}$/);
  assert.notEqual(h1, await hashAutor("@eleitor", `${sal}-outro`), "sal diferente, hash diferente");
  assert.ok(!h1.includes("eleitor"));
});

test("nome de lugar comparável ignora acento, caixa e pontuação", () => {
  assert.equal(normalizarNomeLugar("São José do Rio Preto"), "sao jose do rio preto");
  assert.equal(normalizarNomeLugar(" ABCD/SP "), "abcd sp");
  assert.equal(normalizarNomeLugar(null), "");
});
