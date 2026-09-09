// Teste da rubrica de sentimento. Roda com `node web/ai-service.test.mjs`.
// Sem rede: o que precisa de prova aqui é a recusa, não a chamada HTTP.

import assert from "node:assert/strict";
import {
  SENTIMENTOS,
  montarPromptRubrica,
  interpretarRespostaRubrica,
  analisarAmostraPolitica,
} from "./ai-service.js";

// 1. Resposta válida, inclusive embrulhada em cerca de código.
const ok = interpretarRespostaRubrica(
  '```json\n{"sentimento":"positivo","tema":"Saúde","localidade":"Campinas","justificativa":"Declara voto."}\n```',
);
assert.equal(ok.sentimento, "positivo");
assert.equal(ok.tema, "Saúde");
assert.equal(ok.localidade, "Campinas");
assert.equal(ok.ironico, false);

// 2. Ironia marca a bandeira que a tela usa para avisar.
assert.equal(
  interpretarRespostaRubrica('{"sentimento":"ironico_indeterminado","tema":"Geral","localidade":null}').ironico,
  true,
);

// 3. Ausência de lugar é null, nunca string vazia nem invenção.
assert.equal(
  interpretarRespostaRubrica('{"sentimento":"neutro","tema":"Geral","localidade":"  "}').localidade,
  null,
);

// 4. inv. 13: categoria fora da rubrica é erro, não vira "neutro".
for (const ruim of ['{"sentimento":"apoio"}', '{"sentimento":""}', "{}"]) {
  assert.throws(() => interpretarRespostaRubrica(ruim), /fora da rubrica/);
}

// 5. Resposta que não é JSON, e resposta vazia, também são erro.
assert.throws(() => interpretarRespostaRubrica("Claro! O comentário é positivo."), /não devolveu JSON/);
assert.throws(() => interpretarRespostaRubrica(""), /vazio/);

// 6. Sem chave configurada, nada de análise simulada: lança antes de qualquer fetch.
await assert.rejects(
  analisarAmostraPolitica("Parabéns pelo trabalho", { provider: "gemini", userKeys: {} }),
  /sentimento não configurado/,
);

// 7. Comentário vazio não vira chamada paga.
await assert.rejects(
  analisarAmostraPolitica("   ", { provider: "gemini", userKeys: { gemini: "k" } }),
  /nenhum comentário/,
);

// 8. O prompt carrega a rubrica inteira e o texto do eleitor.
const prompt = montarPromptRubrica("teste aqui");
for (const s of SENTIMENTOS) assert.ok(prompt.includes(s), `rubrica sem ${s}`);
assert.ok(prompt.includes("teste aqui"));

console.log("ai-service: 8 verificações ok");
