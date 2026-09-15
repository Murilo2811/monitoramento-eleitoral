// Script executor para rodar e testar a coleta da Apify localmente
// Coleta métricas de Instagram, TikTok e X (Twitter) das contas cadastradas.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, "..", ".env");

if (!fs.existsSync(envPath)) {
  console.error("ERRO: Arquivo .env não encontrado.");
  process.exit(1);
}

// Leitor simples de .env
const envContent = fs.readFileSync(envPath, "utf-8");
const env = {};
for (const line of envContent.split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const idx = trimmed.indexOf("=");
  if (idx !== -1) {
    env[trimmed.slice(0, idx).trim()] = trimmed.slice(idx + 1).trim();
  }
}

const SUPABASE_URL = env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const APIFY_TOKEN = env.APIFY_TOKEN;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("ERRO: SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausentes no .env");
  process.exit(1);
}

if (!APIFY_TOKEN || APIFY_TOKEN.includes("seu_apify_token")) {
  console.error("ERRO: Preencha um APIFY_TOKEN válido no arquivo .env");
  process.exit(1);
}

const APIFY_API = "https://api.apify.com/v2";

// Clientes REST auxiliares
async function sbRest(tablePath, options = {}) {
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
    throw new Error(`Supabase REST ${res.status} em ${tablePath}: ${txt}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function chamarRpc(fn, params = {}) {
  const url = `${SUPABASE_URL}/rest/v1/rpc/${fn}`;
  const res = await fetch(url, {
    headers: {
      "apikey": SUPABASE_SERVICE_ROLE_KEY,
      "Authorization": `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    },
    method: "POST",
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const txt = await res.text();
    console.warn(`Aviso: RPC ${fn} retornou ${res.status}: ${txt}`);
    return null;
  }
  return await res.json().catch(() => null);
}

function normalizarHandle(v) {
  return String(v ?? "").trim().replace(/^@/, "").toLowerCase();
}

function toCount(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function hourBucket(d) {
  const c = new Date(d);
  c.setUTCMinutes(0, 0, 0);
  return c.toISOString();
}

// ---------------------------------------------------------------- Execução de Actor na Apify
async function rodarActorApify(actorId, input) {
  const cleanActorId = actorId.replace("/", "~");
  console.log(`Disparando Actor [${cleanActorId}] na Apify…`);
  const runRes = await fetch(`${APIFY_API}/acts/${cleanActorId}/runs?token=${APIFY_TOKEN}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  if (!runRes.ok) {
    const err = await runRes.text();
    throw new Error(`Falha ao disparar actor ${cleanActorId}: ${err}`);
  }

  const runData = (await runRes.json()).data;
  const runId = runData.id;
  const datasetId = runData.defaultDatasetId;
  console.log(`  -> Run ID: ${runId} (Aguardando conclusão…)`);

  // Polling até conclusão (máximo 3 minutos)
  let status = runData.status;
  let finalRun = runData;
  const inicio = Date.now();
  while (status === "READY" || status === "RUNNING") {
    if (Date.now() - inicio > 180000) {
      throw new Error(`Timeout: Actor ${actorId} demorou mais de 3 minutos para concluir.`);
    }
    await new Promise((r) => setTimeout(r, 5000));
    const checkRes = await fetch(`${APIFY_API}/actor-runs/${runId}?token=${APIFY_TOKEN}`);
    if (checkRes.ok) {
      finalRun = (await checkRes.json()).data;
      status = finalRun.status;
      process.stdout.write(".");
    }
  }
  console.log(`\n  -> Status final: ${status}`);

  if (status !== "SUCCEEDED") {
    throw new Error(`Actor ${actorId} finalizou com status: ${status}`);
  }

  // Baixa os itens do dataset
  const datasetRes = await fetch(`${APIFY_API}/datasets/${datasetId}/items?token=${APIFY_TOKEN}&limit=1000`);
  if (!datasetRes.ok) {
    throw new Error(`Falha ao buscar dataset da Apify: ${await datasetRes.text()}`);
  }
  const items = await datasetRes.json();
  const cost = finalRun.usageTotalUsd || 0;

  return { items, cost, runId };
}

// ---------------------------------------------------------------- Normalizadores
// Foto de perfil publica. So aceita https: um valor relativo ou http viraria
// imagem quebrada na tela, e a vitrine nao tem como distinguir isso de ausencia.
//
// Estas URLs de CDN EXPIRAM sozinhas (Instagram e TikTok rotacionam em semanas).
// A tela desenha monograma de iniciais por baixo de todo retrato e remove a
// imagem em erro, entao a expiracao degrada para iniciais, nunca para retrato
// quebrado. Sem essa rede de baixo, esta funcao seria uma ma ideia.
function urlDeFoto(v) {
  return typeof v === "string" && v.startsWith("https://") ? v : null;
}

function extrairDadosPorRede(rede, items) {
  const porConta = new Map();

  const obterConta = (handle) => {
    let c = porConta.get(handle);
    if (!c) {
      c = { handle, followers: null, postsCount: null, avatarUrl: null, posts: [] };
      porConta.set(handle, c);
    }
    return c;
  };

  for (const item of items) {
    if (!item) continue;
    let handle = "";
    let followers = null;
    let postsCount = null;
    let avatarUrl = null;
    let post = null;

    if (rede === "instagram") {
      // metaData é o perfil que addParentData anexa a cada post: é de lá que vêm
      // followersCount e a foto quando a entrada pede resultsType 'posts'.
      const autor = item.owner ?? item.authorMeta ?? item.metaData ?? {};
      const fromUrl = item.inputUrl ? item.inputUrl.replace(/https?:\/\/(www\.)?instagram\.com\//, "").split("/")[0] : "";
      handle = normalizarHandle(item.username ?? item.ownerUsername ?? autor.username ?? fromUrl);
      followers = toCount(item.followersCount ?? autor.followersCount);
      postsCount = toCount(item.postsCount ?? autor.postsCount);
      avatarUrl = urlDeFoto(item.profilePicUrlHD ?? item.profilePicUrl ?? item.ownerProfilePicUrl ?? autor.profilePicUrl);

      // Se o scraper retornou perfil com array latestPosts (resultsType: 'details')
      if (item.latestPosts && Array.isArray(item.latestPosts)) {
        const c = obterConta(handle);
        if (followers !== null) c.followers = followers;
        if (postsCount !== null) c.postsCount = postsCount;
        if (avatarUrl) c.avatarUrl = avatarUrl;

        for (const p of item.latestPosts) {
          const extId = String(p.shortCode ?? p.code ?? p.id ?? "");
          const pubAt = p.timestamp ? new Date(p.timestamp) : (p.takenAt ? new Date(p.takenAt * 1000) : null);
          if (extId && pubAt && !isNaN(pubAt.getTime())) {
            c.posts.push({
              externalId: extId,
              publishedAt: pubAt.toISOString(),
              format: (p.type === "Video" || p.isVideo) ? "reel" : (p.type === "Sidecar" ? "carrossel" : "foto"),
              caption: String(p.caption ?? p.text ?? ""),
              url: p.url || `https://www.instagram.com/p/${extId}/`,
              likes: toCount(p.likesCount ?? p.likes),
              comments: toCount(p.commentsCount ?? p.comments),
              views: toCount(p.videoViewCount ?? p.videoPlayCount),
              shares: null,
              saves: null,
            });
          }
        }
        continue;
      }

      // Fallback para itens avulsos de posts
      const extId = String(item.shortCode ?? item.code ?? item.id ?? "");
      const pubAt = item.timestamp ? new Date(item.timestamp) : (item.takenAt ? new Date(item.takenAt * 1000) : null);
      if (extId && pubAt && !isNaN(pubAt.getTime())) {
        post = {
          externalId: extId,
          publishedAt: pubAt.toISOString(),
          format: (item.type === "Video" || item.isVideo) ? "reel" : (item.type === "Sidecar" ? "carrossel" : "foto"),
          caption: String(item.caption ?? item.text ?? ""),
          url: item.url || `https://www.instagram.com/p/${extId}/`,
          likes: toCount(item.likesCount ?? item.likes),
          comments: toCount(item.commentsCount ?? item.comments),
          views: toCount(item.videoViewCount ?? item.videoPlayCount),
          shares: null,
          saves: null,
        };
      }
    } else if (rede === "tiktok") {
      const autor = item.authorMeta ?? item.author ?? {};
      handle = normalizarHandle(autor.name ?? item.authorName ?? item.uniqueId);
      followers = toCount(autor.fans ?? item.fans);
      postsCount = toCount(autor.video ?? item.videoCount);
      avatarUrl = urlDeFoto(autor.avatarMedium ?? autor.avatar ?? autor.avatarThumb);

      const extId = String(item.id ?? item.videoId ?? "");
      const pubAt = item.createTimeISO ? new Date(item.createTimeISO) : (item.createTime ? new Date(item.createTime * 1000) : null);
      if (extId && pubAt && !isNaN(pubAt.getTime())) {
        post = {
          externalId: extId,
          publishedAt: pubAt.toISOString(),
          format: "video",
          caption: String(item.text ?? item.desc ?? ""),
          url: item.webVideoUrl || `https://www.tiktok.com/@${handle}/video/${extId}`,
          likes: toCount(item.diggCount ?? item.likes),
          comments: toCount(item.commentCount ?? item.comments),
          shares: toCount(item.shareCount ?? item.shares),
          views: toCount(item.playCount ?? item.views),
          saves: toCount(item.collectCount),
        };
      }
    } else if (rede === "x") {
      const autor = item.user ?? item.author ?? {};
      const fromUrl = item.url ? item.url.replace(/https?:\/\/(www\.)?(x|twitter)\.com\//, "").split("/")[0] : "";
      handle = normalizarHandle(item.screen_name ?? autor.screen_name ?? autor.userName ?? item.authorName ?? fromUrl);
      followers = toCount(autor.followers_count ?? item.followersCount);
      postsCount = toCount(autor.statuses_count ?? item.statusesCount);
      avatarUrl = urlDeFoto(autor.profile_image_url_https ?? autor.profileImageUrl ?? item.profileImageUrl);

      const extId = String(item.id_str ?? item.id ?? "");
      const pubAt = item.created_at ? new Date(item.created_at) : null;
      if (extId && pubAt && !isNaN(pubAt.getTime())) {
        post = {
          externalId: extId,
          publishedAt: pubAt.toISOString(),
          format: "texto",
          caption: String(item.full_text ?? item.text ?? ""),
          url: `https://x.com/${handle}/status/${extId}`,
          likes: toCount(item.favorite_count ?? item.like_count ?? item.likes),
          comments: toCount(item.reply_count ?? item.replyCount ?? item.comments),
          shares: toCount(item.retweet_count ?? item.retweetCount ?? item.shares),
          views: toCount(item.view_count ?? item.views),
          saves: toCount(item.bookmark_count),
        };
      }
    }

    if (handle) {
      const c = obterConta(handle);
      if (followers !== null) c.followers = followers;
      if (postsCount !== null) c.postsCount = postsCount;
      if (avatarUrl) c.avatarUrl = avatarUrl;
      if (post && !c.posts.some((p) => p.externalId === post.externalId)) {
        c.posts.push(post);
      }
    }
  }

  return [...porConta.values()];
}

// ---------------------------------------------------------------- Gravação no Supabase (Invariantes 1, 2, 3)
async function gravarDadosNoBanco(rede, contasDb, dadosNormalizados, runId, collectedAt) {
  const source = `apify_${rede}`;
  const mapContas = new Map(contasDb.map((c) => [normalizarHandle(c.handle), c]));
  let totalGravados = 0;

  for (const dados of dadosNormalizados) {
    const conta = mapContas.get(dados.handle);
    if (!conta) continue;

    // 0. Foto de perfil: atributo da conta, nao medicao. Vai em
    //    monitored_accounts; account_metrics e append-only (invariante 1).
    // A foto e cosmetica; a medicao nao e. Se esta gravacao falhar -- coluna
    // ainda nao criada (migracao 0012), URL recusada -- a coleta CONTINUA. O
    // contrario seria um retrato decorativo derrubando o ciclo inteiro de
    // medicao, e a invariante 2 diz que ciclo perdido vira falha registrada,
    // nao dado faltando em silencio. Aqui o dado importante ja esta a salvo.
    if (dados.avatarUrl) {
      try {
        await sbRest(`monitored_accounts?id=eq.${conta.id}`, {
          method: "PATCH",
          body: { avatar_url: dados.avatarUrl },
        });
      } catch (e) {
        console.warn(`  aviso: foto de ${dados.handle} nao gravada (${e.message.slice(0, 90)})`);
      }
    }

    // 1. Grava série temporal do perfil (account_metrics)
    if (dados.followers !== null || dados.postsCount !== null) {
      await sbRest("account_metrics?on_conflict=account_id,collected_at", {
        method: "POST",
        headers: { "Prefer": "resolution=ignore-duplicates" },
        body: {
          account_id: conta.id,
          collected_at: collectedAt,
          followers: dados.followers,
          posts_count: dados.postsCount,
          source,
          run_id: runId,
        },
      });
    }

    // 2. Grava novos posts (posts imutável)
    if (dados.posts.length > 0) {
      await sbRest("posts?on_conflict=network,external_id", {
        method: "POST",
        headers: { "Prefer": "resolution=ignore-duplicates" },
        body: dados.posts.map((p) => ({
          account_id: conta.id,
          network: rede,
          external_id: p.externalId,
          published_at: p.publishedAt,
          format: p.format,
          caption: p.caption,
          url: p.url,
        })),
      });

      // 3. Mapeia IDs internos do banco
      const dbPosts = await sbRest(`posts?account_id=eq.${conta.id}&select=id,external_id`);
      const mapExt = new Map((dbPosts || []).map((p) => [p.external_id, p.id]));

      // 4. Grava medições append-only (post_metrics)
      const rows = dados.posts
        .map((p) => ({
          post_id: mapExt.get(p.externalId),
          collected_at: collectedAt,
          likes: p.likes,
          comments: p.comments,
          shares: p.shares,
          views: p.views,
          saves: p.saves,
          source,
          run_id: runId,
        }))
        .filter((r) => r.post_id);

      if (rows.length > 0) {
        await sbRest("post_metrics?on_conflict=post_id,collected_at", {
          method: "POST",
          headers: { "Prefer": "resolution=ignore-duplicates" },
          body: rows,
        });
        totalGravados += rows.length;
      }
    }
  }

  return totalGravados;
}

// ---------------------------------------------------------------- Orquestrador Principal
async function executar() {
  console.log("=== Iniciando Coleta Apify Multi-Redes (Instagram, TikTok, X) ===");
  const collectedAt = hourBucket(new Date());

  // Consulta todas as contas ativas e vigentes (não arquivadas) do Supabase
  const contas = await sbRest("monitored_accounts?active=eq.true&arquivado_em=is.null&select=id,network,handle,role");
  if (!contas || contas.length === 0) {
    console.log("Nenhuma conta ativa encontrada em monitored_accounts.");
    return;
  }

  const redeArg = process.argv[2]?.toLowerCase();
  const redes = redeArg && ["instagram", "tiktok", "x"].includes(redeArg) ? [redeArg] : ["instagram", "tiktok", "x"];

  for (const rede of redes) {
    const contasRede = contas.filter((c) => c.network === rede);
    if (contasRede.length === 0) {
      console.log(`\n[${rede.toUpperCase()}]: Nenhuma conta ativa cadastrada.`);
      continue;
    }

    const handles = contasRede.map((c) => normalizarHandle(c.handle));
    console.log(`\n------------------------------------------------------------`);
    console.log(`Processando ${rede.toUpperCase()}: ${handles.length} conta(s) -> [${handles.join(", ")}]`);

    // Inicia registro em collection_runs
    const runReg = await sbRest("collection_runs", {
      method: "POST",
      body: {
        network: rede,
        target: `apify-local:${handles.join(",")}`,
        status: "parcial",
      },
    });
    const runId = runReg ? runReg[0]?.id : null;

    try {
      let resultadoApify;
      if (rede === "instagram") {
        resultadoApify = await rodarActorApify("apify/instagram-scraper", {
          directUrls: handles.map((h) => `https://www.instagram.com/${h}/`),
          resultsLimit: 12,
          // 'details' devolvia dataset vazio (medido em 15/09/2026). 'posts' traz
          // as publicações; addParentData anexa o perfil em metaData, de onde sai
          // followersCount — o denominador das taxas.
          resultsType: "posts",
          addParentData: true,
        });
      } else if (rede === "tiktok") {
        // Ver comentário em api/executar-coleta.js: o tiktok-scraper virou
        // assinatura de USD 45/mês; este cobra USD 0,003 por resultado.
        resultadoApify = await rodarActorApify("clockworks/tiktok-profile-scraper", {
          profiles: handles,
          resultsPerPage: 12,
        });
      } else if (rede === "x") {
        resultadoApify = await rodarActorApify("apidojo/tweet-scraper", {
          startUrls: handles.map((h) => `https://x.com/${h}`),
          sort: "Latest",
          maxItems: 12,
        });
      }

      const { items, cost } = resultadoApify;
      console.log(`  -> ${items.length} itens brutos retornados da Apify. Custo estimado: USD $${cost.toFixed(4)}`);

      // Normaliza os dados
      const dadosNormalizados = extrairDadosPorRede(rede, items);

      // Grava no Supabase
      const totalGravados = await gravarDadosNoBanco(rede, contasRede, dadosNormalizados, runId, collectedAt);
      console.log(`  -> ✓ Sucesso: ${totalGravados} medições de posts gravadas em post_metrics.`);

      // Registra o gasto no ledger financeiro (migração 0008)
      if (cost > 0) {
        await chamarRpc("registrar_gasto", { usd: cost });
      }

      // Verifica se alguma conta ativa ficou sem seguidores no ciclo (Invariante 2: nenhuma falha silenciosa)
      const handlesComMetricas = new Set(dadosNormalizados.filter(d => d.followers !== null).map(d => d.handle));
      const contasSemSeguidores = handles.filter(h => !handlesComMetricas.has(h));
      if (contasSemSeguidores.length > 0) {
        console.warn(`  -> ⚠️ Alerta: As seguintes contas de ${rede} não retornaram seguidores no ciclo: ${contasSemSeguidores.join(", ")}`);
      }

      // Finaliza collection_runs com status 'sucesso' ou 'parcial' se houve alerta
      if (runId) {
        await sbRest(`collection_runs?id=eq.${runId}`, {
          method: "PATCH",
          body: {
            status: contasSemSeguidores.length > 0 ? "parcial" : "sucesso",
            items_collected: totalGravados,
            cost_usd: cost,
            error_message: contasSemSeguidores.length > 0 ? `Aviso: sem métricas para [${contasSemSeguidores.join(", ")}]` : null,
            finished_at: new Date().toISOString(),
          },
        });
      }
    } catch (err) {
      console.error(`  -> ✗ Erro na coleta de ${rede}:`, err.message);
      if (runId) {
        await sbRest(`collection_runs?id=eq.${runId}`, {
          method: "PATCH",
          body: {
            status: "falha",
            error_message: err.message.slice(0, 500),
            finished_at: new Date().toISOString(),
          },
        });
      }
    }
  }

  console.log("\n============================================================");
  console.log("Coleta Apify finalizada com sucesso.");
}

executar().catch((e) => {
  console.error("Erro fatal na execução da coleta:", e);
  process.exit(1);
});
