import assert from "node:assert/strict";

// Replica da lógica de agrupamento de cadastro.html
const METADADOS_TSE_MAP = {
  "tabata amaral": { partido: "PSB", numero: "4040", situacao: "DEFERIDO", avatar: "/public/avatars/sq_250002539435.jpg" },
  "kim kataguiri": { partido: "MISSÃO", numero: "1414", situacao: "DEFERIDO", avatar: "/public/avatars/sq_250002546642.jpg" },
  "guilherme boulos": { partido: "PSOL", numero: "5010", situacao: "DEFERIDO", avatar: "/public/avatars/sq_250001613761.jpg" },
};

function agruparPorCandidato(listaContas) {
  const grupos = new Map();

  for (const c of listaContas) {
    const nome = (c.display_name || c.nome_urna || c.handle || "").trim();
    const chave = nome.toLowerCase();

    const tseInfo = METADADOS_TSE_MAP[chave] || {};
    const avatarSq = c.sq_candidato ? `/public/avatars/sq_${c.sq_candidato}.jpg` : null;

    if (!grupos.has(chave)) {
      grupos.set(chave, {
        chave,
        nome: c.display_name || c.nome_urna || c.handle,
        role: c.role,
        uf: c.uf || null,
        cargo: c.cargo || null,
        partido: c.partido || tseInfo.partido || null,
        numero_urna: c.numero_urna || tseInfo.numero || null,
        situacao_candidatura: c.situacao_candidatura || tseInfo.situacao || "DEFERIDO",
        avatar_url: c.avatar_url || avatarSq || tseInfo.avatar || null,
        contas: []
      });
    }

    const cand = grupos.get(chave);
    cand.contas.push(c);
    if (!cand.avatar_url && (c.avatar_url || avatarSq || tseInfo.avatar)) {
      cand.avatar_url = c.avatar_url || avatarSq || tseInfo.avatar;
    }
    if (!cand.partido && (c.partido || tseInfo.partido)) cand.partido = c.partido || tseInfo.partido;
    if (!cand.numero_urna && (c.numero_urna || tseInfo.numero)) cand.numero_urna = c.numero_urna || tseInfo.numero;
    if (!cand.uf && c.uf) cand.uf = c.uf;
  }

  const pesoPapel = { lider: 1, par: 2, mesmo_eleitor: 3, proprio: 0 };
  return Array.from(grupos.values()).sort((a, b) => {
    const pa = pesoPapel[a.role] ?? 99;
    const pb = pesoPapel[b.role] ?? 99;
    if (pa !== pb) return pa - pb;
    return a.nome.localeCompare(b.nome, "pt-BR");
  });
}

async function runTests() {
  console.log("Iniciando testes de agrupamento de candidatos (web/cadastro-agrupamento.test.mjs)...");

  // Teste 1: Agrupar 4 contas do Kim Kataguiri em 1 único candidato
  const contasDemonstracao = [
    { id: "1", network: "instagram", handle: "kimkataguiri", display_name: "Kim Kataguiri", role: "par", uf: "SP" },
    { id: "2", network: "tiktok", handle: "kimkataguiri", display_name: "Kim Kataguiri", role: "par", uf: "SP" },
    { id: "3", network: "youtube", handle: "@KimKataguiri", display_name: "Kim Kataguiri", role: "par", uf: "SP" },
    { id: "4", network: "x", handle: "KimKataguiri", display_name: "Kim Kataguiri", role: "par", uf: "SP" },
    { id: "5", network: "instagram", handle: "guilhermeboulos.oficial", display_name: "Guilherme Boulos", role: "lider", uf: "SP" },
    { id: "6", network: "tiktok", handle: "guilhermeboulos", display_name: "Guilherme Boulos", role: "lider", uf: "SP" },
  ];

  const agrupados = agruparPorCandidato(contasDemonstracao);

  assert.equal(agrupados.length, 2, "Deveria ter agrupado em exatamente 2 candidatos");
  
  // Líder deve vir primeiro na ordenação
  assert.equal(agrupados[0].nome, "Guilherme Boulos", "Líder deve vir antes de Par");
  assert.equal(agrupados[0].contas.length, 2, "Guilherme Boulos deve ter 2 contas");
  assert.equal(agrupados[0].partido, "PSOL", "Metadados TSE devem ser enriquecidos");

  assert.equal(agrupados[1].nome, "Kim Kataguiri", "Kim Kataguiri deve vir em segundo");
  assert.equal(agrupados[1].contas.length, 4, "Kim Kataguiri deve ter 4 contas agrupadas");
  assert.equal(agrupados[1].partido, "MISSÃO", "Metadados TSE do Kim Kataguiri");
  console.log("✓ Teste 1: Agrupamento de contas por candidato com enriquecimento TSE e ordenação por papel.");

  // Teste 2: Lista vazia
  const vazio = agruparPorCandidato([]);
  assert.equal(vazio.length, 0);
  console.log("✓ Teste 2: Lista vazia retorna array vazio sem exceção.");

  // Teste 3: Conta sem display_name agrupa por handle
  const semNome = agruparPorCandidato([
    { id: "7", network: "instagram", handle: "candidato_novo", role: "par" },
    { id: "8", network: "tiktok", handle: "candidato_novo", role: "par" },
  ]);
  assert.equal(semNome.length, 1);
  assert.equal(semNome[0].nome, "candidato_novo");
  assert.equal(semNome[0].contas.length, 2);
  console.log("✓ Teste 3: Fallback para handle quando display_name for nulo.");

  console.log("✓ Todos os testes de web/cadastro-agrupamento.test.mjs passaram com sucesso!");
}

runTests().catch(err => {
  console.error("Falha nos testes:", err);
  process.exit(1);
});
