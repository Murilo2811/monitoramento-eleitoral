import assert from "node:assert/strict";
import handler, { processarExclusaoCandidato, verificarSessaoSupabase } from "./excluir-candidato.js";

async function runTests() {
  console.log("Iniciando testes de api/excluir-candidato.js...");

  // Teste 1: Rejeição sem ação informada
  const r1 = await processarExclusaoCandidato({ candidateName: "Teste", accountIds: ["123"] });
  assert.equal(r1.ok, false, "Deve rejeitar requisição sem action");
  assert.equal(r1.status, 400);
  console.log("✓ Teste 1: Rejeição correta de action vazia.");

  // Teste 2: Rejeição com ação inválida
  const r2 = await processarExclusaoCandidato({ candidateName: "Teste", accountIds: ["123"], action: "qualquer_coisa" });
  assert.equal(r2.ok, false, "Deve rejeitar action desconhecida");
  console.log("✓ Teste 2: Rejeição correta de action desconhecida.");

  // Teste 3: Rejeição sem contas e sem nome (quando resetCampaign não é true)
  const r3 = await processarExclusaoCandidato({ action: "archive" });
  assert.equal(r3.ok, false, "Deve rejeitar sem contas e sem nome");
  console.log("✓ Teste 3: Rejeição correta sem contas/candidato.");

  // Teste 4: Verificação de autenticação rejeita cabeçalho ausente
  const r4 = await verificarSessaoSupabase({ headers: {} });
  assert.equal(r4.ok, false, "Deve rejeitar requisição sem header de autorização");
  assert.equal(r4.status, 401);
  console.log("✓ Teste 4: Rejeição com 401 para requisições não autenticadas.");

  // Teste 5: resetCampaign = true sem contas associadas (reseta a campanha diretamente)
  const originalFetch = globalThis.fetch;
  const chamadasRest = [];

  globalThis.fetch = async (url, opts = {}) => {
    chamadasRest.push({ url: String(url), method: opts.method || "GET", body: opts.body ? JSON.parse(opts.body) : null });
    return {
      ok: true,
      status: 200,
      headers: { get: () => "application/json" },
      json: async () => ([]),
      text: async () => "[]",
    };
  };

  try {
    chamadasRest.length = 0;
    const r5 = await processarExclusaoCandidato({
      candidateName: "Titular Campanha",
      accountIds: [],
      action: "archive",
      resetCampaign: true,
    });
    assert.equal(r5.ok, true, "Deve suceder exclusão do titular mesmo sem contas cadastradas");
    assert.equal(r5.resetCampaign, true);
    assert.equal(chamadasRest.length >= 1, true, "Deve ter chamado REST da campanha");
    const patchCampanha = chamadasRest.find(c => c.url.includes("campanha?id=eq.true") && c.method === "PATCH");
    assert.ok(patchCampanha, "Deve ter feito PATCH na tabela campanha");
    assert.equal(patchCampanha.body.candidato, null, "candidato deve ser resetado para null");
    assert.equal(patchCampanha.body.partido, null, "partido deve ser resetado para null");
    console.log("✓ Teste 5: Sucesso ao resetar titular da campanha sem contas vinculadas.");

    // Teste 6: resetCampaign = true com action = 'archive' e contas associadas
    chamadasRest.length = 0;
    const r6 = await processarExclusaoCandidato({
      candidateName: "Titular Campanha",
      accountIds: ["acc-1", "acc-2"],
      action: "archive",
      resetCampaign: true,
    });
    assert.equal(r6.ok, true);
    assert.equal(r6.action, "archive");
    assert.equal(r6.accountIds.length, 2);
    const patchContas = chamadasRest.find(c => c.url.includes("monitored_accounts") && c.method === "PATCH");
    assert.ok(patchContas, "Deve arquivar contas vinculadas");
    assert.equal(patchContas.body.active, false);
    assert.ok(patchContas.body.arquivado_em);
    const patchCampanha6 = chamadasRest.find(c => c.url.includes("campanha?id=eq.true") && c.method === "PATCH");
    assert.ok(patchCampanha6, "Deve limpar a tabela campanha ao arquivar titular");
    assert.equal(patchCampanha6.body.candidato, null);
    console.log("✓ Teste 6: Sucesso ao arquivar titular e suas contas próprias.");

    // Teste 7: resetCampaign = true com action = 'delete_permanent'
    chamadasRest.length = 0;
    const r7 = await processarExclusaoCandidato({
      candidateName: "Titular Campanha",
      accountIds: ["acc-1"],
      action: "delete_permanent",
      resetCampaign: true,
    });
    assert.equal(r7.ok, true);
    assert.equal(r7.action, "delete_permanent");
    const deleteContas = chamadasRest.find(c => c.url.includes("monitored_accounts") && c.method === "DELETE");
    assert.ok(deleteContas, "Deve deletar permanentemente contas");
    const patchCampanha7 = chamadasRest.find(c => c.url.includes("campanha?id=eq.true") && c.method === "PATCH");
    assert.ok(patchCampanha7, "Deve limpar a tabela campanha ao apagar permanentemente titular");
    console.log("✓ Teste 7: Sucesso ao apagar permanentemente titular e contas.");

    // Teste 8: Falha por Foreign Key em posts/medições ativa fallback seguro para arquivamento
    chamadasRest.length = 0;
    globalThis.fetch = async (url, opts = {}) => {
      chamadasRest.push({ url: String(url), method: opts.method || "GET", body: opts.body ? JSON.parse(opts.body) : null });
      if (String(url).includes("posts?account_id=")) {
        return {
          ok: true,
          status: 200,
          headers: { get: () => "application/json" },
          json: async () => [{ id: "post-babi-1" }],
          text: async () => JSON.stringify([{ id: "post-babi-1" }]),
        };
      }
      if (opts.method === "DELETE" && String(url).includes("posts?id=")) {
        return {
          ok: false,
          status: 409,
          headers: { get: () => "application/json" },
          text: async () => JSON.stringify({ code: "23503", message: "violates foreign key constraint post_metrics_post_id_fkey" }),
        };
      }
      return {
        ok: true,
        status: 200,
        headers: { get: () => "application/json" },
        json: async () => ([]),
        text: async () => "[]",
      };
    };

    const r8 = await processarExclusaoCandidato({
      candidateName: "Babi Mendes",
      accountIds: ["acc-babi-1", "acc-babi-2"],
      action: "delete_permanent"
    });
    assert.equal(r8.ok, true, "Deve suceder fazendo fallback de arquivamento");
    assert.equal(r8.action, "archive", "Ação deve ter virado archive");
    const patchContasFallback = chamadasRest.find(c => c.url.includes("monitored_accounts") && c.method === "PATCH");
    assert.ok(patchContasFallback, "Deve ter aplicado PATCH de arquivamento nas contas");
    assert.equal(patchContasFallback.body.active, false);
    assert.ok(patchContasFallback.body.arquivado_em);
    console.log("✓ Teste 8: Sucesso no fallback automático de arquivamento seguro quando o banco protege histórico.");
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Teste 9: Handler bloqueia usuário com e-mail somente leitura com 403
  {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
      if (String(url).includes("/auth/v1/user")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: "usr-demo", email: "teste.painel@eleitoral2026.com" })
        };
      }
      return { ok: true, status: 200, json: async () => ({}) };
    };
    try {
      const mockRes = {
        statusCode: 200,
        body: null,
        status(c) { this.statusCode = c; return this; },
        json(d) { this.body = d; return this; }
      };
      await handler({
        method: "POST",
        headers: { authorization: "Bearer token-teste" },
        body: { action: "archive", candidateName: "Alvo", accountIds: ["1"] }
      }, mockRes);
      assert.equal(mockRes.statusCode, 403, "Deve retornar 403 para conta readonly");
      assert.equal(mockRes.body.ok, false);
      console.log("✓ Teste 9: Rejeição com 403 para exclusão acionada por usuário somente leitura.");
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  console.log("✓ Todos os testes de api/excluir-candidato.js passaram com sucesso!");
}

runTests().catch((err) => {
  console.error("Falha nos testes de api/excluir-candidato.js:", err);
  process.exit(1);
});
