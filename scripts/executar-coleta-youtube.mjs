// Script executor para testar localmente a coleta do YouTube
// utilizando as credenciais salvas em .env antes do deploy.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, "..", ".env");

if (!fs.existsSync(envPath)) {
  console.error("ERRO: Arquivo .env não encontrado. Crie o arquivo .env baseado em .env.example");
  process.exit(1);
}

// Carrega .env simples
const envContent = fs.readFileSync(envPath, "utf-8");
const env = {};
for (const line of envContent.split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const idx = trimmed.indexOf("=");
  if (idx !== -1) {
    const k = trimmed.slice(0, idx).trim();
    const v = trimmed.slice(idx + 1).trim();
    env[k] = v;
  }
}

const SUPABASE_URL = env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = env.SUPABASE_SERVICE_ROLE_KEY;
const YOUTUBE_API_KEY = env.YOUTUBE_API_KEY;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY || !YOUTUBE_API_KEY) {
  console.error("ERRO: Preencha SUPABASE_SERVICE_ROLE_KEY e YOUTUBE_API_KEY no arquivo .env");
  process.exit(1);
}

import {
  classifyFormat,
  detectRemovals,
  hourBucket,
  parseIsoDuration,
  shouldMeasure,
  toCount,
} from "../supabase/functions/collect-youtube/logic.ts";

const SOURCE = "youtube_api";
const API = "https://www.googleapis.com/youtube/v3";
const MAX_VIDEOS = 50;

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

async function yt(path, params) {
  const qs = new URLSearchParams({ ...params, key: YOUTUBE_API_KEY });
  const res = await fetch(`${API}/${path}?${qs}`);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`YouTube API ${path} ${res.status}: ${errText.slice(0, 300)}`);
  }
  return await res.json();
}

async function fetchChannel(acc, now) {
  const idParam = acc.external_id
    ? { id: acc.external_id }
    : { forHandle: acc.handle.startsWith("@") ? acc.handle : `@${acc.handle}` };

  console.log(`Buscando canal: ${acc.handle}...`);
  const ch = await yt("channels", { part: "statistics,contentDetails", ...idParam });
  const item = ch.items?.[0];
  if (!item) throw new Error(`Canal não encontrado: ${acc.handle}`);

  const uploads = item.contentDetails?.relatedPlaylists?.uploads;
  let candidates = [];
  if (uploads) {
    try {
      const pl = await yt("playlistItems", {
        part: "contentDetails",
        playlistId: uploads,
        maxResults: String(MAX_VIDEOS),
      });

      candidates = (pl.items ?? [])
        .map((i) => ({
          id: i.contentDetails?.videoId,
          publishedAt: new Date(i.contentDetails?.videoPublishedAt),
        }))
        .filter((v) => Boolean(v.id) && !Number.isNaN(v.publishedAt.getTime()));
    } catch (errPl) {
      if (errPl.message.includes("404") || errPl.message.includes("playlistNotFound")) {
        console.log(`  -> Canal ${acc.handle} não possui vídeos públicos publicados ainda.`);
      } else {
        throw errPl;
      }
    }
  }

  const measurable = candidates.filter((v) => shouldMeasure(v.publishedAt, now));
  console.log(`  -> ${candidates.length} vídeos recentes encontrados (${measurable.length} dentro da janela de medição)`);

  let videos = [];
  if (measurable.length > 0) {
    const det = await yt("videos", {
      part: "snippet,statistics,contentDetails",
      id: measurable.map((v) => v.id).join(","),
    });

    videos = (det.items ?? []).map((v) => ({
      externalId: v.id,
      publishedAt: new Date(v.snippet?.publishedAt),
      title: v.snippet?.title ?? "",
      durationSec: parseIsoDuration(v.contentDetails?.duration ?? ""),
      views: toCount(v.statistics?.viewCount),
      likes: toCount(v.statistics?.likeCount),
      comments: toCount(v.statistics?.commentCount),
    }));
  }

  return {
    channelId: item.id,
    followers: toCount(item.statistics?.subscriberCount),
    videoCount: toCount(item.statistics?.videoCount),
    videos,
  };
}

async function persist(acc, snap, runId, collectedAt) {
  if (!acc.external_id && snap.channelId) {
    await sbRest(`monitored_accounts?id=eq.${acc.id}`, {
      method: "PATCH",
      body: { external_id: snap.channelId },
    });
  }

  await sbRest("account_metrics?on_conflict=account_id,collected_at", {
    method: "POST",
    headers: { "Prefer": "resolution=ignore-duplicates" },
    body: {
      account_id: acc.id,
      collected_at: collectedAt,
      followers: snap.followers,
      posts_count: snap.videoCount,
      source: SOURCE,
      run_id: runId,
    },
  });

  if (snap.videos.length > 0) {
    await sbRest("posts?on_conflict=network,external_id", {
      method: "POST",
      headers: { "Prefer": "resolution=ignore-duplicates" },
      body: snap.videos.map((v) => ({
        account_id: acc.id,
        network: "youtube",
        external_id: v.externalId,
        published_at: v.publishedAt.toISOString(),
        format: classifyFormat(v.durationSec),
        caption: v.title,
        url: `https://www.youtube.com/watch?v=${v.externalId}`,
      })),
    });
  }

  const dbPosts = await sbRest(`posts?account_id=eq.${acc.id}&removed_at=is.null&select=id,external_id,published_at,missing_runs`);
  const byExternal = new Map((dbPosts ?? []).map((p) => [p.external_id, p.id]));

  let written = 0;
  if (snap.videos.length > 0) {
    const rows = snap.videos
      .map((v) => ({ postId: byExternal.get(v.externalId), v }))
      .filter((r) => r.postId)
      .map((r) => ({
        post_id: r.postId,
        collected_at: collectedAt,
        views: r.v.views,
        likes: r.v.likes,
        comments: r.v.comments,
        source: SOURCE,
        run_id: runId,
      }));

    if (rows.length > 0) {
      await sbRest("post_metrics?on_conflict=post_id,collected_at", {
        method: "POST",
        headers: { "Prefer": "resolution=ignore-duplicates" },
        body: rows,
      });
      written = rows.length;
    }
  }

  const fetchedIds = new Set(snap.videos.map((v) => v.externalId));
  const oldest = snap.videos.length > 0
    ? new Date(Math.min(...snap.videos.map((v) => v.publishedAt.getTime())))
    : null;
  const plan = detectRemovals(dbPosts ?? [], fetchedIds, oldest);

  for (const p of plan.incremented) {
    await sbRest(`posts?id=eq.${p.id}`, {
      method: "PATCH",
      body: { missing_runs: p.missing_runs },
    });
  }
  for (const id of plan.reset) {
    await sbRest(`posts?id=eq.${id}`, {
      method: "PATCH",
      body: { missing_runs: 0 },
    });
  }
  for (const id of plan.removed) {
    await sbRest(`posts?id=eq.${id}`, {
      method: "PATCH",
      body: { removed_at: new Date().toISOString(), missing_runs: 2 },
    });
  }

  return written;
}

async function run() {
  console.log("=== Iniciando Coleta de YouTube (Local Runner) ===");
  const now = new Date();
  const collectedAt = hourBucket(now);

  const runs = await sbRest("collection_runs", {
    method: "POST",
    body: {
      network: "youtube",
      target: SOURCE,
      status: "parcial",
      cost_usd: 0,
    },
  });
  const runId = runs[0].id;
  console.log(`Ciclo iniciado: run_id=${runId}, timestamp=${collectedAt}`);

  try {
    const accounts = await sbRest("monitored_accounts?network=eq.youtube&active=eq.true&arquivado_em=is.null&select=id,handle,external_id,role");
    if (!accounts || accounts.length === 0) {
      console.log("Nenhuma conta de YouTube ativa cadastrada em monitored_accounts.");
      console.log("Cadastre as contas primeiro via web/cadastro.html ou no Supabase.");
      await sbRest(`collection_runs?id=eq.${runId}`, {
        method: "PATCH",
        body: { status: "sucesso", items_collected: 0, finished_at: new Date().toISOString() },
      });
      return;
    }

    console.log(`Total de contas ativas para coletar: ${accounts.length}`);
    let totalVideos = 0;

    for (const acc of accounts) {
      const snap = await fetchChannel(acc, now);
      const saved = await persist(acc, snap, runId, collectedAt);
      totalVideos += saved;
      console.log(`  -> Conta ${acc.handle}: ${saved} medições gravadas com sucesso.`);
    }

    await sbRest(`collection_runs?id=eq.${runId}`, {
      method: "PATCH",
      body: {
        status: "sucesso",
        items_collected: totalVideos,
        finished_at: new Date().toISOString(),
      },
    });

    console.log(`\nColeta concluída com sucesso! Total de medições: ${totalVideos}`);
  } catch (err) {
    console.error("Falha na coleta:", err.message);
    await sbRest(`collection_runs?id=eq.${runId}`, {
      method: "PATCH",
      body: {
        status: "falha",
        error_message: err.message.slice(0, 500),
        finished_at: new Date().toISOString(),
      },
    });
    process.exit(1);
  }
}

run();
