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
