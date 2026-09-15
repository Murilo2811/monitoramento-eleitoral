// O teste de toCount vive em collect-youtube/logic_test.ts, que é Deno e não roda
// no `npm test`. Este arquivo garante que a regra mais cara desta função seja
// verificada na suíte que de fato roda. Node 24 importa o .ts direto.
import assert from "node:assert/strict";
import { toCount } from "./coleta.ts";

// Invariante 2: ausência nunca vira número.
// O Instagram devolve likesCount: -1 quando o dono esconde a contagem de
// curtidas — medido em 15/09/2026 em ~40% dos posts de um perfil real.
// Gravar -1 envenenaria a mediana e faria a taxa por seguidor dar negativa,
// sem disparar alerta nenhum, porque -1 é aritmética válida.
assert.equal(toCount(-1), null, "-1 do Instagram é ausência, não curtida negativa");
assert.equal(toCount("-1"), null, "-1 em texto também é ausência");
assert.equal(toCount(-12345), null);

// O que não pode mudar junto:
assert.equal(toCount(505), 505);
assert.equal(toCount("505"), 505);
assert.equal(toCount(0), 0, "zero de verdade continua zero");
assert.equal(toCount("0"), 0);
assert.equal(toCount(null), null);
assert.equal(toCount(undefined), null);
assert.equal(toCount(""), null);
assert.equal(toCount("abc"), null);

console.log("coleta/toCount: ausência não vira número (inv. 2) — ok");
