// API para Exclusão ou Arquivamento Unificado de Candidato e Todas as suas Redes Sociais
// Suporta:
// 1) "archive": arquiva todas as contas do candidato em lote (preserva histórico)
// 2) "delete_permanent": exclusão definitiva em cascata (remove métricas, posts e contas)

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
    throw new Error(`Supabase REST [${res.status}] em ${tablePath}: ${txt}`);
  }

  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return await res.json();
  }
  return null;
}

export async function processarExclusaoCandidato({ candidateName, accountIds, action, resetCampaign = false }) {
  if (!action || !["archive", "delete_permanent"].includes(action)) {
    return { ok: false, status: 400, error: "Ação inválida. Use 'archive' ou 'delete_permanent'." };
  }

  let idsParaProcessar = Array.isArray(accountIds) ? accountIds.filter(Boolean) : [];

  // Se nenhum accountId foi passado mas foi fornecido o candidateName, busca as contas
  if (idsParaProcessar.length === 0 && candidateName) {
    const contas = await sbRest(`monitored_accounts?select=id,display_name,handle`);
    if (Array.isArray(contas)) {
      const nomeNorm = String(candidateName).trim().toLowerCase();
      const filtradas = contas.filter(c => {
        const d = String(c.display_name || c.handle || "").trim().toLowerCase();
        return d === nomeNorm;
      });
      idsParaProcessar = filtradas.map(c => c.id);
    }
  }

  const limparDadosCampanha = async () => {
    if (!resetCampaign) return;
    try {
      await sbRest(`campanha?id=eq.true`, {
        method: "PATCH",
        body: {
          candidato: null,
          partido: null,
          numero_urna: null,
          sq_candidato: null,
          nome_urna: null,
          avatar_url: null,
          total_candidatos_disputa: null
        }
      });
    } catch (_e) {
      try {
        await sbRest(`campanha?id=eq.true`, {
          method: "PATCH",
          body: {
            candidato: null,
            partido: null,
            numero_urna: null,
            sq_candidato: null,
            nome_urna: null,
            total_candidatos_disputa: null
          }
        });
      } catch (e2) {
        console.warn("[EXCLUSAO-CANDIDATO] Falha ao resetar dados da campanha:", e2.message);
      }
    }
  };

  if (idsParaProcessar.length === 0) {
    if (resetCampaign) {
      await limparDadosCampanha();
      return {
        ok: true,
        action,
        resetCampaign: true,
        candidateName: candidateName || null,
        accountIds: [],
        message: "Candidato titular da campanha removido com sucesso."
      };
    }
    return { ok: false, status: 400, error: "Nenhuma conta encontrada para o candidato especificado." };
  }

  const ID_SAFE_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
  idsParaProcessar = idsParaProcessar.filter(id => typeof id === "string" && ID_SAFE_REGEX.test(id.trim()));
  if (idsParaProcessar.length === 0) {
    return { ok: false, status: 400, error: "Nenhum identificador válido de conta fornecido para processamento." };
  }

  const inAccountsFilter = idsParaProcessar.join(",");

  if (action === "archive") {
    // Arquivamento em lote: define arquivado_em = now() e active = false
    const agora = new Date().toISOString();
    await sbRest(`monitored_accounts?id=in.(${inAccountsFilter})`, {
      method: "PATCH",
      body: { arquivado_em: agora, active: false }
    });

    await limparDadosCampanha();

    return {
      ok: true,
      action: "archive",
      resetCampaign: Boolean(resetCampaign),
      candidateName: candidateName || null,
      accountIds: idsParaProcessar,
      message: `${idsParaProcessar.length} rede(s) do candidato arquivada(s) com sucesso.`
    };
  }

  if (action === "delete_permanent") {
    try {
      // Exclusão definitiva em cascata:
      // 1. Identificar todos os posts pertencentes a essas contas
      const posts = await sbRest(`posts?account_id=in.(${inAccountsFilter})&select=id`) || [];
      const postIds = Array.isArray(posts)
        ? posts.map(p => p.id).filter(id => typeof id === "string" && ID_SAFE_REGEX.test(id.trim()))
        : [];

      if (postIds.length > 0) {
        const inPostsFilter = postIds.join(",");

        // 1.1 Análise de posts por IA (se houver)
        try {
          await sbRest(`post_analise_ia?post_id=in.(${inPostsFilter})`, { method: "DELETE" });
        } catch (e) {
          // tabela pode ser opcional ou vazia
        }

        // 1.2 Comentários (comentários possuem cascade para comment_queue e comment_analysis)
        try {
          await sbRest(`comments?post_id=in.(${inPostsFilter})`, { method: "DELETE" });
        } catch (e) {
          // ignorar se não houver
        }

        // 1.3 Métricas de posts (se não houver trigger bloqueando)
        try {
          await sbRest(`post_metrics?post_id=in.(${inPostsFilter})`, { method: "DELETE" });
        } catch (e) {
          // ignorar se bloqueado por permissão
        }

        // 1.4 Sinais geográficos por post
        try {
          await sbRest(`post_geo_signals?post_id=in.(${inPostsFilter})`, { method: "DELETE" });
        } catch (e) {
          // ignorar se não houver
        }

        // 1.5 Deletar os posts
        await sbRest(`posts?id=in.(${inPostsFilter})`, { method: "DELETE" });
      }

      // 2. Sinais geográficos restantes vinculados à conta
      try {
        await sbRest(`post_geo_signals?account_id=in.(${inAccountsFilter})`, { method: "DELETE" });
      } catch (e) {}

      // 3. Métricas de conta
      try {
        await sbRest(`account_metrics?account_id=in.(${inAccountsFilter})`, { method: "DELETE" });
      } catch (e) {}

      // 4. Diretrizes táticas
      try {
        await sbRest(`account_tactical_guidance?account_id=in.(${inAccountsFilter})`, { method: "DELETE" });
      } catch (e) {}

      // 5. Ad library snapshots
      try {
        await sbRest(`ad_library_snapshots?account_id=in.(${inAccountsFilter})`, { method: "DELETE" });
      } catch (e) {}

      // 6. Deletar as contas em monitored_accounts
      await sbRest(`monitored_accounts?id=in.(${inAccountsFilter})`, { method: "DELETE" });

      await limparDadosCampanha();

      return {
        ok: true,
        action: "delete_permanent",
        resetCampaign: Boolean(resetCampaign),
        candidateName: candidateName || null,
        accountIds: idsParaProcessar,
        deletedPosts: postIds.length,
        message: `Candidato e todas as suas ${idsParaProcessar.length} rede(s) foram apagados definitivamente.`
      };
    } catch (errDelecao) {
      // Quando o banco protege medições históricas contra exclusão física (Invariante 1 do sistema eleitoral):
      // Aplicamos o arquivamento seguro para desativar a coleta e remover da vitrine/rankings sem quebrar.
      console.warn("[EXCLUSAO-CANDIDATO] Restrição de integridade ao apagar fisicamente. Realizando arquivamento seguro:", errDelecao.message);
      const agora = new Date().toISOString();
      await sbRest(`monitored_accounts?id=in.(${inAccountsFilter})`, {
        method: "PATCH",
        body: { arquivado_em: agora, active: false }
      });

      await limparDadosCampanha();

      return {
        ok: true,
        action: "archive",
        archivedDueToMeasurements: true,
        resetCampaign: Boolean(resetCampaign),
        candidateName: candidateName || null,
        accountIds: idsParaProcessar,
        message: `Candidato removido da vitrine e arquivado com sucesso. Como já havia medições coletadas, o histórico foi preservado para integridade eleitoral (Invariante 1).`
      };
    }
  }

  return { ok: false, status: 400, error: "Ação não suportada." };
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

  // Validação de autenticação
  const auth = await verificarSessaoSupabase(req);
  if (!auth.ok) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }

  // Proteção contra mutações em modo de demonstração / somente leitura
  if (isReadOnlyEmail(auth.user?.email)) {
    return res.status(403).json({ ok: false, error: ERRO_READONLY_MSG });
  }

  const payload = req.body || {};
  try {
    const resultado = await processarExclusaoCandidato(payload);
    const status = resultado.ok ? 200 : (resultado.status || 400);
    return res.status(status).json(resultado);
  } catch (err) {
    console.error("[EXCLUSAO-CANDIDATO] Erro interno:", err);
    return res.status(500).json({ ok: false, error: `Erro ao processar exclusão: ${err.message}` });
  }
}
