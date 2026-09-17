import assert from "node:assert/strict";
import { validarPerfilRede } from "./validar-perfil-rede.js";

async function runTests() {
  console.log("Iniciando testes de api/validar-perfil-rede.js...");

  // Teste 1: Handle ou rede vazios
  const rVazio = await validarPerfilRede({ network: "", handle: "" });
  assert.equal(rVazio.ok, false);
  assert.match(rVazio.error, /obrigat/i);
  console.log("✓ Teste 1: Rejeição correta de parâmetros vazios.");

  // Teste 2: Rede inválida
  const rInvalida = await validarPerfilRede({ network: "orkut", handle: "teste" });
  assert.equal(rInvalida.ok, false);
  assert.match(rInvalida.error, /não suportada/i);
  console.log("✓ Teste 2: Rejeição correta de rede desconhecida.");

  // Teste 3: Normalização de handle
  const rHandle = await validarPerfilRede({ network: "invalida", handle: "  @MeuHandle_Teste  " });
  assert.equal(rHandle.handle, "meuhandle_teste");

  // Teste 3.1 (N5): Rejeição de accountId inválido (tentativa de injeção)
  const rIdInvalido = await validarPerfilRede({ network: "youtube", handle: "teste", accountId: "id-invalido-com-injecao);--" });
  assert.equal(rIdInvalido.ok, false);
  assert.match(rIdInvalido.error, /inválido/i);
  console.log("✓ Teste 3.1: Rejeição correta de accountId malformado (N5).");

  // Teste 4: Rejeição de requisição sem token Bearer no handler
  let statusRetornado = null;
  let jsonRetornado = null;
  const mockRes = {
    status(s) { statusRetornado = s; return this; },
    json(j) { jsonRetornado = j; return this; },
    setHeader() {}
  };

  const handler = (await import("./validar-perfil-rede.js")).default;
  await handler({ method: "POST", headers: {}, body: { network: "youtube", handle: "teste" } }, mockRes);
  assert.equal(statusRetornado, 401, "Handler deve responder 401 sem token de autenticação");
  assert.equal(jsonRetornado.ok, false);
  console.log("✓ Teste 4: Handler rejeita com 401 requisições sem login.");

  console.log("✓ Todos os testes de api/validar-perfil-rede.js passaram com sucesso!");
}

runTests().catch((err) => {
  console.error("Falha nos testes de validar-perfil-rede:", err);
  process.exit(1);
});
