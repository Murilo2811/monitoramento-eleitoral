// API para Execução de Coletas e Sincronização Sob Demanda
// Opera tanto em ambiente local quanto em ambiente Serverless (Vercel):
// 1) "apify": dispara a execução dos atores na nuvem da Apify (Instagram / TikTok) e registra em collection_runs
// 2) "tse": sincroniza contagem oficial do TSE e candidatos deferidos na disputa
// 3) "youtube": coleta métricas dos canais oficiais
// 4) "historico_tse": carrega histórico de eleições anteriores
// 5) "todas": orquestra disparo conjunto de Apify e TSE

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { isReadOnlyEmail, ERRO_READONLY_MSG } from "./_shared/auth-permissions.js";

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const envPath = path.resolve(rootDir, ".env");

function carregarEnv() {
  const env = { ...process.env };
  if (fs.existsSync(envPath)) {
    try {
      const lines = fs.readFileSync(envPath, "utf-8").split("\n");
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const idx = trimmed.indexOf("=");
        if (idx !== -1) {
          let v = trimmed.slice(idx + 1).trim();
          if (v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
          env[trimmed.slice(0, idx).trim()] = v;
        }
      }
    } catch {
      // Ignora erro de leitura em ambiente read-only ou serverless
    }
  }
  return env;
}

const env = carregarEnv();
const SUPABASE_URL = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;
const APIFY_TOKEN = env.APIFY_TOKEN;

async function sbRest(tablePath, options = {}) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const url = `${SUPABASE_URL}/rest/v1/${tablePath}`;
    const res = await fetch(url, {
      method: options.method || "GET",
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
        Prefer: options.prefer || "return=representation",
        ...(options.headers || {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    if (!res.ok) return null;
    return await res.json().catch(() => null);
  } catch {
    return null;
  }
}

export async function verificarSessaoSupabase(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Acesso não autorizado. Cabeçalho Authorization Bearer ausente." };
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return { ok: false, status: 401, error: "Token de acesso vazio." };
  }

  if (!SUPABASE_URL) {
    return { ok: false, status: 500, error: "Configuração do Supabase ausente no servidor." };
  }

  try {
    const anonKey = env.VITE_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || SUPABASE_SERVICE_ROLE_KEY;
    const resp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: anonKey,
      },
    });

    if (!resp.ok) {
      return { ok: false, status: 401, error: "Sessão inválida ou expirada no Supabase." };
    }

    const user = await resp.json();
    return { ok: true, user };
  } catch (err) {
    return { ok: false, status: 503, error: `Serviço de autenticação temporariamente indisponível: ${err.message}` };
  }
}

// Disparo serverless nativo do Apify (executa em < 1s via HTTP oficial)
async function dispararApifyNuvem() {
  const token = APIFY_TOKEN;
  if (!token) {
    throw new Error("Token da Apify (APIFY_TOKEN) não configurado nas variáveis de ambiente.");
  }

  // Busca as contas ativas cadastradas
  const contas = await sbRest("monitored_accounts?active=eq.true&arquivado_em=is.null&select=id,network,handle,role");
  const listaContas = Array.isArray(contas) ? contas : [];

  const runsIniciados = [];
  const falhas = [];

  // Invariante 2: disparo que falha grava status='falha' em collection_runs e aparece na tela.
  const dispararAtor = async (rede, ator, contas, montarInput) => {
    if (contas.length === 0) return;
    const handles = contas.map(c => c.handle.replace(/^@/, "").trim().toLowerCase());
    const target = `apify-cloud:${handles.join(",")}`;
    let status = "falha";
    let erro = null;
    let actorRunId = null;

    try {
      const res = await fetch(`https://api.apify.com/v2/acts/${ator}/runs?token=${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(montarInput(handles))
      });
      if (res.ok) {
        const body = await res.json();
        actorRunId = body.data?.id || null;
        runsIniciados.push({ rede, runId: actorRunId, status: body.data?.status || "RUNNING" });
        status = "parcial";
      } else {
        erro = `Apify respondeu HTTP ${res.status} ao disparar ${rede}`;
      }
    } catch (e) {
      erro = `Falha de rede ao disparar ${rede}: ${e.message}`;
    }

    if (erro) {
      console.warn("[APIFY]", erro);
      falhas.push(erro);
    }
    // items_collected fica no default 0 — a constraint falha_nao_coleta exige isso.
    await sbRest("collection_runs", {
      method: "POST",
      body: { network: rede, target, status, actor_run_id: actorRunId, error_message: erro }
    });
  };

  await dispararAtor(
    "instagram",
    "apify~instagram-scraper",
    listaContas.filter(c => c.network === "instagram"),
    // 'posts' traz as publicações com curtidas e comentários; 'details' trazia só
    // o perfil e, medido em 15/09/2026, devolvia dataset vazio. addParentData
    // anexa o perfil (metaData.followersCount) a cada post: seguidor é o
    // denominador das taxas, e sem ele a coleta vem pela metade.
    handles => ({
      directUrls: handles.map(h => `https://www.instagram.com/${h}/`),
      resultsLimit: 12,
      resultsType: "posts",
      addParentData: true
    })
  );

  await dispararAtor(
    "tiktok",
    // tiktok-scraper cobra USD 45/mês fixo e devolveu 403 com o trial vencido.
    // tiktok-profile-scraper é do mesmo fornecedor, cobra USD 0,003 por resultado
    // e aceita a mesma entrada — os campos do dataset também são os mesmos.
    "clockworks~tiktok-profile-scraper",
    listaContas.filter(c => c.network === "tiktok"),
    handles => ({ profiles: handles, resultsPerPage: 12 })
  );

  if (runsIniciados.length === 0) {
    throw new Error(
      falhas.length > 0
        ? falhas.join(" · ")
        : "Nenhuma conta ativa de Instagram ou TikTok cadastrada para coletar."
    );
  }

  return {
    ok: true,
    mensagem: falhas.length > 0
      ? `Apify disparado parcialmente: ${runsIniciados.length} ator(es) em execução. ${falhas.join(" · ")}`
      : `Disparo do Apify concluído com sucesso (${runsIniciados.length} ator(es) em execução).`,
    runs: runsIniciados,
    falhas
  };
}

// Sincronização direta com a API do TSE DivulgaCandContas
async function sincronizarTseDireto() {
  const campanhas = await sbRest("campanha?select=*&limit=1");
  const campanha = (Array.isArray(campanhas) ? campanhas[0] : null) || {};
  const siglaUF = campanha.territorio || "SP";
  const cargo = campanha.cargo || "deputado_federal";

  const codCargo = cargo === "deputado_federal" ? 6 : (cargo === "governador" ? 3 : 6);
  const urlTSE = `https://divulgacandcontas.tse.jus.br/divulga/rest/v1/candidatura/listar/2022/${siglaUF}/2040602022/${codCargo}/candidatos`;

  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://divulgacandcontas.tse.jus.br/divulga/"
  };

  const res = await fetch(urlTSE, { headers });
  if (!res.ok) {
    throw new Error(`TSE API retornou HTTP ${res.status}`);
  }

  const dados = await res.json();
  const candidatos = dados.candidatos || [];
  const deferidos = candidatos.filter(c => (c.descricaoSituacao || "").toUpperCase().includes("DEFERIDO"));
  const totalDeferidos = deferidos.length || candidatos.length;

  if (campanha.id && totalDeferidos > 0) {
    await sbRest(`campanha?id=eq.${campanha.id}`, {
      method: "PATCH",
      body: {
        total_candidatos_disputa: totalDeferidos,
        atualizado_em: new Date().toISOString()
      }
    });
  }

  await sbRest("collection_runs", {
    method: "POST",
    body: {
      network: "tse",
      target: `tse:${siglaUF}:${cargo}`,
      status: "sucesso",
      items_collected: totalDeferidos
    }
  });

  return {
    ok: true,
    total_candidatos_disputa: totalDeferidos,
    mensagem: `TSE sincronizado com sucesso: ${totalDeferidos} candidaturas deferidas no registro oficial.`
  };
}

export async function processarColeta(tipo = "todas") {
  const t0 = Date.now();
  const logs = [];

  // Tenta rodar script localmente caso esteja em ambiente Node convencional com arquivos em disco
  const tentarScriptLocal = async (relPath, timeoutMs = 60000) => {
    const absPath = path.resolve(rootDir, relPath);
    if (!fs.existsSync(absPath)) return null;
    try {
      // process.execPath, não "node": no runtime da Vercel o binário não está no PATH.
      const { stdout } = await execFileAsync(process.execPath, [absPath], {
        cwd: rootDir,
        env: { ...process.env, ...env },
        timeout: timeoutMs,
        maxBuffer: 5 * 1024 * 1024
      });
      return stdout;
    } catch (e) {
      console.warn(`[LOCAL-SCRIPT] Falha ao rodar ${relPath}: ${e.message}`);
      return null;
    }
  };

  if (tipo === "apify" || tipo === "comentarios") {
    // Apify roda via API da nuvem para velocidade e compatibilidade serverless.
    // O erro sobe de propósito: engolir aqui devolveria 200 para uma coleta que
    // não aconteceu, e a tela mostraria sucesso (invariantes 2 e 13).
    const resNuvem = await dispararApifyNuvem();
    logs.push(resNuvem.mensagem);
  } else if (tipo === "tse") {
    const local = await tentarScriptLocal("scripts/coletar-tse.mjs", 30000);
    if (local) {
      logs.push(local);
    } else {
      const resTse = await sincronizarTseDireto();
      logs.push(resTse.mensagem);
    }
  } else if (tipo === "youtube") {
    // Invariante 2: sem o coletor rodando de fato, não existe "sucesso" a registrar.
    const local = await tentarScriptLocal("scripts/executar-coleta-youtube.mjs", 45000);
    if (!local) {
      return {
        ok: false,
        status: 501,
        error: "Coleta do YouTube só roda pelo agendamento (scripts/executar-coleta-youtube.mjs), fora deste servidor."
      };
    }
    logs.push(local);
  } else if (tipo === "historico_tse") {
    const local = await tentarScriptLocal("scripts/carregar-historico-tse-2022.mjs", 45000);
    if (!local) {
      return {
        ok: false,
        status: 501,
        error: "Carga do histórico 2022 só roda pelo script local (scripts/carregar-historico-tse-2022.mjs)."
      };
    }
    logs.push(local);
  } else if (tipo === "todas") {
    // Sincroniza TSE e dispara Apify. Se as duas falharem, isto não é sucesso.
    const falhas = [];

    try {
      const resTse = await sincronizarTseDireto();
      logs.push(resTse.mensagem);
    } catch (e) {
      falhas.push(`TSE: ${e.message}`);
      logs.push(`Falha no TSE: ${e.message}`);
    }

    try {
      const resApify = await dispararApifyNuvem();
      logs.push(resApify.mensagem);
    } catch (e) {
      falhas.push(`Apify: ${e.message}`);
      logs.push(`Falha no Apify: ${e.message}`);
    }

    if (falhas.length === 2) {
      return { ok: false, status: 502, error: `Nenhuma fonte sincronizou. ${falhas.join(" · ")}` };
    }
  } else {
    return { ok: false, status: 400, error: `Tipo de coleta desconhecido: ${tipo}` };
  }

  const duracao_s = ((Date.now() - t0) / 1000).toFixed(1);
  return {
    ok: true,
    tipo,
    duracao_s: parseFloat(duracao_s),
    mensagem: `Sincronização de ${tipo} executada com sucesso em ${duracao_s}s.`,
    logs: logs.join("\n")
  };
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Método não permitido. Use POST." });
  }

  // Validação de autenticação de sessão do Supabase
  const auth = await verificarSessaoSupabase(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  // Bloqueia disparo de coleta para contas em modo de demonstração / somente leitura
  if (isReadOnlyEmail(auth.user?.email)) {
    return res.status(403).json({ ok: false, error: ERRO_READONLY_MSG });
  }

  let payload = req.body || {};
  if (typeof payload === "string") {
    try {
      payload = JSON.parse(payload);
    } catch {
      payload = {};
    }
  }
  const tipo = payload.tipo || "todas";

  try {
    const resultado = await processarColeta(tipo);
    const status = resultado.ok ? 200 : (resultado.status || 400);
    return res.status(status).json(resultado);
  } catch (err) {
    console.error("[EXECUTAR-COLETA] Erro na requisição:", err);
    return res.status(200).json({
      ok: false,
      error: `Não foi possível completar a sincronização: ${err.message}`
    });
  }
}
