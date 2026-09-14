// API para Diagnóstico e Status de Saúde das Coletas (Apify, YouTube, TSE)
// Fornece visão híbrida: dados persistidos no Supabase + checagem de runs na nuvem da Apify

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const envPath = path.resolve(rootDir, ".env");

function carregarEnv() {
  const env = { ...process.env };
  if (fs.existsSync(envPath)) {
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
  }
  return env;
}

const env = carregarEnv();
const SUPABASE_URL = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;
const APIFY_TOKEN = env.APIFY_TOKEN;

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
        "Authorization": `Bearer ${token}`,
        "apikey": anonKey,
      },
    });

    if (!resp.ok) {
      return { ok: false, status: 401, error: "Sessão inválida ou expirada no Supabase." };
    }

    const user = await resp.json();
    return { ok: true, user };
  } catch (err) {
    return { ok: false, status: 500, error: `Falha ao validar autenticação: ${err.message}` };
  }
}

async function sbRest(tablePath) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return [];
  try {
    const url = `${SUPABASE_URL}/rest/v1/${tablePath}`;
    const res = await fetch(url, {
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json"
      }
    });
    if (!res.ok) return [];
    return await res.json();
  } catch {
    return [];
  }
}

export async function consultarRunsApifyCloud(token = APIFY_TOKEN) {
  if (!token) {
    return { configurado: false, runs: [], erro: "Token da Apify não configurado no .env" };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    const res = await fetch("https://api.apify.com/v2/actor-runs?limit=5&desc=true", {
      headers: {
        Authorization: `Bearer ${token}`
      },
      signal: controller.signal
    });
    clearTimeout(timeout);

    if (!res.ok) {
      const errTxt = await res.text();
      return { configurado: true, runs: [], erro: `Apify API [${res.status}]: ${errTxt.slice(0, 150)}` };
    }

    const data = await res.json();
    const items = data.data?.items || [];
    const runsFormatados = items.map((r) => ({
      id: r.id,
      actId: r.actId,
      status: r.status, // READY, RUNNING, SUCCESS, FAILED, TIMED-OUT, ABORTED
      startedAt: r.startedAt,
      finishedAt: r.finishedAt,
      usageTotalUsd: r.usageTotalUsd || 0,
      exitCode: r.exitCode
    }));

    return { configurado: true, runs: runsFormatados, erro: null };
  } catch (e) {
    return { configurado: true, runs: [], erro: `Falha ao consultar Apify: ${e.message}` };
  }
}

export async function obterStatusGeral(consultarNuvem = false) {
  const [runsBanco, saudeBanco] = await Promise.all([
    sbRest("collection_runs?select=id,network,source,started_at,finished_at,status,items_collected,error_message&order=started_at.desc&limit=20"),
    sbRest("v_network_health?select=*")
  ]);

  // Agrupar execuções mais recentes por rede
  const ultimasPorRede = {};
  for (const r of (runsBanco || [])) {
    const net = r.network || (r.source?.startsWith("apify_") ? r.source.replace("apify_", "") : "desconhecida");
    if (!ultimasPorRede[net]) {
      ultimasPorRede[net] = r;
    }
  }

  // Estatísticas específicas de Apify (Instagram e TikTok)
  const apifyRuns = (runsBanco || []).filter(
    (r) => r.source?.startsWith("apify_") || ["instagram", "tiktok"].includes(r.network)
  );

  const apifyUltimo = apifyRuns[0] || null;
  const apifyStatus = {
    tem_execucao: Boolean(apifyUltimo),
    ultimo_status: apifyUltimo?.status || "pendente",
    ultimo_inicio: apifyUltimo?.started_at || null,
    ultimo_fim: apifyUltimo?.finished_at || null,
    itens_coletados: apifyUltimo?.items_collected ?? 0,
    mensagem_erro: apifyUltimo?.error_message || null,
    por_rede: {
      instagram: ultimasPorRede["instagram"] || null,
      tiktok: ultimasPorRede["tiktok"] || null
    }
  };

  let apifyNuvem = null;
  if (consultarNuvem) {
    apifyNuvem = await consultarRunsApifyCloud();
  }

  return {
    ok: true,
    timestamp: new Date().toISOString(),
    apify: apifyStatus,
    saude_redes: saudeBanco || [],
    apify_cloud: apifyNuvem
  };
}

export default async function handler(req, res) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    return res.status(200).end();
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Método não permitido. Use GET ou POST." });
  }

  // Validação de autenticação
  const auth = await verificarSessaoSupabase(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  try {
    let consultarNuvem = false;
    if (req.method === "POST" && req.body?.consultarNuvem) {
      consultarNuvem = true;
    } else if (req.url && req.url.includes("nuvem=true")) {
      consultarNuvem = true;
    }

    const resultado = await obterStatusGeral(consultarNuvem);
    return res.status(200).json(resultado);
  } catch (err) {
    console.error("[STATUS-COLETA] Erro interno:", err);
    return res.status(500).json({ ok: false, error: `Falha ao obter status: ${err.message}` });
  }
}
