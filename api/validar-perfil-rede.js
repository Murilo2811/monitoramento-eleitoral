// API de Validação em Tempo Real de Perfis em Redes Sociais
// Usado na tela de cadastro para conferir handles, coletar seguidores iniciais
// e garantir que nenhum candidato seja salvo com dados zerados ou ausentes.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isReadOnlyEmail, ERRO_READONLY_MSG } from "./_shared/auth-permissions.js";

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
const YOUTUBE_API_KEY = env.YOUTUBE_API_KEY;

function normalizarHandle(v) {
  return String(v ?? "").trim().replace(/^@/, "").toLowerCase();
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

function hourBucket(d) {
  const c = new Date(d);
  c.setUTCMinutes(0, 0, 0);
  return c.toISOString();
}


async function sbRest(tablePath, options = {}) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;
  const url = `${SUPABASE_URL}/rest/v1/${tablePath}`;
  const res = await fetch(url, {
    headers: {
      "apikey": SUPABASE_SERVICE_ROLE_KEY,
      "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      "Prefer": options.prefer || "return=representation",
      ...(options.headers || {}),
    },
    method: options.method || "GET",
    body: options.body ? JSON.stringify(options.body) : undefined,
  });

  if (!res.ok) {
    const txt = await res.text();
    console.warn(`[VALIDACAO] REST ${tablePath} retornou ${res.status}: ${txt}`);
    return null;
  }
  const t = await res.text();
  return t ? JSON.parse(t) : null;
}

export async function validarPerfilRede({ network, handle, accountId = null }) {
  const rede = String(network || "").toLowerCase().trim();
  const handleLimpo = normalizarHandle(handle);

  if (!rede || !handleLimpo) {
    return {
      ok: false,
      error: "Rede social e handle são obrigatórios.",
      network: rede,
      handle: handleLimpo
    };
  }

  const UUID_SAFE_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (accountId && !UUID_SAFE_REGEX.test(String(accountId).trim())) {
    return {
      ok: false,
      error: "Identificador de conta (accountId) inválido.",
      network: rede,
      handle: handleLimpo
    };
  }

  let followers = null;
  let postsCount = null;
  let avatarUrl = null;
  let displayName = null;

  try {
    if (rede === "youtube") {
      if (!YOUTUBE_API_KEY || YOUTUBE_API_KEY.includes("sua_chave")) {
        return {
          ok: false,
          error: "Chave YOUTUBE_API_KEY não configurada no servidor.",
          network: rede,
          handle: handleLimpo
        };
      }

      // Consulta por handle oficial
      const urlHandle = `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&forHandle=${encodeURIComponent(handleLimpo)}&key=${YOUTUBE_API_KEY}`;
      let res = await fetch(urlHandle);
      let data = await res.json();

      // Fallback para search caso forHandle não encontre
      if (!data.items || data.items.length === 0) {
        const urlSearch = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&q=${encodeURIComponent(handleLimpo)}&maxResults=1&key=${YOUTUBE_API_KEY}`;
        const resSearch = await fetch(urlSearch);
        const dataSearch = await resSearch.json();
        const channelId = dataSearch.items?.[0]?.snippet?.channelId;

        if (channelId) {
          const urlChan = `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&id=${channelId}&key=${YOUTUBE_API_KEY}`;
          const resChan = await fetch(urlChan);
          data = await resChan.json();
        }
      }

      const item = data.items?.[0];
      if (!item) {
        return {
          ok: false,
          error: `Canal '@${handleLimpo}' não encontrado no YouTube.`,
          network: rede,
          handle: handleLimpo
        };
      }

      followers = item.statistics?.subscriberCount ? Number(item.statistics.subscriberCount) : 0;
      postsCount = item.statistics?.videoCount ? Number(item.statistics.videoCount) : 0;
      avatarUrl = item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.default?.url || null;
      displayName = item.snippet?.title || handleLimpo;

    } else if (rede === "instagram") {
      if (!APIFY_TOKEN || APIFY_TOKEN.includes("seu_apify_token")) {
        return {
          ok: false,
          error: "APIFY_TOKEN não configurado no servidor para Instagram.",
          network: rede,
          handle: handleLimpo
        };
      }

      // M12: Checagem preventiva de teto de orçamento antes de acionar ator pago
      try {
        const respBudget = await sbRest("rpc/budget_stage", { method: "POST" });
        if (respBudget && respBudget !== "ok") {
          return {
            ok: false,
            error: "Orçamento mensal atingiu o teto de segurança. Validação externa pausada.",
            network: rede,
            handle: handleLimpo
          };
        }
      } catch (_) {}

      // Executa Apify instagram-scraper em modo details para o handle específico
      const runRes = await fetch(`https://api.apify.com/v2/acts/apify~instagram-scraper/runs?token=${APIFY_TOKEN}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          directUrls: [`https://www.instagram.com/${handleLimpo}/`],
          resultsLimit: 1,
          resultsType: "details",
        }),
      });

      if (!runRes.ok) {
        const errTxt = await runRes.text();
        console.error(`[VALIDACAO] Falha ao consultar Instagram via Apify: ${errTxt}`);
        return { ok: false, error: "Falha na comunicação com o serviço de validação do Instagram." };
      }

      const runData = (await runRes.json()).data;
      const runId = runData.id;
      const datasetId = runData.defaultDatasetId;

      let status = runData.status;
      const inicio = Date.now();
      while (status === "READY" || status === "RUNNING") {
        if (Date.now() - inicio > 60000) break; // timeout 60s
        await new Promise((r) => setTimeout(r, 3000));
        const checkRes = await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${APIFY_TOKEN}`);
        if (checkRes.ok) {
          status = (await checkRes.json()).data.status;
        }
      }

      if (status !== "SUCCEEDED") {
        return { ok: false, error: `Instagram de '@${handleLimpo}' não retornou com sucesso (status: ${status}).` };
      }

      const dsRes = await fetch(`https://api.apify.com/v2/datasets/${datasetId}/items?token=${APIFY_TOKEN}&limit=10`);
      const items = await dsRes.json();
      const item = items?.[0];

      if (!item) {
        return { ok: false, error: `Perfil '@${handleLimpo}' não encontrado no Instagram.` };
      }

      const autor = item.owner ?? item.authorMeta ?? {};
      followers = Number(item.followersCount ?? autor.followersCount) || 0;
      postsCount = Number(item.postsCount ?? autor.postsCount) || 0;
      avatarUrl = item.profilePicUrlHD ?? item.profilePicUrl ?? autor.profilePicUrl ?? null;
      displayName = item.fullName ?? item.name ?? autor.name ?? handleLimpo;

      // Registra gasto no controle financeiro
      try {
        const custo = Number(runData?.usageTotalUsd) || 0.005;
        await sbRest("rpc/registrar_gasto", { method: "POST", body: { p_valor: custo } });
      } catch (_) {}

    } else if (rede === "tiktok") {
      if (!APIFY_TOKEN || APIFY_TOKEN.includes("seu_apify_token")) {
        return {
          ok: false,
          error: "APIFY_TOKEN não configurado no servidor para TikTok.",
          network: rede,
          handle: handleLimpo
        };
      }

      // M12: Checagem preventiva de teto de orçamento
      try {
        const respBudget = await sbRest("rpc/budget_stage", { method: "POST" });
        if (respBudget && respBudget !== "ok") {
          return {
            ok: false,
            error: "Orçamento mensal atingiu o teto de segurança. Validação externa pausada.",
            network: rede,
            handle: handleLimpo
          };
        }
      } catch (_) {}

      const runRes = await fetch(`https://api.apify.com/v2/acts/clockworks~tiktok-scraper/runs?token=${APIFY_TOKEN}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profiles: [handleLimpo],
          resultsPerPage: 1,
        }),
      });

      if (!runRes.ok) {
        const errTxt = await runRes.text();
        console.error(`[VALIDACAO] Falha ao consultar TikTok via Apify: ${errTxt}`);
        return { ok: false, error: "Falha na comunicação com o serviço de validação do TikTok." };
      }

      const runData = (await runRes.json()).data;
      const runId = runData.id;
      const datasetId = runData.defaultDatasetId;

      let status = runData.status;
      const inicio = Date.now();
      while (status === "READY" || status === "RUNNING") {
        if (Date.now() - inicio > 60000) break;
        await new Promise((r) => setTimeout(r, 3000));
        const checkRes = await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${APIFY_TOKEN}`);
        if (checkRes.ok) {
          status = (await checkRes.json()).data.status;
        }
      }

      const dsRes = await fetch(`https://api.apify.com/v2/datasets/${datasetId}/items?token=${APIFY_TOKEN}&limit=10`);
      const items = await dsRes.json();
      const item = items?.[0];

      if (!item) {
        return { ok: false, error: `Perfil TikTok '@${handleLimpo}' não encontrado.` };
      }

      const autor = item.authorMeta ?? item.author ?? {};
      followers = Number(autor.fans ?? item.fans) || 0;
      postsCount = Number(autor.video ?? item.videoCount) || 0;
      avatarUrl = autor.avatarMedium ?? autor.avatar ?? null;
      displayName = autor.nickName ?? autor.name ?? handleLimpo;

      // Registra gasto no controle financeiro
      try {
        const custo = Number(runData?.usageTotalUsd) || 0.005;
        await sbRest("rpc/registrar_gasto", { method: "POST", body: { p_valor: custo } });
      } catch (_) {}

    } else if (rede === "x") {
      if (!APIFY_TOKEN || APIFY_TOKEN.includes("seu_apify_token")) {
        return {
          ok: false,
          error: "APIFY_TOKEN não configurado no servidor para X (Twitter).",
          network: rede,
          handle: handleLimpo
        };
      }

      // M12: Checagem preventiva de teto de orçamento
      try {
        const respBudget = await sbRest("rpc/budget_stage", { method: "POST" });
        if (respBudget && respBudget !== "ok") {
          return {
            ok: false,
            error: "Orçamento mensal atingiu o teto de segurança. Validação externa pausada.",
            network: rede,
            handle: handleLimpo
          };
        }
      } catch (_) {}

      const runRes = await fetch(`https://api.apify.com/v2/acts/apidojo~tweet-scraper/runs?token=${APIFY_TOKEN}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startUrls: [`https://x.com/${handleLimpo}`],
          sort: "Latest",
          maxItems: 1,
        }),
      });

      if (!runRes.ok) {
        const errTxt = await runRes.text();
        console.error(`[VALIDACAO] Falha ao consultar X via Apify: ${errTxt}`);
        return { ok: false, error: "Falha na comunicação com o serviço de validação do X." };
      }

      const runData = (await runRes.json()).data;
      const runId = runData.id;
      const datasetId = runData.defaultDatasetId;

      let status = runData.status;
      const inicio = Date.now();
      while (status === "READY" || status === "RUNNING") {
        if (Date.now() - inicio > 60000) break;
        await new Promise((r) => setTimeout(r, 3000));
        const checkRes = await fetch(`https://api.apify.com/v2/actor-runs/${runId}?token=${APIFY_TOKEN}`);
        if (checkRes.ok) {
          status = (await checkRes.json()).data.status;
        }
      }

      const dsRes = await fetch(`https://api.apify.com/v2/datasets/${datasetId}/items?token=${APIFY_TOKEN}&limit=10`);
      const items = await dsRes.json();
      const item = items?.[0];

      if (!item) {
        return { ok: false, error: `Perfil no X '@${handleLimpo}' não encontrado.` };
      }

      const autor = item.author ?? item.user ?? {};
      followers = Number(autor.followers ?? autor.followers_count) || 0;
      postsCount = Number(autor.statusesCount ?? autor.statuses_count) || 0;
      avatarUrl = autor.profilePicture ?? autor.profile_image_url_https ?? null;
      displayName = autor.name ?? autor.userName ?? handleLimpo;

      // Registra gasto no controle financeiro
      try {
        const custo = Number(runData?.usageTotalUsd) || 0.005;
        await sbRest("rpc/registrar_gasto", { method: "POST", body: { p_valor: custo } });
      } catch (_) {}
    } else {
      return { ok: false, error: `Rede '${rede}' não suportada para validação em tempo real.`, network: rede, handle: handleLimpo };
    }

    // Atualiza foto se encontrada e vinculada à conta existente (sem gravar em account_metrics)
    if (accountId && avatarUrl) {
      try {
        await sbRest(`monitored_accounts?id=eq.${encodeURIComponent(accountId)}`, {
          method: "PATCH",
          body: { avatar_url: avatarUrl },
        });
      } catch (eFoto) {
        console.warn(`[VALIDACAO] Foto de ${handleLimpo} não gravada em monitored_accounts: ${eFoto.message}`);
      }
    }

    return {
      ok: true,
      network: rede,
      handle: handleLimpo,
      followers: followers,
      posts_count: postsCount,
      avatar_url: avatarUrl,
      display_name: displayName,
      mensagem: `Perfil validado com sucesso: ${Number(followers || 0).toLocaleString("pt-BR")} seguidores detectados.`
    };

  } catch (err) {
    console.error(`[VALIDACAO] Erro ao validar perfil @${handleLimpo} em ${rede}:`, err);
    return {
      ok: false,
      error: `Erro ao validar perfil: ${err.message}`,
      network: rede,
      handle: handleLimpo
    };
  }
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

  // Autenticação obrigatória com Supabase Auth (C4, Invariante 8)
  const auth = await verificarSessaoSupabase(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  const payload = req.body || {};

  // Contas de demonstração / somente leitura não podem validar perfil nem disparar scraping (N2)
  if (isReadOnlyEmail(auth.user?.email)) {
    return res.status(403).json({ ok: false, error: ERRO_READONLY_MSG });
  }
  const resultado = await validarPerfilRede(payload);
  const status = resultado.ok ? 200 : 400;
  return res.status(status).json(resultado);
}
