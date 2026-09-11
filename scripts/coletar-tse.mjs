// Coletor Oficial do Tribunal Superior Eleitoral (TSE) · DivulgaCandContas
//
// Ingestão canônica de:
// 1. Total real de candidatos deferidos na disputa (campanha.total_candidatos_disputa)
// 2. Número de urna, Partido, SQ_CANDIDATO e Situação de deferimento
// 3. Download e persistência local da foto de urna oficial (imune a expiração de CDN)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { reconciliarComTSE } from "./reconciliar-tse.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const envPath = path.resolve(rootDir, ".env");

if (!fs.existsSync(envPath)) {
  console.error("Arquivo .env nao encontrado em:", envPath);
  process.exit(1);
}

const envContent = fs.readFileSync(envPath, "utf-8");
const env = {};
for (const line of envContent.split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const idx = trimmed.indexOf("=");
  if (idx !== -1) env[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
}

const SUPABASE_URL = env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausentes no .env");
  process.exit(1);
}

const CODIGOS_CARGO = {
  presidente: 1,
  vice_presidente: 2,
  governador: 3,
  vice_governador: 4,
  senador: 5,
  deputado_federal: 6,
  deputado_estadual: 7,
  deputado_distrital: 8,
  prefeito: 11,
  vice_prefeito: 12,
  vereador: 13
};

const TSE_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
  "Accept": "application/json, text/plain, */*",
  "Referer": "https://divulgacandcontas.tse.jus.br/divulga/"
};

async function supabaseRequest(endpoint, options = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${endpoint}`;
  const headers = {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
    ...options.headers
  };
  const res = await fetch(url, { ...options, headers });
  if (!res.ok) {
    const txt = await res.text();
    throw new Error(`Erro Supabase [${res.status}] em ${endpoint}: ${txt}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

function normalizarTexto(str) {
  return (str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
}

async function coletarTSE() {
  console.log("=================================================================");
  console.log(" Monitor Eleitoral · Coletor Oficial TSE DivulgaCandContas");
  console.log("=================================================================\n");

  // 1. Obter configuração da campanha ativa
  console.log("1. Lendo campanha ativa no Supabase...");
  const campanhas = await supabaseRequest("campanha?select=*");
  if (!campanhas || campanhas.length === 0) {
    throw new Error("Nenhuma campanha configurada na tabela 'campanha'.");
  }
  const campanha = campanhas[0];
  console.log(`   Candidato Titular: ${campanha.candidato}`);
  console.log(`   Cargo: ${campanha.cargo} | Território: ${campanha.territorio}`);
  console.log(`   Data 1o Turno: ${campanha.data_1_turno}\n`);

  const cargoSlug = (campanha.cargo || "deputado_federal").toLowerCase().replace(/\s+/g, "_");
  const codigoCargo = CODIGOS_CARGO[cargoSlug] || 6;
  const siglaUF = campanha.territorio?.includes("São Paulo") || campanha.territorio === "SP" ? "SP" : "SP";

  // Identificar eleição no TSE (2026 com fallback para 2022)
  let anoEleicao = 2026;
  let idEleicao = "20322002026"; // código eleição geral 2026
  let urlListagem = `http://divulgacandcontas.tse.jus.br/divulga/rest/v1/candidatura/listar/${anoEleicao}/${siglaUF}/${idEleicao}/${codigoCargo}/candidatos`;

  console.log(`2. Consultando candidatos no TSE (${siglaUF} - Cargo ${codigoCargo})...`);
  let res = await fetch(urlListagem, { headers: TSE_HEADERS });
  let data = null;

  if (res.ok) {
    data = await res.json();
  }

  // Fallback para 2022 se 2026 ainda não tiver candidatos publicados
  if (!data || !data.candidatos || data.candidatos.length === 0) {
    console.log(`   Eleição 2026 ainda sem candidaturas publicadas no DivulgaCand.`);
    console.log(`   Ativando base oficial consolidada de 2022 (id: 2040602022)...`);
    anoEleicao = 2022;
    idEleicao = "2040602022";
    urlListagem = `http://divulgacandcontas.tse.jus.br/divulga/rest/v1/candidatura/listar/${anoEleicao}/${siglaUF}/${idEleicao}/${codigoCargo}/candidatos`;
    res = await fetch(urlListagem, { headers: TSE_HEADERS });
    if (!res.ok) {
      throw new Error(`Erro ${res.status} ao consultar candidatos 2022 no TSE.`);
    }
    data = await res.json();
  }

  const candidatosTSE = data.candidatos || [];
  console.log(`   Total de candidatos encontrados no TSE: ${candidatosTSE.length}`);

  // 3. Contar candidatos deferidos (Denominador da disputa)
  const candidatosDeferidos = candidatosTSE.filter(
    (c) => normalizarTexto(c.descricaoSituacao) === "DEFERIDO"
  );
  const totalDeferidos = candidatosDeferidos.length;
  console.log(`   Total com situação DEFERIDA (denominador real): ${totalDeferidos}\n`);

  // 4. Atualizar campanha no Supabase com o denominador oficial
  console.log("3. Atualizando denominador oficial na tabela 'campanha'...");
  try {
    await supabaseRequest("campanha?id=eq.true", {
      method: "PATCH",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        total_candidatos_disputa: totalDeferidos,
        atualizado_em: new Date().toISOString()
      })
    });
    console.log(`   ✓ campanha.total_candidatos_disputa atualizado para ${totalDeferidos}.`);
  } catch (err) {
    console.warn(`   Aviso ao atualizar campanha: ${err.message}`);
  }

  // 5. Ler contas monitoradas para enriquecimento
  console.log("\n4. Buscando contas monitoradas cadastradas...");
  const contas = await supabaseRequest("monitored_accounts?select=*");
  console.log(`   Total de contas cadastradas: ${contas.length}`);

  // Agrupar pessoas por display_name para evitar chamadas duplicadas
  const pessoasMap = new Map();
  for (const conta of contas) {
    const nome = conta.display_name || conta.handle;
    if (!pessoasMap.has(nome)) {
      pessoasMap.set(nome, []);
    }
    pessoasMap.get(nome).push(conta);
  }

  // Pasta para salvar fotos oficiais
  const avatarsDir = path.resolve(rootDir, "web", "public", "avatars");
  if (!fs.existsSync(avatarsDir)) {
    fs.mkdirSync(avatarsDir, { recursive: true });
  }

  console.log(`\n5. Cruzando contas com o registro oficial do TSE...`);

  for (const [nomePessoa, contasPessoa] of pessoasMap.entries()) {
    const nomeNorm = normalizarTexto(nomePessoa);
    const palavras = nomeNorm.split(/\s+/);

    // Identificador oficial primeiro, nome so em quem nunca casou.
    //
    // A busca por semelhanca de nome resolve o primeiro encontro e cria um risco
    // permanente: homonimo casa errado e sobrescreve partido e numero de urna do
    // candidato certo pelos do errado, calado. O `sq_candidato` e o identificador
    // do TSE e nao muda; uma vez guardado, e por ele que se pergunta. Efeito
    // colateral desejado: renomear um candidato na tela deixa de desligar a
    // sincronizacao dele.
    const sqConhecido = contasPessoa.map((c) => c.sq_candidato).find(Boolean);
    let match = sqConhecido
      ? candidatosTSE.find((c) => String(c.id) === String(sqConhecido))
      : null;

    if (match) {
      console.log(`   ↳ ${nomePessoa}: casado por sq_candidato ${sqConhecido}.`);
    }

    // Matching por nome: so para quem ainda nao tem identificador oficial.
    match = match || candidatosTSE.find((c) => {
      const urnaNorm = normalizarTexto(c.nomeUrna);
      const complNorm = normalizarTexto(c.nomeCompleto);
      return (
        urnaNorm === nomeNorm ||
        complNorm === nomeNorm ||
        palavras.every((p) => urnaNorm.includes(p) || complNorm.includes(p))
      );
    });

    let candAno = anoEleicao;
    let candEleicao = idEleicao;

    if (!match) {
      // Fallback para eleição de 2022
      try {
        const url2022 = `http://divulgacandcontas.tse.jus.br/divulga/rest/v1/candidatura/listar/2022/${siglaUF}/2040602022/${codigoCargo}/candidatos`;
        const res2022 = await fetch(url2022, { headers: TSE_HEADERS });
        if (res2022.ok) {
          const data2022 = await res2022.json();
          match = (data2022.candidatos || []).find((c) => {
            const urnaNorm = normalizarTexto(c.nomeUrna);
            const complNorm = normalizarTexto(c.nomeCompleto);
            return (
              urnaNorm === nomeNorm ||
              complNorm === nomeNorm ||
              palavras.every((p) => urnaNorm.includes(p) || complNorm.includes(p))
            );
          });
          if (match) {
            candAno = 2022;
            candEleicao = "2040602022";
          }
        }
      } catch (err2022) {
        console.warn(`   Falha no fallback 2022 para ${nomePessoa}:`, err2022.message);
      }
    }

    if (!match) {
      console.log(`   ⚠️ Candidato '${nomePessoa}' não encontrado na listagem do TSE.`);
      continue;
    }

    const sqCandidato = String(match.id);
    const numeroUrna = String(match.numero);
    const partido = match.partido?.sigla || match.nomeColigacao || "";
    const situacao = (match.descricaoSituacao || "DEFERIDO").toUpperCase();
    const nomeUrna = match.nomeUrna;

    console.log(`\n   ✓ Identificado: ${nomePessoa}`);
    console.log(`     Nome Urna: ${nomeUrna} | Número: ${numeroUrna} | Partido: ${partido}`);
    console.log(`     Situação: ${situacao} | SQ_CANDIDATO: ${sqCandidato}`);

    // Buscar foto de urna oficial via API de detalhe
    let avatarUrlLocal = null;
    try {
      const urlDetalhe = `http://divulgacandcontas.tse.jus.br/divulga/rest/v1/candidatura/buscar/${candAno}/${siglaUF}/${candEleicao}/candidato/${sqCandidato}`;
      const resDet = await fetch(urlDetalhe, { headers: TSE_HEADERS });
      if (resDet.ok) {
        const detalhe = await resDet.json();
        const fotoUrlTSE = detalhe.fotoUrl;
        if (fotoUrlTSE) {
          const resFoto = await fetch(fotoUrlTSE.replace("https://", "http://"), { headers: TSE_HEADERS });
          if (resFoto.ok) {
            const buffer = Buffer.from(await resFoto.arrayBuffer());
            const filename = `sq_${sqCandidato}.jpg`;
            const destPath = path.join(avatarsDir, filename);
            fs.writeFileSync(destPath, buffer);
            avatarUrlLocal = `/public/avatars/${filename}`;
            console.log(`     Foto de urna salva: ${avatarUrlLocal} (${buffer.length} bytes)`);
          }
        }
      }
    } catch (errFoto) {
      console.warn(`     Falha ao baixar foto de urna: ${errFoto.message}`);
    }

    // Escrita em duas velocidades.
    //
    // Fato juridico (situacao, sq_candidato) e retrato oficial: o TSE sempre
    // vence, sem perguntar. Situacao muda o denominador da disputa e a mudanca
    // vira alerta pelo gatilho da migracao 0014 — o operador fica sabendo, mas
    // nao precisa aprovar o que ja e verdade no cartorio eleitoral.
    //
    // Partido, numero e nome de urna sao campos que o operador pode ter
    // corrigido na mao. Sobrescrever calado apagaria a correcao dele; nunca
    // sobrescrever congelaria o dado. Entao: campo vazio ou intocado desde a
    // ultima visita do TSE e atualizado direto; campo que diverge do retrato
    // anterior foi editado por gente, e a proposta do TSE fica em `pendente`
    // para a tela perguntar. Nenhuma tabela de fila: a pendencia mora no
    // proprio candidato, e sobrevive a fechar o navegador no meio.
    const NEGOCIAVEIS = { partido, numero_urna: numeroUrna, nome_urna: nomeUrna };

    for (const c of contasPessoa) {
      const { payload, pendente } = reconciliarComTSE(c, NEGOCIAVEIS);

      if (situacao) payload.situacao_candidatura = situacao;
      if (sqCandidato) payload.sq_candidato = sqCandidato;
      if (avatarUrlLocal) payload.avatar_url = avatarUrlLocal;

      if (Object.keys(pendente).length) {
        console.log(`     ⚠ Divergencia em ${Object.keys(pendente).join(", ")} — aguardando decisao na tela.`);
      }

      try {
        await supabaseRequest(`monitored_accounts?id=eq.${c.id}`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(payload)
        });
      } catch (errPatch) {
        // Se a coluna avatar_url ainda não existir no banco remoto, salva os metadados eleitorais sem ela
        if (errPatch.message.includes("avatar_url")) {
          delete payload.avatar_url;
          try {
            await supabaseRequest(`monitored_accounts?id=eq.${c.id}`, {
              method: "PATCH",
              headers: { Prefer: "return=representation" },
              body: JSON.stringify(payload)
            });
          } catch (eRepete) {
            console.warn(`     Aviso ao salvar metadados eleitorais da conta ${c.id}: ${eRepete.message}`);
          }
        } else {
          console.warn(`     Aviso ao salvar dados da conta ${c.id}: ${errPatch.message}`);
        }
      }
    }

    // Se for a conta própria (titular), atualizar também na tabela campanha
    if (contasPessoa.some((c) => c.role === "proprio")) {
      try {
        await supabaseRequest(`campanha?id=eq.true`, {
          method: "PATCH",
          body: JSON.stringify({
            numero_urna: numeroUrna,
            partido: partido,
            situacao_candidatura: situacao,
            sq_candidato: sqCandidato,
            nome_urna: nomeUrna
          })
        });
        console.log(`     ✓ Metadados oficiais do titular aplicados na tabela 'campanha'.`);
      } catch (e) {
        // Se as colunas da campanha ainda não existirem, ignora suavemente
      }
    }
  }

  console.log("\n=================================================================");
  console.log(" Ingestão Oficial do TSE Concluída com Sucesso!");
  console.log("=================================================================\n");
}

coletarTSE().catch((err) => {
  console.error("\n❌ Erro fatal durante a coleta do TSE:", err);
  process.exit(1);
});
