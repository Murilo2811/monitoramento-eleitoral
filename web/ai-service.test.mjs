// Teste da rubrica de sentimento. Roda com `node web/ai-service.test.mjs`.
// Sem rede: o que precisa de prova aqui é a recusa, não a chamada HTTP.

import assert from "node:assert/strict";
import {
  SENTIMENTOS,
  montarPromptRubrica,
  interpretarRespostaRubrica,
  analisarAmostraPolitica,
  filtrarParaNarrativa,
  montarPromptRelatorio,
  narrativaDoRelatorio,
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

// ------------------------------------------------- narrativa do relatório em PDF
//
// O painel mostra comentário de eleitor e está certo: é tela com login, e a fila
// expira em 7 dias (inv. 10). O relatório é outra coisa — sai do sistema, vai para o
// partido e não expira nunca. O que estas verificações provam é que o caminho do PDF
// não consegue carregar texto de eleitor nem por acidente.

// 9. O filtro é lista de PERMISSÃO: campo desconhecido não passa, mesmo aninhado.
const sujo = {
  handle: "campanha", followers: 5000,
  comment_text: "voto em você, doutor!",
  author_hash: "ab12cd34",
  caption: "legenda do post",
  melhores: [{
    handle: "campanha", likes: 10,
    comment_text: "outro comentário", caption: "legenda aninhada", author_hash: "ff99",
  }],
};
const limpo = filtrarParaNarrativa(sujo);
assert.equal(limpo.handle, "campanha");
assert.equal(limpo.followers, 5000);
assert.equal(limpo.comment_text, undefined, "texto de eleitor passou pelo filtro");
assert.equal(limpo.author_hash, undefined, "hash de autor passou pelo filtro");
assert.equal(limpo.caption, undefined, "legenda passou pelo filtro");

// O contêiner passa; o que está dentro dele continua sendo filtrado campo a campo.
// É o ponto que importa: deixar a caixa passar não pode deixar o conteúdo passar.
assert.equal(limpo.melhores[0].likes, 10, "o número do post precisa chegar ao modelo");
assert.equal(limpo.melhores[0].comment_text, undefined,
  "texto de eleitor aninhado passou pelo filtro");
assert.equal(limpo.melhores[0].caption, undefined, "legenda aninhada passou pelo filtro");
assert.equal(limpo.melhores[0].author_hash, undefined,
  "hash de autor aninhado passou pelo filtro");

// 10. O prompt enviado ao provedor não carrega nada disso.
const promptRel = montarPromptRelatorio(sujo);
for (const proibido of ["voto em você", "ab12cd34", "legenda do post", "outro comentário"]) {
  assert.ok(!promptRel.includes(proibido),
    `o prompt do relatório carrega "${proibido}" — inv. 5 e 10`);
}
assert.ok(promptRel.includes("campanha"), "o prompt precisa dos rótulos de conta");
assert.ok(promptRel.includes("piorou"),
  "o prompt tem de exigir que a queda apareça: o leitor decide orçamento");

// 11. Sem chave, LANÇA. Nunca devolve um parágrafo genérico — quem chama declara
// ausência, e um texto plausível sem dado é a invariante 13 na forma mais cara,
// porque é o único item do relatório que o leitor não confere contra uma tabela.
await assert.rejects(
  () => narrativaDoRelatorio({ handle: "x" }, { provider: "gemini", userKeys: {} }),
  /não configurada/,
  "sem chave a narrativa tem de lançar, não improvisar",
);

// 12. Catálogo homologado de modelos e resiliência de fetchModels (CORS/rede)
import { AI_PROVIDERS, carregarConfigIA, buscarModelosDoProvedor } from "./ai-service.js";
assert.ok(Array.isArray(AI_PROVIDERS.nvidia.models) && AI_PROVIDERS.nvidia.models.length > 0, "NVIDIA deve conter modelos recomendados");
assert.equal(AI_PROVIDERS.nvidia.defaultModel, "moonshotai/kimi-k3", "NVIDIA deve ter moonshotai/kimi-k3 como defaultModel");
assert.ok(AI_PROVIDERS.nvidia.models.some(m => m.id === "moonshotai/kimi-k3"), "NVIDIA deve conter moonshotai/kimi-k3 no catálogo");
assert.ok(Array.isArray(AI_PROVIDERS.gemini.models) && AI_PROVIDERS.gemini.models.length > 0, "Gemini deve conter modelos recomendados");
assert.ok(Array.isArray(AI_PROVIDERS.openai.models) && AI_PROVIDERS.openai.models.length > 0, "OpenAI deve conter modelos recomendados");

// Teste de resiliência: se fetch falhar (ex: CORS no browser), NVIDIA retorna modelos de fallback
const fallbackModels = await AI_PROVIDERS.nvidia.fetchModels("nvapi-teste-fake-chave-1234567890");
assert.ok(fallbackModels.length > 0, "deve retornar modelos de catálogo em caso de erro de rede ou CORS");
assert.ok(fallbackModels.some(m => m.id === "moonshotai/kimi-k3"), "fallback de modelos da NVIDIA deve conter moonshotai/kimi-k3");

// Teste de configuração padrão:
const configPadrao = carregarConfigIA();
assert.equal(configPadrao.provider, "nvidia", "provedor padrão deve ser nvidia");
assert.equal(configPadrao.model, "moonshotai/kimi-k3", "modelo padrão deve ser moonshotai/kimi-k3");

// Teste de busca com chave de servidor:
const modelosComChaveServidor = await buscarModelosDoProvedor("nvidia");
assert.ok(modelosComChaveServidor.length > 0, "deve retornar modelos mesmo sem passar chave explicita quando ha chave no servidor");

// 13. Invariante 13 no Top 5: sem modelo não existe análise.
//
// Este teste era o inverso — provava que o classificador heurístico devolvia 5
// itens. Ele passava justamente porque o sistema inventava. O que precisa ser
// garantido é o contrário: nenhum caminho produz resumo, categoria ou ação
// tática sem o modelo ter respondido.
import { readFileSync } from "node:fs";

// 13.1 O classificador heurístico não pode voltar a existir, com nome nenhum.
const mod = await import("./ai-service.js");
assert.equal(
  mod.classificarTop5Heuristico,
  undefined,
  "classificarTop5Heuristico foi removido e não pode ser reintroduzido",
);

// 13.2 As frases-prontas não podem reaparecer no código. Elas são afirmações
// sobre o que um eleitor disse; se estão no arquivo, alguém as inventou.
const fonteAi = readFileSync(new URL("./ai-service.js", import.meta.url), "utf-8");
for (const frase of [
  "Cobrança sobre propostas legislativas",
  "Crítica incisiva e questionamento agressivo",
  "Manifestação expressiva de apoio popular",
  "Rubrica Semântica",
]) {
  assert.ok(
    !fonteAi.includes(frase),
    `frase-pronta de fallback reintroduzida em ai-service.js: "${frase}"`,
  );
}

// 13.3 Fila vazia lança, não devolve itens de exemplo.
await assert.rejects(
  () => mod.analisarTop5Comentarios([], carregarConfigIA()),
  /nenhum comentário/i,
  "fila vazia tem de lançar, não improvisar cards",
);

console.log("ai-service: 13 verificações ok");

