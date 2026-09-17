import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import handler, { processarColeta } from "./executar-coleta.js";

// O módulo lê o .env por conta própria, não o process.env. Para saber se o
// Teste 5 tem credenciais, olhamos a mesma fonte que ele olha.
function temCredenciais() {
  const envPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".env");
  const texto = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf-8") : "";
  const tem = nome => new RegExp(`^${nome}=.+`, "m").test(texto) || Boolean(process.env[nome]);
  return tem("APIFY_TOKEN") && (tem("SUPABASE_URL") || tem("VITE_SUPABASE_URL"));
}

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

  // Teste 5: Invariante 2 — disparo recusado pela Apify grava 'falha', nunca sucesso
  {
    if (!temCredenciais()) {
      console.log("• Teste 5 ignorado: exige APIFY_TOKEN e SUPABASE_URL no ambiente.");
    } else {
      const fetchOriginal = globalThis.fetch;
      const runsGravados = [];
      globalThis.fetch = async (url, options = {}) => {
        const u = String(url);
        if (u.includes("/rest/v1/monitored_accounts")) {
          return new Response(JSON.stringify([
            { id: "1", network: "instagram", handle: "@conta_exemplo", role: "titular" }
          ]), { status: 200, headers: { "Content-Type": "application/json" } });
        }
        if (u.includes("/rest/v1/collection_runs")) {
          runsGravados.push(JSON.parse(options.body));
          return new Response("[]", { status: 201, headers: { "Content-Type": "application/json" } });
        }
        if (u.includes("api.apify.com")) {
          return new Response("rate limited", { status: 429 });
        }
        throw new Error(`URL inesperada no teste: ${u}`);
      };

      try {
        await assert.rejects(
          () => processarColeta("apify"),
          /HTTP 429/,
          "Apify recusando o disparo tem de propagar erro, não retornar sucesso"
        );
        assert.equal(runsGravados.length, 1, "Deve gravar exatamente uma linha em collection_runs");
        assert.equal(runsGravados[0].status, "falha", "Disparo recusado grava status='falha'");
        assert.equal(runsGravados[0].items_collected, undefined, "Falha não declara itens coletados");
        assert.match(runsGravados[0].error_message, /429/);
      } finally {
        globalThis.fetch = fetchOriginal;
      }
      console.log("✓ Teste 5: Falha no disparo da Apify vira status='falha', nunca sucesso.");
    }
  }

  // Teste 6: Rejeição com 403 para usuário somente leitura (demonstração)
  {
    const fetchOriginal = globalThis.fetch;
    const urlsChamadas = [];
    globalThis.fetch = async (url) => {
      urlsChamadas.push(String(url));
      if (String(url).includes("/auth/v1/user")) {
        return new Response(JSON.stringify({ id: "usr-demo", email: "teste.painel@eleitoral2026.com" }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    };

    try {
      const req = {
        method: "POST",
        headers: { authorization: "Bearer token-valido" },
        body: { tipo: "apify" }
      };
      let statusEnviado = null;
      let jsonEnviado = null;
      const res = {
        status(s) { statusEnviado = s; return this; },
        json(j) { jsonEnviado = j; return this; }
      };
      await handler(req, res);
      assert.equal(statusEnviado, 403, "Deve retornar 403 para conta readonly");
      assert.equal(jsonEnviado.ok, false);

      // O 403 sozinho não prova o que interessa. O que a conta de demonstração
      // não pode fazer é GASTAR: se a recusa acontecesse depois do disparo, o
      // crédito da Apify já teria ido embora e a resposta 403 seria consolo.
      assert.ok(
        !urlsChamadas.some((u) => u.includes("api.apify.com")),
        "conta de demonstração não pode alcançar a API da Apify em nenhuma hipótese",
      );
      console.log("✓ Teste 6: Conta somente leitura recebe 403 e não chega a tocar a Apify.");
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  }

  // Teste 7: Disparo de YouTube e Histórico TSE não retornam 501
  {
    const fetchOriginal = globalThis.fetch;
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes("collect-youtube")) {
        return new Response(JSON.stringify({
          collected_at: new Date().toISOString(),
          results: [{ handle: "canal_teste", ok: true, items: 10 }]
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      return new Response("[]", { status: 200, headers: { "Content-Type": "application/json" } });
    };

    try {
      const resYt = await processarColeta("youtube");
      assert.equal(resYt.ok, true, "YouTube deve processar com sucesso");
      assert.match(resYt.mensagem, /youtube/i);

      const resHist = await processarColeta("historico_tse");
      assert.equal(resHist.ok, true, "Histórico TSE deve processar com sucesso");
      assert.match(resHist.mensagem, /historico_tse/i);
      console.log("✓ Teste 7: Disparo nativo de YouTube e Histórico TSE sem erro 501.");
    } finally {
      globalThis.fetch = fetchOriginal;
    }
  }

  console.log("✓ Todos os testes de api/executar-coleta.js passaram com sucesso!");
}

runTests().catch(err => {
  console.error("❌ Falha nos testes de api/executar-coleta.js:", err);
  process.exit(1);
});
