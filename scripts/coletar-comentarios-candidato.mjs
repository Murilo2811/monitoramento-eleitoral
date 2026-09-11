// Coletor de comentários oficiais dos posts da candidatura própria.
// Cumpre a Invariante 5 (sem @ do autor, apenas author_hash SHA-256)
// e a Invariante 10 (texto enfileirado na comment_queue para consumo e descarte).

import crypto from "node:crypto";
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

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("ERRO: SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY ausente.");
  process.exit(1);
}

function sha256(str) {
  return crypto.createHash("sha256").update(str || "anonimo").digest("hex");
}

async function sbFetch(path, options = {}) {
  const url = `${SUPABASE_URL}/rest/v1/${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
      Prefer: options.prefer || "return=representation",
      ...(options.headers || {})
    }
  });
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`Supabase erro [${res.status}]: ${errBody}`);
  }
  const text = await res.text();
  if (!text || !text.trim()) return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

export async function coletarComentariosCandidato() {
  const targetId = process.argv.find((a) => a.startsWith("--account="))?.split("=")[1];
  const targetRole = process.argv.find((a) => a.startsWith("--role="))?.split("=")[1];

  let queryConta = "active=eq.true&arquivado_em=is.null";
  if (targetId) {
    queryConta = `id=eq.${targetId}&active=eq.true&arquivado_em=is.null`;
  } else if (targetRole) {
    queryConta = `role=eq.${targetRole}&active=eq.true&arquivado_em=is.null`;
  }

  // 1. Busca contas vigentes (ativas e não arquivadas - próprio e concorrentes)
  const contasAlvo = await sbFetch(`monitored_accounts?${queryConta}&select=id,handle,display_name,network,role`);
  if (!contasAlvo?.length) {
    console.log("Nenhuma conta encontrada com o critério informado.");
    return { ok: true, total: 0, coletados: 0 };
  }

  console.log(`Iniciando coleta de comentários para: ${contasAlvo.map(c => `${c.display_name || c.handle} (${c.role})`).join(", ")}...`);
  const idsContas = contasAlvo.map((c) => c.id).join(",");
  
  // 2. Busca posts mais recentes dessas contas
  const posts = await sbFetch(
    `posts?account_id=in.(${idsContas})&select=id,external_id,url,caption,network,published_at,account_id&order=published_at.desc&limit=15`
  );

  if (!posts?.length) {
    console.log("Nenhum post recente encontrado.");
    return { ok: true, total: 0, coletados: 0 };
  }

  console.log(`Encontrados ${posts.length} posts recentes monitorados.`);

  let totalColetados = 0;
  let totalEnfileirados = 0;

  for (const post of posts) {
    if (post.network !== "youtube" || !post.external_id) {
      continue;
    }

    console.log(`Buscando comentários do vídeo: ${post.external_id} (${post.caption?.slice(0, 35)}...)`);

    let items = [];
    if (YOUTUBE_API_KEY) {
      try {
        const ytUrl = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${post.external_id}&order=relevance&maxResults=50&key=${YOUTUBE_API_KEY}`;
        const ytRes = await fetch(ytUrl);
        if (ytRes.ok) {
          const data = await ytRes.json();
          items = data.items || [];
        } else {
          console.warn(`YouTube API retornou ${ytRes.status} para o vídeo ${post.external_id}`);
        }
      } catch (err) {
        console.warn(`Falha na chamada ao YouTube API: ${err.message}`);
      }
    }

    if (items.length === 0) {
      console.log(`Nenhum comentário encontrado para ${post.external_id}. Ignorando conforme regra.`);
      continue;
    }

    // Filtro de relevância unificado: prioriza comentários mais curtidos e com mais respostas
    items.sort((a, b) => {
      const snA = a.snippet?.topLevelComment?.snippet || {};
      const snB = b.snippet?.topLevelComment?.snippet || {};
      const scoreA = (snA.likeCount || 0) * 2 + (a.snippet?.totalReplyCount || 0) * 3;
      const scoreB = (snB.likeCount || 0) * 2 + (b.snippet?.totalReplyCount || 0) * 3;
      return scoreB - scoreA;
    });

    // Pega os top 30 mais relevantes
    items = items.slice(0, 30);

    for (const item of items) {
      const top = item.snippet?.topLevelComment?.snippet;
      if (!top) continue;

      const externalId = item.id;
      const texto = top.textOriginal || top.textDisplay || "";
      const publishedAt = top.publishedAt || new Date().toISOString();
      const authorHash = sha256(top.authorChannelId?.value || top.authorDisplayName);
      const commentUrl = `https://www.youtube.com/watch?v=${post.external_id}&lc=${externalId}`;

      // Invariante 5 e 10: Insere em comments
      let commentId = null;
      try {
        const insertComments = await sbFetch("comments", {
          method: "POST",
          prefer: "return=representation",
          body: JSON.stringify({
            post_id: post.id,
            external_id: externalId,
            url: commentUrl,
            published_at: publishedAt,
            author_hash: authorHash,
            source: "youtube_api"
          })
        });

        commentId = insertComments?.[0]?.id;
        if (commentId) totalColetados++;
      } catch (err) {
        if (err.message?.includes("duplicate") || err.message?.includes("23505")) {
          const existing = await sbFetch(`comments?post_id=eq.${post.id}&external_id=eq.${encodeURIComponent(externalId)}&select=id`);
          commentId = existing?.[0]?.id;
        } else {
          console.warn(`Aviso ao gravar comentário ${externalId}: ${err.message}`);
        }
      }

      if (commentId && texto) {
        try {
          await sbFetch("comment_queue", {
            method: "POST",
            headers: { Prefer: "resolution=ignore-duplicates" },
            body: JSON.stringify({
              comment_id: commentId,
              text: texto
            })
          });
          totalEnfileirados++;
        } catch (errQueue) {
          // Já enfileirado
        }
      }
    }
  }

  console.log(`Coleta concluída: ${totalColetados} comentários novos, ${totalEnfileirados} enfileirados em comment_queue.`);
  return { ok: true, totalColetados, totalEnfileirados };
}

// Execução direta via terminal
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  coletarComentariosCandidato()
    .then((r) => {
      console.log("Resultado final:", r);
      process.exit(0);
    })
    .catch((err) => {
      console.error("Erro fatal:", err);
      process.exit(1);
    });
}
