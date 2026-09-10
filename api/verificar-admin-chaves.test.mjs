import assert from "node:assert/strict";
import handler from "./verificar-admin-chaves.js";

// Mock de requisição e resposta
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
  process.env.ADMIN_API_USER = "admin_teste";
  process.env.ADMIN_API_PASS = "SenhaSecreta@123";

  // Teste 1: Rejeitar método GET
  {
    const req = { method: "GET" };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 405, "Deve recusar método GET");
    assert.equal(res.body.ok, false);
  }

  // Teste 2: Campos ausentes ou vazios
  {
    const req = { method: "POST", body: { usuario: "", senha: "" } };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 400, "Deve retornar 400 quando campos estão vazios");
    assert.equal(res.body.ok, false);
  }

  // Teste 3: Senha incorreta
  {
    const req = { method: "POST", body: { usuario: "admin_teste", senha: "senha_errada" } };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 401, "Deve retornar 401 com credenciais incorretas");
    assert.equal(res.body.ok, false);
  }

  // Teste 4: Usuário incorreto
  {
    const req = { method: "POST", body: { usuario: "outro_usuario", senha: "SenhaSecreta@123" } };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 401, "Deve retornar 401 para usuário não correspondente");
    assert.equal(res.body.ok, false);
  }

  // Teste 5: Credenciais corretas
  {
    const req = { method: "POST", body: { usuario: "admin_teste", senha: "SenhaSecreta@123" } };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 200, "Deve autorizar com código 200");
    assert.equal(res.body.ok, true);
    assert.ok(res.body.token, "Deve retornar token temporário de sessão");
    assert.equal(res.body.expiraEm, "ao_fechar_painel");
  }

  console.log("verificar-admin-chaves: todos os testes passaram com sucesso!");
}

runTests().catch((err) => {
  console.error("Falha nos testes de verificar-admin-chaves:", err);
  process.exit(1);
});
