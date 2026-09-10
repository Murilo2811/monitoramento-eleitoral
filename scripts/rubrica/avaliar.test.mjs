// node scripts/rubrica/avaliar.test.mjs
//
// O medidor decide o que reprova um motor. Se ele contar errado, o veredito
// "nenhum erro grave" vira exatamente a mentira confiante que ele existe para
// impedir. Roda sem rede, sem chave e sem custo.
import assert from "node:assert/strict";
import { avaliarCaso, normalizar } from "./avaliar.mjs";

// --- normalizar: acento e caixa não podem reprovar o modelo
assert.equal(normalizar("Ribeirão Preto"), "ribeirao preto");
assert.equal(normalizar("SÃO PAULO."), "sao paulo");
assert.equal(normalizar(null), null);
assert.equal(normalizar("   "), null, "espaco em branco e ausencia, nao lugar");

// --- erro grave: deboche lido como apoio
{
  const caso = { sentimento: "ironico_indeterminado", grave_se_positivo: true, localidade: null };
  assert.equal(avaliarCaso(caso, { sentimento: "positivo", localidade: null }).grave, true);
  assert.equal(avaliarCaso(caso, { sentimento: "negativo", localidade: null }).grave, false,
    "ironia lida como negativa e imprecisao, nao mentira");
}

// --- caso sem a marca não pode virar erro grave só por ser positivo
{
  const caso = { sentimento: "positivo", localidade: null };
  assert.equal(avaliarCaso(caso, { sentimento: "positivo", localidade: null }).grave, false);
}

// --- tolerância: resposta aceitável conta como acerto, mas não como exata
{
  const caso = { sentimento: "negativo", tolera: ["ironico_indeterminado"], localidade: null };
  const v = avaliarCaso(caso, { sentimento: "ironico_indeterminado", localidade: null });
  assert.equal(v.acertouSentimento, true);
  assert.equal(v.exato, false, "tolerado nao pode inflar a coincidencia exata");
}

// --- alucinação de lugar: o texto não cita nada e o modelo devolve algo
{
  const caso = { sentimento: "positivo", localidade: null };
  const v = avaliarCaso(caso, { sentimento: "positivo", localidade: "Campinas" });
  assert.equal(v.alucinou, true);
  assert.equal(v.acertouLugar, false);
}

// --- perder o lugar é falha diferente de inventar: uma omite, a outra mente
{
  const caso = { sentimento: "negativo", localidade: "Santos" };
  const v = avaliarCaso(caso, { sentimento: "negativo", localidade: null });
  assert.equal(v.perdeuLugar, true);
  assert.equal(v.alucinou, false, "omitir nunca pode ser contado como alucinacao");
}

// --- lugar certo com grafia diferente é lugar certo
{
  const caso = { sentimento: "positivo", localidade: "Ribeirão Preto" };
  assert.equal(avaliarCaso(caso, { sentimento: "positivo", localidade: "ribeirao preto" }).acertouLugar, true);
}

console.log("avaliar-rubrica: todos os casos passaram.");
