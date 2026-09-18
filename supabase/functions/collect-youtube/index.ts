// Coletor de YouTube — Fase 0.
//
// Por que este é o primeiro coletor: é o único que não custa dinheiro, não
// depende de escolher scraper e não precisa de credencial da conta do candidato.
// A API oficial dá 10.000 unidades/dia; gastamos 3 por canal por ciclo, ou ~150/dia
// com 6 canais a cada 3h. Prova o caminho inteiro (coletar -> gravar -> ler) pelo
// trecho mais barato e mais estável do sistema.
//
// Agendado pelo pg_cron (migração 0002), não pela Apify. A objeção do § 2.5 da spec
// — Edge Function morre no meio de uma coleta — vale para scraping, que leva minutos.
// Esta chamada leva ~2 segundos.
//
// Invariantes que este arquivo carrega:
//   inv. 2  falha não vira zero      -> busca tudo ANTES de gravar qualquer coisa
//   inv. 3  origem declarada         -> source = 'youtube_api'
//   inv. 4  UTC                      -> todo horário em ISO 8601 Z
//   inv. 6  idempotência             -> collected_at truncado à hora + ignoreDuplicates
//   inv. 9  post removido            -> detectRemovals + removed_at

// Declaração de tipo para o runtime Deno das Edge Functions do Supabase
declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

// @ts-ignore: O runtime Deno das Edge Functions do Supabase resolve imports jsr: nativamente
import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  classifyFormat,
  detectRemovals,
  hourBucket,
  parseIsoDuration,
  shouldMeasure,
  toCount,
  type DbPost,
} from "./logic.ts";
import { estratificarPosts, hashAutor } from "../_shared/amostragem.ts";
import { verificarServiceRole } from "../_shared/auth.ts";

const SOURCE = "youtube_api";
const API = "https://www.googleapis.com/youtube/v3";
const MAX_VIDEOS = 50; // 1 unidade de quota, independente da quantidade

interface Account {
  id: string;
  handle: string;
  external_id: string | null;
  role: string;
}

interface FetchedVideo {
  externalId: string;
  publishedAt: Date;
  title: string;
  durationSec: number;
  views: number | null;
  likes: number | null;
  comments: number | null;
}

interface ChannelSnapshot {
  channelId: string;
  followers: number | null;
  videoCount: number | null;
  videos: FetchedVideo[];
}

// ---------------------------------------------------------------- YouTube

async function yt(path: string, params: Record<string, string>, key: string) {
  const qs = new URLSearchParams({ ...params, key });
  const res = await fetch(`${API}/${path}?${qs}`);
  if (!res.ok) {
    // Corpo da resposta entra na mensagem: quando a quota estoura ou a chave é
    // revogada, o motivo precisa aparecer na tela de saúde, não num log perdido.
    throw new Error(`${path} ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return await res.json();
}

async function fetchChannel(acc: Account, key: string, now: Date): Promise<ChannelSnapshot> {
  const idParam: Record<string, string> = acc.external_id
    ? { id: acc.external_id }
    : { forHandle: acc.handle.startsWith("@") ? acc.handle : `@${acc.handle}` };

  const ch = await yt("channels", { part: "statistics,contentDetails", ...idParam }, key);
  const item = ch.items?.[0];
  if (!item) throw new Error(`canal não encontrado: ${acc.handle}`);

  const uploads = item.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error(`canal sem playlist de uploads: ${acc.handle}`);

  const pl = await yt(
    "playlistItems",
    { part: "contentDetails", playlistId: uploads, maxResults: String(MAX_VIDEOS) },
    key,
  );

  const candidates: { id: string; publishedAt: Date }[] = (pl.items ?? [])
    .map((i: Record<string, any>) => ({
      id: i.contentDetails?.videoId as string,
      publishedAt: new Date(i.contentDetails?.videoPublishedAt),
    }))
    .filter((v: { id?: string; publishedAt: Date }) =>
      Boolean(v.id) && !Number.isNaN(v.publishedAt.getTime())
    );

  const measurable = candidates.filter((v) => shouldMeasure(v.publishedAt, now));

  let videos: FetchedVideo[] = [];
  if (measurable.length > 0) {
    const det = await yt(
      "videos",
      { part: "snippet,statistics,contentDetails", id: measurable.map((v) => v.id).join(",") },
      key,
    );
    videos = (det.items ?? []).map((v: Record<string, any>): FetchedVideo => ({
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

// ---------------------------------------------------------------- gravação

async function persist(
  db: SupabaseClient,
  acc: Account,
  snap: ChannelSnapshot,
  runId: string,
  collectedAt: string,
): Promise<number> {
  if (!acc.external_id && snap.channelId) {
    // Guarda o id interno na primeira coleta: concorrente que troca de @ não pode
    // interromper a série (§ 9, riscos).
    await db.from("monitored_accounts").update({ external_id: snap.channelId }).eq("id", acc.id);
  }

  // Colisão aqui só acontece quando o mesmo ciclo é reexecutado dentro da mesma
  // hora — que é exatamente o caso que a idempotência deve absorver em silêncio.
  await db.from("account_metrics").upsert({
    account_id: acc.id,
    collected_at: collectedAt,
    followers: snap.followers,
    posts_count: snap.videoCount,
    source: SOURCE,
    run_id: runId,
  }, { onConflict: "account_id,collected_at", ignoreDuplicates: true });

  if (snap.videos.length > 0) {
    await db.from("posts").upsert(
      snap.videos.map((v) => ({
        account_id: acc.id,
        network: "youtube",
        external_id: v.externalId,
        published_at: v.publishedAt.toISOString(),
        format: classifyFormat(v.durationSec),
        caption: v.title,
        url: `https://www.youtube.com/watch?v=${v.externalId}`,
      })),
      { onConflict: "network,external_id", ignoreDuplicates: true },
    );
  }

  const { data: dbPosts } = await db
    .from("posts")
    .select("id, external_id, published_at, missing_runs")
    .eq("account_id", acc.id)
    .is("removed_at", null);

  const byExternal = new Map((dbPosts ?? []).map((p: DbPost) => [p.external_id, p.id]));

  let written = 0;
  if (snap.videos.length > 0) {
    const rows = snap.videos
      .map((v) => ({ postId: byExternal.get(v.externalId), v }))
      .filter((r) => r.postId)
      .map((r) => ({
        post_id: r.postId!,
        collected_at: collectedAt,
        views: r.v.views,
        likes: r.v.likes,
        comments: r.v.comments,
        // shares e saves não existem publicamente no YouTube. Ficam NULL — e NULL
        // é "não sabemos", que é diferente de zero (inv. 2 / M11).
        source: SOURCE,
        run_id: runId,
      }));

    if (rows.length > 0) {
      const { error } = await db
        .from("post_metrics")
        .upsert(rows, { onConflict: "post_id,collected_at", ignoreDuplicates: true });
      if (error) throw new Error(`post_metrics: ${error.message}`);
      written = rows.length;
    }
  }

  // inv. 9
  const oldest = snap.videos.length > 0
    ? new Date(Math.min(...snap.videos.map((v) => v.publishedAt.getTime())))
    : null;
  const plan = detectRemovals(
    (dbPosts ?? []) as DbPost[],
    new Set(snap.videos.map((v) => v.externalId)),
    oldest,
  );

  for (const p of plan.incremented) {
    await db.from("posts").update({ missing_runs: p.missing_runs }).eq("id", p.id);
  }
  if (plan.reset.length > 0) {
    await db.from("posts").update({ missing_runs: 0 }).in("id", plan.reset);
  }
  if (plan.removed.length > 0) {
    await db.from("posts")
      .update({ removed_at: new Date().toISOString(), missing_runs: 2 })
      .in("id", plan.removed);
  }

  return written;
}

// ---------------------------------------------------------------- comentários

// Comentários pela API oficial: 1 unidade de quota por vídeo, contra as 10.000
// diárias. É a única rede em que ler comentário não custa dinheiro nenhum, então é
// por aqui que a análise qualitativa começa a existir de verdade.
//
// Amostragem estratificada (§ 2.3): só os posts do topo, os sob ataque e uma
// amostra do resto — analisar tudo gastaria chamada de modelo em post que ninguém
// viu, e sortear perderia justamente o post que está pegando fogo.
const COMENTARIOS_POR_POST = 20;

async function coletarComentarios(
  db: SupabaseClient,
  key: string,
  sal: string,
  idsProprios: string[],
): Promise<{ enfileirados: number; posts: number }> {
  // Só posts recentes: comentário de post de mês passado não muda decisão de campanha.
  const desde = new Date(Date.now() - 14 * 86_400_000).toISOString();

  // Só posts da própria candidatura. Comentário em vídeo de adversário é texto de
  // eleitor retido sem finalidade declarada (inv. 10 / LGPD), queima cota da API e,
  // quando a chave de LLM entrar, gastaria orçamento analisando eleitor alheio. A
  // comparação com concorrente se faz por métrica, não por comentário.
  if (idsProprios.length === 0) return { enfileirados: 0, posts: 0 };

  const { data: medidos } = await db
    .from("v_post_latest")
    .select("post_id, likes, comments")
    .eq("network", "youtube")
    .in("account_id", idsProprios)
    .is("removed_at", null)
    .gt("published_at", desde);

  const escolhidos = estratificarPosts(medidos ?? []);
  if (escolhidos.length === 0) return { enfileirados: 0, posts: 0 };

  const { data: posts } = await db
    .from("posts")
    .select("id, external_id")
    .in("id", escolhidos.map((e) => e.post_id));

  let enfileirados = 0;

  for (const post of (posts ?? []) as { id: string; external_id: string }[]) {
    let linhas: Record<string, any>[];
    try {
      const r = await yt("commentThreads", {
        part: "snippet",
        videoId: post.external_id,
        maxResults: String(COMENTARIOS_POR_POST),
        order: "relevance",
      }, key);
      linhas = r.items ?? [];
    } catch (_e) {
      // Comentário desligado no vídeo devolve 403. Não é falha da coleta de
      // métrica, e não pode contaminar o status da execução.
      continue;
    }

    // Já vistos: reenfileirar comentário analisado gastaria modelo de novo e
    // sobrescreveria nada — a análise é única por (comment_id, rubric_version).
    const { data: existentes } = await db
      .from("comments")
      .select("external_id")
      .eq("post_id", post.id);
    const jaVistos = new Set((existentes ?? []).map((c: { external_id: string }) => c.external_id));

    const novos = linhas.filter((i) => i.id && !jaVistos.has(String(i.id)));
    if (novos.length === 0) continue;

    // inv. 5: o @ do autor entra no hash e não é gravado em lugar nenhum.
    const paraGravar = await Promise.all(novos.map(async (i) => {
      const sn = i.snippet?.topLevelComment?.snippet ?? {};
      return {
        post_id: post.id,
        external_id: String(i.id),
        url: `https://www.youtube.com/watch?v=${post.external_id}&lc=${i.id}`,
        published_at: sn.publishedAt ?? null,
        author_hash: await hashAutor(String(sn.authorDisplayName ?? ""), sal),
        source: SOURCE,
        texto: String(sn.textOriginal ?? sn.textDisplay ?? "").trim(),
      };
    }));

    const comTexto = paraGravar.filter((c) => c.texto.length > 0);
    if (comTexto.length === 0) continue;

    const { data: gravados, error } = await db
      .from("comments")
      .upsert(
        comTexto.map(({ texto: _texto, ...c }) => c),
        { onConflict: "post_id,external_id", ignoreDuplicates: true },
      )
      .select("id, external_id");
    if (error) continue;

    const idPorExternal = new Map(
      (gravados ?? []).map((c: { id: string; external_id: string }) => [c.external_id, c.id]),
    );

    // inv. 10: o texto vive aqui, e só aqui, por no máximo 7 dias.
    const fila = comTexto
      .map((c) => ({ comment_id: idPorExternal.get(c.external_id), text: c.texto }))
      .filter((f) => f.comment_id);

    if (fila.length > 0) {
      await db.from("comment_queue").upsert(fila, {
        onConflict: "comment_id",
        ignoreDuplicates: true,
      });
      enfileirados += fila.length;
    }
  }

  return { enfileirados, posts: (posts ?? []).length };
}

// ---------------------------------------------------------------- entrada

Deno.serve(async (req: Request) => {
  if (!verificarServiceRole(req)) {
    return Response.json({ error: "não autorizado" }, { status: 401 });
  }

  const db = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  );

  // ponytail: chave por variável de ambiente. O painel de administração onde o
  // operador cadastra a própria chave é da Fase 2 — quando existir, a leitura
  // troca de fonte aqui e mais nada muda.
  const key = Deno.env.get("YOUTUBE_API_KEY");

  const { data: accounts, error } = await db
    .from("monitored_accounts")
    .select("id, handle, external_id, role")
    .eq("network", "youtube")
    .eq("active", true);

  if (error) return Response.json({ error: error.message }, { status: 500 });

  const now = new Date();
  const collectedAt = hourBucket(now); // inv. 6
  const results: Record<string, unknown>[] = [];

  for (const acc of (accounts ?? []) as Account[]) {
    const { data: run } = await db.from("collection_runs").insert({
      network: "youtube",
      target: acc.handle,
      status: "parcial",
      cost_usd: 0, // API oficial: gratuita. Não consulta budget_stage().
    }).select("id").single();

    const runId = run!.id as string;

    try {
      if (!key) throw new Error("YOUTUBE_API_KEY não configurada");

      // Busca TUDO antes de gravar QUALQUER coisa. É isto que garante a inv. 2:
      // se a API falhar em qualquer ponto, nenhuma métrica foi inserida, e a
      // execução vira uma linha de falha sozinha — nunca um zero.
      const snap = await fetchChannel(acc, key, now);
      const written = await persist(db, acc, snap, runId, collectedAt);

      await db.from("collection_runs").update({
        status: "sucesso",
        finished_at: new Date().toISOString(),
        items_collected: written,
      }).eq("id", runId);

      results.push({ handle: acc.handle, ok: true, items: written });
    } catch (e) {
      await db.from("collection_runs").update({
        status: "falha",
        finished_at: new Date().toISOString(),
        items_collected: 0,
        error_message: String(e instanceof Error ? e.message : e).slice(0, 500),
      }).eq("id", runId);

      results.push({ handle: acc.handle, ok: false, error: String(e) });
    }
  }

  // Comentários depois da métrica, e nunca antes: se a coleta de comentário
  // quebrar, a série de engajamento do ciclo já está gravada.
  let comentarios: Record<string, unknown> = { enfileirados: 0, motivo: null };
  const sal = Deno.env.get("COMMENT_HASH_SALT");
  if (!key) {
    comentarios = { enfileirados: 0, motivo: "YOUTUBE_API_KEY não configurada" };
  } else if (!sal) {
    // Sem sal não se coleta comentário nenhum: hash sem sal é reversível por
    // dicionário, e aí o banco passaria a guardar dado pessoal (inv. 5).
    comentarios = { enfileirados: 0, motivo: "COMMENT_HASH_SALT não configurado" };
  } else {
    try {
      const idsProprios = ((accounts ?? []) as Account[])
        .filter((a) => a.role === "proprio")
        .map((a) => a.id);
      comentarios = await coletarComentarios(db, key, sal, idsProprios);
    } catch (e) {
      comentarios = { enfileirados: 0, motivo: String(e instanceof Error ? e.message : e) };
    }
  }

  // Sempre 200: uma rede falhando não pode derrubar o agendador nem as outras (M10).
  // Quem conta a verdade sobre a saúde é a view v_network_health.
  return Response.json({ collected_at: collectedAt, results, comentarios });
});
