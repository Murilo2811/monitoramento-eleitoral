import assert from "node:assert/strict";
import handler, { processarColeta, verificarSessaoSupabase } from "./executar-coleta.js";

async function runTests() {
  console.log("Iniciando testes de api/executar-coleta.js...");

  // Teste 1: Rejeição de método diferente de POST
  {
    const req = { method: "GET" };
    let statusEnviado = null;
    let jsonEnviado = null;
    const res = {
      status(s) { statusEnviado = s; return this; },
      json(j) { jsonEnviado = j; return this; }
    };
    await handler(req, res);
    assert.equal(statusEnviado, 405, "Deve retornar 405 para método GET");
    assert.equal(jsonEnviado.ok, false);
    console.log("✓ Teste 1: Rejeição correta para método GET.");
  }

  // Teste 2: Rejeição sem cabeçalho Authorization (401)
  {
    const req = { method: "POST", headers: {} };
    let statusEnviado = null;
    let jsonEnviado = null;
    const res = {
      status(s) { statusEnviado = s; return this; },
      json(j) { jsonEnviado = j; return this; }
    };
    await handler(req, res);
    assert.equal(statusEnviado, 401, "Deve retornar 401 para requisição sem token");
    assert.equal(jsonEnviado.ok, false);
    console.log("✓ Teste 2: Rejeição com 401 para requisições não autenticadas.");
  }

  // Teste 3: Rejeição de tipo inválido de coleta
  {
    const res = await processarColeta("tipo_inexistente_123");
    assert.equal(res.ok, false);
    assert.equal(res.status, 400);
    assert.match(res.error, /Tipo de coleta desconhecido/);
    console.log("✓ Teste 3: Rejeição de tipo desconhecido de coleta.");
  }

  // Teste 4: Verificação de OPTIONS (CORS)
  {
    const req = { method: "OPTIONS" };
    let statusEnviado = null;
    const headers = {};
    const res = {
      setHeader(k, v) { headers[k] = v; return this; },
      status(s) { statusEnviado = s; return this; },
      end() { return this; }
    };
    await handler(req, res);
    assert.equal(statusEnviado, 200);
    assert.ok(headers["Access-Control-Allow-Methods"]);
    console.log("✓ Teste 4: Tratamento correto de OPTIONS (CORS).");
  }

  console.log("✓ Todos os testes de api/executar-coleta.js passaram com sucesso!");
}

runTests().catch(err => {
  console.error("❌ Falha nos testes de api/executar-coleta.js:", err);
  process.exit(1);
});
