// API para Execução de Coletas e Sincronização Sob Demanda
// Suporta:
// 1) "tse": executa coletor oficial do TSE (scripts/coletar-tse.mjs)
// 2) "youtube": executa coletor da API Oficial do YouTube (scripts/executar-coleta-youtube.mjs)
// 3) "historico_tse": executa carga do histórico 2022 (scripts/carregar-historico-tse-2022.mjs)
// 4) "apify": executa coletor de redes sociais (scripts/executar-coleta-apify.mjs)
// 5) "todas": executa TSE e YouTube sequencialmente

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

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

export async function processarColeta(tipo = "todas") {
  const t0 = Date.now();
  const logs = [];

  const rodarScript = async (relPath, timeoutMs = 120000) => {
    const absPath = path.resolve(rootDir, relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Script não encontrado: ${relPath}`);
    }
    const { stdout, stderr } = await execFileAsync("node", [absPath], {
      cwd: rootDir,
      env: { ...process.env, ...env },
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024
    });
    return { stdout, stderr };
  };

  if (tipo === "tse") {
    const res = await rodarScript("scripts/coletar-tse.mjs", 90000);
    logs.push(res.stdout);
  } else if (tipo === "youtube") {
    const res = await rodarScript("scripts/executar-coleta-youtube.mjs", 120000);
    logs.push(res.stdout);
  } else if (tipo === "historico_tse") {
    const res = await rodarScript("scripts/carregar-historico-tse-2022.mjs", 90000);
    logs.push(res.stdout);
  } else if (tipo === "apify") {
    const res = await rodarScript("scripts/executar-coleta-apify.mjs", 180000);
    logs.push(res.stdout);
  } else if (tipo === "todas") {
    // Para 'todas', roda TSE e YouTube sequencialmente
    try {
      const resTse = await rodarScript("scripts/coletar-tse.mjs", 90000);
      logs.push(resTse.stdout);
    } catch (e) {
      logs.push(`Aviso no TSE: ${e.message}`);
    }

    try {
      const resYt = await rodarScript("scripts/executar-coleta-youtube.mjs", 120000);
      logs.push(resYt.stdout);
    } catch (e) {
      logs.push(`Aviso no YouTube: ${e.message}`);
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

  const payload = req.body || {};
  const tipo = payload.tipo || "todas";

  try {
    const resultado = await processarColeta(tipo);
    const status = resultado.ok ? 200 : (resultado.status || 400);
    return res.status(status).json(resultado);
  } catch (err) {
    console.error("[EXECUTAR-COLETA] Erro interno:", err);
    return res.status(500).json({ ok: false, error: `Falha ao executar sincronização: ${err.message}` });
  }
}
