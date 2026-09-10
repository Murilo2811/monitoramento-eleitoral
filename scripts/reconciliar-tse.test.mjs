// node scripts/reconciliar-tse.test.mjs
//
// A reconciliação erra em silêncio nos dois sentidos: sobrescrever demais apaga
// a correção de quem digitou, perguntar demais ensina o operador a clicar sem
// ler. Nenhum dos dois derruba nada — por isso existe este arquivo.
import assert from "node:assert/strict";
import { reconciliarComTSE } from "./reconciliar-tse.mjs";

const TSE = { partido: "PT", numero_urna: "13", nome_urna: "FULANO" };
const AGORA = new Date("2026-09-09T12:00:00.000Z");
const r = (conta) => reconciliarComTSE(conta, TSE, AGORA);

// Campo vazio nunca vira pergunta: não há opinião humana a preservar.
{
  const { payload, pendente } = r({});
  assert.equal(payload.partido, "PT");
  assert.deepEqual(pendente, {}, "conta em branco nao gera divergencia");
  assert.equal(payload.tse_snapshot.pendente, null);
}

// O TSE mudou de ideia sobre um valor que ele mesmo pôs: atualiza direto.
{
  const { payload, pendente } = r({
    partido: "PSB",
    tse_snapshot: { aplicado: { partido: "PSB" } },
  });
  assert.equal(payload.partido, "PT", "valor de origem TSE e sobrescrito sem perguntar");
  assert.deepEqual(pendente, {});
}

// Valor digitado por gente e o TSE discorda: não sobrescreve, pergunta.
{
  const { payload, pendente } = r({
    partido: "PSB",
    tse_snapshot: { aplicado: { partido: "PT" } },
  });
  assert.equal(payload.partido, undefined, "correcao humana nao pode ser apagada calado");
  assert.equal(pendente.partido, "PT");
  assert.equal(payload.tse_snapshot.pendente.partido, "PT", "a pendencia mora na propria conta");
}

// Conta que nunca viu o TSE e já tem valor digitado: também é opinião humana.
{
  const { pendente } = r({ partido: "PSB" });
  assert.equal(pendente.partido, "PT", "sem retrato anterior, valor existente e do operador");
}

// Operador já disse "fico com o meu": a mesma pergunta não volta.
{
  const { payload, pendente } = r({
    partido: "PSB",
    tse_snapshot: { aplicado: { partido: "PT" }, recusado: { partido: "PT" } },
  });
  assert.deepEqual(pendente, {}, "recusa registrada silencia a pergunta repetida");
  assert.equal(payload.partido, undefined, "e continua sem sobrescrever");
  assert.deepEqual(payload.tse_snapshot.recusado, { partido: "PT" }, "a recusa sobrevive ao ciclo");
}

// ...mas volta se o TSE trouxer outro valor: é uma pergunta diferente.
{
  const { pendente } = reconciliarComTSE(
    { partido: "PSB", tse_snapshot: { aplicado: { partido: "PT" }, recusado: { partido: "PT" } } },
    { partido: "MDB" },
    AGORA
  );
  assert.equal(pendente.partido, "MDB", "valor novo do TSE reabre a pergunta");
}

// O retrato guarda o que o TSE entregou, tenha sido aplicado ou não — é ele que
// distingue edição humana de mudança do próprio TSE no ciclo seguinte.
{
  const { payload } = r({ partido: "PSB", tse_snapshot: { aplicado: { partido: "PT" } } });
  assert.deepEqual(payload.tse_snapshot.aplicado, TSE);
  assert.equal(payload.tse_snapshot.visto_em, "2026-09-09T12:00:00.000Z", "UTC no banco (inv. 4)");
}

// Campo que o TSE não trouxe não pode virar apagamento: ausência não é valor.
{
  const { payload } = reconciliarComTSE({ partido: "PSB" }, { partido: "", numero_urna: "13" }, AGORA);
  assert.equal("partido" in payload, false, "TSE sem valor nao apaga o que existe");
  assert.equal(payload.numero_urna, "13");
}

console.log("reconciliar-tse: todos os casos passaram.");
