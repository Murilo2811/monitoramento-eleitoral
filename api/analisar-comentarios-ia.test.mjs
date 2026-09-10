import assert from "node:assert/strict";
import handler from "./analisar-comentarios-ia.js";

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(key, val) {
      this.headers[key] = val;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
    end() {
      return this;
    }
  };
  return res;
}

async function runTests() {
  console.log("Iniciando testes de api/analisar-comentarios-ia.js...");

  // Teste 1: GET retorna status e cache
  {
    const req = { method: "GET" };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 200, "GET deve retornar 200");
    assert.equal(res.body.ok, true, "GET deve ter ok=true");
    assert.ok(typeof res.body.cache === "object", "GET deve retornar objeto de cache");
  }

  // Teste 2: POST com fallback gracioso quando offline/sem chave válida
  {
    const req = {
      method: "POST",
      body: {
        rede: "instagram",
        forcar: true,
        provider: "openai",
        model: "gpt-4o",
        userKey: "sk-fake-key-para-teste-de-resiliencia-graceful"
      }
    };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 200, "POST com falha na LLM deve usar fallback gracioso e retornar 200");
    assert.equal(res.body.ok, true, "Fallback deve retornar ok=true");
    assert.ok(res.body.analise, "Deve retornar objeto de análise");
    assert.ok(res.body.analise.termometro, "Deve conter termômetro semântico");
    assert.ok(res.body.analise.como_agir, "Deve conter seção Como Agir");
    assert.ok(res.body.analise.engine.includes("OpenAI (gpt-4o)"), `Engine deve indicar OpenAI (gpt-4o). Obtido: ${res.body.analise.engine}`);
  }

  // Teste 3: POST com provedor Gemini
  {
    const req = {
      method: "POST",
      body: {
        rede: "tiktok",
        forcar: true,
        provider: "gemini",
        model: "gemini-2.5-flash",
        userKey: "AIzaSyFakeKeyParaTeste"
      }
    };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 200, "POST Gemini deve retornar 200");
    assert.equal(res.body.ok, true);
    assert.ok(res.body.analise.engine.includes("Google Gemini (gemini-2.5-flash)"), `Engine deve refletir Gemini. Obtido: ${res.body.analise.engine}`);
  }

  // Teste 4: POST para post individual com Anthropic Claude
  {
    const req = {
      method: "POST",
      body: {
        postId: "post-teste-123",
        forcar: true,
        provider: "anthropic",
        model: "claude-3-5-sonnet-20241022",
        userKey: "sk-ant-fake-key-para-teste"
      }
    };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 200, "POST individual deve retornar 200");
    assert.equal(res.body.ok, true);
    assert.ok(res.body.analise.engine.includes("Anthropic Claude (claude-3-5-sonnet-20241022)"), `Engine deve refletir Anthropic. Obtido: ${res.body.analise.engine}`);
  }

  console.log("✓ Todos os testes de api/analisar-comentarios-ia.js passaram com sucesso!");
}

runTests().catch((err) => {
  console.error("✗ Falha nos testes de api/analisar-comentarios-ia.js:", err);
  process.exit(1);
});
