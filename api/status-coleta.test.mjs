import assert from "node:assert/strict";
import handler, { obterStatusGeral, consultarRunsApifyCloud } from "./status-coleta.js";

async function runTests() {
  console.log("Iniciando testes de api/status-coleta.js...");

  // Teste 1: Rejeição de método inválido
  {
    const req = { method: "DELETE" };
    let statusEnviado = null;
    let jsonEnviado = null;
    const res = {
      status(s) { statusEnviado = s; return this; },
      json(j) { jsonEnviado = j; return this; }
    };
    await handler(req, res);
    assert.equal(statusEnviado, 405, "Deve retornar 405 para DELETE");
    assert.equal(jsonEnviado.ok, false);
    console.log("✓ Teste 1: Rejeição correta para método DELETE.");
  }

  // Teste 2: Rejeição sem cabeçalho de autenticação (401)
  {
    const req = { method: "GET", headers: {} };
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

  // Teste 3: Verificação de OPTIONS (CORS)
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
    console.log("✓ Teste 3: Tratamento correto de OPTIONS (CORS).");
  }

  // Teste 4: Verificação da função obterStatusGeral (resiliência)
  {
    const res = await obterStatusGeral(false);
    assert.equal(res.ok, true);
    assert.ok(typeof res.apify === "object", "Deve retornar objeto com chave apify");
    assert.ok("por_rede" in res.apify, "Deve conter breakdown por_rede");
    console.log("✓ Teste 4: Função obterStatusGeral retorna estrutura padrão resiliente.");
  }

  // Teste 5: Verificação de fallback quando token da Apify estiver ausente
  {
    const res = await consultarRunsApifyCloud("");
    assert.equal(res.configurado, false);
    assert.equal(res.runs.length, 0);
    assert.match(res.erro, /Token da Apify não configurado/);
    console.log("✓ Teste 5: Fallback correto na consulta de nuvem sem token.");
  }

  console.log("✓ Todos os testes de api/status-coleta.js passaram com sucesso!");
}

runTests().catch((err) => {
  console.error("❌ Falha nos testes de api/status-coleta.js:", err);
  process.exit(1);
});
